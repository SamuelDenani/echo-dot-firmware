import { describe, expect, it, vi } from 'vitest';
import { find, mount } from '../src/fixture';
import template from './index.html?raw';

describe('the app as the browser loads it', () => {
  it('boots itself and runs off the display clock', async () => {
    mount(template);
    await import('./entry');
    await vi.waitFor(() => expect(document.documentElement.dataset.aro).toBe('idle'), { timeout: 6000 }); // the markup says "Em repouso" before any script runs
    expect(find<SVGElement>('.puck [data-led]').style.stroke).not.toBe('');
  });
});
