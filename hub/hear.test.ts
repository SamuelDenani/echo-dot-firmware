import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Intent } from '../src/contract.ts';
import { answered, caller, say, stage, type Stage } from './fixture.ts';
import { HEARING_AT_ONCE } from './hub.ts';

let hub: Stage;

beforeEach(async () => {
  hub = await stage();
});

afterEach(() => hub.close());

describe('hearing Portuguese', () => {
  it('turns speech into the intent the device would act on', async () => {
    hub.whisper.body = JSON.stringify({ text: ' Timer de dez segundos. ' });
    const answer = await say(hub.url, 'the-audio');
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ transcript: 'Timer de dez segundos.', intent: Intent.TimerSet, arg: 10, source: 'rules' });
  });

  it('asks Whisper for Portuguese, with the key and the model it was given', async () => {
    await say(hub.url, 'the-audio');
    expect(hub.whisper.heard).toEqual([
      { authorization: 'Bearer the-key', fields: { model: 'the-model', language: 'pt', response_format: 'json' }, fileName: 'fala.webm', audio: 'the-audio' },
    ]);
  });

  it("still knows the device's own English phrases and its colours by their Portuguese names", async () => {
    hub.whisper.body = JSON.stringify({ text: 'Volume ten' });
    expect(await (await say(hub.url, 'a')).json()).toMatchObject({ intent: Intent.VolumeSet, arg: 10 });
    hub.whisper.body = JSON.stringify({ text: 'Luz vermelha!' });
    expect(await (await say(hub.url, 'a', 'audio/wav')).json()).toMatchObject({ intent: Intent.LampColor, arg: 0xff2010 });
    expect(hub.whisper.heard[1]?.fileName).toBe('fala.wav');
  });

  it('answers what it cannot understand with the intent the device has for that, never with a guess', async () => {
    hub.whisper.body = JSON.stringify({ text: 'Que horas são?' });
    expect(await (await say(hub.url, 'a')).json()).toEqual({ transcript: 'Que horas são?', intent: Intent.Unknown, arg: 0, source: 'rules' });
  });

  it('does not look for a command in something too long to be one', async () => {
    const speech = 'para o timer '.repeat(40);
    hub.whisper.body = JSON.stringify({ text: speech });
    expect(await (await say(hub.url, 'a')).json()).toEqual({ transcript: speech.trim(), intent: Intent.Unknown, arg: 0, source: 'rules' });
  });

  it('sends the audio as it came, bytes that are not text included', async () => {
    const audio = new Uint8Array([0, 255, 13, 10, 45, 45, 128]);
    await fetch(`${hub.url}/api/hear`, { method: 'POST', headers: { 'content-type': 'audio/ogg' }, body: audio });
    expect(hub.whisper.heard[0]).toMatchObject({ fileName: 'fala.ogg', audio: new TextDecoder().decode(audio) });
  });
});

describe('what it refuses', () => {
  it.each([
    ['something that is not audio', 'text/plain', 'hello', 415],
    ['an empty utterance', 'audio/webm', '', 400],
    ['a content type that only looks like one it knows', 'constructor', 'hello', 415],
  ])('%s', async (_, type, body, status) => {
    const answer = await say(hub.url, body, type);
    expect(answer.status).toBe(status);
    expect(await answer.json()).toHaveProperty('error');
    expect(hub.whisper.heard).toHaveLength(0);
  });

  it('an utterance with no content type at all', async () => {
    const answer = await fetch(`${hub.url}/api/hear`, { method: 'POST', body: new Blob(['x']) });
    expect(answer.status).toBe(415);
  });

  it('an utterance longer than it accepts', async () => {
    await hub.close();
    hub = await stage({ maxBytes: 8 });
    expect((await say(hub.url, '123456789')).status).toBe(413);
    expect((await say(hub.url, '12345678')).status).toBe(200);
  });

  it('an utterance longer than it accepts is refused before a byte of it is read', async () => {
    const asking = caller(`${hub.url}/api/hear`, { method: 'POST', headers: { 'content-type': 'audio/webm', 'content-length': 3 * 1024 * 1024 } });
    expect((await answered(asking)).status).toBe(413);
  });

  it('an utterance that does not say how long it is', async () => {
    const asking = caller(`${hub.url}/api/hear`, { method: 'POST', headers: { 'content-type': 'audio/webm' } });
    asking.write('abc'); // written before the end, with no length declared: it goes out in chunks
    expect((await answered(asking)).status).toBe(411);
    expect(hub.whisper.heard).toHaveLength(0);
  });

  it('anything but a POST', async () => {
    expect((await fetch(`${hub.url}/api/hear`)).status).toBe(405);
  });
});

describe('callers that do not behave', () => {
  const stall = (): ReturnType<typeof caller> => {
    const stalled = caller(`${hub.url}/api/hear`, { method: 'POST', headers: { 'content-type': 'audio/webm', 'content-length': 10 } });
    stalled.write('1'); // one byte of the ten it promised, and then nothing
    return stalled;
  };

  it('hears only so many at once, and gives the place back when a caller hangs up', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stalled = Array.from({ length: HEARING_AT_ONCE }, stall);
    await vi.waitFor(async () => expect((await say(hub.url, 'a')).status).toBe(503));
    for (const one of stalled) one.destroy();
    await vi.waitFor(async () => expect((await say(hub.url, 'a')).status).toBe(200));
    expect(quiet).not.toHaveBeenCalled(); // a caller that hung up is not a fault of the hub
    quiet.mockRestore();
  });

  it('stops Whisper working for a caller that is gone', async () => {
    hub.whisper.silent = true;
    const leaving = new AbortController();
    const asked = say(hub.url, 'a', 'audio/webm', leaving.signal).catch(() => 'gone');
    await vi.waitFor(() => expect(hub.whisper.heard).toHaveLength(1));
    leaving.abort();
    expect(await asked).toBe('gone');
    await vi.waitFor(() => expect(hub.whisper.abandoned).toBe(1));
  });
});

describe('when Whisper lets it down', () => {
  it.each([
    ['an error', 500, '{"error":"busy"}'],
    ['something that is not JSON', 200, 'not json'],
    ['JSON without a transcript', 200, '{"words":[]}'],
  ])('%s is a bad gateway, said in Portuguese', async (_, status, body) => {
    Object.assign(hub.whisper, { status, body });
    const answer = await say(hub.url, 'a');
    expect(answer.status).toBe(502);
    expect(await answer.json()).toEqual({ error: 'O servidor de transcrição não respondeu.' });
  });

  it('silence on the line is a bad gateway too', async () => {
    await hub.close();
    hub = await stage({ whisperUrl: 'http://127.0.0.1:1' });
    expect((await say(hub.url, 'a')).status).toBe(502);
  });

  it('a fault of its own is a 500 that says nothing about its insides', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await hub.close();
    const broken = new Map();
    broken.get = () => {
      throw new Error('boom');
    };
    hub = await stage({ vocabulary: { phrases: broken, colours: new Map() } });
    const answer = await say(hub.url, 'a');
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ error: 'Algo deu errado na central.' });
    expect(quiet).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });
});
