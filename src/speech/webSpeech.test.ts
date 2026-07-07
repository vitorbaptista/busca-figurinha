import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebSpeechController, getSpeechRecognitionConstructor } from './webSpeech';

describe('web speech wrapper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns unsupported when the browser has no recognizer', () => {
    expect(getSpeechRecognitionConstructor({})).toBeNull();
    expect(createWebSpeechController({}, {})).toBeNull();
  });

  it('forwards start, stop, and abort to the recognizer', () => {
    const fake = new FakeRecognition();
    const controller = createWebSpeechController({}, speechWindow(fake));

    controller?.start();
    controller?.stop();
    controller?.abort();

    expect(fake.start).toHaveBeenCalledTimes(1);
    expect(fake.stop).toHaveBeenCalledTimes(1);
    expect(fake.abort).toHaveBeenCalledTimes(1);
  });

  it('emits final results with alternatives', () => {
    const fake = new FakeRecognition();
    const onResult = vi.fn();
    const controller = createWebSpeechController({ onResult }, speechWindow(fake));
    controller?.start();

    fake.emitResult([
      { transcript: 'México', confidence: 0.61 },
      { transcript: 'eme e xis', confidence: 0.49 },
    ]);

    expect(onResult).toHaveBeenCalledWith({
      transcript: 'México',
      confidence: 0.61,
      isFinal: true,
      alternatives: [
        { transcript: 'México', confidence: 0.61 },
        { transcript: 'eme e xis', confidence: 0.49 },
      ],
    });
  });

  it('forwards errors and end without crashing', () => {
    const fake = new FakeRecognition();
    const onError = vi.fn();
    const onEnd = vi.fn();
    createWebSpeechController({ onError, onEnd }, speechWindow(fake));

    fake.emitError('not-allowed');
    fake.emitEnd();

    expect(onError).toHaveBeenCalledWith('not-allowed');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('auto-restarts after end only while listening is still requested', () => {
    vi.useFakeTimers();
    const fake = new FakeRecognition();
    let wantsListening = true;
    createWebSpeechController(
      { restartOnEnd: () => wantsListening, restartDelayMs: 10 },
      speechWindow(fake),
    );

    fake.emitEnd();
    expect(fake.start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(fake.start).toHaveBeenCalledTimes(1);

    wantsListening = false;
    fake.emitEnd();
    vi.advanceTimersByTime(10);
    expect(fake.start).toHaveBeenCalledTimes(1);
  });
});

class FakeRecognition {
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onresult: ((event: FakeSpeechRecognitionEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn();
  abort = vi.fn();

  emitResult(alternatives: FakeAlternative[]): void {
    const result = fakeResult(alternatives);
    const results = [result] as FakeSpeechRecognitionEvent['results'];
    results.item = (index: number) => results[index];
    this.onresult?.({ resultIndex: 0, results });
  }

  emitError(error: string): void {
    this.onerror?.({ error });
  }

  emitEnd(): void {
    this.onend?.();
  }
}

interface FakeAlternative {
  transcript: string;
  confidence: number;
}

interface FakeSpeechRecognitionEvent {
  resultIndex: number;
  results: Array<ReturnType<typeof fakeResult>> & {
    item(index: number): ReturnType<typeof fakeResult>;
  };
}

function fakeResult(alternatives: FakeAlternative[]) {
  const result = alternatives as Array<FakeAlternative> & {
    isFinal: boolean;
    item(index: number): FakeAlternative;
  };
  result.isFinal = true;
  result.item = (index: number) => result[index];
  return result;
}

function speechWindow(fake: FakeRecognition): Parameters<typeof createWebSpeechController>[1] {
  return {
    SpeechRecognition: class {
      constructor() {
        return fake;
      }
    },
  } as Parameters<typeof createWebSpeechController>[1];
}
