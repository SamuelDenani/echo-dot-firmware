import { beforeEach, describe, expect, it } from 'vitest';
import { Chimes } from './audio';
import { Device } from './device';
import { find } from './fixture';
import { loadFirmware } from './firmware';
import { boot } from './main';
import { Score } from './score';

beforeEach(() => {
  document.body.innerHTML = '<p data-fit></p><button data-action="nothing wired to this">x</button><p>plain text</p>';
});

describe('a page with none of the optional parts', () => {
  it('still boots and runs', async () => {
    const page = await boot();
    page.step(16);
    find('button').click();
    find('p:last-child').click();
    expect(document.documentElement.dataset.aro).toBe('boot');
    expect(find('[data-fit]').style.fontSize).toBe('');
  });

  it('has a score with nothing to play', async () => {
    const firmware = await loadFirmware();
    const score = new Score(document, new Device(firmware, new Chimes(firmware)));
    score.play(3);
    expect(document.querySelector('.is-playing')).toBeNull();
  });

  it('fails loudly when a test looks for something that is not there', () => {
    expect(() => find('.absent')).toThrow(/nothing matches \.absent/);
  });
});
