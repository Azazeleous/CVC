import { useEffect, useState } from 'react';
import {
  Terminal,
  Layers,
  Globe,
  DollarSign,
  Minimize2,
  Maximize2,
  Mic,
  MicOff,
  Loader2,
} from 'lucide-react';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useModularPacking } from '../hooks/useModularPacking';
import { useVoiceCommandRouter } from '../hooks/useVoiceCommandRouter';
import {
  nexusNodeTunnelBus,
  type BeadChainCounterStats,
} from '../modules/NexusNodeTunnelBus';
import { terminalVisualBus } from '../modules/TerminalVisualBus';
import { FmOscilloscope } from './FmOscilloscope';
import type { CornerZone } from '../utils/modularPacking';

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

export function GselTerminalDock() {
  const [activeTab, setActiveTab] = useState<'telemetry' | 'collision' | 'commodities'>('telemetry');
  const { engine } = useP2PAudioFM();
  const [beadStats, setBeadStats] = useState<BeadChainCounterStats>(() =>
    nexusNodeTunnelBus.getBeadChainStats()
  );
  const [, setLiveTick] = useState(0);
  const { getPanelLayout, togglePanel, doubleClickExpand, setPanelMode, setPanelCorner } =
    useModularPacking();

  const {
    isListening,
    isProcessing,
    interimTranscript,
    lastTranslation,
    error: voiceError,
    toggleListening,
  } = useVoiceCommandRouter({
    onTabSelected: setActiveTab,
  });

  const panelLayout = getPanelLayout('gsel-dock');
  const isMinimized = panelLayout.mode === 'minimized';

  useEffect(() => {
    terminalVisualBus.registerSystemHooks({
      setGselDockTab: setActiveTab,
    });
  }, []);

  useEffect(() => {
    if (isMinimized) return;
    setBeadStats(nexusNodeTunnelBus.getBeadChainStats());
    return nexusNodeTunnelBus.subscribeBeadStats(() => {
      setBeadStats(nexusNodeTunnelBus.getBeadChainStats());
      setLiveTick((t) => (t + 1) % 10000);
    });
  }, [isMinimized]);

  const fm = engine.sampleRealtimeMetrics();

  if (isMinimized) {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('gsel-dock')}
        onDoubleClick={() => doubleClickExpand('gsel-dock')}
        style={{ left: x, top: y, width, height }}
        className={`group fixed z-40 flex items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 via-black to-amber-500/20 border border-cyan-400/60 text-cyan-300 hover:text-white hover:border-amber-400 shadow-[0_0_20px_rgba(0,255,204,0.25)] transition-all duration-300 cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
        title="Open GSEL Terminal Dock & Global Logistics Matrix"
        aria-label="Open GSEL Terminal Dock"
      >
        <span className="font-mono font-bold text-base tracking-tighter bg-gradient-to-r from-cyan-400 to-amber-400 bg-clip-text text-transparent group-hover:scale-110 transition-transform">
          G
        </span>
      </button>
    );
  }

  const { x, y, width, height } = panelLayout.rect;
  const ropePct = Math.round((beadStats.activeBeadCount / beadStats.totalBeads) * 100);
  const wedgePct = Math.round(
    (beadStats.bloodRedWedgeActive / beadStats.bloodRedWedgeTotal) * 100
  );
  const mirrorPct = Math.round(
    (beadStats.bloodRedMirrorActive / beadStats.bloodRedMirrorTotal) * 100
  );

  return (
    <div
      style={{ left: x, top: y, width, height }}
      className="fixed z-40 flex flex-col bg-black/92 border border-cyan-500/40 rounded-2xl backdrop-blur-xl shadow-[0_-10px_40px_rgba(0,0,0,0.85)] transition-all duration-200 overflow-hidden"
    >
      {/* Dock Header */}
      <div
        onDoubleClick={() => doubleClickExpand('gsel-dock')}
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/70 select-none cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="font-mono text-xs font-bold tracking-wider text-cyan-300 truncate">
            GSEL // Global Telecom &amp; Commodity Dock
          </span>
        </div>

        {/* Tabs + Corner Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveTab('telemetry');
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs transition-colors whitespace-nowrap ${
              activeTab === 'telemetry'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Telemetry
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveTab('collision');
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs transition-colors whitespace-nowrap ${
              activeTab === 'collision'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Collision Map
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveTab('commodities');
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs transition-colors whitespace-nowrap ${
              activeTab === 'commodities'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Freight &amp; Commodities
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleListening();
            }}
            aria-pressed={isListening}
            title="Speak phrases to navigate GSEL Terminal Dock & System Commands"
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors whitespace-nowrap cursor-pointer ${
              isListening
                ? 'bg-red-500/25 border-red-400/60 text-red-200'
                : 'bg-white/5 border-white/15 text-slate-300 hover:text-white hover:border-cyan-400/50'
            }`}
          >
            {isProcessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            ) : isListening ? (
              <MicOff className="w-3.5 h-3.5 text-red-300" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-cyan-300" />
            )}
            <span>{isListening ? 'Voice Nav On' : 'Voice Nav'}</span>
          </button>

          <div className="flex items-center gap-1 ml-2">
            {CORNERS.map((c) => (
              <button
                key={c.zone}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPanelCorner('gsel-dock', c.zone);
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                  panelLayout.corner === c.zone
                    ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                    : 'border-white/10 text-white/50 hover:text-white'
                }`}
                title={`Snap to ${c.zone}`}
              >
                {c.label}
              </button>
            ))}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                doubleClickExpand('gsel-dock');
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Auto-fit viewport"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelMode('gsel-dock', 'minimized');
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Minimize to corner"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Live Voice-to-Terminal Command Translation Strip */}
      {(isListening || isProcessing || interimTranscript || lastTranslation || voiceError) && (
        <div className="px-4 py-1.5 border-b border-slate-800/80 bg-cyan-950/25 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-cyan-300 font-semibold shrink-0">
              {isListening ? 'MIC LIVE' : 'VOICE NAV'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-200 truncate">
              {interimTranscript
                ? `Hearing: "${interimTranscript}"`
                : lastTranslation
                  ? `"${lastTranslation.phrase}" -> ${lastTranslation.command} (${lastTranslation.intent})`
                  : 'Say "telemetry", "collision map", "commodities", "tune 98.5", or "list files"...'}
            </span>
          </div>
          {voiceError && <span className="text-red-400 shrink-0">{voiceError}</span>}
        </div>
      )}

      {/* Real-time 280-Bead Infinity Rope & 35 Blood-Red Wedge Particle Counter Bar */}
      <div
        className="px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/45 grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs"
        aria-live="polite"
      >
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] text-slate-300 font-medium">
              280-Bead Infinity Rope Active Count
            </span>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-sm font-bold text-cyan-300">
                {beadStats.activeBeadCount} / {beadStats.totalBeads}
              </span>
              <span className="text-[11px] text-slate-400">{ropePct}%</span>
            </div>
          </div>
          <div className="w-full h-1.5 bg-slate-800/90 rounded-sm overflow-hidden">
            <div
              style={{ width: `${Math.min(100, Math.max(0, ropePct))}%` }}
              className="h-full bg-cyan-400 transition-all duration-150"
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
            <span>{beadStats.activeOrbDrivers}/256 Orb Drivers</span>
            <span aria-hidden="true">·</span>
            <span>{beadStats.activeScanVectors}/24 Scan Vectors</span>
            <span aria-hidden="true">·</span>
            <span className="text-cyan-300/90">
              Sweep #{beadStats.rollingCursorStart}–#{beadStats.rollingCursorEnd}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="inline-block w-2.5 h-2.5 rounded-xs bg-red-600 shrink-0"
              />
              <span className="text-[11px] text-slate-300 font-medium truncate">
                35 Blood-Red Wedge Beads (45° Chalice)
              </span>
            </div>
            <div className="flex items-baseline gap-2 tabular-nums shrink-0">
              <span className="text-sm font-bold text-red-400">
                {beadStats.bloodRedWedgeActive} / {beadStats.bloodRedWedgeTotal}
              </span>
              <span className="text-[11px] text-slate-400">{wedgePct}%</span>
            </div>
          </div>
          <div className="w-full h-1.5 bg-slate-800/90 rounded-sm overflow-hidden flex">
            <div
              style={{ width: `${Math.min(100, Math.max(0, wedgePct))}%` }}
              className="h-full bg-red-600 transition-all duration-150"
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
            <span className="text-red-300/90">Chalice #211–#245</span>
            <span aria-hidden="true">·</span>
            <span>
              Mirror Spear #246–#280: {beadStats.bloodRedMirrorActive}/35 ({mirrorPct}%)
            </span>
          </div>
        </div>
      </div>

      {/* Dock Content Body */}
      <div className="flex-1 p-4 overflow-y-auto font-mono text-xs">
        {activeTab === 'telemetry' && (
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 mb-1 text-[11px]">FM Carrier Freq</div>
                <div className="text-lg font-bold text-cyan-400 tabular-nums">
                  {fm.frequencyMHz.toFixed(3)} MHz
                </div>
                <div className="text-[10px] text-emerald-400 mt-1">Phase Lock Active</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 mb-1 text-[11px]">RMS Signal Energy</div>
                <div className="text-lg font-bold text-amber-400 tabular-nums">
                  {(fm.rms * 100).toFixed(2)}%
                </div>
                <div className="text-[10px] text-slate-400 mt-1">Audio Ingest Active</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 mb-1 text-[11px]">Origin XYZW Matrix</div>
                <div className="text-sm font-bold text-cyan-200 tabular-nums">
                  (0.000, 0.000, 0.000, 0.000)
                </div>
                <div className="text-[10px] text-cyan-400 mt-1">Anchor [1,1] Verified</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 mb-1 text-[11px]">Barometric Pressure</div>
                <div className="text-lg font-bold text-emerald-400 tabular-nums">1013.25 hPa</div>
                <div className="text-[10px] text-slate-400 mt-1">CO2 Index: 418.5 ppm</div>
              </div>
            </div>
            <FmOscilloscope />
          </div>
        )}

        {activeTab === 'collision' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-2 text-slate-400 border-b border-slate-800 pb-2 text-[11px]">
              <span>Quadraton Cell</span>
              <span>Safety Margin</span>
              <span>Collision Risk</span>
              <span>Coprime Exp Key</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-cyan-300 py-1 border-b border-slate-900">
              <span>Sector Alpha-01 [N/S Ley]</span>
              <span className="text-emerald-400 tabular-nums">99.98%</span>
              <span className="text-emerald-400 tabular-nums">0.00012%</span>
              <span className="text-amber-400 tabular-nums">7919 ^ 104729</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-cyan-300 py-1 border-b border-slate-900">
              <span>Sector Beta-04 [Equator]</span>
              <span className="text-emerald-400 tabular-nums">99.85%</span>
              <span className="text-amber-400 tabular-nums">0.00410%</span>
              <span className="text-amber-400 tabular-nums">104729 ^ 7919</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-cyan-300 py-1">
              <span>Sector Gamma-12 [Polar]</span>
              <span className="text-emerald-400 tabular-nums">99.99%</span>
              <span className="text-emerald-400 tabular-nums">0.00001%</span>
              <span className="text-amber-400 tabular-nums">65537 ^ 331</span>
            </div>
          </div>
        )}

        {activeTab === 'commodities' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-2 text-slate-400 border-b border-slate-800 pb-2 text-[11px]">
              <span>Commodity / Freight Route</span>
              <span>Capacity</span>
              <span>Avg Weight</span>
              <span>Status</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-amber-300 py-1 border-b border-slate-900">
              <span>Global Freight 804 [B-777F]</span>
              <span className="tabular-nums">94.2% Max</span>
              <span className="tabular-nums">112.4 T</span>
              <span className="text-emerald-400">On Time</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-amber-300 py-1 border-b border-slate-900">
              <span>Ag Cargo #AG-992 [Wheat/Soy]</span>
              <span className="tabular-nums">88.0% Max</span>
              <span className="tabular-nums">240.8 T</span>
              <span className="text-emerald-400">On Time</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-amber-300 py-1">
              <span>Maritime Rail [Z-Axis]</span>
              <span className="tabular-nums">96.5% Max</span>
              <span className="tabular-nums">1,450.0 T</span>
              <span className="text-emerald-400">Nominal</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
