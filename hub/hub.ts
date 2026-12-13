/*
 * The part of Aro that lives at home. The chip understands 47 English phrases; this gives it, and the
 * app, Portuguese ears: audio in, an intent out, transcribed by the homelab's own Whisper. It keeps
 * nothing: no audio, no transcript, no log of what was said.
 */
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { Intent } from '../src/contract.ts';
import { understand, type Understood, type Vocabulary } from '../src/intent.ts';
import { route as askRouter, type RouterOptions } from './router.ts';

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
  /** Where what the rules do not understand goes. Absent, the hub answers it with intent 0, as before the router. */
  router?: RouterOptions;
}

/** The same policy the public page is served under (deploy/Caddyfile); hub.test.ts holds the two together. */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

/** Utterances heard at the same time. Whisper on a desktop takes seconds for each: more would only queue, and each one holds its audio. */
export const HEARING_AT_ONCE = 4;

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
const UPLOAD_MS = 20_000; // an utterance that has not arrived by then is a caller that stalled
const WHISPER_TIMEOUT_MS = 30_000;
const SENTENCE = 400; // characters. Longer than this is not a command, and the rules were not written to read pages

interface Utterance {
  type: string;
  bytes: Buffer;
}

/** What one hub holds between requests. */
interface Hub {
  options: HubOptions;
  hearing: number;
}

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

/** How long the body says it is, refused before a byte of it is read when that is nothing, too much, or not said. */
function declared(request: IncomingMessage, maxBytes: number): number {
  const length = Number(request.headers['content-length']);
  if (Number.isNaN(length)) throw new Refusal(411, 'Diga o tamanho do áudio (Content-Length).');
  if (length > maxBytes) throw new Refusal(413, 'A fala passou do tamanho aceito.');
  if (length === 0) throw new Refusal(400, 'Não veio áudio nenhum.');
  return length;
}

/** The body, in one piece of memory of the size it declared: a caller cannot make it cost more than it weighs. */
async function utterance(request: IncomingMessage, maxBytes: number): Promise<Utterance> {
  const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!Object.hasOwn(AUDIO, type)) throw new Refusal(415, 'Mande áudio: webm, ogg, mp4 ou wav.');
  const bytes = Buffer.allocUnsafe(declared(request, maxBytes));
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) size += chunk.copy(bytes, size); // HTTP holds the body to its length
  return { type, bytes };
}

/*
 * The form Whisper expects, written out by hand.
 * shortcut: Node 24 never frees a Blob once fetch has streamed it, so with FormData every utterance
 * stayed in memory until the container ran out. Go back to FormData when a Node release fixes that.
 */
function form(fields: Record<string, string>, { type, bytes }: Utterance): { type: string; body: Uint8Array<ArrayBuffer> } {
  const boundary = `aro-${randomUUID()}`;
  const part = (name: string, rest: string): string => `--${boundary}\r\ncontent-disposition: form-data; name="${name}"${rest}`;
  const head = [
    ...Object.entries(fields).map(([name, value]) => part(name, `\r\n\r\n${value}\r\n`)),
    part('file', `; filename="fala.${AUDIO[type]}"\r\ncontent-type: ${type}\r\n\r\n`),
  ].join('');
  return { type: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]) };
}

async function transcribe(audio: Utterance, options: HubOptions, signal: AbortSignal): Promise<string> {
  const { type, body } = form({ model: options.whisperModel, language: 'pt', response_format: 'json' }, audio);
  const answer = await fetch(`${options.whisperUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${options.whisperKey}`, 'content-type': type },
    body,
    signal,
  }).catch(() => null);
  // shortcut: the answer is read whole whatever its size, fine while Whisper is the homelab's own; bound it before pointing this at a server you do not run
  const heard = answer?.ok ? ((await answer.json().catch(() => null)) as { text?: unknown } | null) : null;
  if (typeof heard?.text !== 'string') throw new Refusal(502, 'O servidor de transcrição não respondeu.');
  return heard.text.trim();
}

interface Meaning extends Understood {
  source: 'rules' | 'router';
  reply?: string;
}

const UNKNOWN: Understood = { intent: Intent.Unknown, arg: 0 };

