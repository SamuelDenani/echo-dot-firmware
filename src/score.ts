/* The score in the showcase: play a chime and its notes light up while it sounds. */
import type { Device } from './device';
import type { Sound } from './firmware';

const BETWEEN_MS = 260;

export class Score {
  readonly #device: Device;
  readonly #chimes: HTMLElement[];
  readonly #labels: Element[];
  readonly #atRest: string[];
  #next = 0;
  #queue: ReturnType<typeof setTimeout> | undefined;

  constructor(root: Document, device: Device) {
    this.#device = device;
    this.#chimes = [...root.querySelectorAll<HTMLElement>('.chime')];
    this.#labels = [...root.querySelectorAll('[data-chime-name]')];
    this.#atRest = this.#labels.map((label) => String(label.textContent));
    root.querySelector('[data-action="chime"]')?.addEventListener('click', () => this.play(1));
    this.#chimes.forEach((chime, index) =>
      chime.addEventListener('click', () => {
        this.#next = index;
        this.play(1);
      }),
    );
    root.querySelector('[data-action="chimes"]')?.addEventListener('click', () => {
      this.#next = 0;
      this.play(this.#chimes.length);
    });
  }

  /** Plays `count` chimes in order, starting where the last press stopped. */
  play(count: number): void {
    clearTimeout(this.#queue);
    const chime = this.#chimes[this.#next % this.#chimes.length];
    if (!chime || count <= 0) {
      this.#labels.forEach((label, index) => (label.textContent = String(this.#atRest[index]))); // nothing is playing any more
      return;
    }
    this.#next += 1;
    const sound = Number(chime.dataset.sound) as Sound;
    for (const other of this.#chimes) other.classList.toggle('is-playing', other === chime);
    for (const label of this.#labels) label.textContent = `Tocando: ${chime.innerText.trim()}`;
    this.#device.chimes.play(sound, this.#device.firmware.volume);
    this.#queue = setTimeout(() => {
      chime.classList.remove('is-playing');
      this.play(count - 1);
    }, Number(chime.dataset.ms) + BETWEEN_MS);
  }
}
