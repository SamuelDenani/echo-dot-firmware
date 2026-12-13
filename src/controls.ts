/* Everything on the page that drives the device, and everything the device drives back. */
import type { Device, Snapshot } from './device';
import { Button, Intent, Mode } from './firmware';
import { type Understood, understand, type Vocabulary } from './intent';
import { mosaicBearing, ringBearing } from './views';
import { recognitionCtor, Voice } from './voice';

const STATUS: Record<Snapshot['activity'], string> = {
  boot: 'Ligando…',
  idle: 'Em repouso',
  listening: 'Ouvindo…',
  thinking: 'Pensando…',
  muted: 'Microfone desligado',
  alarm: 'Tempo esgotado: aperte qualquer botão',
  timer: 'Timer',
};

function status({ activity, lampOn }: Snapshot): string {
  return activity === 'idle' && lampOn ? 'Abajur aceso' : STATUS[activity];
}

/** Minutes and seconds left, shown beside the status but kept out of it: a screen reader should not count along. */
function countdown({ activity, timerLeftS }: Snapshot): string {
  return activity === 'timer' ? `${Math.floor(timerLeftS / 60)}:${String(timerLeftS % 60).padStart(2, '0')}` : '';
}

/* Only what changed is written: a status rewritten with the same words is read out again by a screen reader. */
function setText(root: Document, selector: string, text: string): void {
  for (const el of root.querySelectorAll(selector)) if (el.textContent !== text) el.textContent = text;
}

function setAttribute(root: Document, selector: string, name: string, value: boolean): void {
  for (const el of root.querySelectorAll(selector)) el.setAttribute(name, String(value));
}

/** What the page shows of the device's state: the stage colour, the labels, the controls' positions. */
export function reflect(root: Document, snapshot: Snapshot): void {
  const { activity, muted, volume } = snapshot;
  root.documentElement.dataset.aro = activity;
  root.documentElement.toggleAttribute('data-muted', muted);
  setText(root, '[data-status]', status(snapshot));
  setText(root, '[data-countdown]', countdown(snapshot));
  setText(root, '[data-volume-out]', String(volume));
  setText(root, '[data-mic-label]', muted ? 'Microfone desligado' : 'Microfone ligado');
  setAttribute(root, '[data-action="mute"]', 'aria-checked', !muted);
  setAttribute(root, '[data-action="talk"]', 'aria-pressed', activity === 'listening' || activity === 'thinking');
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-volume]')) el.value = String(volume);
  for (const el of root.querySelectorAll<HTMLFieldSetElement>('[data-voice]')) el.disabled = muted; // a closed mic hears no requests
}

/** The sentences and colours on the page, as the vocabulary the voice path understands. */
export function vocabulary(root: Document): Vocabulary {
  const phrases = new Map<string, Understood>();
  const colours = new Map<string, number>();
  for (const el of root.querySelectorAll<HTMLElement>('.phrase')) {
    phrases.set(el.innerText, { intent: Number(el.dataset.intent) as Intent, arg: Number(el.dataset.arg) });
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-colour]')) colours.set(String(el.dataset.colour), Number(el.dataset.arg));
  return { phrases, colours };
}

function holdKeys(root: Document, device: Device): void {
  for (const key of root.querySelectorAll<HTMLElement>('[data-button]')) {
    const button = Number(key.dataset.button) as Button;
    let held = false; // a finger or a key is doing the pressing, so the click that follows it is already counted
    const set = (down: boolean) => () => {
      held ||= down;
      device.firmware.button(button, down);
    };
    key.addEventListener('pointerdown', set(true));
    for (const up of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) key.addEventListener(up, set(false));
    key.addEventListener('keydown', (event) => {
      if (event.key === ' ' || event.key === 'Enter') set(true)();
    });
    key.addEventListener('keyup', set(false));
    // a click that comes with neither is a screen reader or a voice command asking: one full press
    key.addEventListener('click', () => {
      if (!held) device.press(button);
      held = false;
    });
  }
}

function followPointer(root: Document, device: Device): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-bearing]')) {
    const bearing = el.dataset.view === 'mosaic' ? mosaicBearing : ringBearing;
    const turn = (event: PointerEvent) => device.firmware.setBearing(bearing(el.getBoundingClientRect(), event.clientX, event.clientY));
    el.addEventListener('pointermove', turn);
    el.addEventListener('pointerdown', turn);
  }
  /* reaching over the mosaic is this page's wake word: the ring turns to the pointer and listens */
  for (const el of root.querySelectorAll('[data-view="mosaic"]')) el.addEventListener('pointerenter', () => device.firmware.wake());
}

function talk(device: Device, voice: Voice | undefined): void {
  device.press(Button.Action); // wakes it, ends the exchange if it was already listening, or silences an alarm
  if (device.firmware.mode === Mode.Listening) voice?.listen(); // only a device that is listening has a recogniser
  else voice?.cancel();
}

function voiceFor(root: Document, device: Device): Voice | undefined {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    for (const hint of root.querySelectorAll<HTMLElement>('[data-no-voice]')) hint.hidden = false;
    return undefined;
  }
  const words = vocabulary(root);
  const { firmware } = device;
  return new Voice(Ctor, {
    quiet: () => firmware.speechEnd(),
    said: (transcript) => {
      const understood = understand(transcript, words);
      firmware.intent(understood?.intent ?? Intent.Unknown, understood?.arg ?? 0);
    },
    nothing: () => {
      if (firmware.mode === Mode.Listening || firmware.mode === Mode.Thinking) device.press(Button.Action);
    },
  });
}

/** Wires every control in the page to the device. */
export function control(root: Document, device: Device): void {
  const voice = voiceFor(root, device);
  const actions: Record<string, () => void> = {
    wake: () => device.press(Button.Action),
    mute: () => device.press(Button.Mute),
    reset: () => device.firmware.reset(),
    talk: () => talk(device, voice),
  };
  root.addEventListener('click', (event) => {
    const el = (event.target as Element).closest<HTMLElement>('[data-intent], [data-action]');
    if (!el) return;
    const { intent, arg, action } = el.dataset;
    if (intent) device.firmware.intent(Number(intent) as Intent, Number(arg));
    if (action) actions[action]?.();
  });
  for (const slider of root.querySelectorAll<HTMLInputElement>('[data-volume]')) {
    slider.addEventListener('input', () => device.firmware.intent(Intent.VolumeSet, Number(slider.value)));
  }
  // every gesture, not only the first: a browser may refuse the first one (a modifier key is not consent to sound)
  root.addEventListener('pointerdown', () => device.chimes.unlock());
  root.addEventListener('keydown', () => device.chimes.unlock());
  holdKeys(root, device);
  followPointer(root, device);
  device.onChange((snapshot) => {
    reflect(root, snapshot);
    // the recogniser lives as long as the conversation: muting, a timeout or another key ends both
    if (snapshot.activity !== 'listening' && snapshot.activity !== 'thinking') voice?.cancel();
  });
}
