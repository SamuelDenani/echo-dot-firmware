import { describe, expect, it, vi } from 'vitest';
import { hue, ledRgb, level } from './colour';
import { settle } from './fixture';
import { ringSvg } from './static';
import { mosaicBearing, mosaicView, onScreen, ringBearing, ringView } from './views';

function frame(led: number, r: number, g: number, b: number): Uint8Array {
  const leds = new Uint8Array(36);
  leds.set([r, g, b], led * 3);
  return leds;
}

function host(markup: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = markup;
  document.body.replaceChildren(el);
  return el;
}

describe('from PWM duty to what the eye sees', () => {
  it('undoes the LED gamma', () => {
    expect(ledRgb(frame(2, 255, 0, 55), 2)).toEqual([255, 0, 127]);
    expect(ledRgb(frame(2, 255, 0, 55), 3)).toEqual([0, 0, 0]);
  });

  it('separates how bright from which colour', () => {
    expect(level([0, 0, 0])).toBe(0);
    expect(level([64, 128, 32])).toBeCloseTo(0.5, 1);
    expect(hue([64, 128, 32])).toBe('rgb(128 255 64)');
    expect(hue([0, 0, 0])).toBe('rgb(0 0 0)');
  });
});

describe('the puck', () => {
  it('swells a LED with its brightness and keeps the others shut', () => {
    const puck = host(ringSvg());
    const view = ringView(puck);
    view.paint(frame(3, 255, 0, 0));
    const lit = puck.querySelector<SVGElement>('[data-led="3"]');
    expect(lit?.style.stroke).toBe('rgb(255, 0, 0)');
    expect(Number(lit?.style.strokeWidth)).toBe(20);
    expect(Number(puck.querySelector<SVGElement>('[data-led="4"]')?.style.strokeWidth)).toBe(0);
    view.paint(frame(3, 20, 0, 0));
    expect(Number(lit?.style.strokeWidth)).toBeGreaterThan(3);
    expect(Number(lit?.style.strokeWidth)).toBeLessThan(10);
  });

  it('turns towards a point around its centre', () => {
    const rect = new DOMRect(100, 100, 200, 200);
    expect(ringBearing(rect, 200, 300)).toBeCloseTo(0); // in front
    expect(ringBearing(rect, 100, 200)).toBeCloseTo(0.25); // to the left: LED 3
    expect(ringBearing(rect, 200, 100)).toBeCloseTo(0.5); // behind
    expect(ringBearing(rect, 300, 200)).toBeCloseTo(0.75);
  });
});

describe('the mosaic', () => {
  it('raises a bar of the LED colour in its tile', () => {
    const mosaic = host('<div data-led="0"></div><div data-led="1"></div>');
    mosaicView(mosaic).paint(frame(1, 0, 255, 55));
    const tile = mosaic.querySelector<HTMLElement>('[data-led="1"]');
    expect(tile?.style.getPropertyValue('--c')).toBe('rgb(0 255 127)');
    expect(tile?.style.getPropertyValue('--a')).toBe('1.000');
    expect(mosaic.querySelector<HTMLElement>('[data-led="0"]')?.style.getPropertyValue('--a')).toBe('0.000');
  });

  it('maps a point to the LED whose tile is under it', () => {
    const rect = new DOMRect(0, 0, 600, 200);
    expect(mosaicBearing(rect, 250, 150) * 12).toBeCloseTo(0); // bottom row, third tile: LED 0
    expect(mosaicBearing(rect, 350, 150) * 12).toBeCloseTo(11);
    expect(mosaicBearing(rect, 50, 50) * 12).toBeCloseTo(3); // top-left tile
    expect(mosaicBearing(rect, 550, 50) * 12).toBeCloseTo(8);
  });
});

describe('what is on screen', () => {
  it('counts everything as visible until the browser reports otherwise', async () => {
    const el = host('<p>near</p><p style="margin-top: 300vh">far</p>');
    const [near, far] = el.querySelectorAll('p');
    const screen = onScreen();
    for (const p of [near, far]) if (p) screen.watch(p);
    expect(far && screen.has(far)).toBe(true);
    await settle();
    expect(near && screen.has(near)).toBe(true);
    expect(far && screen.has(far)).toBe(false);
    far?.scrollIntoView();
    await vi.waitFor(() => expect(far && screen.has(far)).toBe(true));
  });
});
