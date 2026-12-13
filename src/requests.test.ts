import { beforeEach, describe, expect, it } from 'vitest';
import { activityNow, click, find, fire, mount, runFor, statusLine } from './fixture';
import { Sound } from './firmware';
import { boot, type Page } from './main';

let page: Page;

beforeEach(async () => {
  mount();
  page = await boot();
  runFor(page, 3200);
});

describe('asking for time', () => {
  it('sets a timer from a phrase, counts it down and rings', () => {
    const phrase = [...document.querySelectorAll<HTMLElement>('.phrase')].find((el) => el.textContent === 'set a timer for ten seconds');
    phrase?.click();
    runFor(page, 50);
    expect(activityNow()).toBe('timer');
    expect(statusLine()).toBe('Timer 0:10');
    runFor(page, 4000);
    expect(statusLine()).toBe('Timer 0:06');
    runFor(page, 6100);
    expect(activityNow()).toBe('alarm');
    expect(statusLine()).toBe('Tempo esgotado: aperte qualquer botão');
    fire('.key-action', 'pointerdown');
    fire('.key-action', 'pointerup');
    runFor(page, 50);
    expect(activityNow()).toBe('idle');
  });

  it('cancels a timer from the segmented control', () => {
    click('.segmented button:nth-child(2)');
    runFor(page, 50);
    expect(statusLine()).toBe('Timer 1:00');
    expect(find('[data-status]').textContent).toBe('Timer'); // what a screen reader hears: no counting along
    click('.segmented button:last-child');
    runFor(page, 50);
    expect(activityNow()).toBe('idle');
  });
});

describe('asking for volume and light', () => {
  it('sets the volume from the slider', () => {
    const slider = find<HTMLInputElement>('[data-volume]');
    slider.value = '9';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(9);
    expect(find('[data-volume-out]').textContent).toBe('9');
  });

  it('becomes a lamp in the colour that was asked for', () => {
    click('[data-colour="azul"]');
    runFor(page, 1500);
    expect(statusLine()).toBe('Abajur aceso');
    const [red = 0, green = 0, blue = 0] = find<SVGElement>('.stage [data-led="0"]').style.stroke.match(/\d+/g)?.map(Number) ?? [];
    expect(blue).toBe(255);
    expect(red).toBeLessThan(60);
    expect(green).toBeLessThan(120);
    click('.swatches .button');
    runFor(page, 50);
    expect(statusLine()).toBe('Em repouso');
  });
});

describe('closing the microphone', () => {
  it('says so everywhere, and hears no requests until it opens again', () => {
    click('.switch');
    runFor(page, 50);
    expect(activityNow()).toBe('muted');
    expect(document.documentElement.hasAttribute('data-muted')).toBe(true);
    expect(find('.switch').getAttribute('aria-checked')).toBe('false');
    expect(find('[data-mic-label]').textContent).toBe('Microfone desligado');
    expect(statusLine()).toBe('Microfone desligado');
    click('.phrase');
    click('[data-colour="azul"]');
    runFor(page, 50);
    expect(page.device.firmware.lampOn).toBe(false);
    click('.switch');
    runFor(page, 50);
    expect(activityNow()).toBe('idle');
    expect(find('[data-mic-label]').textContent).toBe('Microfone ligado');
    expect(find<HTMLFieldSetElement>('[data-voice]').disabled).toBe(false);
  });
});

describe('sound', () => {
  it('stays silent until the first gesture, then plays the firmware chimes at its volume', () => {
    const { chimes, firmware } = page.device;
    expect(chimes.play(Sound.Wake, 5)).toBeNull();
    fire('.bar', 'pointerdown');
    const playing = chimes.play(Sound.Wake, 5);
    expect(playing?.buffer?.duration).toBeCloseTo(0.35, 2);
    expect(playing?.buffer?.sampleRate).toBe(48000);
    expect(chimes.play(Sound.Wake, 5)?.buffer).toBe(playing?.buffer);
    expect(chimes.play(Sound.Wake, 0)).toBeNull();
    expect(chimes.play(Sound.None, 5)).toBeNull();
    click('.bar [data-action="wake"]');
    runFor(page, 50);
    expect(firmware.nextSound()).toBe(Sound.None); // the page already took the wake chime and played it
  });
});
