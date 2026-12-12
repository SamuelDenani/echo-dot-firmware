/* The four pucks of the strip: each its own firmware instance, held in one moment of a request. */
import { type Firmware, Intent, Sound } from './firmware';
import { onScreen, ringView, type View } from './views';

interface Script {
  everyMs: number;
  cue(firmware: Firmware): void;
}

const SCRIPTS: Record<string, Script> = {
  listen: { everyMs: 6000, cue: (firmware) => firmware.wake() },
  think: {
    everyMs: 3500, // just inside the thinking timeout, so the chase never ends in an error
    cue: (firmware) => {
      firmware.wake();
      firmware.speechEnd();
    },
  },
  confirm: { everyMs: 1800, cue: (firmware) => firmware.intent(Intent.LampOff) },
  timer: { everyMs: 16000, cue: (firmware) => firmware.intent(Intent.TimerSet, 12) },
};

interface Demo {
  firmware: Firmware;
  view: View;
  script: Script;
  sinceCue: number;
  age: number;
}

export class Demos {
  readonly #demos: Demo[] = [];
  readonly #screen = onScreen();

  /** `el` carries the script's name in data-demo; an unknown name is ignored. */
  add(el: HTMLElement, firmware: Firmware): void {
    const script = SCRIPTS[String(el.dataset.demo)];
    if (!script) return;
    firmware.tick(3000); // past the boot animation
    this.#demos.push({ firmware, view: ringView(el), script, sinceCue: script.everyMs, age: 0 });
    this.#screen.watch(el);
  }

  step(dtMs: number): void {
    for (const demo of this.#demos) {
      if (!this.#screen.has(demo.view.el)) continue;
      demo.sinceCue += dtMs;
      demo.age += dtMs;
      if (demo.sinceCue >= demo.script.everyMs) {
        demo.sinceCue = 0;
        demo.script.cue(demo.firmware);
      }
      demo.firmware.setBearing(0.07 * Math.sin(demo.age / 900)); // the voice wanders a little
      demo.firmware.tick(dtMs);
      while (demo.firmware.nextSound() !== Sound.None); // these four are seen, not heard
      demo.view.paint(demo.firmware.leds);
    }
  }
}
