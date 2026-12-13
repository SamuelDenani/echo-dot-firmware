import { describe, expect, it } from 'vitest';
import light from '../core/aro_light.c?raw';
import { sources } from './fixture';
import { parseCommands, parseIntents, parsePins, parseScore } from './sources';
import { fill, keysHtml, ringSvg, scoreRows, staticParts } from './static';
import tokens from './styles/tokens.css?raw';

function svg(markup: string): Element {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host.firstElementChild ?? host;
}

describe('reading the firmware sources', () => {
  it('finds the wake word and every phrase', () => {
    const { wakeWord, commands } = parseCommands(sources.commands);
    expect(wakeWord).toBe('computer');
    expect(commands).toHaveLength(47);
    expect(commands[0]).toEqual({ phrase: 'stop', intent: 'STOP', arg: 0 });
    expect(commands.at(-1)).toEqual({ phrase: 'pink light', intent: 'LAMP_COLOR', arg: 0xff4fa0 });
    expect(parseCommands('').wakeWord).toBe('');
  });

  it('finds the pins and the intents', () => {
    const pins = parsePins(sources.board);
    expect(Object.keys(pins)).toHaveLength(11);
    expect(pins.RING_DATA).toBe(8);
    expect(parseIntents(sources.aro)).toMatchObject({ UNKNOWN: 0, TIMER_SET: 2, LAMP_COLOR: 9 });
  });

  it('finds the score: nine chimes, eighteen notes', () => {
    const score = parseScore(sources.sound);
    expect(score).toHaveLength(10);
    expect(score[0]).toEqual([]);
    expect(score[1]).toEqual([
      { hz: 587, atMs: 0, lenMs: 420 },
      { hz: 880, atMs: 130, lenMs: 420 },
      { hz: 1175, atMs: 260, lenMs: 620 },
    ]);
    expect(score.flat()).toHaveLength(18);
    expect(parseScore('')).toEqual([]);
  });
});

describe('drawing from them', () => {
  it('draws the puck with LED 0 facing the reader', () => {
    const ring = svg(ringSvg());
    expect(ring.querySelectorAll('[data-led]')).toHaveLength(12);
    expect(ring.querySelector('[data-led="0"]')?.getAttribute('d')).toBe('M18.18 82.01 A84 84 0 0 1 -18.18 82.01');
  });

  it('lays the four keys over the puck, numbered as the core numbers its buttons', () => {
    const keys = svg(keysHtml());
    expect([...keys.querySelectorAll('button')].map((key) => [key.className, key.dataset.button])).toEqual([
      ['key key-mute', '1'],
      ['key key-down', '3'],
      ['key key-up', '2'],
      ['key key-action', '0'],
    ]);
    expect([...keys.querySelectorAll('button')].every((key) => key.getAttribute('aria-label'))).toBe(true);
  });

  it('draws the score as one named, playable row per chime', () => {
    const score = svg(scoreRows(parseScore(sources.sound)));
    expect(score.querySelectorAll('button.chime')).toHaveLength(9);
    expect(score.querySelectorAll('rect')).toHaveLength(18);
    expect(score.querySelector('.chime')?.getAttribute('data-ms')).toBe('880');
    expect([...score.querySelectorAll('.chime-name')].map((el) => el.textContent).slice(0, 3)).toEqual(['ligar', 'acordar', 'encerrar']);
    const [low, high] = [...score.querySelectorAll('[data-sound="2"] rect')].map((bar) => Number(bar.getAttribute('y')));
    expect(low).toBeGreaterThan(high ?? 0); // the wake chime rises
  });

});

describe('filling the page', () => {
  it('provides every part the page asks for', () => {
    const parts = staticParts(sources);
    expect(parts['phrase-count']).toBe('47');
    expect(parts['wasm-kb']).toBe('9,5');
    expect(parts['pin.MIC_WS']).toBe('4');
    expect(parts['intent.TIMER_SET']).toBe('2');
    const phrases = svg(`<div>${parts.phrases}</div>`);
    expect([...phrases.querySelectorAll('.count')].map((el) => el.textContent)).toEqual(['3', '15', '15', '14']);
    const swatches = svg(`<div>${parts.swatches}</div>`);
    expect(swatches.querySelectorAll('.swatch')).toHaveLength(10);
    expect(swatches.querySelector('[data-colour="vermelha"]')?.getAttribute('data-arg')).toBe(String(0xff2010));
  });

  it('keeps the words of a colour nobody translated', () => {
    const teal = '{"teal light", ARO_INTENT_LAMP_COLOR, 0x008080},';
    expect(staticParts({ ...sources, commands: teal }).swatches).toContain('data-colour="teal light" aria-label="Luz teal light"');
  });

  it('fills the page and refuses a part that does not exist', () => {
    expect(fill('<p><!--aro:a--> e <!--aro:b.c--></p>', { a: '1', 'b.c': '2' })).toBe('<p>1 e 2</p>');
    expect(() => fill('<!--aro:missing-->', {})).toThrow(/missing/);
  });
});

describe('the page palette is the firmware palette', () => {
  it.each(['MINT', 'DEEP', 'SKY', 'AMBER', 'RED'])('%s', (name) => {
    const [, r, g, b] = new RegExp(`${name}\\[3\\] = \\{([\\d.]+)f, ([\\d.]+)f, ([\\d.]+)f\\}`).exec(light) ?? [];
    const hex = [r, g, b].map((channel) => Math.round(Number(channel) * 255).toString(16).padStart(2, '0')).join('');
    expect(tokens).toContain(`--${name.toLowerCase()}: #${hex};`);
  });
});
