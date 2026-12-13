/* Powers the page on: one firmware for the device everyone shares, four more for the strip. */
import { Chimes } from './audio';
import { control, reflect } from './controls';
import { Demos } from './demos';
import { Device } from './device';
import { loadFirmware } from './firmware';
import { Score } from './score';
import { calm, mosaicView, ringView } from './views';

const ARO_BOOT_MS = 3000; // past the boot animation, like the pucks of the strip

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
      const fitted = (size * el.clientWidth) / inner.getBoundingClientRect().width;
      // Close enough is done: chasing the last hundredth of a pixel resized the name, which called this again,
      // on every frame. And the write waits for the next frame, so the observer is never answered inside its own turn.
      if (Math.abs(fitted - size) > 0.5) requestAnimationFrame(() => (el.style.fontSize = `${fitted}px`));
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
  // what the page owes the visitor with or without the firmware: nothing here waits for it, or fails with it
  reveal(root);
  fitToMargins(root);
  installer(root);

  const firmware = await loadFirmware();
  if (calm()) firmware.tick(ARO_BOOT_MS); // no sweep across the first screen for someone who asked for less motion
  const device = new Device(firmware, new Chimes(firmware));
  for (const el of root.querySelectorAll('[data-view="mosaic"]')) device.show(mosaicView(el));
  for (const el of root.querySelectorAll('[data-view="ring"]')) device.show(ringView(el));

  const demos = new Demos();
  for (const el of root.querySelectorAll<HTMLElement>('[data-demo]')) demos.add(el, await loadFirmware());

  control(root, device);
  new Score(root, device);
  reflect(root, device.snapshot);
  return {
    device,
    demos,
    step(dtMs) {
      device.step(dtMs);
      demos.step(dtMs);
    },
  };
}

const HIDDEN_TICK_MS = 500;

/** Runs the page off the display's own clock. */
export function run(page: Page): void {
  let last = performance.now();
  const step = (now: number) => {
    page.step(Math.max(0, now - last));
    last = now;
  };
  const frame = (now: number) => {
    step(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // A hidden tab is given no frames, and a timer set before leaving must still ring: there, time is a slow interval.
  setInterval(() => {
    if (document.hidden) step(performance.now());
  }, HIDDEN_TICK_MS);
}
