/* Reading the firmware's own sources: what the device understands, where its wires go, what it plays.
   Text in, facts out, so the build (Node), the hub (Node) and the tests (browser) share one reader. */
export interface Sources {
  aro: string; // core/aro.h
  commands: string; // firmware/main/commands.h
  board: string; // firmware/main/board.h
  sound: string; // core/aro_sound.c
  wasmBytes: number;
}

export interface Command {
  phrase: string;
  intent: string;
  arg: number;
}

export interface Note {
  hz: number;
  atMs: number;
  lenMs: number;
}

const COMMAND = /\{"([a-z ]+)", ARO_INTENT_([A-Z_]+), (0x[0-9A-Fa-f]+|\d+)\}/g;
const NOTE = /\{(\d+), (\d+), (\d+), \d+, \d+\}/g;

export function parseCommands(header: string): { wakeWord: string; commands: Command[] } {
  const wakeWord = /#define ARO_WAKE_WORD "([a-z ]+)"/.exec(header)?.[1] ?? '';
  const commands = [...header.matchAll(COMMAND)].map(([, phrase, intent, arg]) => ({
    phrase,
    intent,
    arg: Number(arg),
  }));
  return { wakeWord, commands };
}

/** `ARO_PIN_RING_DATA 8` becomes `{ RING_DATA: 8 }`. */
export function parsePins(header: string): Record<string, number> {
  const pins: Record<string, number> = {};
  for (const [, name, pin] of header.matchAll(/#define ARO_PIN_([A-Z_]+) (\d+)/g)) pins[name] = Number(pin);
  return pins;
}

/** `ARO_INTENT_TIMER_SET = 2` becomes `{ TIMER_SET: 2 }`. */
export function parseIntents(header: string): Record<string, number> {
  const intents: Record<string, number> = {};
  for (const [, name, value] of header.matchAll(/ARO_INTENT_([A-Z_]+) = (\d+)/g)) intents[name] = Number(value);
  return intents;
}

/** The notes of each chime, indexed by sound number (0 is silence). */
export function parseScore(source: string): Note[][] {
  const table = /NOTES\[\] = \{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
  const notes = [...table.matchAll(NOTE)].map(([, hz, at, len]) => ({ hz: Number(hz), atMs: Number(at), lenMs: Number(len) }));
  const first = (/FIRST\[[^\]]*\] = \{([^}]+)\}/.exec(source)?.[1] ?? '').split(',').map(Number);
  return first.slice(0, -1).map((start, sound) => notes.slice(start, first[sound + 1]));
}

/** What each of the device's English colour words is called in Portuguese. */
export const COLOUR_NAMES: Record<string, string> = {
  warm: 'quente',
  white: 'branca',
  red: 'vermelha',
  orange: 'laranja',
  yellow: 'amarela',
  green: 'verde',
  cyan: 'ciano',
  blue: 'azul',
  purple: 'roxa',
  pink: 'rosa',
};
