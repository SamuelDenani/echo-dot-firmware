/* Test support: the real page, generated from the real firmware sources, mounted in the test browser. */
import aro from '../core/aro.h?raw';
import sound from '../core/aro_sound.c?raw';
import board from '../firmware/main/board.h?raw';
import commands from '../firmware/main/commands.h?raw';
import template from '../index.html?raw';
import type { Sources } from './sources';
import { fill, staticParts } from './static';
import './styles/main.css';

export const sources: Sources = { aro, commands, board, sound, wasmBytes: 9776 };

/** Replaces the document's body with a page as the build would emit it: the site, unless another is given. */
export function mount(page = template): void {
  const html = fill(page, staticParts(sources));
  document.body.innerHTML = html.slice(html.indexOf('<body>') + '<body>'.length, html.indexOf('</body>'));
  document.documentElement.removeAttribute('data-aro');
  document.documentElement.removeAttribute('data-muted');
  window.scrollTo(0, 0);
}

/** The one element matching a selector; a missing one fails the test at the point of use. */
export function find<T extends Element = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`nothing matches ${selector}`);
  return el;
}

export function click(selector: string): void {
  find(selector).click();
}

/** Two display frames: long enough for observers and layout to settle. */
export function settle(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** Runs a page for a while at sixty frames a second. */
export function runFor(page: { step(dtMs: number): void }, ms: number): void {
  for (let t = 0; t < ms; t += 16) page.step(16);
}

/** Dispatches a pointer or keyboard event on the element matching a selector. */
export function fire(selector: string, type: string, init: object = {}): void {
  const Event = type.startsWith('key') ? KeyboardEvent : PointerEvent;
  find(selector).dispatchEvent(new Event(type, { bubbles: true, ...init }));
}

export const statusLine = (): string => find('.stage-status').innerText;
export const activityNow = (): string | undefined => document.documentElement.dataset.aro;
