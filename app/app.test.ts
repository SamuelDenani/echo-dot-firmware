import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Intent, Mode } from '../src/contract';
import { activityNow, click, find, fire, mount, runFor, statusLine } from '../src/fixture';
import type { Page } from '../src/main';
import '../src/styles/app.css';
import { holdToTalk, type Heard, SKILLS, throughHub } from './ears';
import template from './index.html?raw';
import { start } from './main';

let page: Page;
let heard: Blob[];
let answer: (patience: AbortSignal) => Promise<Heard>;

const line = (): string => find('[data-line]').innerText;
const hold = (): HTMLButtonElement => find<HTMLButtonElement>('[data-ears]');
const listening = (): Promise<void> => vi.waitFor(() => expect(page.device.firmware.mode).toBe(Mode.Listening));

/** Holds the button until the device listens, then lets go. */
async function utter(): Promise<void> {
  fire('[data-ears]', 'pointerdown');
  await listening();
  fire('[data-ears]', 'pointerup');
}

/** Mounts the app with ears that answer whatever `answer` says, instead of calling a hub. */
async function open(longestMs?: number, patienceMs?: number): Promise<void> {
  mount(template);
  page = await start();
  runFor(page, 3200);
  heard = [];
  answer = async () => ({ transcript: 'timer de dez segundos', intent: Intent.TimerSet, arg: 10 });
  const fresh = hold().cloneNode(true); // drop the listeners start() wired to the real hub
  hold().replaceWith(fresh);
  holdToTalk(document, page.device, (audio, patience) => (heard.push(audio), answer(patience)), longestMs, patienceMs);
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
    await expect.poll(line).toBe('“timer de dez segundos”');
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

describe('holding while something else is going on', () => {
  beforeEach(() => open());

  it('takes one utterance at a time: nothing new starts while the hub is still answering', async () => {
    let reply: (heard: Heard) => void = () => undefined;
    answer = () => new Promise((resolve) => (reply = resolve));
    const opened = vi.spyOn(navigator.mediaDevices, 'getUserMedia');
    await utter();
    await vi.waitFor(() => expect(hold().innerText).toBe('Transcrevendo…'));
    fire('[data-ears]', 'pointerdown');
    fire('[data-ears]', 'pointerup');
    expect(opened).toHaveBeenCalledOnce();
    expect(page.device.firmware.mode).toBe(Mode.Thinking);
    reply({ transcript: 'volume sete', intent: Intent.VolumeSet, arg: 7 });
    await vi.waitFor(() => expect(hold().innerText).toBe('Segure para falar'));
    expect(page.device.firmware.volume).toBe(7);
  });

  it('does not start again by itself while a key is still held down', async () => {
    const opened = vi.spyOn(navigator.mediaDevices, 'getUserMedia');
    fire('[data-ears]', 'keydown', { key: ' ', repeat: true });
    expect(opened).not.toHaveBeenCalled();
  });
});

describe('when the hub has nothing to act on', () => {
  beforeEach(() => open());

  it('says what it heard and what it can do when the hub did not understand', async () => {
    answer = async () => ({ transcript: 'que horas são', intent: Intent.Unknown, arg: 0 });
    await utter();
    await expect.poll(line).toBe('Ouvi “que horas são”. Ainda não sei fazer isso. Posso pôr um timer, mexer no volume ou na luz.');
    expect(page.device.firmware.timerTotalMs).toBe(0);
  });

  it('shows the short answer the router gave, in place of what it can do', async () => {
    answer = async () => ({ transcript: 'que horas são', intent: Intent.Unknown, arg: 0, source: 'router', reply: 'São 14h10.' });
    await utter();
    await expect.poll(line).toBe('“que horas são” São 14h10.');
    expect(page.device.firmware.timerTotalMs).toBe(0);
  });

  it('says only what it can do when nothing was heard at all', async () => {
    answer = async () => ({ transcript: '', intent: Intent.Unknown, arg: 0 });
    await utter();
    await expect.poll(line).toBe(SKILLS);
  });

  it('says so when the hub did not answer, and the device stops waiting', async () => {
    answer = () => Promise.reject(new Error('offline'));
    await utter();
    await expect.poll(line).toBe('A central não respondeu.');
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });

  it('stops waiting for the hub before the device does', async () => {
    await open(undefined, 60);
    answer = (patience) => new Promise((_, reject) => patience.addEventListener('abort', () => reject(patience.reason as Error)));
    await utter();
    await expect.poll(line).toBe('A central não respondeu.');
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });
});

describe('when holding goes differently', () => {
  it('sends by itself when the hold outlasts the device’s patience', async () => {
    await open(150);
    fire('[data-ears]', 'pointerdown');
    await expect.poll(line).toBe('“timer de dez segundos”');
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

  it('records once when a tap is followed by a hold before the microphone opens', async () => {
    await open();
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const [first, second] = [await real({ audio: true }), await real({ audio: true })];
    const opening: ((stream: MediaStream) => void)[] = [];
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockImplementation(() => new Promise((resolve) => opening.push(resolve)));
    fire('[data-ears]', 'pointerdown');
    fire('[data-ears]', 'pointerup');
    fire('[data-ears]', 'pointerdown');
    opening[0]?.(first); // the tap's microphone arrives while the hold waits for its own
    await listening();
    opening[1]?.(second);
    await vi.waitFor(() => expect(second.getTracks().every((track) => track.readyState === 'ended')).toBe(true));
    fire('[data-ears]', 'pointerup');
    await expect.poll(line).toBe('“timer de dez segundos”');
    expect(heard).toHaveLength(1);
    expect(first.getTracks().every((track) => track.readyState === 'ended')).toBe(true); // no microphone is left open
  });

});

describe('when the microphone cannot be used', () => {
  it('says the microphone was refused even when the answer comes after the tap', async () => {
    await open();
    let refuse: (reason: unknown) => void = () => undefined;
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    fire('[data-ears]', 'pointerdown');
    fire('[data-ears]', 'pointerup'); // the permission prompt takes the finger off the button
    refuse(new DOMException('denied', 'NotAllowedError'));
    await expect.poll(line).toBe('Sem acesso ao microfone.');
  });

  it('closes a microphone it cannot record from, and says so', async () => {
    await open();
    const opened = vi.spyOn(navigator.mediaDevices, 'getUserMedia');
    vi.stubGlobal('MediaRecorder', function cannotRecord() {
      throw new DOMException('no recorder', 'NotSupportedError');
    });
    fire('[data-ears]', 'pointerdown');
    await expect.poll(line).toBe('Sem acesso ao microfone.');
    const stream = (await opened.mock.results[0]?.value) as MediaStream;
    expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBe(true);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });

  it('says so when the microphone is refused, and can be asked again', async () => {
    await open();
    const refuse = vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    fire('[data-ears]', 'pointerdown');
    await expect.poll(line).toBe('Sem acesso ao microfone.');
    refuse.mockRestore();
    await utter();
    await expect.poll(line).toBe('“timer de dez segundos”');
  });
});

describe('asking the hub', () => {
  it('posts the audio to the hub the app came from and returns what it heard', async () => {
    const fetched = vi.fn(async () => Response.json({ transcript: 'luz azul', intent: Intent.LampColor, arg: 0x2060ff }));
    vi.stubGlobal('fetch', fetched);
    const audio = new Blob(['a'], { type: 'audio/webm;codecs=opus' });
    const patience = AbortSignal.timeout(1000);
    expect(await throughHub(audio, patience)).toEqual({ transcript: 'luz azul', intent: Intent.LampColor, arg: 0x2060ff });
    const [url, init] = fetched.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toMatch(/\/api\/hear$/);
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'audio/webm;codecs=opus' }, body: audio });
    expect(init.signal).toBe(patience); // the request ends with the app's patience, not after it
  });

  it('treats a refusal from the hub as no answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 502 }));
    await expect(throughHub(new Blob(['a'], { type: 'audio/webm' }), AbortSignal.timeout(1000))).rejects.toThrow('a central respondeu 502');
  });
});
