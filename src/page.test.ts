import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activityNow, click, find, fire, mount, runFor, settle, statusLine } from './fixture';
import { Mode } from './firmware';
import { boot, type Page } from './main';

let page: Page;

beforeEach(async () => {
  vi.unstubAllGlobals();
  mount();
  page = await boot();
});

describe('the page powers on', () => {
  it('lights the mosaic during boot, then rests', () => {
    expect(activityNow()).toBe('boot');
    expect(statusLine()).toBe('Ligando…');
    runFor(page, 800);
    const lit = [...document.querySelectorAll<HTMLElement>('.cell')].filter((cell) => Number(cell.style.getPropertyValue('--a')) > 0);
    expect(lit.length).toBeGreaterThan(3);
    runFor(page, 2800);
    expect(activityNow()).toBe('idle');
    expect(statusLine()).toBe('Em repouso');
  });

  it('keeps the four pucks of the strip alive, each in its moment', () => {
    runFor(page, 1200);
    for (const name of ['listen', 'think', 'timer']) {
      const lit = [...document.querySelectorAll<SVGElement>(`[data-demo="${name}"] [data-led]`)].filter((led) => Number(led.style.strokeWidth) > 0);
      expect(lit.length).toBeGreaterThan(0);
    }
    expect(page.demos).toBeDefined();
  });
});

describe('what the page does around the device', () => {
  it('reveals what scrolls into view and fits the closing name to the margins', async () => {
    await settle();
    expect(find('.talk > h2').classList.contains('is-in')).toBe(false);
    find('.talk > h2').scrollIntoView();
    await vi.waitFor(() => expect(find('.talk > h2').classList.contains('is-in')).toBe(true));
    await document.fonts.ready;
    await vi.waitFor(() => expect(find('[data-fit]').style.fontSize).toMatch(/px$/));
    const name = find('[data-fit]');
    const inner = name.firstElementChild?.getBoundingClientRect().width ?? 0;
    expect(Math.abs(inner - name.clientWidth)).toBeLessThan(3);
  });

  it('loads the installer only when the visitor gets near it', async () => {
    expect(customElements.get('esp-web-install-button')).toBeUndefined();
    find('esp-web-install-button').scrollIntoView();
    await vi.waitFor(() => expect(customElements.get('esp-web-install-button')).toBeDefined(), { timeout: 10000 });
  });
});

describe('the buttons on the page and on the puck', () => {
  beforeEach(() => runFor(page, 3200));

  it('wakes from the header and lets go on a second press', () => {
    click('.bar [data-action="wake"]');
    runFor(page, 50);
    expect(activityNow()).toBe('listening');
    expect(statusLine()).toBe('Ouvindo…');
    expect(find('[data-action="talk"]').getAttribute('aria-pressed')).toBe('true');
    click('.bar [data-action="wake"]');
    runFor(page, 50);
    expect(activityNow()).toBe('idle');
  });

  it('holds a key on the puck like a finger would', () => {
    fire('.key-up', 'pointerdown');
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(6);
    runFor(page, 700);
    expect(page.device.firmware.volume).toBe(7);
    fire('.key-up', 'pointerup');
    runFor(page, 700);
    expect(page.device.firmware.volume).toBe(7);
    expect(find<HTMLInputElement>('[data-volume]').value).toBe('7');
    expect(find('[data-volume-out]').textContent).toBe('7');
  });

  it('works from the keyboard too', () => {
    fire('.key-down', 'keydown', { key: 'a' });
    expect(page.device.firmware.volume).toBe(5);
    fire('.key-down', 'keydown', { key: 'Enter' });
    fire('.key-down', 'keyup', { key: 'Enter' });
    fire('.key-action', 'keydown', { key: ' ' });
    fire('.key-action', 'keyup', { key: ' ' });
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(4);
    expect(activityNow()).toBe('listening');
  });
});

describe('where it looks and how it restarts', () => {
  beforeEach(() => runFor(page, 3200));

  it('turns towards the pointer', () => {
    const puck = find('.stage .puck').getBoundingClientRect();
    fire('.stage .puck', 'pointermove', { clientX: puck.left + 2, clientY: puck.top + puck.height / 2 });
    click('.bar [data-action="wake"]');
    runFor(page, 600);
    const widths = [...document.querySelectorAll<SVGElement>('.stage [data-led]')].map((led) => Number(led.style.strokeWidth));
    expect(widths.indexOf(Math.max(...widths))).toBe(3);
  });

  it('wakes when the pointer reaches over the mosaic, and looks at the tile under it', () => {
    const mosaic = find('.mosaic').getBoundingClientRect();
    fire('.mosaic', 'pointerenter');
    fire('.mosaic', 'pointermove', { clientX: mosaic.left + mosaic.width * 0.92, clientY: mosaic.top + mosaic.height * 0.25 });
    runFor(page, 600);
    expect(activityNow()).toBe('listening');
    const heights = [...document.querySelectorAll<HTMLElement>('.cell')].map((cell) => Number(cell.style.getPropertyValue('--a')));
    expect(document.querySelectorAll<HTMLElement>('.cell')[heights.indexOf(Math.max(...heights))]?.dataset.led).toBe('8');
  });

  it('restarts', () => {
    click('[data-action="reset"]');
    runFor(page, 50);
    expect(page.device.firmware.mode).toBe(Mode.Boot);
  });
});
