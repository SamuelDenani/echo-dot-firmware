/* Test support: a hub in front of a fake Whisper and a scratch directory of static files. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type ClientRequest, createServer, request, type RequestOptions, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vocabularyFrom } from '../src/vocabulary.ts';
import { createHub, type HubOptions } from './hub.ts';

export interface Heard {
  authorization: string | undefined;
  fields: Record<string, string>;
  fileName: string;
  audio: string;
}

export interface Stage {
  url: string;
  /** What the fake Whisper answers next: a status and a body. Made `silent`, it answers nothing and counts the callers that gave up. */
  whisper: { status: number; body: string; heard: Heard[]; silent: boolean; abandoned: number };
  /** A file that sits beside the static directory and must never be served. */
  secret: string;
  close(): Promise<void>;
}

const listening = (server: Server): Promise<string> =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));

const closed = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));

function fakeWhisper(whisper: Stage['whisper']): Server {
  return createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', async () => {
      const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': String(request.headers['content-type']) } }).formData();
      const file = form.get('file') as File;
      const fields = Object.fromEntries([...form].filter(([, value]) => typeof value === 'string')) as Record<string, string>;
      whisper.heard.push({ authorization: request.headers.authorization, fields, fileName: file.name, audio: await file.text() });
      if (whisper.silent) return void response.on('close', () => (whisper.abandoned += 1));
      response.writeHead(whisper.status, { 'content-type': 'application/json' });
      response.end(whisper.body);
    });
  });
}

function scratchSite(): { dir: string; secret: string } {
  const base = mkdtempSync(join(tmpdir(), 'aro-hub-'));
  const dir = join(base, 'dist');
  mkdirSync(join(dir, 'app'), { recursive: true });
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<h1>site</h1>');
  writeFileSync(join(dir, 'app', 'index.html'), '<h1>app</h1>');
  writeFileSync(join(dir, 'assets', 'aro.wasm'), 'wasm');
  writeFileSync(join(dir, 'assets', 'odd.xyz'), 'odd');
  writeFileSync(join(base, 'secret.txt'), 'do not serve');
  return { dir, secret: join(base, 'secret.txt') };
}

/** Starts both servers. `overrides` replaces any hub option, for the tests that need a broken one. */
export async function stage(overrides: Partial<HubOptions> = {}): Promise<Stage> {
  const whisper: Stage['whisper'] = { status: 200, body: '{"text":""}', heard: [], silent: false, abandoned: 0 };
  const fake = fakeWhisper(whisper);
  const site = scratchSite();
  const hub = createHub({
    whisperUrl: await listening(fake),
    whisperKey: 'the-key',
    whisperModel: 'the-model',
    vocabulary: vocabularyFrom(readFileSync('firmware/main/commands.h', 'utf8'), readFileSync('core/aro.h', 'utf8')),
    staticDir: site.dir,
    ...overrides,
  });
  return {
    url: await listening(hub),
    whisper,
    secret: site.secret,
    async close() {
      await Promise.all([closed(hub), closed(fake)]);
      rmSync(join(site.dir, '..'), { recursive: true });
    },
  };
}

/** Sends an utterance the way the app does. */
export function say(url: string, audio: string, type = 'audio/webm;codecs=opus', signal?: AbortSignal): Promise<Response> {
  return fetch(`${url}/api/hear`, { method: 'POST', headers: { 'content-type': type }, body: audio, signal });
}

/** A caller fetch cannot be: its path goes out exactly as written, and its body only as far as the test sends it. */
export function caller(url: string, options: RequestOptions): ClientRequest {
  return request(url, { agent: false, ...options }).on('error', () => undefined); // hanging up on the hub is part of the script
}

/** Finishes asking, and gives the status and the redirect of what the hub answered. */
export function answered(asking: ClientRequest): Promise<{ status: number | undefined; location: string | undefined }> {
  return new Promise((resolve) => asking.on('response', (answer) => resolve({ status: answer.statusCode, location: answer.headers.location })).end());
}
