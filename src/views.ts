/* The firmware's frame, drawn two ways: as the puck's ring of LEDs and as the masthead mosaic. */
import { duty, hue, level, type Rgb, seen } from './colour';

export interface View {
  readonly el: Element;
  paint(leds: Uint8Array): void;
}

type Cell = HTMLElement | SVGElement;

const WINDOW = 20; // the width of a LED's window on the puck, in the ring's own units

/** How much of its window or tile a LED fills: a dim LED is a thin band, a bright one covers it. */
const area = (rgb: Rgb): number => level(rgb) ** 0.8;

/* The firmware dithers its last bit from frame to frame so that slow fades stay smooth; an eye, or a
   diffuser, averages that out. PERSISTENCE is that averaging: the share of a new frame that shows at once. */
const PERSISTENCE = 0.3;

function view(el: Element, apply: (cell: Cell, rgb: Rgb) => void): View {
  const cells = [...el.querySelectorAll<Cell>('[data-led]')].map((cell) => ({ cell, led: Number(cell.dataset.led), light: null as Rgb | null, last: '' }));
  return {
    el,
    paint(leds) {
      for (const entry of cells) {
        const now = duty(leds, entry.led);
        const before = entry.light ?? now; // the first frame shows as it is
        entry.light = now.map((channel, index) => before[index] + (channel - before[index]) * PERSISTENCE) as Rgb;
        const rgb = seen(entry.light);
        const key = rgb.join();
        if (key === entry.last) continue;
        entry.last = key;
        apply(entry.cell, rgb);
      }
    },
  };
}

export function ringView(el: Element): View {
  return view(el, (cell, rgb) => {
    cell.style.stroke = hue(rgb);
    cell.style.strokeWidth = (area(rgb) * WINDOW).toFixed(2);
  });
}

/** In the mosaic the same light rises as a flat bar inside its tile. */
export function mosaicView(el: Element): View {
  return view(el, (cell, rgb) => {
    cell.style.setProperty('--c', hue(rgb));
    cell.style.setProperty('--a', area(rgb).toFixed(3));
  });
}

const wrap = (turns: number): number => turns - Math.floor(turns);

/** Which way a point lies from the centre of the puck, in turns around the ring (0 = front, clockwise). */
export function ringBearing(rect: DOMRect, x: number, y: number): number {
  const across = (x - rect.left) / rect.width - 0.5;
  const down = (y - rect.top) / rect.height - 0.5;
  return wrap(Math.atan2(across, -down) / (2 * Math.PI) - 0.5);
}

/** The same for the mosaic, where the ring is unrolled: LED 0 and 11 share the bottom centre. */
export function mosaicBearing(rect: DOMRect, x: number, y: number): number {
  const column = ((x - rect.left) / rect.width) * 6;
  const top = y - rect.top < rect.height / 2;
  return wrap((top ? column + 2.5 : 2.5 - column) / 12);
}

/** Tracks what is on screen. Everything counts as visible until the browser says otherwise. */
export function onScreen(): { has(el: Element): boolean; watch(el: Element): void } {
  const hidden = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) hidden.delete(entry.target);
      else hidden.add(entry.target);
    }
  });
  return { has: (el) => !hidden.has(el), watch: (el) => observer.observe(el) };
}

/** The visitor asked their system for less motion: light answers what they do, and nothing moves by itself. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
