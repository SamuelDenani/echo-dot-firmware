import { describe, expect, it, vi } from 'vitest';
import { find, mount } from './fixture';

describe('the page as the browser loads it', () => {
  it('boots itself and runs off the display clock', async () => {
    mount();
    const extra = document.createElement('div');
    extra.dataset.demo = 'a script that does not exist';
    document.body.append(extra);
    await import('./entry');
    await vi.waitFor(() => expect(Number(find('.cell').style.getPropertyValue('--a') || 0)).toBeGreaterThan(0), { timeout: 4000 });
    await vi.waitFor(() => expect(document.documentElement.dataset.aro).toBe('idle'), { timeout: 6000 });
  });
});
