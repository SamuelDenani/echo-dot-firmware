import { beforeEach, describe, expect, it } from 'vitest';
import header from '../core/aro.h?raw';
import { Button, type Firmware, Intent, LED_COUNT, loadFirmware, Mode, Sound } from './firmware';

/** Reads `PREFIX_NAME = n` pairs out of the C header. */
function headerEnum(prefix: string): Record<string, number> {
  const found: Record<string, number> = {};
  for (const [, name, value] of header.matchAll(new RegExp(`${prefix}_([A-Z_]+) = (\\d+)`, 'g'))) {
    if (name && value) found[name.replaceAll('_', '')] = Number(value);
  }
  return found;
}

function upperKeys(names: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(names).map(([name, value]) => [name.toUpperCase(), value]));
}

function run(firmware: Firmware, ms: number): void {
  for (let t = 0; t < ms; t += 10) firmware.tick(10);
}

function light(firmware: Firmware): number {
  return firmware.leds.reduce((sum, byte) => sum + byte, 0);
}

describe('the C header and the bindings agree', () => {
  it.each([
    ['ARO_BTN', { ...Button, Count: 4 }],
    ['ARO_MODE', Mode],
    ['ARO_INTENT', Intent],
    ['ARO_SND', { ...Sound, Count: 10 }],
  ])('%s', (prefix, bindings) => {
    expect(upperKeys(bindings)).toEqual(headerEnum(prefix));
  });

  it('LED count', () => {
    expect(header).toContain(`#define ARO_LED_COUNT ${LED_COUNT}`);
  });
});

let firmware: Firmware;

beforeEach(async () => {
  firmware = await loadFirmware();
});

describe('the firmware running in WebAssembly', () => {
  it('boots with its chime, lights the ring, then rests dark', () => {
    expect(firmware.mode).toBe(Mode.Boot);
    expect(firmware.nextSound()).toBe(Sound.Boot);
    expect(firmware.nextSound()).toBe(Sound.None);
    expect(firmware.leds).toHaveLength(LED_COUNT * 3);
    run(firmware, 800);
    expect(light(firmware)).toBeGreaterThan(0);
    run(firmware, 2400);
    expect(firmware.mode).toBe(Mode.Idle);
    expect(light(firmware)).toBe(0);
  });

  it('listens towards the voice, then thinks', () => {
    run(firmware, 3000);
    firmware.setBearing(0.5);
    firmware.wake();
    expect(firmware.mode).toBe(Mode.Listening);
    run(firmware, 600);
    const green = Array.from({ length: LED_COUNT }, (_, led) => firmware.leds[led * 3 + 1] ?? 0);
    expect(green.indexOf(Math.max(...green))).toBe(6);
    firmware.speechEnd();
    expect(firmware.mode).toBe(Mode.Thinking);
  });
});

describe('controls, clock and sound', () => {
  it('answers buttons and intents', () => {
    run(firmware, 3000);
    firmware.button(Button.VolUp, true);
    firmware.button(Button.VolUp, false);
    expect(firmware.volume).toBe(6);
    firmware.button(Button.Mute, true);
    firmware.button(Button.Mute, false);
    expect(firmware.muted).toBe(true);
    firmware.intent(Intent.LampColor, 0xff0000);
    expect(firmware.lampOn).toBe(true);
    firmware.intent(Intent.TimerSet, 2);
    expect(firmware.timerTotalMs).toBe(2000);
    run(firmware, 1000);
    expect(firmware.timerLeftMs).toBe(1000);
    run(firmware, 1000);
    expect(firmware.mode).toBe(Mode.Alarm);
  });

  it('survives a clock that jumps or runs backwards', () => {
    run(firmware, 3000);
    firmware.tick(-50);
    firmware.tick(16.7);
    expect(firmware.mode).toBe(Mode.Idle);
  });

  it('power cycles', () => {
    run(firmware, 3000);
    firmware.intent(Intent.LampOn);
    firmware.reset();
    expect(firmware.mode).toBe(Mode.Boot);
    expect(firmware.lampOn).toBe(false);
  });

  it('synthesises each chime as audible PCM', () => {
    for (const sound of [Sound.Boot, Sound.Wake, Sound.End, Sound.Confirm, Sound.Error, Sound.Alarm]) {
      const pcm = firmware.chime(sound, 48000);
      expect(pcm.length).toBeGreaterThan(4800);
      expect(Math.max(...pcm)).toBeGreaterThan(3000);
    }
    expect(firmware.chime(Sound.None, 48000)).toHaveLength(0);
    expect(firmware.chime(Sound.Boot, 192000)).toHaveLength(48000);
  });
});
