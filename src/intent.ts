/*
 * What a spoken sentence means. On the device this is ESP-SR's job and the sentences are English;
 * here the browser transcribes Portuguese and these rules turn the transcript into the same intents.
 */
import { Intent } from './contract.ts';

export interface Understood {
  intent: Intent;
  arg: number;
}

export interface Vocabulary {
  /** The device's own English phrases, exactly as in commands.h. */
  phrases: Map<string, Understood>;
  /** Colour names in Portuguese and the RGB the lamp takes. */
  colours: Map<string, number>;
}

type Rule = (text: string, vocabulary: Vocabulary) => Understood | null;

const UNITS = 'zero um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove'.split(' ');
const TENS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60 };
const ALIASES: Record<string, string> = { uma: 'um', duas: 'dois', catorze: 'quatorze' };
const SECONDS: Record<string, number> = { segundo: 1, minuto: 60, hora: 3600 };

const THING = '(timer|temporizador|alarme|cronometro)';
const LAMP = '(luz|lampada|abajur)';

/** Lowercase, no accents, no punctuation: "Luz Vermelha!" and "luz vermelha" are the same sentence. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "12", "doze" or "quarenta e cinco" as a number; null for anything that is not one. */
export function wordsToNumber(words: string): number | null {
  if (/^\d+$/.test(words)) return Number(words);
  const [first, , second = ''] = words.split(' ').map((word) => ALIASES[word] ?? word);
  const unit = UNITS.indexOf(first);
  if (unit >= 0) return unit;
  const tens = TENS[first];
  if (tens === undefined) return null;
  return tens + Math.max(0, UNITS.indexOf(second));
}

const exact: Rule = (text, { phrases }) => phrases.get(text) ?? null;

/* "para" is also a preposition ("coloca para mim um timer"): it cancels only when the timer comes right after it. */
const CANCELS = new RegExp(
  `\\b(?:(?:cancel|deslig|tir|remov)\\w*|pare|parem|parar)\\b.*\\b${THING}\\b|\\bpara (?:(?:o|a|os|as|esse|essa|este|esta|meu|minha) )?${THING}\\b`,
);

const timerCancel: Rule = (text) => (CANCELS.test(text) ? { intent: Intent.TimerCancel, arg: 0 } : null);

/* "ligar e dez" is ten: when two words joined by "e" are not one number, the last of them may be. */
const amountOf = (words: string): number | null => wordsToNumber(words) ?? wordsToNumber(String(words.split(' ').at(-1)));

/* Every "amount unit" in the sentence adds up: "uma hora e trinta minutos", "dois minutos e meio". */
const timerSet: Rule = (text) => {
  if (/\bmeia hora\b/.test(text)) return { intent: Intent.TimerSet, arg: 1800 };
  let seconds = 0;
  for (const [, words, unit, half] of text.matchAll(/(\d+|[a-z]+(?: e [a-z]+)?) (segundo|minuto|hora)s?\b( e mei[ao]\b)?/g)) {
    const amount = amountOf(words);
    if (amount !== null) seconds += (amount + (half ? 0.5 : 0)) * SECONDS[unit];
  }
  return seconds ? { intent: Intent.TimerSet, arg: Math.round(seconds) } : null;
};

const volumeSet: Rule = (text) => {
  const match = /\bvolume (?:para |em |no |de )?(\d+|[a-z]+)\b(?! pouc| pouq)/.exec(text); // "um pouco" is not level one
  const level = match && wordsToNumber(match[1]);
  return level === null ? null : { intent: Intent.VolumeSet, arg: level };
};

const volumeUp: Rule = (text) => (/\b(aument\w*|sobe|sobem|sub[ai]\w*|mais alto|mais volume)\b/.test(text) ? { intent: Intent.VolumeUp, arg: 0 } : null);

const volumeDown: Rule = (text) =>
  /\b(abaix\w*|diminu\w*|baix\w*|mais baixo|menos volume)\b/.test(text) ? { intent: Intent.VolumeDown, arg: 0 } : null;

const lampOff: Rule = (text) => (new RegExp(`\\b(apag|deslig)\\w*\\b.*\\b${LAMP}\\b`).test(text) ? { intent: Intent.LampOff, arg: 0 } : null);

/* A colour said by itself is a request to a lamp. In a longer sentence it needs the lamp, the word "cor" or a verb that changes things. */
const ABOUT_THE_LAMP = new RegExp(`\\b(?:${LAMP}|cor|cores|deix\\w*|mud\\w*|troc\\w*|coloc\\w*|poe|bot\\w*|fic\\w*|quer\\w*)\\b`);

const lampColour: Rule = (text, { colours }) => {
  const words = text.split(' ');
  if (words.length > 2 && !ABOUT_THE_LAMP.test(text)) return null; // "está quente hoje" is about the weather
  for (const word of words) {
    const rgb = colours.get(word) ?? colours.get(word.replace(/o$/, 'a')); // "vermelho" is "vermelha" to a lamp
    if (rgb !== undefined) return { intent: Intent.LampColor, arg: rgb };
  }
  return null;
};

const lampOn: Rule = (text) => (new RegExp(`\\b(acend|lig)\\w*\\b.*\\b${LAMP}\\b`).test(text) ? { intent: Intent.LampOn, arg: 0 } : null);

/* As a verb, "para" opens or closes the sentence; in the middle of one it is the preposition ("muda para lilás"). */
const stop: Rule = (text) =>
  /^(?:para|pare|parem)\b|\b(?:para|pare|parem)$|\b(?:parar|chega|cancela|cancelar|deixa)\b/.test(text) ? { intent: Intent.Stop, arg: 0 } : null;

/* Order matters: "para o timer" must cancel the timer before a bare "para" can stop everything. */
const RULES: Rule[] = [exact, timerCancel, timerSet, volumeSet, volumeUp, volumeDown, lampOff, lampColour, lampOn, stop];

/** The intent behind a transcript, or null when the sentence means nothing to the device. */
export function understand(transcript: string, vocabulary: Vocabulary): Understood | null {
  const text = normalise(transcript)
    .replace(/ ?\bpor favor\b/g, '') // politeness changes nothing about what was asked
    .trim();
  for (const rule of RULES) {
    const understood = rule(text, vocabulary);
    if (understood) return understood;
  }
  return null;
}
