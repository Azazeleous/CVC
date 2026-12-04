import React, { useRef, useState } from 'react';
import {
  Terminal,
  Search,
  ShieldAlert,
  Cpu,
  Maximize2,
  Minimize2,
  Layers,
  RotateCcw,
  CheckCircle2,
  GripHorizontal,
} from 'lucide-react';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useModularPacking } from '../hooks/useModularPacking';
import type { CornerZone } from '../utils/modularPacking';

interface GselDualColumnToolbarProps {
  onOpenSettings?: () => void;
}

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

export function GselDualColumnToolbar({ onOpenSettings }: GselDualColumnToolbarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [columnFocus, setColumnFocus] = useState<'balanced' | 'left' | 'right'>('balanced');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [footerPopped, setFooterPopped] = useState(false);

  const { engine } = useP2PAudioFM();
  const fm = engine.sampleRealtimeMetrics();
  const {
    layout,
    getPanelLayout,
    togglePanel,
    doubleClickExpand,
    tripleClickFooterDock,
    setPanelMode,
    setPanelCorner,
    resizePanel,
  } = useModularPacking();

  const panelLayout = getPanelLayout('gsel-lanes');
  const isPortrait = layout.orientation === 'portrait';
  const dragStartRef = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null);

  const searchResults = [
    {
      title: 'USV-Nav491 Stratosphere Satcom Array',
      match: '99.98%',
      type: 'Satellite',
      desc: 'Active polar orbit telemetry stream with TPI drift correction.',
    },
    {
      title: 'Hubble Space Telescope Angular Alignment',
      match: '99.85%',
      type: 'Celestial',
      desc: 'Ground observatory to Hubble exact angular degree equant.',
    },
    {
      title: 'Quadraton Cell Topography Grid [360x180]',
      match: '99.42%',
      type: 'Topology',
      desc: 'Triangulated density mesh with D3 collision interpolation.',
    },
    {
      title: 'Coaxial Double-Braided Infinity Chain Beads',
      match: '98.90%',
      type: 'Neural',
      desc: 'Active bead count: 280 nodes along N/S bowcrosstie diamond.',
    },
    {
      title: 'Torsion Buffer Spring Slinky Resonance',
      match: '98.15%',
      type: 'Physics',
      desc: 'Z-axis torsion buffer with opposing +t vs -t polar pairs.',
    },
    {
      title: 'HAM & UHF Commercial Radio OTA Ingestion',
      match: '97.50%',
      type: 'Telecom',
      desc: 'Real-time audio sink synthesis synced with global runway controls.',
    },
  ].filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.desc.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleTopRightResizeStart = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startW: panelLayout.rect.width,
      startH: panelLayout.rect.height,
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!dragStartRef.current) return;
      const dx = moveEvent.clientX - dragStartRef.current.startX;
      const dy = dragStartRef.current.startY - moveEvent.clientY;
      resizePanel(
        'gsel-lanes',
        dragStartRef.current.startW + dx,
        dragStartRef.current.startH + dy
      );
    };

    const onPointerUp = () => {
      dragStartRef.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleTriggerSync = () => {
    setSyncMessage('Corrective protocol synced · Origin (0,0,0,0) locked');
    window.dispatchEvent(new CustomEvent('nexus-ripple', { detail: { type: 'prime' } }));
    setTimeout(() => setSyncMessage(null), 3500);
  };

  // Minimized corner icon state
  if (panelLayout.mode === 'minimized') {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('gsel-lanes')}
        onDoubleClick={() => doubleClickExpand('gsel-lanes')}
        style={{ left: x, top: y, width, height }}
        title="GSEL Telemetry Lanes & Search (Click: Terminal · Double-click: Dual Column)"
        aria-label="Open GSEL Telemetry Lanes"
        className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border border-cyan-500/40 text-cyan-300 hover:text-white hover:border-cyan-400 transition-all duration-300 backdrop-blur-md shadow-[0_0_16px_rgba(6,182,212,0.2)] cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <Terminal className="w-4 h-4 text-cyan-400" />
      </button>
    );
  }

  // Footer-docked tab peak/hide pop-out staggered state (via triple-click)
  if (panelLayout.mode === 'footer-docked') {
    const dock = layout.footerDockRect ?? {
      x: Math.round(layout.viewport.width * 0.2),
      y: layout.viewport.height - 44,
      width: Math.round(layout.viewport.width * 0.6),
      height: 44,
    };

    return (
      <div
        style={{ left: dock.x, width: dock.width }}
        className="fixed bottom-0 z-40 flex flex-col items-stretch font-mono text-xs transition-all duration-200"
      >
        {footerPopped && (
          <div className="mb-1 p-3 rounded-t-2xl bg-black/92 border border-cyan-500/40 backdrop-blur-xl shadow-2xl grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
            {searchResults.slice(0, 4).map((item, idx) => (
              <div
                key={item.title}
                className={`p-2 rounded-xl bg-slate-900/80 border border-slate-800 ${
                  idx % 2 === 1 ? 'sm:translate-y-1.5' : ''
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-white font-semibold truncate pr-2">{item.title}</span>
                  <span className="text-emerald-400 tabular-nums shrink-0">{item.match}</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">{item.desc}</div>
              </div>
            ))}
          </div>
        )}

        <div
          onClick={(e) => {
            if (e.detail === 3) {
              tripleClickFooterDock('gsel-lanes');
            } else if (e.detail === 2) {
              doubleClickExpand('gsel-lanes');
            } else {
              setFooterPopped((prev) => !prev);
            }
          }}
          style={{ height: dock.height }}
          className="px-4 rounded-t-2xl bg-black/90 border-t border-x border-cyan-500/40 text-cyan-300 cursor-pointer hover:text-white transition-all backdrop-blur-md shadow-[0_-5px_20px_rgba(0,255,204,0.2)] flex items-center justify-between gap-2 select-none"
          title="Click: Peak Pop-Out · Double-Click: Dual Column · Triple-Click: Undock"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate font-semibold">
              GSEL Footer Dock · Beads: 280 · {isPortrait ? 'Portrait' : 'Landscape'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelMode('gsel-lanes', 'minimized');
              }}
              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
              title="Minimize to corner"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Standard Terminal Printout Mode (expanded)
  if (panelLayout.mode === 'expanded') {
    const { x, y, width, height } = panelLayout.rect;
    return (
      <div
        style={{ left: x, top: y, width, maxHeight: height }}
        onClick={(e) => {
          if (e.detail === 3) tripleClickFooterDock('gsel-lanes');
        }}
        onDoubleClick={() => doubleClickExpand('gsel-lanes')}
        className="fixed z-30 flex flex-col p-4 rounded-2xl bg-black/88 border border-cyan-500/40 text-cyan-300 font-mono text-xs backdrop-blur-xl shadow-[0_0_24px_rgba(6,182,212,0.25)] transition-all duration-200 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-cyan-500/20 select-none cursor-pointer">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="font-bold text-cyan-300 truncate">
              GSEL Lanes · OTA / UHF / IR
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {CORNERS.map((c) => (
              <button
                key={c.zone}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPanelCorner('gsel-lanes', c.zone);
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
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
                doubleClickExpand('gsel-lanes');
              }}
              className="p-1 rounded hover:bg-white/10 text-cyan-300 hover:text-white"
              title="Double-click for Dual-Column Stair-Staggered Search"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelMode('gsel-lanes', 'minimized');
              }}
              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
              title="Minimize to corner"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5 text-[11px] text-slate-300 overflow-y-auto">
          <div className="flex items-center justify-between text-slate-400">
            <span>Carrier Frequency</span>
            <span className="text-cyan-300 tabular-nums">{fm.frequencyMHz.toFixed(2)} MHz</span>
          </div>
          <div>
            &gt; Infinity Rope Chain Bead Count:{' '}
            <span className="text-cyan-400 font-bold tabular-nums">280 Nodes</span>
          </div>
          <div>&gt; N/S Poles Anchored: Swiss Precision Barrel Tumbler Active</div>
          <div>&gt; Space Debris &amp; USV-Nav491 Orbit: Locked (SACL Nominal)</div>
          <div className="text-slate-400 pt-1">
            Double-click header for Dual-Column Search · Triple-click to Footer Dock.
          </div>
        </div>
      </div>
    );
  }

  // Dual-Column Stair-Staggered Sorted Search & Corrective Action Panel (dual-expanded)
  const { x, y, width, height } = panelLayout.rect;
  const gridColsClass =
    isPortrait || panelLayout.columns === 1
      ? 'flex flex-col gap-3'
      : columnFocus === 'left'
      ? 'grid grid-cols-[2fr_1fr] gap-4'
      : columnFocus === 'right'
      ? 'grid grid-cols-[1fr_2fr] gap-4'
      : 'grid grid-cols-2 gap-4';

  return (
    <div
      style={{ left: x, top: y, width, height }}
      onClick={(e) => {
        if (e.detail === 3) tripleClickFooterDock('gsel-lanes');
      }}
      className="fixed z-40 flex flex-col bg-black/94 border border-cyan-500/50 rounded-2xl backdrop-blur-2xl shadow-[0_0_50px_rgba(0,255,204,0.25)] p-4 sm:p-5 transition-all duration-200 overflow-hidden"
    >
      {/* Top-Right Drag Resize Handle */}
      <button
        type="button"
        onPointerDown={handleTopRightResizeStart}
        title="Drag to resize panel"
        aria-label="Drag to resize panel"
        className="absolute top-1.5 right-1.5 p-1 rounded cursor-nesw-resize text-cyan-400/70 hover:text-cyan-200 hover:bg-white/10"
      >
        <GripHorizontal className="w-3.5 h-3.5" />
      </button>

      {/* Header & Search */}
      <div
        onDoubleClick={() => doubleClickExpand('gsel-lanes')}
        className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-800 pr-6"
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-cyan-400 shrink-0" />
          <input
            type="text"
            placeholder="Search satellite telemetry, omnispider, or corpus..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs w-full max-w-sm focus:outline-none focus:border-cyan-400"
          />
          <span className="hidden sm:inline font-mono text-xs text-slate-400 whitespace-nowrap">
            Beads: <strong className="text-cyan-400 tabular-nums">280</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {CORNERS.map((c) => (
            <button
              key={c.zone}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelCorner('gsel-lanes', c.zone);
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
            onClick={() => tripleClickFooterDock('gsel-lanes')}
            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 hover:text-white font-mono text-[10px] whitespace-nowrap"
            title="Dock to footer tab bar"
          >
            DOCK
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white font-mono text-[10px] whitespace-nowrap"
            >
              MODULES
            </button>
          )}
          <button
            type="button"
            onClick={() => setPanelMode('gsel-lanes', 'minimized')}
            className="p-1.5 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 hover:text-white"
            title="Minimize to corner"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dual-Column Body (Auto-Adapts Landscape 2-Col vs Portrait Stacked) */}
      <div className={`flex-1 min-h-0 ${gridColsClass} overflow-hidden`}>
        {/* Left Column: Stair-Staggered Sorted Search Results */}
        <div
          onDoubleClick={() =>
            setColumnFocus((prev) => (prev === 'left' ? 'balanced' : 'left'))
          }
          className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1 sm:pr-2 border-b sm:border-b-0 sm:border-r border-slate-800/80 pb-2 sm:pb-0"
          title="Double-click column to resize focus"
        >
          <div className="font-mono text-xs font-bold text-cyan-400 mb-1 flex items-center justify-between select-none cursor-pointer">
            <span className="flex items-center gap-2">
              <Layers className="w-4 h-4" /> Stair-Staggered Results (Highest First)
            </span>
            <span className="text-[10px] text-slate-500">
              {isPortrait ? 'Portrait' : 'Landscape'}
            </span>
          </div>
          {searchResults.map((item, idx) => (
            <div
              key={item.title}
              className={`p-3 rounded-2xl bg-slate-900/80 border border-slate-800 font-mono text-xs transition-transform hover:border-cyan-500/40 ${
                idx % 2 === 0 ? 'ml-0 mr-3' : 'ml-4 mr-0'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold text-white truncate">{item.title}</span>
                <span className="text-emerald-400 font-bold tabular-nums shrink-0">
                  {item.match}
                </span>
              </div>
              <div className="text-slate-400 text-[11px] mb-1.5">{item.desc}</div>
              <div className="text-[10px] text-cyan-300">Sector · {item.type}</div>
            </div>
          ))}
        </div>

        {/* Right Column: Corrective Action Telemetry & Network Automation Pipeline */}
        <div
          onDoubleClick={() =>
            setColumnFocus((prev) => (prev === 'right' ? 'balanced' : 'right'))
          }
          className="flex-1 min-h-0 overflow-y-auto pl-0 sm:pl-2 space-y-3"
          title="Double-click column to resize focus"
        >
          <div className="font-mono text-xs font-bold text-amber-400 mb-1 flex items-center gap-2 select-none cursor-pointer">
            <ShieldAlert className="w-4 h-4" /> Corrective Action &amp; Network Pipeline
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-amber-500/30 font-mono text-xs space-y-2.5">
            <div className="text-amber-300 font-bold flex items-center justify-between">
              <span>Pipeline Status: Nominal</span>
              <span className="text-emerald-400 text-[10px]">Auto-Resolved</span>
            </div>
            <p className="text-slate-300 text-[11px] leading-relaxed">
              Telemetry deviation checked on USV-Nav491 TPI drift vector. Coaxial double-braided
              bowcrosstie alignment calibrated to origin{' '}
              <code className="text-cyan-400">(0.0.0.0)</code>.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleTriggerSync}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold text-[11px] hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Force Sync Telemetry
              </button>
              {syncMessage && (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {syncMessage}
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 font-mono text-xs space-y-1.5">
            <div className="text-cyan-400 font-bold">System Entropy &amp; Frequency Lock</div>
            <div className="text-slate-400 text-[11px]">
              Carrier Frequency:{' '}
              <span className="text-white tabular-nums">{fm.frequencyMHz.toFixed(2)} MHz</span>
            </div>
            <div className="text-slate-400 text-[11px]">
              Active Bead Count:{' '}
              <span className="text-cyan-400 font-bold tabular-nums">280 Nodes</span>
            </div>
            <div className="text-slate-400 text-[11px]">
              Quantum Mode: <span className="text-emerald-400">4D Spirograph Ray-Cast Ready</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
