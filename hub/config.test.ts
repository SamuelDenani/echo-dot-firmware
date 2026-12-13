import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configure } from './config.ts';

afterEach(() => vi.unstubAllEnvs());

describe('configuring the hub from its environment', () => {
  it('refuses to start without the Whisper key, and says where it comes from', () => {
    expect(() => configure({}, '.')).toThrow(/WHISPER_API_KEY.*homelab-whisper/);
  });

  it('needs nothing else: the rest has the homelab’s own defaults', () => {
    const { options, port } = configure({ WHISPER_API_KEY: 'k' }, '.');
    expect(port).toBe(8787);
    expect(options).toMatchObject({ whisperUrl: 'http://host.docker.internal:8000', whisperKey: 'k', whisperModel: 'deepdml/faster-whisper-large-v3-turbo-ct2' });
    expect(options.staticDir).toMatch(/\/dist$/);
    expect(options.vocabulary.phrases.size).toBe(47);
    expect(options.vocabulary.colours.get('rosa')).toBe(0xff4fa0);
  });

  it('takes the port, the address and the model when they are given', () => {
    const { options, port } = configure({ WHISPER_API_KEY: 'k', PORT: '9000', WHISPER_URL: 'http://gpu:8000', WHISPER_MODEL: 'm' }, '.');
    expect(port).toBe(9000);
    expect(options).toMatchObject({ whisperUrl: 'http://gpu:8000', whisperModel: 'm' });
  });
});

describe('the hub as a process', () => {
  it('starts from the environment and answers', async () => {
    vi.stubEnv('WHISPER_API_KEY', 'k');
    vi.stubEnv('PORT', '0');
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { hub } = await import('./main.ts');
    await vi.waitFor(() => expect(hub.listening).toBe(true));
    const { port } = hub.address() as { port: number };
    expect(await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).toEqual({ ok: true });
    expect(quiet).toHaveBeenCalledWith('hub: no ar na porta 0');
    await new Promise((resolve) => hub.close(resolve));
    quiet.mockRestore();
  });
});

describe('the image is built with the compiler the repository pins', () => {
  it('Zig in hub/Dockerfile is the Zig in .mise.toml', () => {
    const pinned = /zig = "([\d.]+)"/.exec(readFileSync('.mise.toml', 'utf8'))?.[1];
    expect(pinned).toBeDefined();
    expect(readFileSync('hub/Dockerfile', 'utf8')).toContain(`ARG ZIG_VERSION=${pinned}`);
  });
});
