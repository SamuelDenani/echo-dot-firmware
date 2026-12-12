/* The firmware itself, compiled to WebAssembly: the same C core the ESP32-S3 runs. */
import wasmUrl from '../core/build/aro.wasm?url';

export const LED_COUNT = 12;

/* Numeric values mirror core/aro.h; firmware.test.ts fails if the two ever drift. */
export const Button = { Action: 0, Mute: 1, VolUp: 2, VolDown: 3 } as const;
export type Button = (typeof Button)[keyof typeof Button];

export const Mode = { Boot: 0, Idle: 1, Listening: 2, Thinking: 3, Alarm: 4 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const Intent = {
  Unknown: 0,
  Stop: 1,
  TimerSet: 2,
  TimerCancel: 3,
  VolumeSet: 4,
  VolumeUp: 5,
  VolumeDown: 6,
  LampOn: 7,
  LampOff: 8,
  LampColor: 9,
} as const;
export type Intent = (typeof Intent)[keyof typeof Intent];

export const Sound = {
  None: 0,
  Boot: 1,
  Wake: 2,
  End: 3,
  Confirm: 4,
  Error: 5,
  Volume: 6,
  MuteOn: 7,
  MuteOff: 8,
  Alarm: 9,
} as const;
export type Sound = (typeof Sound)[keyof typeof Sound];

interface Exports {
  memory: WebAssembly.Memory;
  aro_wasm_self(): number;
  aro_wasm_pcm(): number;
  aro_wasm_pcm_max(): number;
  aro_init(self: number): void;
  aro_tick(self: number, dtMs: number): void;
  aro_button(self: number, button: number, down: number): void;
  aro_wake(self: number): void;
  aro_speech_end(self: number): void;
  aro_intent(self: number, intent: number, arg: number): void;
  aro_set_bearing(self: number, turns: number): void;
  aro_leds(self: number): number;
  aro_next_sound(self: number): number;
  aro_mode(self: number): number;
  aro_volume(self: number): number;
  aro_muted(self: number): number;
  aro_lamp_on(self: number): number;
  aro_timer_left_ms(self: number): number;
  aro_timer_total_ms(self: number): number;
  aro_sound_samples(sound: number, rateHz: number): number;
  aro_sound_render(sound: number, rateHz: number, offset: number, out: number, count: number): void;
}

export class Firmware {
  /** Live view of the frame: R, G, B PWM duty for each of the 12 LEDs. */
  readonly leds: Uint8Array;
  readonly #x: Exports;
  readonly #self: number;

  constructor(exports: Exports) {
    this.#x = exports;
    this.#self = exports.aro_wasm_self();
    exports.aro_init(this.#self);
    this.leds = new Uint8Array(exports.memory.buffer, exports.aro_leds(this.#self), LED_COUNT * 3);
  }

  /** Power cycle. */
  reset(): void {
    this.#x.aro_init(this.#self);
  }

  tick(dtMs: number): void {
    this.#x.aro_tick(this.#self, Math.max(0, Math.round(dtMs)));
  }

  button(button: Button, down: boolean): void {
    this.#x.aro_button(this.#self, button, down ? 1 : 0);
  }

  wake(): void {
    this.#x.aro_wake(this.#self);
  }

  speechEnd(): void {
    this.#x.aro_speech_end(this.#self);
  }

  intent(intent: Intent, arg = 0): void {
    this.#x.aro_intent(this.#self, intent, arg);
  }

  /** Where the voice comes from, in turns around the ring (0 = front, clockwise). */
  setBearing(turns: number): void {
    this.#x.aro_set_bearing(this.#self, turns);
  }

  nextSound(): Sound {
    return this.#x.aro_next_sound(this.#self) as Sound;
  }

  get mode(): Mode {
    return this.#x.aro_mode(this.#self) as Mode;
  }

  get volume(): number {
    return this.#x.aro_volume(this.#self);
  }

  get muted(): boolean {
    return this.#x.aro_muted(this.#self) !== 0;
  }

  get lampOn(): boolean {
    return this.#x.aro_lamp_on(this.#self) !== 0;
  }

  get timerLeftMs(): number {
    return this.#x.aro_timer_left_ms(this.#self);
  }

  get timerTotalMs(): number {
    return this.#x.aro_timer_total_ms(this.#self);
  }

  /** Synthesises a chime: mono 16-bit PCM at the given rate, exactly what the device's amplifier gets. */
  chime(sound: Sound, rateHz: number): Int16Array {
    const count = Math.min(this.#x.aro_sound_samples(sound, rateHz), this.#x.aro_wasm_pcm_max());
    const pcm = this.#x.aro_wasm_pcm();
    this.#x.aro_sound_render(sound, rateHz, 0, pcm, count);
    return new Int16Array(this.#x.memory.buffer, pcm, count).slice();
  }
}

let compiled: Promise<WebAssembly.Module> | undefined;

/** A fresh device. The module is fetched and compiled once; every call powers on another instance. */
export async function loadFirmware(): Promise<Firmware> {
  compiled ??= WebAssembly.compileStreaming(fetch(wasmUrl));
  const instance = await WebAssembly.instantiate(await compiled);
  return new Firmware(instance.exports as unknown as Exports);
}
