import { beforeEach, describe, expect, it } from 'vitest';
import { type Recognition, recognitionCtor, Voice } from './voice';

class FakeRecognition implements Recognition {
  static last: FakeRecognition | undefined;
  lang = '';
  started = false;
  aborted = false;
  onspeechend: Recognition['onspeechend'] = null;
  onresult: Recognition['onresult'] = null;
  onend: Recognition['onend'] = null;

  constructor() {
    FakeRecognition.last = this;
  }

  start(): void {
    this.started = true;
  }

  abort(): void {
    this.aborted = true;
  }
}

let heard: string[];
let voice: Voice;

function active(): FakeRecognition {
  if (!FakeRecognition.last) throw new Error('nothing is listening');
  return FakeRecognition.last;
}

beforeEach(() => {
  heard = [];
  FakeRecognition.last = undefined;
  voice = new Voice(FakeRecognition, {
    quiet: () => heard.push('quiet'),
    said: (transcript) => heard.push(`said ${transcript}`),
    nothing: () => heard.push('nothing'),
  });
});

describe('listening for one sentence', () => {
  it('asks the browser for Portuguese and reports what was said', () => {
    voice.listen();
    expect(active().lang).toBe('pt-BR');
    expect(active().started).toBe(true);
    active().onspeechend?.();
    active().onresult?.({ results: [[{ transcript: 'luz azul' }]] });
    active().onend?.();
    expect(heard).toEqual(['quiet', 'said luz azul']);
  });

  it('reports silence when the recogniser ends with nothing', () => {
    voice.listen();
    active().onend?.();
    expect(heard).toEqual(['nothing']);
  });

  it('survives a result with no transcript in it', () => {
    voice.listen();
    active().onresult?.({ results: [] });
    expect(heard).toEqual(['said ']);
  });

});

describe('changing its mind', () => {
  it('cancels quietly, and a new sentence replaces the one before', () => {
    voice.cancel();
    voice.listen();
    const first = active();
    voice.listen();
    expect(first.aborted).toBe(true);
    expect(first.onend).toBeNull();
    voice.cancel();
    expect(active().aborted).toBe(true);
    expect(heard).toEqual([]);
  });

  it('ignores the end of a recognition that was already replaced', () => {
    voice.listen();
    const first = active();
    const end = first.onend;
    voice.listen();
    end?.();
    expect(heard).toEqual(['nothing']);
    active().onresult?.({ results: [[{ transcript: 'para' }]] });
    expect(heard).toEqual(['nothing', 'said para']);
  });
});

describe('finding a recogniser', () => {
  it('prefers the standard name, accepts the prefixed one, and admits when there is none', () => {
    class Prefixed extends FakeRecognition {}
    expect(recognitionCtor({ SpeechRecognition: FakeRecognition, webkitSpeechRecognition: Prefixed })).toBe(FakeRecognition);
    expect(recognitionCtor({ webkitSpeechRecognition: Prefixed })).toBe(Prefixed);
    expect(recognitionCtor({})).toBeUndefined();
  });
});
