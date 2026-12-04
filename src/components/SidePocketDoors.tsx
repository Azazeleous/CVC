import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Mic,
  MicOff,
  PanelLeftOpen,
  PanelRightOpen,
  RotateCcw,
  Send,
  Sparkles,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { useModularPacking, type MidCenterPanelId } from '../hooks/useModularPacking';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useVoiceCommandRouter } from '../hooks/useVoiceCommandRouter';
import { quantumHashMonitorBus } from '../modules/QuantumHashMonitorBus';
import {
  terminalVisualBus,
  type SentimentVisualState,
  type VisualTerminalOutput,
} from '../modules/TerminalVisualBus';
import { executeTerminalCommand } from '../utils/terminalCommandParser';

interface StaggeredTabDef {
  id: MidCenterPanelId;
  side: 'left' | 'right';
  label: string;
  accentClass: string;
  staggerPx: number;
}

const MID_POCKET_TABS: StaggeredTabDef[] = [
  {
    id: 'center-spatial-hud',
    side: 'left',
    label: 'Spatial FX',
    accentClass: 'border-cyan-400/50 text-cyan-200 hover:border-cyan-300',
    staggerPx: 0,
  },
  {
    id: 'center-sentiment-hud',
    side: 'left',
    label: 'AI Voice Field',
    accentClass: 'border-fuchsia-400/50 text-fuchsia-200 hover:border-fuchsia-300',
    staggerPx: 8,
  },
  {
    id: 'center-terminal-hud',
    side: 'right',
    label: 'Terminal CLI',
    accentClass: 'border-amber-400/50 text-amber-200 hover:border-amber-300',
    staggerPx: 6,
  },
];

