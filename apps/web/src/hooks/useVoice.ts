'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { markdownToSpokenText } from '@/lib/speech-text';

export type VoiceLanguage = 'en-IN' | 'hi-IN' | 'te-IN';

export const VOICE_LANGUAGE_OPTIONS: ReadonlyArray<{ code: VoiceLanguage; label: string }> = [
  { code: 'en-IN', label: 'EN-IN' },
  { code: 'hi-IN', label: 'HI-IN' },
  { code: 'te-IN', label: 'TE-IN' },
];

const PREFS_STORAGE_KEY = 'twiggy_genie_voice_prefs_v1';

interface VoicePrefs {
  language: VoiceLanguage;
  autoSpeak: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function loadSavedPrefs(): VoicePrefs {
  if (typeof window === 'undefined') {
    return { language: 'en-IN', autoSpeak: false };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { language: 'en-IN', autoSpeak: false };
    const parsed = JSON.parse(raw) as Partial<VoicePrefs>;
    const lang: VoiceLanguage =
      parsed.language === 'hi-IN' || parsed.language === 'te-IN' || parsed.language === 'en-IN'
        ? parsed.language
        : 'en-IN';
    return { language: lang, autoSpeak: Boolean(parsed.autoSpeak) };
  } catch {
    return { language: 'en-IN', autoSpeak: false };
  }
}

function mapRecognitionError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Allow mic access in your browser or continue typing.';
    case 'no-speech':
      return 'No speech detected. Try speaking again closer to your microphone.';
    case 'audio-capture':
      return 'No working microphone was detected. Check your device audio settings or type instead.';
    case 'network':
      return 'Speech recognition needs a network connection in this browser. You can keep typing anytime.';
    case 'aborted':
      return '';
    default:
      return `Voice input stopped (${code}). You can retry or type your message.`;
  }
}

function pickBestVoice(voices: SpeechSynthesisVoice[], language: VoiceLanguage): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const lower = language.toLowerCase();
  const base = lower.split('-')[0] ?? 'en';
  return (
    voices.find((v) => v.lang.toLowerCase() === lower) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`)) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
    voices[0] ??
    null
  );
}

export function useVoice(params: {
  onFinalTranscript: (transcript: string) => void;
}) {
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [synthesisSupported, setSynthesisSupported] = useState(false);
  const [language, setLanguageState] = useState<VoiceLanguage>('en-IN');
  const [autoSpeak, setAutoSpeakState] = useState(false);

  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const [speaking, setSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onFinalRef = useRef(params.onFinalTranscript);
  onFinalRef.current = params.onFinalTranscript;

  useEffect(() => {
    setRecognitionSupported(Boolean(getSpeechRecognitionCtor()));
    setSynthesisSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    const saved = loadSavedPrefs();
    setLanguageState(saved.language);
    setAutoSpeakState(saved.autoSpeak);

    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const persistPrefs = useCallback((next: VoicePrefs) => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
  }, []);

  const setLanguage = useCallback(
    (nextLang: VoiceLanguage) => {
      setLanguageState(nextLang);
      persistPrefs({ language: nextLang, autoSpeak });
    },
    [autoSpeak, persistPrefs],
  );

  const setAutoSpeak = useCallback(
    (nextAuto: boolean) => {
      setAutoSpeakState(nextAuto);
      persistPrefs({ language, autoSpeak: nextAuto });
    },
    [language, persistPrefs],
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setSpeakingMessageId(null);
  }, []);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore if already stopped.
    }
    setListening(false);
    setInterimTranscript('');
  }, []);

  const speak = useCallback(
    (rawMarkdown: string, messageId?: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceError('Speech playback is not supported in this browser.');
        return;
      }
      const cleanText = markdownToSpokenText(rawMarkdown);
      if (!cleanText) return;

      // Never let the microphone capture Genie's own spoken output.
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore.
        }
        setListening(false);
        setInterimTranscript('');
      }

      window.speechSynthesis.cancel();
      setVoiceError(null);

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = language;
      const voices = window.speechSynthesis.getVoices();
      const chosen = pickBestVoice(voices, language);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      }
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onstart = () => {
        setSpeaking(true);
        setSpeakingMessageId(messageId ?? null);
      };
      utterance.onend = () => {
        setSpeaking(false);
        setSpeakingMessageId(null);
      };
      utterance.onerror = () => {
        setSpeaking(false);
        setSpeakingMessageId(null);
      };

      window.speechSynthesis.speak(utterance);
    },
    [language],
  );

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice input is not supported in this browser. Try Chrome or Edge, or type your message below.',
      );
      return;
    }

    // Stop any active TTS first so the microphone never records Genie's own output.
    stopSpeaking();
    setVoiceError(null);
    setInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore.
      }
    }

    const recognition = new Ctor();
    recognition.lang = language;
    recognition.continuous = false; // Never record continuously in the background.
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalBuffer = '';

    recognition.onstart = () => {
      setListening(true);
    };
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? '';
        if (result?.isFinal) {
          finalBuffer += `${text} `;
        } else {
          interim += text;
        }
      }
      setInterimTranscript(interim.trim());
      if (finalBuffer.trim()) {
        onFinalRef.current(finalBuffer.trim());
        finalBuffer = '';
      }
    };
    recognition.onerror = (event) => {
      const msg = mapRecognitionError(event.error);
      if (msg) setVoiceError(msg);
      setListening(false);
      setInterimTranscript('');
    };
    recognition.onend = () => {
      setListening(false);
      setInterimTranscript('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone. Please try again or type your message.');
    }
  }, [language, stopSpeaking]);

  return {
    recognitionSupported,
    synthesisSupported,
    language,
    setLanguage,
    autoSpeak,
    setAutoSpeak,
    listening,
    interimTranscript,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    speaking,
    speakingMessageId,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
