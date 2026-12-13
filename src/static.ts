/*
 * Everything on the page that is a fact about the firmware is generated from the firmware's own
 * sources at build time: the phrases, the pins, the score, the size. Pure string in, string out,
 * so the build (Node) and the tests (browser) run the very same code.
 */
import { COLOUR_NAMES, type Command, type Note, parseCommands, parseIntents, parsePins, parseScore, type Sources } from './sources.ts';

const GROUPS: Array<[label: string, prefix: string]> = [
  ['Parar', 'STOP'],
  ['Timer', 'TIMER'],
  ['Volume', 'VOLUME'],
  ['Luz', 'LAMP'],
];

function phraseList(commands: Command[], intents: Record<string, number>): string {
  return GROUPS.map(([label, prefix]) => {
    const group = commands.filter((command) => command.intent.startsWith(prefix));
    const buttons = group
      .map(
        ({ phrase, intent, arg }) =>
          `<li><button type="button" class="phrase" lang="en" data-intent="${intents[intent]}" data-arg="${arg}">${phrase}</button></li>`,
      )
      .join('');
    return `<div class="phrase-group"><h4>${label} <span class="count">${group.length}</span></h4><ul>${buttons}</ul></div>`;
  }).join('');
}

function swatches(commands: Command[], intents: Record<string, number>): string {
  return commands
    .filter((command) => command.intent === 'LAMP_COLOR')
    .map(({ phrase, arg }) => {
      const name = COLOUR_NAMES[phrase.split(' ')[0]] ?? phrase; // a colour nobody translated keeps its own words
      const hex = `#${arg.toString(16).padStart(6, '0')}`;
      return `<button type="button" class="swatch" style="--swatch:${hex}" data-intent="${intents.LAMP_COLOR}" data-arg="${arg}" data-colour="${name}" aria-label="Luz ${name}"></button>`;
    })
    .join('');
}

const point = (radius: number, degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
};

/** The puck seen from above: LED 0 faces the reader (bottom), indices run clockwise. Each LED is an
 *  arc drawn twice: its dark window, and over it the light, whose stroke swells with brightness. */
export function ringSvg(): string {
  const leds = Array.from({ length: 12 }, (_, led) => {
    const from = 180 + led * 30 - 12.5;
    const arc = `M${point(84, from)} A84 84 0 0 1 ${point(84, from + 25)}`;
    return `<path d="${arc}"/><path data-led="${led}" d="${arc}"/>`;
  }).join('');
  return `<svg class="ring" viewBox="-100 -100 200 200" aria-hidden="true"><circle class="ring-body" r="100"/><g class="ring-leds">${leds}</g></svg>`;
}

/* The four keys on top of the puck, as real buttons laid over its drawing: mute at the back, action at
   the front, volume to the sides. `data-button` is the button's number in core/aro.h. */
const KEYS: Array<[name: string, button: number, label: string, glyph: string]> = [
  ['mute', 1, 'Botão de microfone', '<path d="M-3 -8h6v9h-6z M-6 0a6 6 0 0 0 12 0 M0 6v3"/><path d="M-8 -8 8 8"/>'],
  ['down', 3, 'Botão de volume, menos', '<path d="M-7 0h14"/>'],
  ['up', 2, 'Botão de volume, mais', '<path d="M-7 0h14 M0 -7v14"/>'],
  ['action', 0, 'Botão de ação', '<circle r="4"/>'],
];

export function keysHtml(): string {
  const keys = KEYS.map(
    ([name, button, label, glyph]) =>
      `<button type="button" class="key key-${name}" data-button="${button}" aria-label="${label}"><svg viewBox="-12 -12 24 24" aria-hidden="true">${glyph}</svg></button>`,
  );
  return `<div class="puck-buttons">${keys.join('')}</div>`;
}

const CHIME_NAMES = ['', 'ligar', 'acordar', 'encerrar', 'confirmar', 'não entendi', 'volume', 'microfone desligado', 'microfone ligado', 'alarme'];
const BAR = 30; // bar height, on a row 100 units tall

/** The nine chimes as a score sheet: one named row each, time running right, pitch running up. */
export function scoreRows(score: Note[][]): string {
  const notes = score.flat();
  const low = Math.log(Math.min(...notes.map((note) => note.hz)));
  const span = Math.log(Math.max(...notes.map((note) => note.hz))) - low;
  const longest = Math.max(...notes.map((note) => note.atMs + note.lenMs));
  const rows = score.slice(1).map((chime, index) => {
    const bars = chime
      .map((note) => {
        const y = (1 - (Math.log(note.hz) - low) / span) * (100 - BAR);
        return `<rect x="${note.atMs}" y="${y.toFixed(1)}" width="${note.lenMs}" height="${BAR}"/>`;
      })
      .join('');
    const length = Math.max(...chime.map((note) => note.atMs + note.lenMs));
    return `<li><button type="button" class="chime" data-sound="${index + 1}" data-ms="${length}"><span class="chime-name">${CHIME_NAMES[index + 1]}</span><svg viewBox="0 0 ${longest} 100" preserveAspectRatio="none" aria-hidden="true">${bars}</svg></button></li>`;
  });
  return `<ul class="score">${rows.join('')}</ul>`;
}

export function staticParts(sources: Sources): Record<string, string> {
  const { wakeWord, commands } = parseCommands(sources.commands);
  const intents = parseIntents(sources.aro);
  const parts: Record<string, string> = {
    ring: ringSvg(),
    keys: keysHtml(),
    score: scoreRows(parseScore(sources.sound)),
    phrases: phraseList(commands, intents),
    swatches: swatches(commands, intents),
    'phrase-count': String(commands.length),
    'wake-word': wakeWord,
    'wasm-kb': (sources.wasmBytes / 1024).toFixed(1).replace('.', ','),
  };
  for (const [name, pin] of Object.entries(parsePins(sources.board))) parts[`pin.${name}`] = String(pin);
  for (const [name, value] of Object.entries(intents)) parts[`intent.${name}`] = String(value);
  return parts;
}

/** Replaces every `<!--aro:name-->` in the page; an unknown name is a build error, not a blank. */
export function fill(html: string, parts: Record<string, string>): string {
  return html.replace(/<!--aro:([\w.-]+)-->/g, (_, name: string) => {
    const part = parts[name];
    if (part === undefined) throw new Error(`index.html asks for "${name}", which the firmware sources do not provide`);
    return part;
  });
}
