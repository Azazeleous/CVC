import { useEffect, useRef, useState } from 'react';
import {
  Folder,
  FileText,
  Mic,
  MicOff,
  Terminal as TerminalIcon,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Send,
  Loader2,
} from 'lucide-react';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useModularPacking } from '../hooks/useModularPacking';
import { useVoiceCommandRouter } from '../hooks/useVoiceCommandRouter';
import {
  terminalVisualBus,
  type SentimentVisualState,
  type VisualTerminalOutput,
} from '../modules/TerminalVisualBus';
import {
  executeTerminalCommand,
  runVoiceAudioTranscription,
  TERMINAL_BUILTIN_COMMANDS,
} from '../utils/terminalCommandParser';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio stream'));
    reader.readAsDataURL(blob);
  });
}

export function TerminalVisualStage() {
  const { setFrequencyMHz, setSoundBankBusHz, toggleOtaecoSonar } = useP2PAudioFM();
  const { midPanelStates, touchMidPanel, setMidPanelHeld, restoreMidPanel } = useModularPacking();
  const {
    isListening: voiceCmdListening,
    toggleListening: toggleVoiceCmdListening,
  } = useVoiceCommandRouter();

  const sentimentPanelState = midPanelStates['center-sentiment-hud'];
  const terminalPanelState = midPanelStates['center-terminal-hud'];

  const [terminalOnly, setTerminalOnly] = useState(() =>
    terminalVisualBus.isTerminalOnlyMode()
  );
  const [cwd, setCwd] = useState(() => terminalVisualBus.getCwd());
  const [outputs, setOutputs] = useState<readonly VisualTerminalOutput[]>(() =>
    terminalVisualBus.getVisualOutputs()
  );
  const [sentiment, setSentiment] = useState<SentimentVisualState>(() =>
    terminalVisualBus.getSentiment()
  );

  const [inputVal, setInputVal] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceSpeakEnabled, setVoiceSpeakEnabled] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const lastSpokenTsRef = useRef(0);

  useEffect(() => {
    terminalVisualBus.registerSystemHooks({
      setFrequencyMHz,
      setSoundBankBusHz,
      toggleOtaecoSonar: () => {
        void toggleOtaecoSonar();
      },
    });
  }, [setFrequencyMHz, setSoundBankBusHz, toggleOtaecoSonar]);

  useEffect(() => {
    return terminalVisualBus.subscribe(() => {
      setTerminalOnly(terminalVisualBus.isTerminalOnlyMode());
      setCwd(terminalVisualBus.getCwd());
      setOutputs(terminalVisualBus.getVisualOutputs());
      setSentiment(terminalVisualBus.getSentiment());
    });
  }, []);

  useEffect(() => {
    setMidPanelHeld('center-terminal-hud', isRecording || voiceCmdListening || sentiment.isAnalyzing);
    setMidPanelHeld('center-sentiment-hud', isRecording || voiceCmdListening || sentiment.isAnalyzing);
  }, [isRecording, voiceCmdListening, sentiment.isAnalyzing, setMidPanelHeld]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [outputs]);

  // Speak AI voice transcription when Speech toggle is enabled
  useEffect(() => {
    if (!voiceSpeakEnabled) return;
    if (sentiment.updatedAt <= lastSpokenTsRef.current) return;
    if (!sentiment.aiVoiceTranscription || sentiment.userInput === '') return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    lastSpokenTsRef.current = sentiment.updatedAt;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(sentiment.aiVoiceTranscription);
      utter.rate = Math.max(0.85, Math.min(1.25, 0.92 + sentiment.arousal * 0.28));
      utter.pitch = Math.max(0.8, Math.min(1.25, 0.96 + sentiment.valence * 0.16));
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  }, [sentiment, voiceSpeakEnabled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        restoreMidPanel('center-terminal-hud');
        terminalVisualBus.toggleTerminalOnlyMode();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [restoreMidPanel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    touchMidPanel('center-terminal-hud');
    const cmd = inputVal.trim();
    if (!cmd) return;
    setHistory((prev) => [...prev.slice(-49), cmd]);
    setHistoryIdx(-1);
    setInputVal('');
    await executeTerminalCommand(cmd);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      if (history.length === 0) return;
      e.preventDefault();
      const nextIdx = historyIdx < 0 ? history.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setInputVal(history[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      if (historyIdx < 0) return;
      e.preventDefault();
      if (historyIdx >= history.length - 1) {
        setHistoryIdx(-1);
        setInputVal('');
      } else {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setInputVal(history[nextIdx]);
      }
    } else if (e.key === 'Tab') {
      const val = inputVal.trim();
      if (!val || val.includes(' ')) return;
      const clean = val.startsWith('/') ? val.slice(1) : val;
      const match = TERMINAL_BUILTIN_COMMANDS.find((c) => c.startsWith(clean.toLowerCase()));
      if (match) {
        e.preventDefault();
        setInputVal(`${match} `);
      }
    }
  };

  const toggleVoiceCapture = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        void (async () => {
          const base64 = await blobToBase64(blob);
          await runVoiceAudioTranscription(base64, mimeType);
        })();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      terminalVisualBus.pushOutput({
        kind: 'error',
        title: 'Microphone Unavailable',
        body: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 sm:px-8 pt-16 pb-4"
      aria-label="Centralized Visual Terminal Output Container"
    >
      {/* Top-Center Projection: Live AI Voice Transcription & Sentiment Telemetry (Dwell Fades to Side Pocket Door) */}
      <div
        onMouseEnter={() => setMidPanelHeld('center-sentiment-hud', true)}
        onMouseLeave={() => setMidPanelHeld('center-sentiment-hud', false)}
        className={`w-full max-w-3xl mx-auto transition-all duration-700 ${
          sentimentPanelState === 'visible'
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <div
          className="px-4 py-2.5 rounded-xl bg-black/55 border border-white/10 transition-colors duration-300"
          style={{ borderColor: `${sentiment.accentHex}44` }}
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="font-semibold uppercase tracking-wider"
                style={{ color: sentiment.accentHex }}
              >
                {sentiment.emotion}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-300 truncate">{sentiment.summary}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-400 shrink-0">
              <span>Valence {sentiment.valence >= 0 ? `+${sentiment.valence.toFixed(2)}` : sentiment.valence.toFixed(2)}</span>
              <span aria-hidden="true">·</span>
              <span>Motion {sentiment.motionSpeed.toFixed(2)}x</span>
              {sentiment.isAnalyzing && (
                <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin" />
              )}
            </div>
          </div>

          <p className="mt-1.5 text-sm text-slate-100 leading-snug font-sans">
            {sentiment.aiVoiceTranscription}
          </p>
        </div>
      </div>

      {/* Bottom Area: Directed Terminal Output Stream inside Background Container + Single-Line CLI Prompt (Dwell Fades to Side Pocket Door) */}
      <div
        onMouseEnter={() => setMidPanelHeld('center-terminal-hud', true)}
        onMouseLeave={() => setMidPanelHeld('center-terminal-hud', false)}
        className={`w-full max-w-4xl mx-auto flex flex-col gap-2.5 transition-all duration-700 ${
          terminalPanelState === 'visible'
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        {outputs.length > 0 && (
          <div
            ref={scrollRef}
            className={`w-full overflow-y-auto px-4 py-3 rounded-xl bg-black/62 border border-white/10 font-mono text-xs space-y-2.5 transition-all ${
              terminalOnly ? 'max-h-[42vh]' : 'max-h-40'
            }`}
          >
            {outputs.map((item) => (
              <div
                key={item.id}
                className="border-b border-white/5 last:border-b-0 pb-2 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      item.kind === 'error'
                        ? 'text-red-400'
                        : item.kind === 'ai-voice'
                          ? 'text-cyan-200'
                          : item.kind === 'command'
                            ? 'text-amber-300'
                            : 'text-cyan-300'
                    }`}
                    style={item.accentHex ? { color: item.accentHex } : undefined}
                  >
                    {item.title}
                  </span>
                  <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                    {new Date(item.ts).toLocaleTimeString()}
                  </span>
                </div>

                {item.entries && item.entries.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.entries.map((entry) => (
                      <button
                        key={entry.path}
                        type="button"
                        onClick={() => {
                          void executeTerminalCommand(
                            entry.kind === 'dir' ? `cd "${entry.path}"` : `cat "${entry.path}"`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 border border-white/10 text-[11px] transition-colors cursor-pointer"
                      >
                        {entry.kind === 'dir' ? (
                          <Folder className="w-3 h-3 text-amber-300 shrink-0" />
                        ) : (
                          <FileText className="w-3 h-3 text-cyan-300 shrink-0" />
                        )}
                        <span>{entry.name}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  item.body && (
                    <pre className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-200/90 leading-relaxed font-mono">
                      {item.body}
                    </pre>
                  )
                )}
              </div>
            ))}
          </div>
        )}

        {/* Terminal Command Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 rounded-xl bg-black/82 border border-cyan-500/35 shadow-[0_8px_32px_rgba(0,0,0,0.75)] font-mono text-xs"
        >
          <div className="flex items-center gap-1.5 text-cyan-300 shrink-0 max-w-[180px]">
            <TerminalIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate text-[11px]">{cwd}</span>
            <span className="text-slate-500">$</span>
          </div>

          <input
            ref={inputRef}
            type="text"
            value={inputVal}
            onFocus={() => setMidPanelHeld('center-terminal-hud', true)}
            onBlur={() => setMidPanelHeld('center-terminal-hud', false)}
            onChange={(e) => {
              touchMidPanel('center-terminal-hud');
              setInputVal(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Command (ls, cd, cat, dock telemetry, sys) or speak for voice nav..."
            aria-label="Terminal command or AI prompt"
            className="flex-1 min-w-[180px] bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none text-xs"
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void toggleVoiceCmdListening();
              }}
              aria-pressed={voiceCmdListening}
              title={voiceCmdListening ? 'Stop Voice Command Navigation' : 'Navigate System & GSEL Dock by Voice'}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                voiceCmdListening
                  ? 'bg-emerald-600/30 border-emerald-400 text-emerald-200'
                  : 'bg-white/5 border-white/15 text-slate-300 hover:text-white hover:border-emerald-400/50'
              }`}
            >
              {voiceCmdListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{voiceCmdListening ? 'Nav Mic On' : 'Voice Nav'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void toggleVoiceCapture();
              }}
              aria-pressed={isRecording}
              title={isRecording ? 'Stop Voice Recording & Transcribe' : 'Record Voice for AI Transcription & Sentiment'}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                isRecording
                  ? 'bg-red-600/30 border-red-400 text-red-200'
                  : 'bg-white/5 border-white/15 text-slate-300 hover:text-white hover:border-cyan-400/50'
              }`}
            >
              {isRecording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isRecording ? 'Stop Voice' : 'Voice'}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceSpeakEnabled((prev) => !prev)}
              aria-pressed={voiceSpeakEnabled}
              title={voiceSpeakEnabled ? 'Mute AI Spoken Voice' : 'Speak AI Voice Transcriptions'}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                voiceSpeakEnabled
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-white/5 border-white/15 text-slate-400 hover:text-white'
              }`}
            >
              {voiceSpeakEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => terminalVisualBus.toggleTerminalOnlyMode()}
              aria-pressed={terminalOnly}
              title="Toggle Terminal-Only Interface Mode (Ctrl+`)"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                terminalOnly
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                  : 'bg-white/5 border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              {terminalOnly ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{terminalOnly ? 'Full Workspace' : 'Terminal Only'}</span>
            </button>

            <button
              type="submit"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 text-[11px] whitespace-nowrap transition-colors cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>Run</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
