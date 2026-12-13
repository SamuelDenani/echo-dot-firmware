/* The chimes, synthesised by the firmware and played through Web Audio. */
import { type Firmware, Sound } from './firmware';

const RATE = 48000;
const LATE_MS = 250;

export class Chimes {
  readonly #firmware: Firmware;
  readonly #buffers = new Map<Sound, AudioBuffer>();
  #context: AudioContext | undefined;

  constructor(firmware: Firmware) {
    this.#firmware = firmware;
  }

  /** Browsers only let a page make sound after a gesture; call this from the first one. */
  unlock(): void {
    this.#context ??= new AudioContext();
    void this.#context.resume();
  }

  /** Plays a chime at a volume of 0..10. Returns what is playing, or null when nothing can be heard. */
  play(sound: Sound, volume: number): AudioBufferSourceNode | null {
    const context = this.#context;
    if (!context || sound === Sound.None || volume <= 0) return null;
    const source = context.createBufferSource();
    source.buffer = this.#buffer(context, sound);
    const gain = context.createGain();
    gain.gain.value = (volume / 10) ** 2;
    source.connect(gain).connect(context.destination);
    source.start();
    // Where the browser does not let the page sound yet, a chime would wait, and then play together with
    // every other one that waited. It gets its own length to be heard, and no longer.
    setTimeout(() => source.stop(), source.buffer.duration * 1000 + LATE_MS);
    return source;
  }

  #buffer(context: AudioContext, sound: Sound): AudioBuffer {
    let buffer = this.#buffers.get(sound);
    if (!buffer) {
      const pcm = this.#firmware.chime(sound, RATE);
      buffer = context.createBuffer(1, pcm.length, RATE);
      buffer.getChannelData(0).set(Float32Array.from(pcm, (sample) => sample / 32768));
      this.#buffers.set(sound, buffer);
    }
    return buffer;
  }
}
