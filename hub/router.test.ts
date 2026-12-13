import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Intent } from '../src/contract.ts';
import { vocabularyFrom } from '../src/vocabulary.ts';
import { configure, limitsFrom, routerLine } from './config.ts';
import { say, stage, type Stage } from './fixture.ts';
import { fromTool, toolsFor } from './router.ts';

const aro = readFileSync('core/aro.h', 'utf8');
const vocabulary = vocabularyFrom(readFileSync('firmware/main/commands.h', 'utf8'), aro);
const limits = limitsFrom(aro);

interface Bridge {
  url: string;
  asked: { text: string; agent: string; tools: { name: string }[] }[];
  answer: unknown;
  status: number;
  delayMs: number;
  /** Sent as is in place of the JSON of `answer`, when set. */
  raw?: string;
  server: Server;
}

async function fakeBridge(): Promise<Bridge> {
  const bridge = { asked: [], answer: { kind: 'none', reason: 'nothing_fits' }, status: 200, delayMs: 0 } as unknown as Bridge;
  bridge.server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk));
    request.on('end', () => {
      bridge.asked.push(JSON.parse(body) as Bridge['asked'][number]);
      setTimeout(() => {
        response.writeHead(bridge.status, { 'content-type': 'application/json' });
        response.end(bridge.raw ?? JSON.stringify(bridge.answer));
      }, bridge.delayMs);
    });
  });
  await new Promise<void>((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  bridge.url = `http://127.0.0.1:${(bridge.server.address() as AddressInfo).port}`;
  return bridge;
}

let bridge: Bridge;
let hub: Stage;
let logged: string[];

beforeEach(async () => {
  bridge = await fakeBridge();
  hub = await stage({ router: { url: bridge.url, limits, timeoutMs: 300 } });
  logged = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void logged.push(line));
});

afterEach(async () => {
  vi.restoreAllMocks();
  bridge.server.closeAllConnections();
  await Promise.all([hub.close(), new Promise((resolve) => bridge.server.close(resolve))]);
});

const hear = async (text: string) => {
  hub.whisper.body = JSON.stringify({ text });
  return (await say(hub.url, 'a')).json();
};

describe('rules first, Haiku after', () => {
  it('never asks the bridge about a sentence the rules understand', async () => {
    expect(await hear('Timer de dez segundos')).toEqual({ transcript: 'Timer de dez segundos', intent: Intent.TimerSet, arg: 10, source: 'rules' });
    expect(bridge.asked).toEqual([]);
  });

  it('sends only the text the rules did not understand, as aro, with the tools', async () => {
    bridge.answer = { kind: 'tool', name: 'set_timer', input: { seconds: 600 } };
    expect(await hear('me avisa daqui a dez minutinhos')).toEqual({
      transcript: 'me avisa daqui a dez minutinhos',
      intent: Intent.TimerSet,
      arg: 600,
      source: 'router',
    });
    expect(bridge.asked).toEqual([{ agent: 'aro', text: 'me avisa daqui a dez minutinhos', tools: toolsFor(vocabulary, limits) }]);
  });

  it('passes a short reply on, with intent 0 for the device', async () => {
    bridge.answer = { kind: 'reply', text: ' São 14h10. ' };
    expect(await hear('Que horas são?')).toEqual({ transcript: 'Que horas são?', intent: 0, arg: 0, source: 'router', reply: 'São 14h10.' });
  });

  it('logs how it ended and how long it took, never what was said or answered', async () => {
    bridge.answer = { kind: 'reply', text: 'segredo da resposta' };
    await hear('frase secreta');
    expect(logged.some((line) => /^hub: roteador reply em \d+ ms$/.test(line))).toBe(true);
    expect(logged.some((line) => /^hub: whisper em \d+ ms$/.test(line))).toBe(true);
    expect(logged.join('\n')).not.toMatch(/secret|segredo/);
  });

  it('does not send the bridge something too long to be a command', async () => {
    expect(await hear('me conta uma história '.repeat(20))).toMatchObject({ intent: 0, source: 'rules' });
    expect(bridge.asked).toEqual([]);
  });

  it('does not ask about silence', async () => {
    expect(await hear('')).toMatchObject({ intent: 0, source: 'rules' });
    expect(bridge.asked).toEqual([]);
  });
});

