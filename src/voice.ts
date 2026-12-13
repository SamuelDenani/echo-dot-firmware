/* The browser's speech recogniser, reduced to the three things the device needs to know. */

/** The slice of the Web Speech API this page uses; TypeScript's DOM library does not ship it yet. */
export interface Recognition {
  lang: string;
  onspeechend: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

export type RecognitionCtor = new () => Recognition;

export interface Heard {
  /** The speaker went quiet; a transcript may follow. */
  quiet(): void;
  /** A sentence was transcribed. */
  said(transcript: string): void;
  /** The recogniser gave up without hearing a sentence. */
  nothing(): void;
}

/** The recogniser this browser offers, if any. */
export function recognitionCtor(scope: object = window): RecognitionCtor | undefined {
  const { SpeechRecognition, webkitSpeechRecognition } = scope as Record<string, RecognitionCtor | undefined>;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

export class Voice {
  readonly #Ctor: RecognitionCtor;
  readonly #heard: Heard;
  #active: Recognition | undefined;

  constructor(Ctor: RecognitionCtor, heard: Heard) {
    this.#Ctor = Ctor;
    this.#heard = heard;
  }

  /** Starts listening for one sentence in Portuguese. */
  listen(): void {
    this.cancel();
    const recognition = new this.#Ctor();
    let said = false;
    recognition.lang = 'pt-BR';
    recognition.onspeechend = () => this.#heard.quiet();
    recognition.onresult = (event) => {
      said = true;
      this.#heard.said(event.results[0]?.[0]?.transcript ?? '');
    };
    recognition.onend = () => {
      if (this.#active === recognition) this.#active = undefined;
      if (!said) this.#heard.nothing();
    };
    this.#active = recognition;
    recognition.start();
  }

  /** Stops without reporting anything. */
  cancel(): void {
    const recognition = this.#active;
    if (!recognition) return;
    this.#active = undefined;
    recognition.onspeechend = recognition.onresult = recognition.onend = null;
    recognition.abort();
  }
}
