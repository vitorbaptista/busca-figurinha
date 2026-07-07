import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  createWebSpeechController,
  getSpeechRecognitionConstructor,
  type SpeechRecognitionErrorCode,
  type SpeechTranscriptResult,
  type WebSpeechController,
} from '../../speech/webSpeech';

export type { SpeechTranscriptResult } from '../../speech/webSpeech';

export type SpeechRecognitionStatus =
  | 'unsupported'
  | 'idle'
  | 'starting'
  | 'listening'
  | 'error';

export interface UseSpeechRecognitionOptions {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
  onResult?: (result: SpeechTranscriptResult) => void;
}

export interface UseSpeechRecognitionReturn {
  status: SpeechRecognitionStatus;
  error: SpeechRecognitionErrorCode | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function useSpeechRecognition(
  options: UseSpeechRecognitionOptions,
): UseSpeechRecognitionReturn {
  const optionsRef = useRef(options);
  const controllerRef = useRef<WebSpeechController | null>(null);
  const wantsListeningRef = useRef(false);
  const [status, setStatus] = useState<SpeechRecognitionStatus>(() =>
    getSpeechRecognitionConstructor() ? 'idle' : 'unsupported',
  );
  const [error, setError] = useState<SpeechRecognitionErrorCode | null>(null);

  optionsRef.current = options;

  const start = useCallback(() => {
    if (!controllerRef.current) {
      setStatus('unsupported');
      return;
    }
    wantsListeningRef.current = true;
    setError(null);
    setStatus('starting');
    try {
      controllerRef.current.start();
    } catch {
      setStatus('error');
      setError('aborted');
      wantsListeningRef.current = false;
    }
  }, []);

  const stop = useCallback(() => {
    wantsListeningRef.current = false;
    controllerRef.current?.stop();
    setStatus((current) => (current === 'unsupported' ? current : 'idle'));
  }, []);

  const abort = useCallback(() => {
    wantsListeningRef.current = false;
    controllerRef.current?.abort();
    setStatus((current) => (current === 'unsupported' ? current : 'idle'));
  }, []);

  useEffect(() => {
    const controller = createWebSpeechController({
      lang: optionsRef.current.lang,
      continuous: optionsRef.current.continuous,
      interimResults: optionsRef.current.interimResults,
      maxAlternatives: optionsRef.current.maxAlternatives,
      restartOnEnd: () => wantsListeningRef.current,
      onStart: () => setStatus('listening'),
      onResult: (result) => optionsRef.current.onResult?.(result),
      onError: (nextError) => {
        wantsListeningRef.current = false;
        setError(nextError);
        setStatus('error');
      },
      onEnd: () => {
        if (!wantsListeningRef.current) {
          setStatus('idle');
          return;
        }
        setStatus('starting');
      },
    });

    controllerRef.current = controller;
    if (!controller) setStatus('unsupported');

    return () => {
      wantsListeningRef.current = false;
      controller?.abort();
    };
  }, []);

  return { status, error, start, stop, abort };
}
