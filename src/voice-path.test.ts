import { beforeEach, describe, expect, it, vi } from 'vitest';
import { vocabulary } from './controls';
import { click, find, mount } from './fixture';
import { Intent, Mode } from './firmware';
import { boot, type Page } from './main';
import type { Recognition } from './voice';

let page: Page;
let recognition: FakeRecognition | undefined;

class FakeRecognition implements Recognition {
  static started: FakeRecognition | undefined;
  lang = '';
  aborted = false;
  onspeechend: Recognition['onspeechend'] = null;
  onresult: Recognition['onresult'] = null;
  onend: Recognition['onend'] = null;

  start(): void {
    FakeRecognition.started = this;
    recognition = FakeRecognition.started;
  }

  abort(): void {
    this.aborted = true;
  }

  say(transcript: string): void {
    this.onspeechend?.();
    this.onresult?.({ results: [[{ transcript }]] });
    this.onend?.();
  }
}

function run(ms: number): void {
  for (let t = 0; t < ms; t += 16) page.step(16);
}

async function start(Recogniser: typeof FakeRecognition | undefined): Promise<void> {
  vi.stubGlobal('SpeechRecognition', Recogniser);
  vi.stubGlobal('webkitSpeechRecognition', undefined);
  recognition = undefined;
  mount();
  page = await boot();
  run(3200);
}

describe('with a browser that transcribes speech', () => {
  beforeEach(() => start(FakeRecognition));

  it('listens in Portuguese and turns a sentence into the same intent the device would get', () => {
    click('[data-action="talk"]');
    run(50);
    expect(recognition?.lang).toBe('pt-BR');
    expect(page.device.firmware.mode).toBe(Mode.Listening);
    recognition?.say('Timer de dez segundos');
    run(50);
    expect(page.device.firmware.timerTotalMs).toBe(10000);
    expect(find('[data-no-voice]').hidden).toBe(true);
  });

  it('shows thinking between the end of speech and the transcript', () => {
    click('[data-action="talk"]');
    recognition?.onspeechend?.();
    run(50);
    expect(document.documentElement.dataset.aro).toBe('thinking');
  });

  it('answers what it cannot understand with the error, not with a guess', () => {
    click('[data-action="talk"]');
    recognition?.say('que horas são');
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    expect(page.device.firmware.timerTotalMs).toBe(0);
    expect(page.device.firmware.lampOn).toBe(false);
  });

});

describe('when the device stops listening', () => {
  beforeEach(() => start(FakeRecognition));

  it('stops the recogniser with the microphone, and nothing said after that is acted on', () => {
    click('[data-action="talk"]');
    run(50);
    click('.switch');
    run(50);
    expect(recognition?.aborted).toBe(true);
    recognition?.say('luz azul');
    run(50);
    expect(page.device.firmware.lampOn).toBe(false);
  });

  it('lets go of the recogniser when the listening window runs out by itself', () => {
    click('[data-action="talk"]');
    run(9000);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    expect(recognition?.aborted).toBe(true);
  });

  it('starts no recogniser when the press only silenced an alarm', () => {
    click('.segmented button');
    run(10500);
    expect(page.device.firmware.mode).toBe(Mode.Alarm);
    click('[data-action="talk"]');
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    recognition?.say('luz azul'); // a recogniser started by that press would hear this for the device
    run(50);
    expect(page.device.firmware.lampOn).toBe(false);
  });
});

describe('when nobody speaks', () => {
  beforeEach(() => start(FakeRecognition));

  it('ends the exchange, and stops listening on a second press', () => {
    click('[data-action="talk"]');
    recognition?.onend?.();
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    recognition?.onend?.(); // a late event from the recogniser must not wake it again
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
    click('[data-action="talk"]');
    const listening = recognition;
    click('[data-action="talk"]');
    run(50);
    expect(listening?.aborted).toBe(true);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });
});

describe('with a browser that does not', () => {
  beforeEach(() => start(undefined));

  it('says so, and the button still wakes the device', () => {
    expect(find('[data-no-voice]').hidden).toBe(false);
    click('[data-action="talk"]');
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Listening);
    click('[data-action="talk"]');
    run(50);
    expect(page.device.firmware.mode).toBe(Mode.Idle);
  });

  it('reads its vocabulary off the page', () => {
    const { phrases, colours } = vocabulary(document);
    expect(phrases.size).toBe(47);
    expect(phrases.get('volume ten')).toEqual({ intent: Intent.VolumeSet, arg: 10 });
    expect(colours.get('rosa')).toBe(0xff4fa0);
    expect(colours.size).toBe(10);
  });
});
