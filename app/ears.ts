/* The app's ears: hold the button, speak Portuguese, and the hub at home says what it meant. */
import { Intent } from '../src/contract.ts';
import type { Device } from '../src/device';

export interface Heard {
  transcript: string;
  intent: Intent;
  arg: number;
  /** Who understood it: the hub's own rules, or Haiku through the bridge. A hub before the router sends neither. */
  source?: 'rules' | 'router';
  /** A short answer from the router, for a sentence that asked something rather than a command. */
  reply?: string;
}

/** Says what an utterance meant. It gives up, with a rejection, when `patience` runs out. */
export type Hear = (audio: Blob, patience: AbortSignal) => Promise<Heard>;

/* Shorter than the device's own listening window (ARO_LISTEN_MS): it must still be listening when the hold ends. */
const LONGEST_MS = 7000;

/* Shorter than the device's own thinking window (ARO_THINK_MS): an answer it has stopped waiting for must never arrive. */
const PATIENCE_MS = 9000;

/** Asks the hub this app was served by. */
export const throughHub: Hear = async (audio, patience) => {
  const answer = await fetch(new URL('../api/hear', document.baseURI), {
    method: 'POST',
    headers: { 'content-type': audio.type },
    body: audio,
    signal: patience,
  });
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
    // a key held down repeats itself: only the press that started it counts
    if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) press();
  });
  button.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press is the gesture, not a menu
}

interface Talk {
  device: Device;
  hear: Hear;
  longestMs: number;
  patienceMs: number;
  /** Writes what was heard, or what went wrong. */
  say(text: string): void;
}

/** What Aro can be asked for, said when nothing matched so the next try has somewhere to go. */
export const SKILLS = 'Ainda não sei fazer isso. Posso pôr um timer, mexer no volume ou na luz.';

/** The line for an utterance nothing matched: what was heard, when anything was, then what Aro can do. */
export const notUnderstood = (transcript: string): string => (transcript ? `Ouvi “${transcript}”. ${SKILLS}` : SKILLS);

/** Has the device act on what the hub understood, and says what was heard or what went wrong. */
async function act(audio: Blob, { device, hear, patienceMs, say }: Talk): Promise<void> {
  device.firmware.speechEnd();
  try {
    const { transcript, intent, arg, reply } = await hear(audio, AbortSignal.timeout(patienceMs));
    device.firmware.intent(intent, arg);
    if (reply) say(`“${transcript}” ${reply}`);
    else say(intent === Intent.Unknown ? notUnderstood(transcript) : `“${transcript}”`);
  } catch {
    device.firmware.intent(Intent.Unknown);
    say('A central não respondeu.');
  }
}

function label(button: HTMLButtonElement, text: string, pressed: boolean): void {
  button.textContent = text;
  button.setAttribute('aria-pressed', String(pressed));
}

function wire(button: HTMLButtonElement, talk: Talk): void {
  /* One utterance at a time, from the press to the hub's answer: nothing new starts in between. */
  let stage: 'rest' | 'opening' | 'busy' = 'rest';
  let recorder: MediaRecorder | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const answer = async (audio: Blob) => {
    clearTimeout(limit);
    label(button, 'Transcrevendo…', false);
    await act(audio, talk);
    label(button, 'Segure para falar', false);
    stage = 'rest';
  };

  const release = () => {
    if (stage === 'opening') stage = 'rest'; // let go before the microphone opened: the press finds out when it does
    if (recorder?.state === 'recording') recorder.stop();
  };

  const refused = () => {
    if (stage === 'opening') stage = 'rest';
    talk.say('Sem acesso ao microfone.');
  };

  const press = async () => {
    if (stage !== 'rest') return;
    stage = 'opening';
    const stream = await microphone();
    if (!stream) return refused();
    if (stage !== 'opening') return close(stream); // let go meanwhile, or an earlier press got its microphone first
    try {
      recorder = record(stream, (audio) => void answer(audio));
    } catch {
      close(stream); // a browser that opens the microphone and then cannot record from it
      return refused();
    }
    stage = 'busy';
    talk.device.firmware.wake(); // only now: the ring turns to you when it is really listening
    label(button, 'Solte para enviar', true);
    limit = setTimeout(release, talk.longestMs);
  };

  whileHeld(button, () => void press(), release);
}

/** Wires every `[data-ears]` button under `root`; what was heard is written to its `[data-line]`. */
export function holdToTalk(root: ParentNode, device: Device, hear: Hear = throughHub, longestMs = LONGEST_MS, patienceMs = PATIENCE_MS): void {
  const lines = [...root.querySelectorAll('[data-line]')];
  const say = (text: string) => {
    for (const line of lines) line.textContent = text;
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ears]')) wire(button, { device, hear, longestMs, patienceMs, say });
}
