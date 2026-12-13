import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Intent } from '../src/contract.ts';
import { say, stage, type Stage } from './fixture.ts';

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
    expect(await answer.json()).toEqual({ transcript: 'Timer de dez segundos.', intent: Intent.TimerSet, arg: 10 });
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
    expect(await (await say(hub.url, 'a')).json()).toEqual({ transcript: 'Que horas são?', intent: Intent.Unknown, arg: 0 });
  });
});

describe('what it refuses', () => {
  it.each([
    ['something that is not audio', 'text/plain', 'hello', 415],
    ['an empty utterance', 'audio/webm', '', 400],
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

  it('anything but a POST', async () => {
    expect((await fetch(`${hub.url}/api/hear`)).status).toBe(405);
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
