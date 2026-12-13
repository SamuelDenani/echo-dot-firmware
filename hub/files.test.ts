import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answered, caller, say, stage, type Stage } from './fixture.ts';
import { CONTENT_SECURITY_POLICY } from './hub.ts';

let hub: Stage;
const get = (path: string): Promise<Response> => fetch(`${hub.url}${path}`, { redirect: 'manual' });

beforeEach(async () => {
  hub = await stage();
});

afterEach(() => hub.close());

describe('serving the site and the app', () => {
  it('answers a health check', async () => {
    const answer = await get('/api/health');
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ ok: true });
  });

  it('serves the app, and the site beside it', async () => {
    expect(await (await get('/app/')).text()).toBe('<h1>app</h1>');
    expect(await (await get('/index.html')).text()).toBe('<h1>site</h1>');
    expect((await get('/app/index.html')).headers.get('content-type')).toBe('text/html; charset=utf-8');
  });

  it.each(['/', '/app'])('sends %s to the app, where its relative links work', async (path) => {
    const answer = await get(path);
    expect(answer.status).toBe(301);
    expect(answer.headers.get('location')).toBe('/app/');
  });

  it('names each kind of file, and admits when it does not know one', async () => {
    expect((await get('/assets/aro.wasm')).headers.get('content-type')).toBe('application/wasm');
    expect((await get('/assets/odd.xyz')).headers.get('content-type')).toBe('application/octet-stream');
  });

  it('serves pages under the same policy as the public site', async () => {
    const caddy = /Content-Security-Policy "([^"]+)"/.exec(readFileSync('deploy/Caddyfile', 'utf8'))?.[1];
    expect(CONTENT_SECURITY_POLICY).toBe(caddy);
    expect((await get('/app/')).headers.get('content-security-policy')).toBe(caddy);
  });
});

describe('what it will not serve', () => {
  it.each(['/missing.html', '/nowhere/', '/nowhere', '/assets', '/api/unknown'])('%s does not exist', async (path) => {
    const answer = await get(path);
    expect(answer.status).toBe(404);
    expect(await answer.json()).toEqual({ error: 'Não existe.' });
  });

  it.each(['/..%2fsecret.txt', '/app/..%2f..%2fsecret.txt', '/%2e%2e/secret.txt'])('%s cannot climb out of the site', async (path) => {
    expect(readFileSync(hub.secret, 'utf8')).toBe('do not serve');
    const answer = await get(path);
    expect(answer.status).toBe(404);
    expect(await answer.text()).not.toContain('do not serve');
  });

  it('a malformed address is the caller’s mistake, not a crash', async () => {
    expect((await get('/%E0%A4%A')).status).toBe(400);
    expect((await say(hub.url, 'a')).status).toBe(200);
  });

  // each of these, sent back in a redirect, would take a browser to another host
  it.each(['//x//evil.example/foo', '//evil.example/app', '/\\evil.example/app', '//', '*'])('%s is refused, never followed', async (path) => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = await answered(caller(hub.url, { path, method: path === '*' ? 'OPTIONS' : 'GET' }));
    expect(answer).toEqual({ status: 400, location: undefined });
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it('a query changes nothing about what is asked for', async () => {
    expect(await (await get('/app/?from=home')).text()).toBe('<h1>app</h1>');
    expect((await get('/api/health?x=1')).status).toBe(200);
  });
});
