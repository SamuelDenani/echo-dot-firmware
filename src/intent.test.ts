import { describe, expect, it } from 'vitest';
import { Intent } from './firmware';
import { normalise, understand, type Vocabulary, wordsToNumber } from './intent';

const vocabulary: Vocabulary = {
  phrases: new Map([['set a timer for one minute', { intent: Intent.TimerSet, arg: 60 }]]),
  colours: new Map([
    ['vermelha', 0xff2010],
    ['ciano', 0x20e0ff],
    ['quente', 0xffb86b],
  ]),
};

describe('preparing a transcript', () => {
  it('drops case, accents and punctuation', () => {
    expect(normalise('  Luz  VERMELHA, por favor! ')).toBe('luz vermelha por favor');
    expect(normalise('Cronômetro: três minutos.')).toBe('cronometro tres minutos');
  });

  it.each([
    ['12', 12],
    ['zero', 0],
    ['duas', 2],
    ['catorze', 14],
    ['dezenove', 19],
    ['trinta', 30],
    ['quarenta e cinco', 45],
  ])('reads "%s" as a number', (words, value) => {
    expect(wordsToNumber(words)).toBe(value);
  });

  it('does not invent numbers', () => {
    expect(wordsToNumber('alguns')).toBeNull();
    expect(wordsToNumber('')).toBeNull();
  });
});

describe('understanding Portuguese', () => {
  it.each([
    ['Timer de dez segundos', Intent.TimerSet, 10],
    ['coloca um timer de 5 minutos', Intent.TimerSet, 300],
    ['me avisa em quarenta e cinco minutos', Intent.TimerSet, 2700],
    ['Temporizador de duas horas', Intent.TimerSet, 7200],
    ['alarme em meia hora', Intent.TimerSet, 1800],
    ['Cancela o timer', Intent.TimerCancel, 0],
    ['para o alarme', Intent.TimerCancel, 0],
    ['volume 7', Intent.VolumeSet, 7],
    ['Volume no três', Intent.VolumeSet, 3],
    ['abaixa o volume para dois', Intent.VolumeSet, 2],
    ['aumenta o volume', Intent.VolumeUp, 0],
    ['mais alto', Intent.VolumeUp, 0],
    ['diminui um pouco', Intent.VolumeDown, 0],
    ['volume mais baixo', Intent.VolumeDown, 0],
    ['Apaga a luz', Intent.LampOff, 0],
    ['desliga o abajur', Intent.LampOff, 0],
    ['luz vermelha', Intent.LampColor, 0xff2010],
    ['deixa tudo vermelho', Intent.LampColor, 0xff2010],
    ['luz ciano', Intent.LampColor, 0x20e0ff],
    ['Acende a luz', Intent.LampOn, 0],
    ['liga a lâmpada', Intent.LampOn, 0],
    ['Para!', Intent.Stop, 0],
    ['chega', Intent.Stop, 0],
    ['cancela', Intent.Stop, 0],
  ])('"%s"', (sentence, intent, arg) => {
    expect(understand(sentence, vocabulary)).toEqual({ intent, arg });
  });

  it("still knows the device's own English phrases", () => {
    expect(understand('Set a timer for one minute.', vocabulary)).toEqual({ intent: Intent.TimerSet, arg: 60 });
  });

  it.each(['que horas são', 'toca uma música', 'timer de alguns minutos', 'volume bastante', ''])('does not pretend to understand "%s"', (sentence) => {
    expect(understand(sentence, vocabulary)).toBeNull();
  });
});
