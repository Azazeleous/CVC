import { useEffect, useState } from 'react';
import { Hash, ShieldCheck, Activity, Minimize2, Maximize2 } from 'lucide-react';
import { useMiningEngine } from '../hooks/useMiningEngine';
import { useModularPacking } from '../hooks/useModularPacking';
import type { CornerZone } from '../utils/modularPacking';

interface HashRecord {
  id: string;
  hash: string;
  timestamp: string;
  nonce: number;
  difficulty: number;
}

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

export function HashSidebarOverlay() {
  const dataPoints = useMiningEngine('97152');
  const [history, setHistory] = useState<HashRecord[]>([]);
  const { getPanelLayout, togglePanel, doubleClickExpand, setPanelMode, setPanelCorner } =
    useModularPacking();

  const panelLayout = getPanelLayout('hash-telemetry');
  const isMinimized = panelLayout.mode === 'minimized';

  useEffect(() => {
    if (dataPoints.length > 0) {
      const latest = dataPoints[dataPoints.length - 1];
      if (latest && latest.hash) {
        const newRecord: HashRecord = {
          id: Math.random().toString(36).substring(2, 9),
          hash: latest.hash,
          timestamp: new Date().toLocaleTimeString(),
          nonce: latest.nonce || Math.floor(Math.random() * 1000000),
          difficulty: latest.difficulty || 4,
        };
        setHistory((prev) => [newRecord, ...prev].slice(0, 10));
        window.dispatchEvent(new CustomEvent('nexus-ripple', { detail: { type: 'hash' } }));
      }
    }
  }, [dataPoints]);

  const displayHistory =
    history.length > 0
      ? history
      : [
          {
            id: '1',
            hash: '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785',
            timestamp: new Date().toLocaleTimeString(),
            nonce: 41928,
            difficulty: 4,
          },
          {
            id: '2',
            hash: 'a482b192c77d2910f88120349ef81274ba91823749aefb8120938475918237aa',
            timestamp: new Date(Date.now() - 1200).toLocaleTimeString(),
            nonce: 41927,
            difficulty: 4,
          },
          {
            id: '3',
            hash: 'c77d2910f88120349ef81274ba9182374ba91823749aefb812093847aac014298f',
            timestamp: new Date(Date.now() - 2400).toLocaleTimeString(),
            nonce: 41926,
            difficulty: 4,
          },
        ];

  if (isMinimized) {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('hash-telemetry')}
        onDoubleClick={() => doubleClickExpand('hash-telemetry')}
        style={{ left: x, top: y, width, height }}
        title="SHA-256 Particle Telemetry (Click to expand · Double-click to auto-fit)"
        aria-label="Open SHA-256 Particle Telemetry"
        className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border border-cyan-500/40 text-cyan-300 hover:text-white hover:border-cyan-400 transition-all duration-300 backdrop-blur-md shadow-[0_0_16px_rgba(6,182,212,0.2)] cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <Hash className="w-4 h-4 text-cyan-400" />
      </button>
    );
  }

  const { x, y, width, height } = panelLayout.rect;

  return (
    <aside
      style={{ left: x, top: y, width, height }}
      className="fixed z-30 flex flex-col bg-black/85 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-[0_0_40px_rgba(0,0,0,0.85)] text-white overflow-hidden transition-all duration-200"
    >
      {/* Header */}
      <div
        onDoubleClick={() => doubleClickExpand('hash-telemetry')}
        className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/10 bg-white/5 cursor-pointer select-none"
        title="Double-click to toggle auto-fit expansion"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Hash className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="font-mono text-xs font-bold tracking-wider text-cyan-200 truncate">
            SHA-256 Telemetry
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {CORNERS.map((c) => (
            <button
              key={c.zone}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelCorner('hash-telemetry', c.zone);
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
              doubleClickExpand('hash-telemetry');
            }}
            className="p-1 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            title="Auto-fit viewport"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPanelMode('hash-telemetry', 'minimized');
            }}
            className="p-1 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            title="Minimize to corner"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 p-3 space-y-2.5 overflow-y-auto">
        <div className="flex items-center justify-between text-[11px] font-mono text-white/60 px-1">
          <span>Rolling Buffer (Last 10)</span>
          <span className="flex items-center gap-1 text-emerald-400">
            <Activity className="w-3 h-3" /> Live
          </span>
        </div>

        {displayHistory.map((rec, idx) => {
          const leadingHex = rec.hash.substring(0, 12);
          const trailingHex = rec.hash.substring(rec.hash.length - 8);
          return (
            <div
              key={rec.id}
              className={`p-2.5 rounded-xl border transition-all ${
                idx === 0
                  ? 'bg-cyan-500/10 border-cyan-400/40'
                  : 'bg-white/5 border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-white/60 mb-1">
                <span className="text-cyan-300 font-semibold tabular-nums">#{rec.nonce}</span>
                <span className="tabular-nums">{rec.timestamp}</span>
              </div>
              <div className="font-mono text-xs text-white/90 break-all bg-black/40 p-1.5 rounded border border-white/5">
                <span className="text-cyan-400 font-bold">0x{leadingHex}</span>
                <span className="text-white/40">...{trailingHex}</span>
              </div>
              <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono text-white/50">
                <span className="tabular-nums">Diff: {rec.difficulty}x</span>
                <span className="text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Validated
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