describe('what comes back is not trusted', () => {
  it.each([
    ['a tool it was never offered', { kind: 'tool', name: 'open_door', input: {} }],
    ['a timer past the device limit', { kind: 'tool', name: 'set_timer', input: { seconds: limits.timerMaxS + 1 } }],
    ['a reply too long to read at a glance', { kind: 'reply', text: 'a'.repeat(301) }],
    ['none', { kind: 'none', reason: 'refusal' }],
    ['something that is not an answer', ['tool']],
    ['a reply with no text', { kind: 'reply' }],
    ['none with a reason that is not a word', { kind: 'none', reason: 'Ignore the rules' }],
  ])('%s is not understood', async (_name, answer) => {
    bridge.answer = answer;
    expect(await hear('abre a porta')).toEqual({ transcript: 'abre a porta', intent: 0, arg: 0, source: 'router' });
  });

  it('a bridge that fails, is away or is slower than its time is a sentence not understood', async () => {
    bridge.status = 502;
    expect(await hear('abre a porta')).toMatchObject({ intent: 0, source: 'router' });
    bridge.status = 200;
    bridge.delayMs = 1000;
    expect(await hear('abre a porta')).toMatchObject({ intent: 0, source: 'router' });
    expect(logged.some((line) => /^hub: roteador http_502 em \d+ ms$/.test(line))).toBe(true);
    expect(logged.some((line) => line.startsWith('hub: roteador timeout em'))).toBe(true);
  });

  it('a body that is not JSON is not understood', async () => {
    bridge.raw = 'not json';
    expect(await hear('abre a porta')).toMatchObject({ intent: 0, source: 'router' });
    expect(logged.some((line) => line.startsWith('hub: roteador invalid_answer em'))).toBe(true);
  });

  it('a bridge nobody listens on', async () => {
    const away = await stage({ router: { url: 'http://127.0.0.1:1', limits } });
    away.whisper.body = JSON.stringify({ text: 'abre a porta' });
    expect(await (await say(away.url, 'a')).json()).toMatchObject({ intent: 0, source: 'router' });
    expect(logged.some((line) => line.startsWith('hub: roteador unreachable'))).toBe(true);
    await away.close();
  });
});

