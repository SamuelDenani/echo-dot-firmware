import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Intent, Mode } from '../src/contract';
import { activityNow, click, find, fire, mount, runFor, statusLine } from '../src/fixture';
import type { Page } from '../src/main';
import '../src/styles/app.css';
import { holdToTalk, type Heard, throughHub } from './ears';
import template from './index.html?raw';
import { start } from './main';

let page: Page;
let heard: Blob[];
let answer: () => Promise<Heard>;

const line = (): string => find('[data-line]').innerText;
const hold = (): HTMLButtonElement => find<HTMLButtonElement>('[data-ears]');
const listening = (): Promise<void> => vi.waitFor(() => expect(page.device.firmware.mode).toBe(Mode.Listening));

/** Mounts the app with ears that answer whatever `answer` says, instead of calling a hub. */
async function open(longestMs?: number): Promise<void> {
  mount(template);
  page = await start();
  runFor(page, 3200);
  heard = [];
  answer = async () => ({ transcript: 'timer de dez segundos', intent: Intent.TimerSet, arg: 10 });
  const fresh = hold().cloneNode(true); // drop the listeners start() wired to the real hub
  hold().replaceWith(fresh);
  holdToTalk(document, page.device, (audio) => (heard.push(audio), answer()), longestMs);
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the app', () => {
  beforeEach(() => open());

  it('is the same device as the page: it boots, rests, and its keys work', () => {
    expect(statusLine()).toBe('Em repouso');
    fire('.key-up', 'pointerdown');
    fire('.key-up', 'pointerup');
    runFor(page, 50);
    expect(page.device.firmware.volume).toBe(6);
    click('.segmented button');
    runFor(page, 50);
    expect(activityNow()).toBe('timer');
  });

  it('closes its ears with the microphone', () => {
    click('.switch');
    runFor(page, 50);
    expect(hold().matches(':disabled')).toBe(true);
  });
});

describe('holding to talk', () => {
  beforeEach(() => open());

  it('records while held, and acts on what the hub understood', async () => {
    fire('[data-ears]', 'pointerdown');
    fire('[data-ears]', 'pointerdown'); // a second finger changes nothing
    await listening();
    expect(hold().innerText).toBe('Solte para enviar');
    expect(hold().getAttribute('aria-pressed')).toBe('true');
    fire('[data-ears]', 'pointerup');
    await vi.waitFor(() => expect(line()).toBe('“timer de dez segundos”'));
    expect(page.device.firmware.timerTotalMs).toBe(10000);
    expect(hold().innerText).toBe('Segure para falar');
    expect(hold().getAttribute('aria-pressed')).toBe('false');
    expect(heard).toHaveLength(1);
    expect(heard[0]?.type).toMatch(/^audio\//);
    expect(heard[0]?.size).toBeGreaterThan(0);
  });

  it('works from the keyboard, and a long press opens no menu', async () => {
    fire('[data-ears]', 'keydown', { key: 'x' });
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    fire('[data-ears]', 'keydown', { key: ' ' });
    await listening();
    fire('[data-ears]', 'keyup', { key: ' ' });
    await vi.waitFor(() => expect(page.device.firmware.timerTotalMs).toBe(10000));
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    hold().dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

});

describe('when the hub has nothing to act on', () => {
  beforeEach(() => open());

  it('says so when the hub did not understand', async () => {
    answer = async () => ({ transcript: 'que horas são', intent: Intent.Unknown, arg: 0 });
    fire('[data-ears]', 'pointerdown');
    await listening();
    fire('[data-ears]', 'pointerup');
    await vi.waitFor(() => expect(line()).toBe('Não entendi “que horas são”.'));
    expect(page.device.firmware.timerTotalMs).toBe(0);
  });

  it('says so when the hub did not answer, and the device stops waiting', async () => {
    answer = () => Promise.reject(new Error('offline'));
    fire('[data-ears]', 'pointerdown');
    await listening();
    fire('[data-ears]', 'pointerup');
    await vi.waitFor(() => expect(line()).toBe('A central não respondeu.'));
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });
});

describe('when holding goes differently', () => {
  it('sends by itself when the hold outlasts the device’s patience', async () => {
    await open(150);
    fire('[data-ears]', 'pointerdown');
    await vi.waitFor(() => expect(line()).toBe('“timer de dez segundos”'));
  });

  it('never opens the microphone for a tap released before it was ready', async () => {
    await open();
    let ready: (stream: MediaStream) => void = () => undefined;
    const stop = vi.fn();
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockReturnValue(new Promise((resolve) => (ready = resolve)));
    fire('[data-ears]', 'pointerdown');
    fire('[data-ears]', 'pointerup');
    ready({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    expect(heard).toHaveLength(0);
  });

  it('says so when the microphone is refused, and can be asked again', async () => {
    await open();
    const refuse = vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    fire('[data-ears]', 'pointerdown');
    await vi.waitFor(() => expect(line()).toBe('Sem acesso ao microfone.'));
    refuse.mockRestore();
    fire('[data-ears]', 'pointerdown');
    await listening();
    fire('[data-ears]', 'pointerup');
    await vi.waitFor(() => expect(line()).toBe('“timer de dez segundos”'));
  });
});

describe('asking the hub', () => {
  it('posts the audio to the hub the app came from and returns what it heard', async () => {
    const fetched = vi.fn(async () => Response.json({ transcript: 'luz azul', intent: Intent.LampColor, arg: 0x2060ff }));
    vi.stubGlobal('fetch', fetched);
    const audio = new Blob(['a'], { type: 'audio/webm;codecs=opus' });
    expect(await throughHub(audio)).toEqual({ transcript: 'luz azul', intent: Intent.LampColor, arg: 0x2060ff });
    const [url, init] = fetched.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toMatch(/\/api\/hear$/);
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'audio/webm;codecs=opus' }, body: audio });
  });

  it('treats a refusal from the hub as no answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 502 }));
    await expect(throughHub(new Blob(['a'], { type: 'audio/webm' }))).rejects.toThrow('a central respondeu 502');
  });
});
