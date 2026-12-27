'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly 0?: { readonly transcript?: string };
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/**
 * Strips Markdown formatting and symbol noise so spoken Genie replies sound natural.
 */
export function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~`#>]+/g, ' ')
    .replace(/₹\s*(\d[\d,]*)/g, '$1 rupees')
    .replace(/\s+/g, ' ')
    .trim();
}

interface UseVoiceOrderingOptions {
  onTranscript: (text: string, isFinal: boolean) => void;
}

export function useVoiceOrdering({ onTranscript }: UseVoiceOrderingOptions) {
  const [speechInSupported, setSpeechInSupported] = useState(false);
  const [speechOutSupported, setSpeechOutSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    setSpeechInSupported(Boolean(getSpeechRecognitionCtor()));
    setSpeechOutSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);

    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore teardown errors
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (rawText: string) => {
      if (!voiceOutputEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) return;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 650));
        utterance.lang = 'en-IN';
        utterance.rate = 1.02;
        const voices = window.speechSynthesis.getVoices();
        const indianVoice =
          voices.find((v) => /en[-_]in/i.test(v.lang)) ??
          voices.find((v) => /en/i.test(v.lang));
        if (indianVoice) utterance.voice = indianVoice;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [voiceOutputEnabled],
  );

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    setIsListening(false);
  }, []);

  const toggleListening = useCallback(() => {
    setVoiceError(null);
    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    // Pause any voice playback before opening mic
    stopSpeaking();

    try {
      const recognition = new Ctor();
      // en-IN handles both Indian English and Hinglish speech smoothly
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError(null);
      };

      recognition.onresult = (event) => {
        let combined = '';
        let finalReached = false;
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript ?? '';
          combined += text;
          if (item?.isFinal) finalReached = true;
        }
        const cleaned = combined.trim();
        if (cleaned) {
          onTranscriptRef.current(cleaned, finalReached);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const code = event.error ?? '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone permission denied. Allow mic access in browser settings.');
        } else if (code === 'no-speech') {
          setVoiceError('No speech detected. Tap the mic and try again.');
        } else if (code !== 'aborted') {
          setVoiceError('Could not capture voice input. Please try again.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone.');
    }
  }, [isListening, stopListening, stopSpeaking]);

  const toggleVoiceOutput = useCallback(() => {
    setVoiceOutputEnabled((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  }, [stopSpeaking]);

  return {
    speechInSupported,
    speechOutSupported,
    isListening,
    voiceOutputEnabled,
    isSpeaking,
    voiceError,
    toggleListening,
    stopListening,
    toggleVoiceOutput,
    speakText,
    stopSpeaking,
  };
}