export function SidePocketDoors() {
  const {
    leftIconsOpen,
    rightIconsOpen,
    toggleLeftIconsDoor,
    toggleRightIconsDoor,
    midPanelStates,
    activeSidePopout,
    toggleSidePopout,
    restoreMidPanel,
    closeSidePopout,
  } = useModularPacking();

  const { otaecoSonarEnabled, toggleOtaecoSonar, mappedCarrierMHz, soundBankHz } = useP2PAudioFM();
  const { isListening, lastTranslation, toggleListening } = useVoiceCommandRouter();

  const [sentiment, setSentiment] = useState<SentimentVisualState>(() =>
    terminalVisualBus.getSentiment()
  );
  const [outputs, setOutputs] = useState<readonly VisualTerminalOutput[]>(() =>
    terminalVisualBus.getVisualOutputs()
  );
  const [qhmEnabled, setQhmEnabled] = useState(() => quantumHashMonitorBus.isMonitorEnabled());
  const [sierpinskiOn, setSierpinskiOn] = useState(false);
  const [cliInput, setCliInput] = useState('');

  useEffect(() => {
    const unsubTerm = terminalVisualBus.subscribe(() => {
      setSentiment(terminalVisualBus.getSentiment());
      setOutputs(terminalVisualBus.getVisualOutputs());
    });
    const unsubQhm = quantumHashMonitorBus.subscribe(() => {
      setQhmEnabled(quantumHashMonitorBus.isMonitorEnabled());
    });
    return () => {
      unsubTerm();
      unsubQhm();
    };
  }, []);

  const leftPocketedTabs = MID_POCKET_TABS.filter(
    (t) => t.side === 'left' && midPanelStates[t.id] === 'pocketed'
  );
  const rightPocketedTabs = MID_POCKET_TABS.filter(
    (t) => t.side === 'right' && midPanelStates[t.id] === 'pocketed'
  );

  const handleToggleSierpinski = () => {
    const next = !sierpinskiOn;
    setSierpinskiOn(next);
    terminalVisualBus.getSystemHooks().setSierpinskiEnabled?.(next);
  };

  const handlePopoutCliSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cliInput.trim();
    if (!clean) return;
    setCliInput('');
    await executeTerminalCommand(clean);
  };

  return (
    <>
      {/* LEFT SIDE POCKET DOOR TRACK & STAGGERED STACKED TABS */}
      <div
        className={`fixed left-0 top-1/2 -translate-y-1/2 z-30 pointer-events-none flex items-center transition-transform duration-300 ease-out ${
          leftIconsOpen ? 'translate-x-0' : '-translate-x-[74px]'
        }`}
      >
        {/* Backing pocket housing aligned behind the 4 vertically stacked left icons */}
        <div className="pointer-events-auto w-[74px] h-[252px] rounded-r-2xl bg-black/80 border-y border-r border-cyan-500/30 backdrop-blur-xl shadow-[8px_0_28px_rgba(0,0,0,0.75)]" />

        {/* Left Staggered & Stacked Pocket Door Edge Tabs */}
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          {/* Icon Pocket Door Handle Tab */}
          <button
            type="button"
            onClick={toggleLeftIconsDoor}
            aria-expanded={leftIconsOpen}
            title={leftIconsOpen ? 'Retract Left Side Pocket Door' : 'Pop Out Left Side Tool Icons'}
            className="flex items-center gap-1.5 pl-2 pr-2.5 py-2 rounded-r-xl bg-black/88 border-y border-r border-cyan-400/45 text-cyan-200 hover:text-white hover:border-cyan-300 shadow-[4px_0_18px_rgba(0,0,0,0.65)] text-[11px] font-mono cursor-pointer transition-all"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="tracking-tight whitespace-nowrap">L-Rail</span>
            {leftIconsOpen ? (
              <ChevronLeft className="w-3 h-3 text-slate-400" />
            ) : (
              <ChevronRight className="w-3 h-3 text-cyan-300" />
            )}
          </button>

          {/* Faded Midpoint Center Panel Staggered Tabs (Left) */}
          {leftPocketedTabs.map((tab) => {
            const isActive = activeSidePopout === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => toggleSidePopout(tab.id)}
                style={{ marginLeft: `${tab.staggerPx}px` }}
                aria-expanded={isActive}
                title={`Peek & Pop Out ${tab.label}`}
                className={`flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-r-xl bg-slate-950/92 border-y border-r backdrop-blur-md text-[11px] font-mono cursor-pointer shadow-[4px_0_18px_rgba(0,0,0,0.6)] transition-all ${
                  tab.accentClass
                } ${isActive ? 'translate-x-1.5 bg-slate-900' : 'hover:translate-x-1'}`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT SIDE POCKET DOOR TRACK & STAGGERED STACKED TABS */}
      <div
        className={`fixed right-0 top-1/2 -translate-y-1/2 z-30 pointer-events-none flex flex-row-reverse items-center transition-transform duration-300 ease-out ${
          rightIconsOpen ? 'translate-x-0' : 'translate-x-[74px]'
        }`}
      >
        {/* Backing pocket housing aligned behind the 4 vertically stacked right icons */}
        <div className="pointer-events-auto w-[74px] h-[252px] rounded-l-2xl bg-black/80 border-y border-l border-emerald-500/30 backdrop-blur-xl shadow-[-8px_0_28px_rgba(0,0,0,0.75)]" />

        {/* Right Staggered & Stacked Pocket Door Edge Tabs */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {/* Icon Pocket Door Handle Tab */}
          <button
            type="button"
            onClick={toggleRightIconsDoor}
            aria-expanded={rightIconsOpen}
            title={rightIconsOpen ? 'Retract Right Side Pocket Door' : 'Pop Out Right Side Tool Icons'}
            className="flex items-center gap-1.5 pr-2 pl-2.5 py-2 rounded-l-xl bg-black/88 border-y border-l border-emerald-400/45 text-emerald-200 hover:text-white hover:border-emerald-300 shadow-[-4px_0_18px_rgba(0,0,0,0.65)] text-[11px] font-mono cursor-pointer transition-all"
          >
            {rightIconsOpen ? (
              <ChevronRight className="w-3 h-3 text-slate-400" />
            ) : (
              <ChevronLeft className="w-3 h-3 text-emerald-300" />
            )}
            <span className="tracking-tight whitespace-nowrap">R-Rail</span>
            <PanelRightOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </button>

          {/* Voice Nav Quick Trigger Tab */}
          <button
            type="button"
            onClick={() => {
              void toggleListening();
            }}
            style={{ marginRight: '10px' }}
            aria-pressed={isListening}
            title="Toggle Microphone Voice Command Navigation"
            className={`flex items-center gap-1.5 pr-2.5 pl-3 py-1.5 rounded-l-xl border-y border-l backdrop-blur-md text-[11px] font-mono cursor-pointer shadow-[-4px_0_18px_rgba(0,0,0,0.6)] transition-all ${
              isListening
                ? 'bg-red-950/90 border-red-400/70 text-red-200 -translate-x-1'
                : 'bg-slate-950/92 border-cyan-400/40 text-cyan-200 hover:border-cyan-300 hover:-translate-x-1'
            }`}
          >
            {isListening ? (
              <MicOff className="w-3 h-3 text-red-300 shrink-0" />
            ) : (
              <Mic className="w-3 h-3 text-cyan-300 shrink-0" />
            )}
            <span className="whitespace-nowrap">{isListening ? 'Voice On' : 'Voice Nav'}</span>
          </button>

          {/* Faded Midpoint Center Panel Staggered Tabs (Right) */}
          {rightPocketedTabs.map((tab) => {
            const isActive = activeSidePopout === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => toggleSidePopout(tab.id)}
                style={{ marginRight: `${tab.staggerPx}px` }}
                aria-expanded={isActive}
                title={`Peek & Pop Out ${tab.label}`}
                className={`flex items-center gap-1.5 pr-2.5 pl-3 py-1.5 rounded-l-xl bg-slate-950/92 border-y border-l backdrop-blur-md text-[11px] font-mono cursor-pointer shadow-[-4px_0_18px_rgba(0,0,0,0.6)] transition-all ${
                  tab.accentClass
                } ${isActive ? '-translate-x-1.5 bg-slate-900' : 'hover:-translate-x-1'}`}
              >
                <TerminalIcon className="w-3 h-3 shrink-0" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* PEEK-CLICK POP-OUT PANEL DRAWER (Left-Anchored for Spatial / AI Voice) */}
      {(activeSidePopout === 'center-spatial-hud' || activeSidePopout === 'center-sentiment-hud') && (
        <aside
          style={{ left: leftIconsOpen ? 104 : 36 }}
          className="fixed top-1/2 -translate-y-1/2 z-40 w-[340px] max-w-[82vw] rounded-2xl bg-slate-950/94 border border-cyan-400/40 backdrop-blur-2xl shadow-[0_18px_48px_rgba(0,0,0,0.85)] p-3.5 text-xs text-slate-100 transition-all duration-200"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2 font-mono text-cyan-200 font-semibold">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {activeSidePopout === 'center-spatial-hud'
                  ? 'Spatial Viewport Controls'
                  : 'AI Voice & Sentiment Field'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => restoreMidPanel(activeSidePopout)}
                title="Restore panel back to center viewport"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/30 text-[10px] font-mono cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Restore Center
              </button>
              <button
                type="button"
                onClick={closeSidePopout}
                aria-label="Close Pop-Out Drawer"
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {activeSidePopout === 'center-spatial-hud' ? (
            <div className="space-y-2 font-mono">
              <button
                type="button"
                onClick={handleToggleSierpinski}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                  sierpinskiOn
                    ? 'bg-red-500/20 border-red-400/50 text-red-200'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:border-cyan-400/40'
                }`}
              >
                <span>4D Sierpinski Shader</span>
                <span className="text-[10px]">{sierpinskiOn ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void toggleOtaecoSonar();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left cursor-pointer tabular-nums transition-colors ${
                  otaecoSonarEnabled
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:border-cyan-400/40'
                }`}
              >
                <span>Otaecosonar 963Hz</span>
                <span className="text-[10px] text-amber-300">
                  {mappedCarrierMHz.toFixed(1)} MHz · {soundBankHz.toFixed(0)} Hz
                </span>
              </button>

              <button
                type="button"
                onClick={() => quantumHashMonitorBus.toggleMonitorEnabled()}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                  qhmEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:border-emerald-400/40'
                }`}
              >
                <span>Quantum Hash Monitor 3D</span>
                <span className="text-[10px]">{qhmEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="uppercase font-semibold" style={{ color: sentiment.accentHex }}>
                  {sentiment.emotion}
                </span>
                <span className="text-slate-400">
                  Val {sentiment.valence.toFixed(2)} · Spd {sentiment.motionSpeed.toFixed(2)}x
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed bg-black/50 rounded-xl p-2.5 border border-white/10">
                {sentiment.aiVoiceTranscription}
              </p>
              {lastTranslation && (
                <div className="text-[10px] font-mono text-cyan-300 bg-cyan-500/10 rounded-lg p-2 border border-cyan-400/25">
                  Voice -&gt; {lastTranslation.command} ({lastTranslation.intent})
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      {/* PEEK-CLICK POP-OUT PANEL DRAWER (Right-Anchored for Terminal CLI) */}
      {activeSidePopout === 'center-terminal-hud' && (
        <aside
          style={{ right: rightIconsOpen ? 104 : 36 }}
          className="fixed top-1/2 -translate-y-1/2 z-40 w-[370px] max-w-[85vw] rounded-2xl bg-slate-950/94 border border-amber-400/40 backdrop-blur-2xl shadow-[0_18px_48px_rgba(0,0,0,0.85)] p-3.5 text-xs text-slate-100 transition-all duration-200"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2 font-mono text-amber-200 font-semibold">
              <TerminalIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>Pocket Terminal CLI</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => restoreMidPanel('center-terminal-hud')}
                title="Restore Terminal CLI back to center"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200 hover:bg-amber-500/30 text-[10px] font-mono cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Restore Center
              </button>
              <button
                type="button"
                onClick={closeSidePopout}
                aria-label="Close Pop-Out Terminal"
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-44 overflow-y-auto mb-2.5 font-mono text-[11px] bg-black/50 rounded-xl p-2 border border-white/10">
            {outputs.slice(-4).map((o) => (
              <div key={o.id} className="border-b border-white/5 last:border-b-0 pb-1 last:pb-0">
                <div className="text-cyan-300 font-semibold truncate">{o.title}</div>
                {o.body && (
                  <div className="text-slate-300 text-[10px] whitespace-pre-wrap line-clamp-3">
                    {o.body}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handlePopoutCliSubmit} className="flex items-center gap-1.5 font-mono">
            <input
              type="text"
              value={cliInput}
              onChange={(e) => setCliInput(e.target.value)}
              placeholder="dock telemetry, ls, mine prime..."
              className="flex-1 min-w-0 bg-black/80 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/25 border border-amber-400/50 text-amber-200 hover:bg-amber-500/35 cursor-pointer"
            >
              <Send className="w-3 h-3" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
