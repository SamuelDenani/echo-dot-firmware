/* What a LED's PWM duty looks like to the eye: linear light back to display values. */
export type Rgb = [red: number, green: number, blue: number];

const DISPLAY = Uint8Array.from({ length: 256 }, (_, duty) => Math.round(255 * (duty / 255) ** (1 / 2.2)));

export function ledRgb(leds: Uint8Array, led: number): Rgb {
  return [DISPLAY[leds[led * 3]], DISPLAY[leds[led * 3 + 1]], DISPLAY[leds[led * 3 + 2]]];
}

/** 0 for a dark LED, 1 for one with any channel fully on. */
export function level(rgb: Rgb): number {
  return Math.max(...rgb) / 255;
}

/** The colour at full strength. The page is flat: brightness is drawn as area, never as a darker ink. */
export function hue(rgb: Rgb): string {
  const scale = 255 / Math.max(1, ...rgb);
  return `rgb(${rgb.map((channel) => Math.round(channel * scale)).join(' ')})`;
}
