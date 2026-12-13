import { describe, expect, it, vi } from 'vitest';
import { installable, type Workers } from './installable';

const workers = (register: Workers['register']): Workers => ({ register });

describe('what makes the app installable', () => {
  it('registers the worker that sits beside the page, so its scope is the app', async () => {
    const register = vi.fn<Workers['register']>().mockResolvedValue({} as ServiceWorkerRegistration);
    expect(await installable(workers(register), 'https://hub.example.ts.net/app/')).toBe(true);
    expect(register).toHaveBeenCalledWith(new URL('https://hub.example.ts.net/app/sw.js'));
  });

  it('finds it from the page itself, wherever the hub serves the app', async () => {
    const register = vi.fn<Workers['register']>().mockResolvedValue({} as ServiceWorkerRegistration);
    await installable(workers(register), 'https://hub.example.ts.net/app/index.html');
    expect(register).toHaveBeenCalledWith(new URL('https://hub.example.ts.net/app/sw.js'));
  });

  it('leaves the app running when the browser refuses the worker', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const register = vi.fn<Workers['register']>().mockRejectedValue(new DOMException('insecure', 'SecurityError'));
    expect(await installable(workers(register), 'http://hub.local/app/')).toBe(false);
    expect(quiet).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });

  it('leaves it running where there are no service workers at all', async () => {
    expect(await installable(undefined, 'http://hub.local/app/')).toBe(false);
  });
});
