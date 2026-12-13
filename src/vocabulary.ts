/* What a sentence may mean, read from the firmware's own headers: the hub builds it this way at
   start-up, where the page reads the same facts back from its generated markup. */
import type { Intent } from './contract.ts';
import type { Understood, Vocabulary } from './intent.ts';
import { COLOUR_NAMES, parseCommands, parseIntents } from './sources.ts';

/** `commands` is firmware/main/commands.h and `aro` is core/aro.h, as text. */
export function vocabularyFrom(commands: string, aro: string): Vocabulary {
  const intents = parseIntents(aro);
  const phrases = new Map<string, Understood>();
  const colours = new Map<string, number>();
  for (const { phrase, intent, arg } of parseCommands(commands).commands) {
    phrases.set(phrase, { intent: intents[intent] as Intent, arg });
    const colour = COLOUR_NAMES[phrase.split(' ')[0]];
    if (intent === 'LAMP_COLOR' && colour) colours.set(colour, arg);
  }
  return { phrases, colours };
}
