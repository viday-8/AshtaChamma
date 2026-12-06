import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Voice input: the player can say what happened instead of typing. The browser's own speech
 * recognition turns the voice into English text (the sound is not kept by the game). Where the
 * browser has none (for example Firefox), the microphone button is simply not shown.
 */
interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return recognitionCtor() !== null;
}

export const SPEECH_LANGUAGE = 'en-IN';

/** Starts and stops listening. Each finished phrase is passed to `onText`. */
export function useSpeechInput(onText: (text: string) => void): {
  supported: boolean;
  listening: boolean;
  error: string | null;
  toggle: () => void;
} {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const textRef = useRef(onText);
  textRef.current = onText;
  const supported = speechSupported();

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    setError(null);
    const r = new Ctor();
    r.lang = SPEECH_LANGUAGE;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (result.isFinal) {
          const said = result[0].transcript.trim();
          if (said) textRef.current(said);
        }
      }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Allow the microphone to use your voice.');
      else if (e.error === 'audio-capture') setError('No microphone was found.');
      else if (e.error === 'network') setError('Voice needs an internet connection.');
      // "no-speech" and "aborted" are normal: nothing to say.
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setError('The microphone could not start. Try again.');
    }
  }, [listening, stop]);

  // Stop listening when the dialog closes.
  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, error, toggle };
}
