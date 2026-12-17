import React, { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppTab } from '../types/nexify';

export type AssistantMarketSubTab = 'market' | 'alibaba' | 'bookings' | 'jobs' | 'earn' | 'orders';

interface AiVoiceAssistantProps {
  externalOpen?: boolean;
  onExternalClose?: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onOpenMarketSection: (section: AssistantMarketSubTab) => void;
  onSearchQuery: (query: string) => void;
  onOpenGoogleDrive: () => void;
  onOpenCreateStudio: () => void;
  onOpenLiveStudio: () => void;
}

interface SpeechRecognitionResultEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

const QUICK_PROMPTS = [
  'Find Alibaba trending wholesale ads',
  'Book a stay or studio session in Dubai',
  'Search employment & hiring ads',
  'Start a Go LIVE broadcast',
  'Open my Google Drive files',
  'Create a new edited video',
];

export const AiVoiceAssistant: React.FC<AiVoiceAssistantProps> = ({
  externalOpen,
  onExternalClose,
  onNavigateTab,
  onOpenMarketSection,
  onSearchQuery,
  onOpenGoogleDrive,
  onOpenCreateStudio,
  onOpenLiveStudio,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [replyText, setReplyText] = useState<string>(
    'Hi, I am Nexi — your voice assistant. Ask me to search videos, open Alibaba ads, make a Booking, check Jobs, go LIVE, or sync Google Drive.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (externalOpen) {
      setIsOpen(true);
    }
  }, [externalOpen]);

  const closeAssistant = () => {
    setIsOpen(false);
    setListening(false);
    recognitionRef.current?.stop();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    onExternalClose?.();
  };

  const speakReply = (text: string) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.04;
      utterance.pitch = 1.06;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore TTS errors on restricted browsers
    }
  };

  const executeAssistantAction = (action: string, target: string, query: string) => {
    const normalized = `${action} ${target}`.toLowerCase();
    if (normalized.includes('alibaba')) {
      onOpenMarketSection('alibaba');
    } else if (normalized.includes('booking')) {
      onOpenMarketSection('bookings');
    } else if (normalized.includes('job') || normalized.includes('employ')) {
      onOpenMarketSection('jobs');
    } else if (normalized.includes('market') || normalized.includes('order')) {
      onOpenMarketSection('market');
    } else if (normalized.includes('drive')) {
      onOpenGoogleDrive();
    } else if (normalized.includes('create') || normalized.includes('editor')) {
      onOpenCreateStudio();
    } else if (normalized.includes('live')) {
      onOpenLiveStudio();
    } else if (normalized.includes('search') && query.trim()) {
      onSearchQuery(query.trim());
    } else if (target === 'network' || target === 'alerts' || target === 'profile' || target === 'settings' || target === 'home') {
      onNavigateTab(target as AppTab);
    }
  };

  const handleAskAssistant = async (submittedText: string) => {
    const clean = submittedText.trim();
    if (!clean || thinking) return;

    setThinking(true);
    setErrorMsg(null);
    setPrompt(clean);

    try {
      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: clean }),
      });

      const data = (await res.json()) as {
        reply?: string;
        action?: string;
        target?: string;
        query?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `AI assistant error (${res.status})`);
      }

      const reply = data.reply || 'Done! Opening that in Nexify for you.';
      setReplyText(reply);
      speakReply(reply);

      if (data.action && data.action !== 'none') {
        executeAssistantAction(data.action, data.target || '', data.query || clean);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach Nexify voice AI.';
      setErrorMsg(message);
    } finally {
      setThinking(false);
    }
  };

  const toggleVoiceListen = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechCtor =
      (window as WindowWithSpeech).SpeechRecognition ||
      (window as WindowWithSpeech).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setErrorMsg('Voice microphone recognition is unavailable in this browser. Type your request below.');
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript.trim()) {
        setPrompt(transcript);
        void handleAskAssistant(transcript);
      }
    };

    recognition.onerror = (ev) => {
      setListening(false);
      if (ev.error !== 'aborted') {
        setErrorMsg(`Voice capture error: ${ev.error}. You can type your request below.`);
      }
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setErrorMsg(null);
    setListening(true);
    recognition.start();
  };

  return (
    <>
      {/* Floating Siri-style Voice Orb */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open Nexify AI Voice Assistant"
        className="fixed bottom-24 right-4 z-40 w-13 h-13 rounded-full p-[2px] bg-gradient-to-tr from-[#ec1868] via-violet-500 to-cyan-400 shadow-lg shadow-pink-500/35 hover:scale-105 active:scale-95 transition"
      >
        <div className="w-full h-full rounded-full bg-[#12091c]/90 flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-tr from-pink-500/30 via-violet-500/20 to-cyan-400/30 animate-pulse" />
          <Sparkles className="w-5 h-5 text-white relative z-10" />
        </div>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#12091c] border border-white/15 p-5 text-white space-y-4">
            {/* Top Bar */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#ec1868] via-violet-500 to-cyan-400 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-bold font-display">Nexi AI Voice Assistant</div>
                  <div className="text-[11px] text-white/60">Hands-free navigation, search, ads & bookings</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  aria-label="Toggle Spoken Reply"
                >
                  {voiceEnabled ? <Volume2 className="w-4 h-4 text-cyan-300" /> : <VolumeX className="w-4 h-4 text-white/50" />}
                </button>
                <button
                  type="button"
                  onClick={closeAssistant}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  aria-label="Close AI Voice Assistant"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Animated Siri Orb */}
            <div className="flex flex-col items-center py-2 space-y-3">
              <button
                type="button"
                onClick={toggleVoiceListen}
                aria-label={listening ? 'Stop Listening' : 'Tap to Speak'}
                className={`relative w-24 h-24 rounded-full p-1 transition ${
                  listening
                    ? 'scale-110 bg-gradient-to-tr from-cyan-400 via-[#ec1868] to-violet-500 shadow-2xl shadow-cyan-500/40'
                    : 'bg-gradient-to-tr from-[#ec1868] via-violet-500 to-cyan-400 shadow-lg shadow-pink-500/30 hover:scale-105'
                }`}
              >
                <div className="w-full h-full rounded-full bg-[#12091c] flex flex-col items-center justify-center gap-1">
                  {thinking ? (
                    <Loader2 className="w-7 h-7 animate-spin text-pink-300" />
                  ) : listening ? (
                    <Mic className="w-7 h-7 text-cyan-300 animate-pulse" />
                  ) : (
                    <MicOff className="w-6 h-6 text-white/85" />
                  )}
                  <span className="text-[10px] font-semibold text-white/70">
                    {thinking ? 'Thinking' : listening ? 'Listening...' : 'Tap to Speak'}
                  </span>
                </div>
              </button>

              <div className="w-full rounded-2xl bg-white/5 border border-white/10 p-3.5 text-xs text-white/90 leading-relaxed text-center">
                {replyText}
              </div>

              {errorMsg && (
                <div className="w-full rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200 text-center">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Quick Voice Command Chips */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => handleAskAssistant(qp)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] text-white/85 transition"
                >
                  {qp}
                </button>
              ))}
            </div>

            {/* Text Input Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAskAssistant(prompt);
              }}
              className="flex items-center gap-2 rounded-2xl bg-black/50 border border-white/15 px-3 py-2"
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask Nexi anything..."
                className="flex-1 bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
              />
              <button
                type="submit"
                disabled={thinking || !prompt.trim()}
                className="px-3 py-1.5 rounded-xl bg-[#ec1868] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Ask
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
