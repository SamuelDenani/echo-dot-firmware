import { describe, expect, it } from 'vitest';
import { vocabulary } from './controls';
import { Intent } from './contract';
import { mount, sources } from './fixture';
import { vocabularyFrom } from './vocabulary';

describe('the vocabulary read from the firmware headers', () => {
  it('holds every phrase of the device and every colour by its Portuguese name', () => {
    const { phrases, colours } = vocabularyFrom(sources.commands, sources.aro);
    expect(phrases.size).toBe(47);
    expect(phrases.get('set a timer for one hour')).toEqual({ intent: Intent.TimerSet, arg: 3600 });
    expect(colours.size).toBe(10);
    expect(colours.get('quente')).toBe(0xffb86b);
  });

  it('is the vocabulary the page reads back from its own markup', () => {
    mount();
    const page = vocabulary(document);
    const hub = vocabularyFrom(sources.commands, sources.aro);
    expect([...hub.phrases]).toEqual([...page.phrases]);
    expect([...hub.colours]).toEqual([...page.colours]);
  });

  it('leaves out a colour nobody named in Portuguese', () => {
    const { phrases, colours } = vocabularyFrom('{"teal light", ARO_INTENT_LAMP_COLOR, 0x008080},', sources.aro);
    expect(phrases.size).toBe(1);
    expect(colours.size).toBe(0);
  });
});
