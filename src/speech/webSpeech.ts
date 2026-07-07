export interface SpeechTranscriptAlternative {
  transcript: string;
  confidence: number;
}

export interface SpeechTranscriptResult extends SpeechTranscriptAlternative {
  isFinal: boolean;
  alternatives: SpeechTranscriptAlternative[];
}

export type SpeechRecognitionErrorCode =
  | 'aborted'
  | 'audio-capture'
  | 'bad-grammar'
  | 'language-not-supported'
  | 'network'
  | 'no-speech'
  | 'not-allowed'
  | 'phrases-not-supported'
  | 'service-not-allowed'
  | string;

export interface WebSpeechControllerOptions {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
  restartOnEnd?: () => boolean;
  restartDelayMs?: number;
  onStart?: () => void;
  onResult?: (result: SpeechTranscriptResult) => void;
  onError?: (error: SpeechRecognitionErrorCode) => void;
  onEnd?: () => void;
}

export interface WebSpeechController {
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionWindow {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface SpeechRecognitionConstructor {
  new (): NativeSpeechRecognition;
}

interface NativeSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: NativeSpeechRecognitionEvent) => void) | null;
  onerror: ((event: NativeSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface NativeSpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface NativeSpeechRecognitionErrorEvent {
  error: SpeechRecognitionErrorCode;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  item(index: number): SpeechRecognitionResultLike;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  item(index: number): SpeechRecognitionAlternativeLike;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export function getSpeechRecognitionConstructor(
  win: SpeechRecognitionWindow = globalThis as SpeechRecognitionWindow,
): SpeechRecognitionConstructor | null {
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function createWebSpeechController(
  options: WebSpeechControllerOptions,
  win: SpeechRecognitionWindow = globalThis as SpeechRecognitionWindow,
): WebSpeechController | null {
  const Recognition = getSpeechRecognitionConstructor(win);
  if (!Recognition) return null;

  const recognition = new Recognition();
  recognition.lang = options.lang ?? 'pt-BR';
  recognition.continuous = options.continuous ?? true;
  recognition.interimResults = options.interimResults ?? false;
  recognition.maxAlternatives = options.maxAlternatives ?? 3;
  recognition.onstart = () => options.onStart?.();
  recognition.onresult = (event) => emitResults(event, options);
  recognition.onerror = (event) => options.onError?.(event.error);
  recognition.onend = () => {
    options.onEnd?.();
    if (!options.restartOnEnd?.()) return;
    const restartDelayMs = options.restartDelayMs ?? 120;
    globalThis.setTimeout(() => {
      if (!options.restartOnEnd?.()) return;
      try {
        recognition.start();
      } catch {
        options.onError?.('aborted');
      }
    }, restartDelayMs);
  };

  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
    abort: () => recognition.abort(),
  };
}

function emitResults(
  event: NativeSpeechRecognitionEvent,
  options: WebSpeechControllerOptions,
): void {
  for (let i = event.resultIndex; i < event.results.length; i++) {
    const speechResult = resultAt(event.results, i);
    if (speechResult.length === 0) continue;
    const alternatives = alternativesFrom(speechResult);
    const first = alternatives[0];
    options.onResult?.({
      transcript: first.transcript,
      confidence: first.confidence,
      isFinal: speechResult.isFinal,
      alternatives,
    });
  }
}

function alternativesFrom(result: SpeechRecognitionResultLike): SpeechTranscriptAlternative[] {
  const alternatives: SpeechTranscriptAlternative[] = [];
  for (let i = 0; i < result.length; i++) {
    const alternative = alternativeAt(result, i);
    alternatives.push({
      transcript: alternative.transcript,
      confidence: alternative.confidence,
    });
  }
  return alternatives;
}

function resultAt(results: SpeechRecognitionResultListLike, index: number): SpeechRecognitionResultLike {
  return typeof results.item === 'function' ? results.item(index) : results[index];
}

function alternativeAt(
  result: SpeechRecognitionResultLike,
  index: number,
): SpeechRecognitionAlternativeLike {
  return typeof result.item === 'function' ? result.item(index) : result[index];
}
