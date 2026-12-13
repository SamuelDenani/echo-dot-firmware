/*
 * What a phone checks before it offers to install the app the hub serves: a manifest that names it,
 * with icons and a start inside the app, and a service worker that answers the app's requests.
 */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stage, type Stage } from './fixture.ts';

interface Manifest {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
}

const manifest = JSON.parse(readFileSync('public/app/manifest.webmanifest', 'utf8')) as Manifest;
const APP = 'https://hub.example.ts.net/app/manifest.webmanifest';

/** Width and height a PNG declares in its header. */
function pngSize(path: string): string {
  const png = readFileSync(path);
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe('the manifest', () => {
  it('names the app and opens it standalone, inside its own scope', () => {
    expect(manifest.name).toBe('Aro');
    expect(manifest.short_name).toBe('Aro');
    expect(manifest.display).toBe('standalone');
    expect(new URL(manifest.start_url, APP).href).toBe('https://hub.example.ts.net/app/');
    expect(new URL(manifest.start_url, APP).href.startsWith(new URL(manifest.scope, APP).href)).toBe(true);
  });

  it.each(['any', 'maskable'])('has %s icons at 192 and 512, and they are that size', (purpose) => {
    const icons = manifest.icons.filter((icon) => icon.purpose === purpose);
    expect(icons.map((icon) => icon.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      expect(pngSize(`public/app/${icon.src}`)).toBe(icon.sizes);
    }
  });
});

describe('the hub serving what installs the app', () => {
  let hub: Stage;
  beforeEach(async () => {
    hub = await stage({ staticDir: `${process.cwd()}/public` });
  });
  afterEach(() => hub.close());

  it.each([
    ['/app/manifest.webmanifest', 'application/manifest+json'],
    ['/app/sw.js', 'text/javascript; charset=utf-8'],
    ['/app/icon-192.png', 'image/png'],
    ['/app/icon-512.png', 'image/png'],
  ])('%s, as %s', async (path, type) => {
    const answer = await fetch(`${hub.url}${path}`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe(type);
  });
});

/* The worker run as a browser runs it: its own global, its own caches, and the network as fetch. */
type Listener = (event: Record<string, unknown>) => void;

const ORIGIN = 'https://hub.example.ts.net';

interface Worker {
  on: Record<string, Listener>;
  dropped: string[];
  cache: Map<string, Response>;
  network: { up: boolean; asked: string[] };
  /** Dispatches a fetch: what the worker answered, or undefined when it left the request to the browser. */
  request(url: string, init?: RequestInit): Promise<Response | undefined>;
  lifecycle(name: 'install' | 'activate'): Promise<void>;
}

function worker(): Worker {
  const on: Record<string, Listener> = {};
  const cache = new Map<string, Response>();
  const network = { up: true, asked: [] as string[] };
  const store = {
    addAll: async (urls: string[]) => urls.forEach((url) => cache.set(new URL(url, `${ORIGIN}/app/sw.js`).href, new Response('shell'))),
    put: async (request: Request, answer: Response) => void cache.set(request.url, answer),
    match: async (request: Request) => cache.get(request.url.split('?')[0]),
  };
  const dropped: string[] = [];
  const self = {
    location: new URL(`${ORIGIN}/app/sw.js`),
    addEventListener: (name: string, listener: Listener) => void (on[name] = listener),
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined },
  };
  const caches = { open: async () => store, keys: async () => ['aro-app-1', 'aro-app-0'], delete: async (key: string) => (dropped.push(key), true) };
  const fetch = async (request: Request) => {
    network.asked.push(request.url);
    if (!network.up) throw new TypeError('Failed to fetch');
    return new Response(`fresh ${new URL(request.url).pathname}`);
  };
  runInNewContext(readFileSync('public/app/sw.js', 'utf8'), { self, caches, fetch, URL, Promise, console });
  return {
    on,
    dropped,
    cache,
    network,
    async request(url, init) {
      let answered: Promise<Response> | undefined;
      on.fetch({ request: new Request(new URL(url, ORIGIN), init), respondWith: (answer: Promise<Response>) => void (answered = answer) });
      return answered;
    },
    async lifecycle(name) {
      let waited: Promise<unknown> = Promise.resolve();
      on[name]({ waitUntil: (promise: Promise<unknown>) => void (waited = promise) });
      await waited;
    },
  };
}

describe('the service worker', () => {
  it('answers fetches, which is what a phone looks for before it offers to install', () => {
    expect(typeof worker().on.fetch).toBe('function');
  });

  it('keeps the start_url from the moment it is installed', async () => {
    const sw = worker();
    await sw.lifecycle('install');
    expect([...sw.cache.keys()]).toEqual(['https://hub.example.ts.net/app/']);
  });

  it('asks the hub first, and keeps what it answered', async () => {
    const sw = worker();
    expect(await (await sw.request('/assets/main.js'))?.text()).toBe('fresh /assets/main.js');
    expect(sw.cache.has('https://hub.example.ts.net/assets/main.js')).toBe(true);
  });

  it('opens the app from what it kept when the hub cannot answer', async () => {
    const sw = worker();
    await sw.lifecycle('install');
    sw.network.up = false;
    expect(await (await sw.request('/app/?from=home'))?.text()).toBe('shell');
  });

  it('fails as the page would without it, for what it never had', async () => {
    const sw = worker();
    sw.network.up = false;
    await expect(sw.request('/assets/never.js')).rejects.toThrow('Failed to fetch');
  });

  it('drops the caches of older versions when it takes over', async () => {
    const sw = worker();
    await sw.lifecycle('activate');
    expect(sw.dropped).toEqual(['aro-app-0']);
  });
});

describe('what the service worker leaves alone', () => {
  it.each([
    ['what the hub hears', '/api/hear', { method: 'POST', body: 'audio' }],
    ['any answer from the hub', '/api/health', undefined],
    ['another host', 'https://elsewhere.example/x.js', undefined],
  ])('leaves %s to the browser, and keeps none of it', async (_, url, init) => {
    const sw = worker();
    expect(await sw.request(url, init)).toBeUndefined();
    expect(sw.network.asked).toEqual([]);
    expect(sw.cache.size).toBe(0);
  });
});
