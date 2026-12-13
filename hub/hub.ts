/*
 * The part of Aro that lives at home. The chip understands 47 English phrases; this gives it, and the
 * app, Portuguese ears: audio in, an intent out, transcribed by the homelab's own Whisper. It keeps
 * nothing: no audio, no transcript, no log of what was said.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { Intent } from '../src/contract.ts';
import { understand, type Vocabulary } from '../src/intent.ts';

export interface HubOptions {
  /** Base URL of an OpenAI-compatible transcription server (homelab-whisper). */
  whisperUrl: string;
  whisperKey: string;
  whisperModel: string;
  vocabulary: Vocabulary;
  /** The built site and app. */
  staticDir: string;
  /** Largest utterance accepted, in bytes. */
  maxBytes?: number;
}

/** The same policy the public page is served under (deploy/Caddyfile); hub.test.ts holds the two together. */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

/* What the recorder calls its container, as the file name Whisper's decoder expects to see. */
const AUDIO: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };

const UTTERANCE_BYTES = 2 * 1024 * 1024; // a quarter of a minute of 16-bit speech, with room to spare
const WHISPER_TIMEOUT_MS = 30_000;

class Refusal extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function utterance(request: IncomingMessage, maxBytes: number): Promise<Blob> {
  const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!(type in AUDIO)) throw new Refusal(415, 'Mande áudio: webm, ogg, mp4 ou wav.');
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new Refusal(413, 'A fala passou do tamanho aceito.');
    chunks.push(new Uint8Array(chunk)); // a copy the Blob can own
  }
  if (size === 0) throw new Refusal(400, 'Não veio áudio nenhum.');
  return new Blob(chunks, { type });
}

async function transcribe(audio: Blob, options: HubOptions): Promise<string> {
  const form = new FormData();
  form.append('file', audio, `fala.${AUDIO[audio.type]}`);
  form.append('model', options.whisperModel);
  form.append('language', 'pt');
  form.append('response_format', 'json');
  const answer = await fetch(`${options.whisperUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${options.whisperKey}` },
    body: form,
    signal: AbortSignal.timeout(WHISPER_TIMEOUT_MS),
  }).catch(() => null);
  const body = answer?.ok ? ((await answer.json().catch(() => null)) as { text?: unknown } | null) : null;
  if (typeof body?.text !== 'string') throw new Refusal(502, 'O servidor de transcrição não respondeu.');
  return body.text.trim();
}

/** Audio in, what it means out. An intent of 0 is the device's own "heard something, understood nothing". */
async function hear(request: IncomingMessage, response: ServerResponse, options: HubOptions): Promise<void> {
  if (request.method !== 'POST') throw new Refusal(405, 'Use POST.');
  const transcript = await transcribe(await utterance(request, options.maxBytes ?? UTTERANCE_BYTES), options);
  const understood = understand(transcript, options.vocabulary);
  send(response, 200, { transcript, intent: understood?.intent ?? Intent.Unknown, arg: understood?.arg ?? 0 });
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    throw new Refusal(400, 'Endereço malformado.');
  }
}

/** The file a request path names, or a refusal if it climbs out of the static directory. */
function inside(staticDir: string, path: string): string {
  const wanted = normalize(join(staticDir, decoded(path)));
  if (wanted !== staticDir && !wanted.startsWith(staticDir + sep)) throw new Refusal(404, 'Não existe.');
  return wanted;
}

async function serve(target: string, response: ServerResponse): Promise<void> {
  const body = await readFile(target).catch(() => null);
  if (!body) throw new Refusal(404, 'Não existe.');
  response.writeHead(200, {
    'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
    'content-security-policy': CONTENT_SECURITY_POLICY,
    'permissions-policy': 'microphone=(self), serial=(self), camera=(), geolocation=()',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-cache',
  });
  response.end(body);
}

async function file(path: string, response: ServerResponse, options: HubOptions): Promise<void> {
  const wanted = inside(options.staticDir, path);
  if (extname(wanted)) return serve(wanted, response);
  if (path.endsWith('/')) return serve(join(wanted, 'index.html'), response);
  response.writeHead(301, { location: `${path}/` }); // a directory: relative links only work from inside it
  response.end();
}

async function route(request: IncomingMessage, response: ServerResponse, options: HubOptions): Promise<void> {
  const { pathname } = new URL(String(request.url), 'http://hub'); // an HTTP server always has the request's URL
  if (pathname === '/api/health') return send(response, 200, { ok: true });
  if (pathname === '/api/hear') return hear(request, response, options);
  if (pathname.startsWith('/api/')) throw new Refusal(404, 'Não existe.');
  return file(pathname === '/' ? '/app' : pathname, response, options); // the hub's front door is the app
}

export function createHub(options: HubOptions): Server {
  return createServer((request, response) => {
    route(request, response, options).catch((error: unknown) => {
      if (error instanceof Refusal) return send(response, error.status, { error: error.message });
      console.error('hub: erro inesperado', error);
      send(response, 500, { error: 'Algo deu errado na central.' });
    });
  });
}