/**
 * What a transcript asks of the device. The rules go first: they take no time, need no network, and
 * what they understand never leaves home. Only the rest goes to the router, when there is one.
 * An intent of 0 is the device's own "heard something, understood nothing".
 */
async function meaning(transcript: string, { vocabulary, router }: HubOptions, signal: AbortSignal): Promise<Meaning> {
  if (transcript.length > SENTENCE) return { ...UNKNOWN, source: 'rules' };
  const understood = understand(transcript, vocabulary);
  if (understood || !router || !transcript) return { ...(understood ?? UNKNOWN), source: 'rules' };
  const started = performance.now();
  const routed = await askRouter(transcript, vocabulary, router, signal);
  // Only how long it took and how it ended: never what was said or answered.
  console.log(`hub: roteador ${routed.outcome} em ${Math.round(performance.now() - started)} ms`);
  return { ...(routed.understood ?? UNKNOWN), source: 'router', ...(routed.reply ? { reply: routed.reply } : {}) };
}

/** Audio in, what it means out. */
async function hear(request: IncomingMessage, response: ServerResponse, hub: Hub): Promise<void> {
  if (request.method !== 'POST') throw new Refusal(405, 'Use POST.');
  if (hub.hearing >= HEARING_AT_ONCE) throw new Refusal(503, 'A central está ocupada. Tente de novo.');
  hub.hearing += 1;
  // Whisper stops working for a caller that hung up, and whatever it was still sending is dropped with the answer.
  const gone = new AbortController();
  response.on('close', () => gone.abort());
  try {
    const audio = await utterance(request, hub.options.maxBytes ?? UTTERANCE_BYTES);
    const started = performance.now();
    const transcript = await transcribe(audio, hub.options, AbortSignal.any([gone.signal, AbortSignal.timeout(WHISPER_TIMEOUT_MS)]));
    console.log(`hub: whisper em ${Math.round(performance.now() - started)} ms`);
    send(response, 200, { transcript, ...(await meaning(transcript, hub.options, gone.signal)) });
  } finally {
    hub.hearing -= 1;
  }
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

async function file(path: string, response: ServerResponse, { staticDir }: HubOptions): Promise<void> {
  const wanted = inside(staticDir, path);
  if (extname(wanted)) return serve(wanted, response);
  if (path.endsWith('/')) return serve(join(wanted, 'index.html'), response);
  // A folder: its relative links only work from inside it. Only one that is really here earns the
  // redirect; sending back whatever was asked would let a link on this address lead anywhere.
  if (!(await stat(join(wanted, 'index.html')).catch(() => null))) throw new Refusal(404, 'Não existe.');
  response.writeHead(301, { location: `${path}/` });
  response.end();
}

/* Two slashes or a backslash are how a path names another host to a browser. Nothing here is called that. */
const foreign = (path: string): boolean => !path.startsWith('/') || path.includes('//') || path.includes('\\');

async function route(request: IncomingMessage, response: ServerResponse, hub: Hub): Promise<void> {
  const path = String(request.url).split('?', 1)[0]; // an HTTP server always has the request's target
  if (foreign(path)) throw new Refusal(400, 'Endereço malformado.');
  if (path === '/api/health') return send(response, 200, { ok: true });
  if (path === '/api/hear') return hear(request, response, hub);
  if (path.startsWith('/api/')) throw new Refusal(404, 'Não existe.');
  return file(path === '/' ? '/app' : path, response, hub.options); // the hub's front door is the app
}

export function createHub(options: HubOptions): Server {
  const hub: Hub = { options, hearing: 0 };
  return createServer({ requestTimeout: UPLOAD_MS, connectionsCheckingInterval: UPLOAD_MS / 4 }, (request, response) => {
    route(request, response, hub).catch((error: unknown) => {
      if (error instanceof Refusal) return send(response, error.status, { error: error.message });
      if ((error as { code?: unknown }).code === 'ECONNRESET') return; // the caller hung up mid-sentence: nobody is left to answer
      console.error('hub: erro inesperado', error);
      send(response, 500, { error: 'Algo deu errado na central.' });
    });
  });
}
