import { useCallback, useEffect, useRef, useState } from 'react';
import { executeTerminalCommand } from '../utils/terminalCommandParser';
import { terminalVisualBus, type GselDockTabId } from '../modules/TerminalVisualBus';

export interface VoiceCommandTranslation {
  phrase: string;
  command: string;
  intent: string;
  matchedRule: boolean;
}

const NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  to: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  ninety: '90',
  eighty: '80',
  hundred: '100',
  point: '.',
  dot: '.',
};

function extractSpokenNumber(text: string): number | null {
  const numericMatch = text.match(/(\d+(?:\.\d+)?)/);
  if (numericMatch) {
    const val = parseFloat(numericMatch[1]);
    return Number.isFinite(val) ? val : null;
  }

  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let built = '';
  let acc = 0;
  let hasAcc = false;

  for (const w of words) {
    if (w === 'point' || w === 'dot') {
      if (hasAcc) {
        built += String(acc);
        acc = 0;
        hasAcc = false;
      }
      if (!built.includes('.')) built += (built ? '' : '0') + '.';
      continue;
    }
    if (w in NUMBER_WORDS) {
      const mapped = NUMBER_WORDS[w];
      const num = Number(mapped);
      if (Number.isFinite(num)) {
        if (built.includes('.')) {
          built += mapped;
        } else if (num >= 20) {
          acc += num;
          hasAcc = true;
        } else {
          if (hasAcc && acc >= 20) {
            acc += num;
          } else if (hasAcc) {
            built += String(acc) + mapped;
            acc = 0;
            hasAcc = false;
          } else {
            acc = num;
            hasAcc = true;
          }
        }
      }
    }
  }
  if (hasAcc) built += String(acc);
  if (!built) return null;
  const parsed = parseFloat(built);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Translates natural spoken phrases into executable terminal & GselTerminalDock navigation commands.
 */
export function translateSpokenPhraseToCommand(rawPhrase: string): VoiceCommandTranslation {
  const phrase = rawPhrase.trim();
  const lower = phrase.toLowerCase().replace(/[.,!?]+$/g, '').trim();

  // Direct slash or exact CLI syntax
  if (/^(ls|dir|pwd|clear|cls|sys|status|help)\b/.test(lower)) {
    return { phrase, command: lower, intent: 'Direct CLI command', matchedRule: true };
  }

  // GselTerminalDock tabs & visibility
  if (/\b(close|hide|minimize)\b.*\b(dock|gsel)\b/.test(lower)) {
    return { phrase, command: 'dock close', intent: 'Minimize GSEL Dock', matchedRule: true };
  }
  if (/\b(telemetry|oscilloscope|particle counter|bead count)\b/.test(lower)) {
    return {
      phrase,
      command: 'dock telemetry',
      intent: 'Navigate GSEL Dock -> Telemetry & Oscilloscope',
      matchedRule: true,
    };
  }
  if (/\b(collision|quadraton|sector|heatmap)\b/.test(lower)) {
    return {
      phrase,
      command: 'dock collision',
      intent: 'Navigate GSEL Dock -> Collision Map',
      matchedRule: true,
    };
  }
  if (/\b(commodities|commodity|freight|cargo)\b/.test(lower)) {
    return {
      phrase,
      command: 'dock commodities',
      intent: 'Navigate GSEL Dock -> Freight & Commodities',
      matchedRule: true,
    };
  }
  if (/\b(open|show|expand)\b.*\b(dock|gsel)\b/.test(lower)) {
    return { phrase, command: 'dock open', intent: 'Expand GSEL Terminal Dock', matchedRule: true };
  }

  // Specific system panels
  const panelTriggers: Array<[RegExp, string, string]> = [
    [/\b(hash telemetry|hash sidebar|sha telemetry)\b/, 'hash-telemetry', 'SHA-256 Telemetry'],
    [/\b(lanes|dual column|search panel)\b/, 'gsel-lanes', 'GSEL Telemetry Lanes'],
    [/\b(fm|radio|transceiver)\b/, 'fm-transceiver', 'FM P2P Transceiver'],
    [/\b(sparsebundle|decryption|key sync)\b/, 'quantum-sparsebundle', 'Quantum Sparsebundle'],
    [/\b(quantum monitor|hash monitor|calculus|string theory)\b/, 'quantum-hash-monitor', 'Quantum Hash Monitor'],
    [/\b(spirograph|quantum eye|eye overlay)\b/, 'spirograph-hud', '4D Quantum Eye'],
  ];

  const wantsClose = /\b(close|hide|minimize)\b/.test(lower);
  const wantsOpen = /\b(open|show|expand|pop out|view)\b/.test(lower);
  if (wantsOpen || wantsClose) {
    if (/\b(all|everything|workspace|panels)\b/.test(lower) && wantsClose) {
      return { phrase, command: 'panel all close', intent: 'Minimize all panels to pocket doors', matchedRule: true };
    }
    for (const [re, panelId, label] of panelTriggers) {
      if (re.test(lower)) {
        return {
          phrase,
          command: `panel ${panelId} ${wantsClose ? 'close' : 'open'}`,
          intent: `${wantsClose ? 'Minimize' : 'Open'} ${label}`,
          matchedRule: true,
        };
      }
    }
  }

  // Pocket doors
  if (/\b(pocket|door|rail)\b/.test(lower)) {
    const side = /\bright\b/.test(lower) ? 'right' : 'left';
    const act = /\b(close|hide|tuck)\b/.test(lower) ? 'close' : 'open';
    return {
      phrase,
      command: `pocket ${side} ${act}`,
      intent: `${act === 'open' ? 'Pop open' : 'Recess'} ${side} side pocket door`,
      matchedRule: true,
    };
  }

  // Frequency tuning & 963Hz bus
  if (/\b(tune|frequency|carrier|fm)\b/.test(lower)) {
    const num = extractSpokenNumber(lower);
    if (num !== null && num >= 87.5 && num <= 108.0) {
      return { phrase, command: `tune ${num.toFixed(1)}`, intent: `Tune FM carrier to ${num.toFixed(1)} MHz`, matchedRule: true };
    }
  }
  if (/\b(bus|sound bank|soundbank|963|174|solfeggio)\b/.test(lower)) {
    const num = extractSpokenNumber(lower) ?? 963;
    return { phrase, command: `bus ${num}`, intent: `Set Sound Bank Bus to ${num} Hz`, matchedRule: true };
  }

  // Sonar & 4D Sierpinski Shader
  if (/\b(sonar|otaecosonar)\b/.test(lower)) {
    const state = /\b(off|disable|stop)\b/.test(lower) ? 'off' : 'on';
    return { phrase, command: `sonar ${state}`, intent: `Otaecosonar 963Hz ${state}`, matchedRule: true };
  }
  if (/\b(shader|sierpinski|4d|lattice)\b/.test(lower)) {
    const state = /\b(off|disable|hide)\b/.test(lower) ? 'off' : 'on';
    return { phrase, command: `shader ${state}`, intent: `4D Sierpinski Shader ${state}`, matchedRule: true };
  }

  // Quantum Hash Monitor & Mining
  if (/\b(new prime|regenerate prime|39 digit|prime seed)\b/.test(lower)) {
    return { phrase, command: 'mine prime', intent: 'Generate new 39-digit prime seed', matchedRule: true };
  }
  if (/\b(start mining|resume mining)\b/.test(lower)) {
    return { phrase, command: 'mine start', intent: 'Start WebCrypto mining workers', matchedRule: true };
  }
  if (/\b(stop mining|pause mining)\b/.test(lower)) {
    return { phrase, command: 'mine stop', intent: 'Pause WebCrypto mining workers', matchedRule: true };
  }
  if (/\b(workers|instances)\b/.test(lower)) {
    const count = extractSpokenNumber(lower);
    if (count !== null) {
      return { phrase, command: `mine workers ${Math.round(count)}`, intent: `Scale workers to ${Math.round(count)}`, matchedRule: true };
    }
  }

  // Filesystem navigation
  if (/\b(list files|list directory|show files|files)\b/.test(lower)) {
    return { phrase, command: 'ls', intent: 'List workspace directory', matchedRule: true };
  }
  if (/\b(parent directory|go back|up directory)\b/.test(lower)) {
    return { phrase, command: 'cd ..', intent: 'Navigate to parent folder', matchedRule: true };
  }
  const cdMatch = lower.match(/\b(?:go into|open folder|enter directory|cd)\s+([a-z0-9_.\-/]+)/);
  if (cdMatch) {
    return { phrase, command: `cd ${cdMatch[1]}`, intent: `Change directory -> ${cdMatch[1]}`, matchedRule: true };
  }
  const catMatch = lower.match(/\b(?:read file|open file|inspect|cat)\s+([a-z0-9_.\-/]+)/);
  if (catMatch) {
    return { phrase, command: `cat ${catMatch[1]}`, intent: `Inspect file ${catMatch[1]}`, matchedRule: true };
  }

  // Workspace Mode & Save
  if (/\b(terminal only|only terminal|hide workspace)\b/.test(lower)) {
    return { phrase, command: 'mode terminal', intent: 'Switch to Terminal-Only viewport', matchedRule: true };
  }
  if (/\b(full workspace|full mode|restore workspace)\b/.test(lower)) {
    return { phrase, command: 'mode full', intent: 'Restore Full Workspace', matchedRule: true };
  }
  if (/\b(save band|save state|persist)\b/.test(lower)) {
    return { phrase, command: 'save voice-checkpoint', intent: 'Save Sequential Sparsebundle Band', matchedRule: true };
  }
  if (/\b(system status|status report|telemetry report)\b/.test(lower)) {
    return { phrase, command: 'sys', intent: 'Print System Telemetry', matchedRule: true };
  }

  return {
    phrase,
    command: phrase,
    intent: 'Natural AI Sentiment & System Response',
    matchedRule: false,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Audio encoding failed'));
    reader.readAsDataURL(blob);
  });
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export interface UseVoiceCommandRouterOptions {
  onTabSelected?: (tab: GselDockTabId) => void;
}

export function useVoiceCommandRouter(options?: UseVoiceCommandRouterOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [mode, setMode] = useState<'speech-api' | 'gemini-mic'>('speech-api');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranslation, setLastTranslation] = useState<VoiceCommandTranslation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const onTabSelectedRef = useRef(options?.onTabSelected);
  onTabSelectedRef.current = options?.onTabSelected;

  const dispatchTranslatedPhrase = useCallback(async (spoken: string) => {
    const translated = translateSpokenPhraseToCommand(spoken);
    setLastTranslation(translated);

    // Apply direct dock tab switching callback if this dock is active
    if (translated.command === 'dock telemetry') onTabSelectedRef.current?.('telemetry');
    else if (translated.command === 'dock collision') onTabSelectedRef.current?.('collision');
    else if (translated.command === 'dock commodities') onTabSelectedRef.current?.('commodities');

    terminalVisualBus.pushOutput({
      kind: 'system',
      title: `Voice Navigation -> "${translated.command}"`,
      body: `Spoken: "${translated.phrase}" (${translated.intent})`,
    });

    await executeTerminalCommand(translated.command);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startMediaRecorderFallback = useCallback(async () => {
    setMode('gemini-mic');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
    const recorder = new MediaRecorder(stream, { mimeType });
    chunksRef.current = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunksRef.current, { type: mimeType });
      void (async () => {
        try {
          setIsProcessing(true);
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/ai/transcribe-voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType, cwd: terminalVisualBus.getCwd() }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            throw new Error(data.error || `Voice transcription failed (${res.status})`);
          }
          if (typeof data.transcript === 'string' && data.transcript.trim()) {
            await dispatchTranslatedPhrase(data.transcript.trim());
          }
          if (data.sentiment) {
            terminalVisualBus.applySentimentResult(data.sentiment, data.transcript || '');
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setIsProcessing(false);
        }
      })();
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsListening(true);
  }, [dispatchTranslatedPhrase]);

  const startListening = useCallback(async () => {
    setError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRecCtor) {
      try {
        // Request mic permission cleanly first
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());

        const recognition = new SpeechRecCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        setMode('speech-api');

        recognition.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const res = ev.results[i];
            const transcript = res[0]?.transcript || '';
            if (res.isFinal && transcript.trim()) {
              setInterimTranscript('');
              void dispatchTranslatedPhrase(transcript.trim());
            } else {
              interim += transcript;
            }
          }
          if (interim) setInterimTranscript(interim.trim());
        };

        recognition.onerror = (ev) => {
          const code = ev.error || 'speech-error';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setError('Microphone access blocked');
            setIsListening(false);
          } else {
            // Switch smoothly to MediaRecorder Gemini transcription if speech engine unavailable
            recognition.stop();
            recognitionRef.current = null;
            void startMediaRecorderFallback().catch((err) => {
              setError(err instanceof Error ? err.message : String(err));
              setIsListening(false);
            });
          }
        };

        recognition.onend = () => {
          setIsListening(false);
          setInterimTranscript('');
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        return;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setIsListening(false);
        return;
      }
    }

    try {
      await startMediaRecorderFallback();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setIsListening(false);
    }
  }, [dispatchTranslatedPhrase, startMediaRecorderFallback]);

  const toggleListening = useCallback(async () => {
    if (isListening) {
      stopListening();
    } else {
      await startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  return {
    isListening,
    isProcessing,
    mode,
    interimTranscript,
    lastTranslation,
    error,
    startListening,
    stopListening,
    toggleListening,
    translatePhrase: translateSpokenPhraseToCommand,
    executeSpokenPhrase: dispatchTranslatedPhrase,
  };
}
