/* What a LED's PWM duty looks like to the eye: linear light back to display values. */
export type Rgb = [red: number, green: number, blue: number];

/** The PWM duty of one LED, straight from the frame the firmware computed. */
export function duty(leds: Uint8Array, led: number): Rgb {
  return [leds[led * 3], leds[led * 3 + 1], leds[led * 3 + 2]];
}

/** Duty (linear light, 0..255) as the display value the eye would match it to. */
export function seen(rgb: Rgb): Rgb {
  return rgb.map((channel) => Math.round(255 * (channel / 255) ** (1 / 2.2))) as Rgb;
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
