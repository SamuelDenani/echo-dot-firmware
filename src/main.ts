/* Powers the page on: one firmware for the device everyone shares, four more for the strip. */
import { Chimes } from './audio';
import { control, reflect } from './controls';
import { Demos } from './demos';
import { Device } from './device';
import { loadFirmware } from './firmware';
import { Score } from './score';
import { mosaicView, ringView } from './views';

export interface Page {
  device: Device;
  demos: Demos;
  step(dtMs: number): void;
}

function reveal(root: Document): void {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    },
    /* the tall top margin counts everything already scrolled past as seen: a jump never leaves a hole behind */
    { rootMargin: '100000px 0px -12% 0px', threshold: 0.1 },
  );
  for (const el of root.querySelectorAll('[data-reveal]')) observer.observe(el);
}

/* The closing name runs from margin to margin: sized by measuring it, not by guessing a font-size. */
function fitToMargins(root: Document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-fit]')) {
    const inner = el.firstElementChild;
    if (!inner) continue;
    const resize = () => {
      const size = parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize = `${(size * el.clientWidth) / inner.getBoundingClientRect().width}px`;
    };
    new ResizeObserver(resize).observe(el);
    void root.fonts.ready.then(resize);
  }
}

/* The installer is the heaviest thing on the page and most visitors never reach it: load it on approach. */
function installer(root: Document): void {
  const button = root.querySelector('esp-web-install-button');
  if (!button) return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void import('esp-web-tools');
    },
    { rootMargin: '600px' },
  );
  observer.observe(button);
}

export async function boot(root: Document = document): Promise<Page> {
  const firmware = await loadFirmware();
  const device = new Device(firmware, new Chimes(firmware));
  for (const el of root.querySelectorAll('[data-view="mosaic"]')) device.show(mosaicView(el));
  for (const el of root.querySelectorAll('[data-view="ring"]')) device.show(ringView(el));

  const demos = new Demos();
  for (const el of root.querySelectorAll<HTMLElement>('[data-demo]')) demos.add(el, await loadFirmware());

  control(root, device);
  new Score(root, device);
  reflect(root, device.snapshot);
  reveal(root);
  fitToMargins(root);
  installer(root);
  return {
    device,
    demos,
    step(dtMs) {
      device.step(dtMs);
      demos.step(dtMs);
    },
  };
}

/** Runs the page off the display's own clock. */
export function run(page: Page): void {
  let last = performance.now();
  const frame = (now: number) => {
    page.step(now - last);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
