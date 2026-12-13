import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, find, mount } from './fixture';
import { boot } from './main';

const playing = (): string[] => [...document.querySelectorAll<HTMLElement>('.chime.is-playing')].map((chime) => chime.dataset.sound ?? '');
const label = (): string => find('[data-chime-name]').textContent ?? '';

beforeEach(async () => {
  mount();
  await boot();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the score', () => {
  it('plays one chime per press, lighting its notes while it sounds', () => {
    click('[data-action="chime"]');
    expect(playing()).toEqual(['1']);
    expect(label()).toBe('Tocando: ligar');
    vi.advanceTimersByTime(880 + 300);
    expect(playing()).toEqual([]);
    click('[data-action="chime"]');
    expect(playing()).toEqual(['2']);
    expect(label()).toBe('Tocando: acordar');
  });

  it('plays all nine in order, from the top, and a new press takes over', () => {
    click('[data-action="chime"]');
    click('[data-action="chimes"]');
    expect(playing()).toEqual(['1']);
    vi.advanceTimersByTime(880 + 300);
    expect(playing()).toEqual(['2']);
    vi.advanceTimersByTime(10000);
    expect(playing()).toEqual([]);
    expect(label()).toBe('Tocando: alarme');
    click('[data-action="chimes"]');
    vi.advanceTimersByTime(300);
    click('[data-action="chime"]');
    expect(playing()).toEqual(['2']);
    vi.advanceTimersByTime(10000);
    expect(playing()).toEqual([]);
  });

  it('plays the row that was pressed, and the next press carries on from there', () => {
    click('.chime[data-sound="9"]');
    expect(playing()).toEqual(['9']);
    expect(label()).toBe('Tocando: alarme');
    vi.advanceTimersByTime(2000);
    click('[data-action="chime"]');
    expect(playing()).toEqual(['1']);
  });
});
