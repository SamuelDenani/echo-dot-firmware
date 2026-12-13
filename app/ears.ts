/* The app's ears: hold the button, speak Portuguese, and the hub at home says what it meant. */
import { Intent } from '../src/contract.ts';
import type { Device } from '../src/device';

export interface Heard {
  transcript: string;
  intent: Intent;
  arg: number;
}

export type Hear = (audio: Blob) => Promise<Heard>;

/* Shorter than the device's own listening window: it must still be listening when the hold ends. */
const LONGEST_MS = 7000;

/** Asks the hub this app was served by. */
export const throughHub: Hear = async (audio) => {
  const answer = await fetch(new URL('../api/hear', document.baseURI), { method: 'POST', headers: { 'content-type': audio.type }, body: audio });
  if (!answer.ok) throw new Error(`a central respondeu ${answer.status}`);
  return (await answer.json()) as Heard;
};

async function microphone(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null; // refused, or a page without a secure origin
  }
}

/* The microphone is open only while the button is held. */
const close = (stream: MediaStream): void => stream.getTracks().forEach((track) => track.stop());

/** Records until stopped, then hands over what it heard. */
function record(stream: MediaStream, done: (audio: Blob) => void): MediaRecorder {
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (event) => chunks.push(event.data);
  recorder.onstop = () => {
    close(stream);
    done(new Blob(chunks, { type: recorder.mimeType }));
  };
  recorder.start();
  return recorder;
}

/** Calls `press` when a finger or a key goes down on the button and `release` when it lets go. */
function whileHeld(button: HTMLButtonElement, press: () => void, release: () => void): void {
  button.addEventListener('pointerdown', press);
  for (const up of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) button.addEventListener(up, release);
  button.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') press();
  });
  button.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press is the gesture, not a menu
}

interface Talk {
  device: Device;
  hear: Hear;
  longestMs: number;
  /** Writes what was heard, or what went wrong. */
  say(text: string): void;
}

function wire(button: HTMLButtonElement, { device, hear, longestMs, say }: Talk): void {
  let held = false;
  let recorder: MediaRecorder | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const label = (text: string, pressed: boolean) => {
    button.textContent = text;
    button.setAttribute('aria-pressed', String(pressed));
  };

  const answer = async (audio: Blob) => {
    device.firmware.speechEnd();
    label('Transcrevendo…', false);
    try {
      const { transcript, intent, arg } = await hear(audio);
      device.firmware.intent(intent, arg);
      say(intent === Intent.Unknown ? `Não entendi “${transcript}”.` : `“${transcript}”`);
    } catch {
      device.firmware.intent(Intent.Unknown);
      say('A central não respondeu.');
    }
    label('Segure para falar', false);
  };

  const release = () => {
    held = false;
    clearTimeout(limit);
    recorder?.stop();
    recorder = undefined;
  };

  const press = async () => {
    if (held) return;
    held = true;
    const stream = await microphone();
    if (!stream) {
      held = false;
      return say('Sem acesso ao microfone.');
    }
    if (!held) return close(stream); // let go before the microphone opened
    recorder = record(stream, (audio) => void answer(audio));
    device.firmware.wake(); // only now: the ring turns to you when it is really listening
    label('Solte para enviar', true);
    limit = setTimeout(release, longestMs);
  };

  whileHeld(button, () => void press(), release);
}

/** Wires every `[data-ears]` button under `root`; what was heard is written to its `[data-line]`. */
export function holdToTalk(root: ParentNode, device: Device, hear: Hear = throughHub, longestMs = LONGEST_MS): void {
  const lines = [...root.querySelectorAll('[data-line]')];
  const say = (text: string) => {
    for (const line of lines) line.textContent = text;
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ears]')) wire(button, { device, hear, longestMs, say });
}
