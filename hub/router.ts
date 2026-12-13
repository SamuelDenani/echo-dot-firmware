/*
 * What the rules did not understand goes to Claude Haiku, through homelab-ponte (RFC #8, router addendum).
 * Only the text leaves the hub, never the audio, and nothing is kept. The tools are this repository's:
 * they are built from the firmware's own vocabulary and limits, and what comes back is checked against
 * the same limits before the device acts on it. The bridge chooses; it never executes.
 */
import { Intent } from '../src/contract.ts';
import type { Understood, Vocabulary } from '../src/intent.ts';

/** The firmware's bounds on what an intent may carry, from core/aro.h. */
export interface Limits {
  timerMaxS: number;
  volumeMax: number;
}

export interface RouterOptions {
  /** The bridge API over the tailnet, e.g. https://ponte.<tailnet>.ts.net:8443. */
  url: string;
  limits: Limits;
  /** How long the hub waits for the bridge. Whisper already took seconds; the app gives up at 9 s in all. */
  timeoutMs?: number;
}

/** What the router came back with: something for the device to do, words to show, or neither. */
export interface Routed {
  understood: Understood | null;
  reply?: string;
  /** Why nothing came back, for the log. Never the text. */
  outcome: string;
}

interface Tool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

const ROUTER_TIMEOUT_MS = 4000;
const REPLY_MAX = 300;
const AGENT = 'aro';

const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

/** The five commands as tools, with the device's own bounds and colour names. */
export function toolsFor({ colours }: Vocabulary, { timerMaxS, volumeMax }: Limits): Tool[] {
  return [
    {
      name: 'set_timer',
      description: 'Start a countdown timer. Convert the duration the person said to seconds.',
      input_schema: object({ seconds: { type: 'integer', minimum: 1, maximum: timerMaxS } }, ['seconds']),
    },
    { name: 'cancel_timer', description: 'Cancel the running timer.', input_schema: object() },
    {
      name: 'set_volume',
      description: `Change the speaker volume: an absolute level from 0 to ${volumeMax}, or one step up or down.`,
      input_schema: object({ level: { type: 'integer', minimum: 0, maximum: volumeMax }, step: { type: 'string', enum: ['up', 'down'] } }),
    },
    {
      name: 'set_lamp',
      description: 'Turn the lamp on or off, or set its colour. Colour names are in Portuguese.',
      input_schema: object({ power: { type: 'string', enum: ['on', 'off'] }, color: { type: 'string', enum: [...colours.keys()] } }),
    },
    { name: 'stop', description: 'Stop whatever the device is doing: an alarm ringing, a sound playing.', input_schema: object() },
  ];
}

const integer = (value: unknown, min: number, max: number): number | null =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : null;

const as = (intent: Intent, arg = 0): Understood => ({ intent, arg });

/** The intent a tool call stands for, or null when its input is outside what the device takes. Never trust the model. */
export function fromTool(name: unknown, input: unknown, { colours }: Vocabulary, { timerMaxS, volumeMax }: Limits): Understood | null {
  const given = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  switch (name) {
    case 'set_timer': {
      const seconds = integer(given.seconds, 1, timerMaxS);
      return seconds === null ? null : as(Intent.TimerSet, seconds);
    }
    case 'cancel_timer':
      return as(Intent.TimerCancel);
    case 'set_volume':
      return volume(given, volumeMax);
    case 'set_lamp':
      return lamp(given, colours);
    case 'stop':
      return as(Intent.Stop);
    default:
      return null;
  }
}

const volumeStep = (step: unknown): Understood | null => (step === 'up' ? as(Intent.VolumeUp) : step === 'down' ? as(Intent.VolumeDown) : null);

/** A level, or a step up or down, never both. */
function volume({ level, step }: Record<string, unknown>, volumeMax: number): Understood | null {
  if (step !== undefined) return level === undefined ? volumeStep(step) : null;
  const set = integer(level, 0, volumeMax);
  return set === null ? null : as(Intent.VolumeSet, set);
}

function lamp({ power, color }: Record<string, unknown>, colours: Map<string, number>): Understood | null {
  if (color !== undefined) {
    const rgb = typeof color === 'string' ? colours.get(color) : undefined;
    return rgb === undefined || power === 'off' ? null : as(Intent.LampColor, rgb);
  }
  return power === 'on' ? as(Intent.LampOn) : power === 'off' ? as(Intent.LampOff) : null;
}

interface Answer {
  kind?: unknown;
  name?: unknown;
  input?: unknown;
  text?: unknown;
  reason?: unknown;
}

const nothing = (outcome: string): Routed => ({ understood: null, outcome });

/** What the bridge's answer means for the device. */
function read(got: Answer | null, vocabulary: Vocabulary, limits: Limits): Routed {
  if (got?.kind === 'tool') {
    const understood = fromTool(got.name, got.input, vocabulary, limits);
    return understood ? { understood, outcome: 'tool' } : nothing('invalid_tool');
  }
  const reply = typeof got?.text === 'string' ? got.text.trim() : '';
  if (got?.kind === 'reply' && reply && reply.length <= REPLY_MAX) return { understood: null, reply, outcome: 'reply' };
  if (got?.kind !== 'none') return nothing('invalid_answer');
  return nothing(typeof got.reason === 'string' && /^[a-z_]{1,40}$/.test(got.reason) ? got.reason : 'none');
}

/** Asks the bridge what a sentence means. It never throws: a bridge that is away is a sentence not understood. */
export async function route(text: string, vocabulary: Vocabulary, options: RouterOptions, signal: AbortSignal): Promise<Routed> {
  const body = JSON.stringify({ agent: AGENT, text, tools: toolsFor(vocabulary, options.limits) });
  const answer = await fetch(new URL('/v1/route', options.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs ?? ROUTER_TIMEOUT_MS)]),
  }).catch((error: unknown) => (error as Error).name);
  if (typeof answer === 'string') return nothing(answer === 'TimeoutError' ? 'timeout' : 'unreachable');
  if (!answer.ok) return nothing(`http_${answer.status}`);
  // shortcut: read whole, like Whisper's answer; the bridge is the homelab's own and bounds its replies to 300 characters
  return read((await answer.json().catch(() => null)) as Answer | null, vocabulary, options.limits);
}
