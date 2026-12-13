/* How the page behaves around its visitor: with less motion, in a hidden tab, through a screen reader. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityNow, click, find, fire, mount, runFor, settle, statusLine } from './fixture';
import { Sound } from './firmware';
import { boot, type Page, run } from './main';

let page: Page;

const lit = (selector: string): string => [...document.querySelectorAll<SVGElement>(`${selector} [data-led]`)].map((led) => led.style.strokeWidth).join();

async function open(): Promise<void> {
  mount();
  page = await boot();
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('for a visitor who asked for less motion', () => {
  beforeEach(async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('reduce') }) as MediaQueryList);
    await open();
  });

  it('skips the sweep of light across the first screen', () => {
    runFor(page, 50);
    expect(activityNow()).toBe('idle');
  });

  it('holds each puck of the strip in one moment instead of looping it', () => {
    runFor(page, 50);
    const held = lit('[data-demo="timer"]');
    expect(held).toMatch(/[1-9]/); // something is lit
    runFor(page, 3000);
    expect(lit('[data-demo="timer"]')).toBe(held);
  });

  it('still answers what the visitor does', () => {
    click('.segmented button');
    runFor(page, 50);
    expect(activityNow()).toBe('timer');
  });
});

describe('in a tab nobody is looking at', () => {
  it('keeps time, so a timer set before leaving still rings', async () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn()); // a hidden tab is given no frames
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const step = vi.fn();
    run({ step } as unknown as Page);
    await vi.waitFor(() => expect(step).toHaveBeenCalled(), { timeout: 2000 });
    expect(step.mock.calls[0]?.[0]).toBeGreaterThan(400);
  });
});

describe('through a screen reader', () => {
  beforeEach(async () => {
    await open();
    runFor(page, 3200);
  });

  it('takes a click that comes without a finger or a key as one press of the puck’s key', () => {
    find('.key-up').click();
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(6);
    fire('.key-up', 'pointerdown');
    fire('.key-up', 'pointerup');
    find('.key-up').click(); // the click a real finger sends after itself is not a second press
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(7);
  });

  it('does not say the status again every second of a countdown', () => {
    click('.segmented button');
    runFor(page, 50);
    const spoken = new MutationObserver(() => undefined);
    spoken.observe(find('[data-status]'), { childList: true, characterData: true, subtree: true });
    spoken.observe(find('[data-volume-out]'), { childList: true, characterData: true, subtree: true });
    runFor(page, 4000);
    expect(find('[data-status]').textContent).toBe('Timer');
    expect(spoken.takeRecords()).toHaveLength(0);
  });

  it('says the time is up even when the microphone is off', () => {
    click('.segmented button');
    click('.switch');
    runFor(page, 10500);
    expect(activityNow()).toBe('alarm');
    expect(statusLine()).toBe('Tempo esgotado: aperte qualquer botão');
  });
});

describe('sound', () => {
  beforeEach(open);

  it('asks for the right to sound on every gesture, because a browser may refuse the first', () => {
    const unlock = vi.spyOn(page.device.chimes, 'unlock');
    fire('.key-up', 'keydown', { key: 'Control' });
    fire('.key-up', 'pointerdown');
    fire('.key-up', 'pointerdown');
    expect(unlock).toHaveBeenCalledTimes(3);
  });

  it('gives a chime its own length to be heard, so one that had to wait never plays late with the rest', () => {
    vi.useFakeTimers();
    const stop = vi.spyOn(AudioBufferSourceNode.prototype, 'stop');
    page.device.chimes.unlock();
    const chime = page.device.chimes.play(Sound.Wake, 5);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime((chime?.buffer?.duration ?? 0) * 1000 + 300);
    expect(stop).toHaveBeenCalledOnce();
  });
});

describe('the closing name', () => {
  it('settles once it fits, instead of being resized on every frame', async () => {
    await open();
    await document.fonts.ready;
    const name = find('[data-fit]');
    await vi.waitFor(() => expect(name.style.fontSize).toMatch(/px$/));
    await settle();
    const writes = new MutationObserver(() => undefined);
    writes.observe(name, { attributes: true, attributeFilter: ['style'] });
    await settle();
    await settle();
    expect(writes.takeRecords()).toHaveLength(0);
  });
});