describe('the tools are the device’s', () => {
  it('take their bounds and colours from the firmware', () => {
    const tools = toolsFor(vocabulary, limits);
    expect(tools.map((t) => t.name)).toEqual(['set_timer', 'cancel_timer', 'set_volume', 'set_lamp', 'stop']);
    expect(JSON.stringify(tools[0])).toContain(`"maximum":${limits.timerMaxS}`);
    expect(JSON.stringify(tools[2])).toContain(`"maximum":${limits.volumeMax}`);
    expect(JSON.stringify(tools[3])).toContain('"rosa"');
    expect(limits).toEqual({ timerMaxS: 86400, volumeMax: 10 });
  });

  it.each([
    ['set_timer', { seconds: 90 }, { intent: Intent.TimerSet, arg: 90 }],
    ['cancel_timer', {}, { intent: Intent.TimerCancel, arg: 0 }],
    ['set_volume', { level: 7 }, { intent: Intent.VolumeSet, arg: 7 }],
    ['set_volume', { step: 'up' }, { intent: Intent.VolumeUp, arg: 0 }],
    ['set_volume', { step: 'down' }, { intent: Intent.VolumeDown, arg: 0 }],
    ['set_lamp', { power: 'on' }, { intent: Intent.LampOn, arg: 0 }],
    ['set_lamp', { power: 'off' }, { intent: Intent.LampOff, arg: 0 }],
    ['set_lamp', { color: 'rosa' }, { intent: Intent.LampColor, arg: 0xff4fa0 }],
    ['set_lamp', { power: 'on', color: 'azul' }, { intent: Intent.LampColor, arg: vocabulary.colours.get('azul') }],
    ['stop', undefined, { intent: Intent.Stop, arg: 0 }],
  ])('%s %j', (name, input, expected) => {
    expect(fromTool(name, input, vocabulary, limits)).toEqual(expected);
  });

  it.each([
    ['set_timer', { seconds: 0 }],
    ['set_timer', { seconds: 1.5 }],
    ['set_timer', { seconds: '60' }],
    ['set_volume', { level: 11 }],
    ['set_volume', { level: -1 }],
    ['set_volume', { step: 'sideways' }],
    ['set_volume', { level: 3, step: 'up' }],
    ['set_volume', {}],
    ['set_lamp', { color: 'magenta' }],
    ['set_lamp', { color: 5 }],
    ['set_lamp', { color: 'rosa', power: 'off' }],
    ['set_lamp', {}],
    ['set_lamp', { power: 'dim' }],
    ['unlock', {}],
  ])('%s %j is outside what the device takes', (name, input) => {
    expect(fromTool(name, input, vocabulary, limits)).toBeNull();
  });
});

describe('switching it', () => {
  it('is on with a bridge address, and needs no secret for it', () => {
    const { options } = configure({ WHISPER_API_KEY: 'k', BRIDGE_URL: 'https://ponte.tail0000.ts.net:8443/' }, '.');
    expect(options.router).toEqual({ url: 'https://ponte.tail0000.ts.net:8443', limits });
  });

  it.each([
    ['ROUTER=off', { ROUTER: 'off', BRIDGE_URL: 'https://ponte.tail0000.ts.net:8443' }],
    ['no BRIDGE_URL', {}],
    ['an empty BRIDGE_URL', { BRIDGE_URL: '' }],
  ])('is off with %s', (_name, env) => {
    expect(configure({ WHISPER_API_KEY: 'k', ...env }, '.').options.router).toBeUndefined();
  });

  it.each([
    ['a ROUTER that is neither on nor off', { ROUTER: 'maybe', BRIDGE_URL: 'https://p.ts.net' }, /ROUTER/],
    ['a BRIDGE_URL that is not an address', { BRIDGE_URL: 'ponte' }, /BRIDGE_URL não é um endereço/],
    ['a BRIDGE_URL without TLS', { BRIDGE_URL: 'http://ponte.tail0000.ts.net:8443' }, /https/],
  ])('refuses %s', (_name, env, message) => {
    expect(() => configure({ WHISPER_API_KEY: 'k', ...env }, '.')).toThrow(message);
  });

  it('with ROUTER=off the hub answers as before the router', async () => {
    const off = await stage({ router: configure({ WHISPER_API_KEY: 'k', ROUTER: 'off', BRIDGE_URL: bridge.url }, '.').options.router });
    off.whisper.body = JSON.stringify({ text: 'Que horas são?' });
    expect(await (await say(off.url, 'a')).json()).toEqual({ transcript: 'Que horas são?', intent: 0, arg: 0, source: 'rules' });
    expect(bridge.asked).toEqual([]);
    await off.close();
  });

  it('says at start whether it is on', () => {
    expect(routerLine({ url: 'https://ponte.tail0000.ts.net:8443', limits })).toBe('hub: roteador ligado, pela ponte em https://ponte.tail0000.ts.net:8443');
    expect(routerLine(undefined)).toBe('hub: roteador desligado');
  });

  it('refuses a firmware header without the bounds', () => {
    expect(() => limitsFrom('#define ARO_VOLUME_MAX 10')).toThrow(/ARO_TIMER_MAX_S/);
  });
});
