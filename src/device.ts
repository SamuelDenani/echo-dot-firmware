/* The one device on the page: the firmware, its sound, and every place it is drawn. */
import type { Chimes } from './audio';
import { type Button, type Firmware, Mode, Sound } from './firmware';
import { onScreen, type View } from './views';

export type Activity = 'boot' | 'idle' | 'listening' | 'thinking' | 'muted' | 'alarm' | 'timer';

export interface Snapshot {
  activity: Activity;
  muted: boolean;
  volume: number;
  lampOn: boolean;
  timerLeftS: number;
}

const CONVERSATION: Partial<Record<Mode, Activity>> = {
  [Mode.Boot]: 'boot',
  [Mode.Listening]: 'listening',
  [Mode.Thinking]: 'thinking',
};

/**
 * What the device is doing, in the order the page should show it: a conversation outranks the rest, and
 * an alarm outranks a closed microphone, because it is the one thing waiting for the visitor.
 */
function activity(firmware: Firmware): Activity {
  const conversation = CONVERSATION[firmware.mode];
  if (conversation) return conversation;
  if (firmware.mode === Mode.Alarm) return 'alarm';
  if (firmware.muted) return 'muted';
  return firmware.timerLeftMs > 0 ? 'timer' : 'idle';
}

export class Device {
  readonly firmware: Firmware;
  readonly chimes: Chimes;
  readonly #views: View[] = [];
  readonly #screen = onScreen();
  readonly #listeners: Array<(snapshot: Snapshot) => void> = [];
  #last = '';

  constructor(firmware: Firmware, chimes: Chimes) {
    this.firmware = firmware;
    this.chimes = chimes;
  }

  show(view: View): void {
    this.#views.push(view);
    this.#screen.watch(view.el);
  }

  /** Called with the new state whenever something a control or a label cares about changes. */
  onChange(listener: (snapshot: Snapshot) => void): void {
    this.#listeners.push(listener);
  }

  get snapshot(): Snapshot {
    const { firmware } = this;
    return {
      activity: activity(firmware),
      muted: firmware.muted,
      volume: firmware.volume,
      lampOn: firmware.lampOn,
      timerLeftS: Math.ceil(firmware.timerLeftMs / 1000),
    };
  }

  /** A full press: down and up again. */
  press(button: Button): void {
    this.firmware.button(button, true);
    this.firmware.button(button, false);
  }

  /** One frame: advance the firmware, play what it asks for, paint what can be seen. */
  step(dtMs: number): void {
    const { firmware } = this;
    firmware.tick(dtMs);
    for (let sound = firmware.nextSound(); sound !== Sound.None; sound = firmware.nextSound()) {
      this.chimes.play(sound, firmware.volume);
    }
    for (const view of this.#views) {
      if (this.#screen.has(view.el)) view.paint(firmware.leds);
    }
    const snapshot = this.snapshot;
    const key = JSON.stringify(snapshot);
    if (key === this.#last) return;
    this.#last = key;
    for (const listener of this.#listeners) listener(snapshot);
  }
}
