import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Sigma,
  Sparkles,
} from 'lucide-react';
import { useModularPacking } from '../hooks/useModularPacking';
import { DYNAMIC_MATH_PRESETS } from '../modules/QuantumHashMathEngine';
import {
  quantumHashMonitorBus,
  type QuantumHashMonitorState,
} from '../modules/QuantumHashMonitorBus';
import { MiningRechartsPanel } from './MiningRechartsPanel';
import { GoldenSpacetimeBridgePanel } from './GoldenSpacetimeBridgePanel';
import { SearchableTwinIndexPanel } from './SearchableTwinIndexPanel';
import { goldenSpacetimeBridgeBus } from '../modules/GoldenSpacetimeBridgeEngine';
import { orbitalTwinLearningEngine } from '../modules/OrbitalTwinLearningEngine';

const CORNERS = [
  { zone: 'top-left' as const, label: 'TL' },
  { zone: 'top-right' as const, label: 'TR' },
  { zone: 'bottom-left' as const, label: 'BL' },
  { zone: 'bottom-right' as const, label: 'BR' },
];

export function QuantumHashMonitorOverlay() {
  const {
    getPanelLayout,
    togglePanel,
    doubleClickExpand,
    tripleClickFooterDock,
    setPanelMode,
    setPanelCorner,
  } = useModularPacking();

  const panelLayout = getPanelLayout('quantum-hash-monitor');
  const [state, setState] = useState<QuantumHashMonitorState>(() =>
    quantumHashMonitorBus.getState()
  );
  const [exprDraft, setExprDraft] = useState(
    () => quantumHashMonitorBus.getState().dbMetrics.dynamicPipeline.expression
  );
  const [stringDimDraft, setStringDimDraft] = useState(
    () => quantumHashMonitorBus.getState().dbMetrics.dynamicPipeline.stringDimension
  );
  const [astError, setAstError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'recharts' | 'index' | 'bridge' | 'calculus' | 'mathematica' | 'mining'
  >('index');
  const [twinMatchCount, setTwinMatchCount] = useState(
    () => orbitalTwinLearningEngine.getState().totalInverseMatches
  );
  const [sympPresetLabel, setSympPresetLabel] = useState(
    () => goldenSpacetimeBridgeBus.getState().fieldPreset
  );

  useEffect(() => {
    void quantumHashMonitorBus.ensureStarted();
    void orbitalTwinLearningEngine.ensureStarted();
    const unsubQ = quantumHashMonitorBus.subscribe(() => {
      const next = quantumHashMonitorBus.getState();
      setState(next);
    });
    const unsubTwin = orbitalTwinLearningEngine.subscribe(() => {
      setTwinMatchCount(orbitalTwinLearningEngine.getState().totalInverseMatches);
    });
    const unsubBridge = goldenSpacetimeBridgeBus.subscribe(() => {
      setSympPresetLabel(goldenSpacetimeBridgeBus.getState().fieldPreset);
    });
    return () => {
      unsubQ();
      unsubTwin();
      unsubBridge();
    };
  }, []);

  const svgPaths = useMemo(() => {
    const samples = state.calculusField.samples;
    if (samples.length < 2) {
      return { fxPath: '', dfPath: '', strPath: '', curvPath: '' };
    }
    const w = 420;
    const h = 132;
    const midY = h * 0.5;
    const mapX = (i: number) => (i / (samples.length - 1)) * w;
    const mapY = (val: number, scale: number) =>
      Math.max(6, Math.min(h - 6, midY - val * scale));

    const toPath = (extractor: (i: number) => number, scale: number) =>
      samples
        .map((_, i) => `${i === 0 ? 'M' : 'L'}${mapX(i).toFixed(1)},${mapY(extractor(i), scale).toFixed(1)}`)
        .join(' ');

    return {
      fxPath: toPath((i) => samples[i].fx, 18),
      dfPath: toPath((i) => samples[i].dfx, 5.5),
      strPath: toPath((i) => samples[i].stringWave, 24),
      curvPath: toPath((i) => samples[i].curvature - 1.2, 16),
    };
  }, [state.calculusField.samples]);

  const handleApplyDynamicCode = async () => {
    const res = await quantumHashMonitorBus.updateDynamicPipeline({
      id: 'custom-ast',
      name: 'Custom AST Expression',
      expression: exprDraft,
      stringDimension: stringDimDraft,
    });
    setAstError(res.ok ? null : res.error || 'Compilation error');
  };

  const handleSelectPreset = async (presetId: string) => {
    const preset = DYNAMIC_MATH_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setExprDraft(preset.expression);
    setStringDimDraft(preset.stringDimension);
    setAstError(null);
    await quantumHashMonitorBus.updateDynamicPipeline(preset);
  };

  if (panelLayout.mode === 'minimized') {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('quantum-hash-monitor')}
        onDoubleClick={() => doubleClickExpand('quantum-hash-monitor')}
        style={{ left: x, top: y, width, height }}
        title="Open Quantum Hash Monitor (39-Digit Prime, True Mining & Calculus)"
        aria-label="Open Quantum Hash Monitor"
        className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border border-emerald-400/45 text-emerald-300 hover:text-white hover:border-emerald-300 transition-all duration-300 backdrop-blur-md shadow-[0_0_20px_rgba(16,185,129,0.22)] cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <Sigma className="w-4 h-4" />
      </button>
    );
  }

  if (panelLayout.mode === 'footer-docked') {
    return null;
  }

  const { rect } = panelLayout;

  return (
    <section
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
      }}
      className="fixed z-30 flex flex-col rounded-2xl bg-slate-950/92 border border-emerald-400/35 backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.75)] text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div
        onDoubleClick={() => doubleClickExpand('quantum-hash-monitor')}
        onClick={(e) => {
          if (e.detail === 3) tripleClickFooterDock('quantum-hash-monitor');
        }}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/10 bg-black/50 select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sigma className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wide text-emerald-200 truncate">
            Quantum Hash Monitor
          </span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
            {state.dbMetrics.exponentialFactor.toFixed(2)}x DB · deg {state.dbMetrics.polynomialDegree}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {CORNERS.map((c) => (
            <button
              key={c.zone}
              type="button"
              onClick={() => setPanelCorner('quantum-hash-monitor', c.zone)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                panelLayout.corner === c.zone
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
              title={`Snap to ${c.zone}`}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => doubleClickExpand('quantum-hash-monitor')}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
            title={panelLayout.mode === 'dual-expanded' ? 'Restore panel' : 'Expand panel'}
          >
            {panelLayout.mode === 'dual-expanded' ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPanelMode('quantum-hash-monitor', 'minimized')}
            className="px-1.5 py-0.5 text-xs text-slate-400 hover:text-white cursor-pointer"
            title="Minimize to corner"
          >
            _
          </button>
        </div>
      </div>

      {/* Top Metrics Strip */}
      <div className="grid grid-cols-4 gap-2 px-3.5 py-2 border-b border-white/10 bg-black/30 text-[11px] font-mono tabular-nums shrink-0">
        <div>
          <div className="text-[10px] text-slate-400">Aggregate Rate</div>
          <div className="text-emerald-300 font-semibold">
            {state.aggregateHashRateHps.toLocaleString()} H/s
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">DB Total Hashes</div>
          <div className="text-cyan-300 font-semibold truncate">
            {BigInt(state.dbMetrics.totalHashesComputed).toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">PoW / Bands</div>
          <div className="text-amber-300 font-semibold">
            {state.dbMetrics.verifiedBlocks} blk / {state.dbMetrics.sparsebundleBands} bnd
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">Correlation</div>
          <div className="text-fuchsia-300 font-semibold">
            {(state.latestCorrelationScore * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* 39-Digit Prime Seed & Controls */}
      <div className="px-3.5 py-2 border-b border-white/10 flex items-center justify-between gap-2 bg-slate-900/50 shrink-0">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] text-slate-400">39-Digit Prime Entropy Seed (P39)</div>
          <div className="text-[11px] font-mono text-amber-200 truncate select-all">
            {state.dbMetrics.latestPrime39}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void quantumHashMonitorBus.regenerate39DigitPrime()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-500/15 border border-amber-400/40 text-amber-200 hover:bg-amber-500/25 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span>New P39</span>
          </button>
          <button
            type="button"
            onClick={() => quantumHashMonitorBus.setMiningActive(!state.miningActive)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
              state.miningActive
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-slate-800 border-white/15 text-slate-300'
            }`}
          >
            {state.miningActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{state.miningActive ? 'Pause' : 'Mine'}</span>
          </button>
        </div>
      </div>

      {/* Twin Memory & Symplectic Preset Inline Strip */}
      <div className="px-3.5 py-1 border-b border-white/10 bg-black/45 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-300 shrink-0">
        <span>A↔D(F) · B(F)↔C Matches: <strong className="text-emerald-300">{twinMatchCount}</strong></span>
        <span>Field: <strong className="text-cyan-300">{sympPresetLabel}</strong></span>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 px-3.5 py-1.5 border-b border-white/10 bg-black/40 text-xs overflow-x-auto shrink-0">
        {(
          [
            { id: 'index', label: 'Twin Index & 100ps' },
            { id: 'bridge', label: 'Symplectic & Audit' },
            { id: 'recharts', label: 'Recharts & Engrams' },
            { id: 'calculus', label: 'Calculus & String' },
            { id: 'mathematica', label: 'Mathematica AST' },
            { id: 'mining', label: 'DB Mining' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-xs">
        {activeTab === 'index' && <SearchableTwinIndexPanel />}
        {activeTab === 'recharts' && <MiningRechartsPanel qhmState={state} />}
        {activeTab === 'bridge' && <GoldenSpacetimeBridgePanel />}

        {activeTab === 'calculus' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-black/55 p-2.5">
              <div className="flex items-center justify-between text-[11px] mb-1.5 font-mono">
                <span className="text-slate-300">f(t) · f&apos;(t) · κ(t) · Calabi-Yau String</span>
                <span className="text-slate-400 tabular-nums">
                  {state.dbMetrics.dynamicPipeline.stringDimension}D Compactification
                </span>
              </div>
              <svg viewBox="0 0 420 132" className="w-full h-32 bg-slate-950/80 rounded-lg border border-white/5">
                <line x1="0" y1="66" x2="420" y2="66" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                <line x1="210" y1="0" x2="210" y2="132" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                <path d={svgPaths.curvPath} fill="none" stroke="#34d399" strokeWidth="1.2" strokeOpacity="0.6" />
                <path d={svgPaths.dfPath} fill="none" stroke="#f59e0b" strokeWidth="1.4" strokeOpacity="0.85" />
                <path d={svgPaths.strPath} fill="none" stroke="#e879f9" strokeWidth="1.5" strokeOpacity="0.88" />
                <path d={svgPaths.fxPath} fill="none" stroke="#22d3ee" strokeWidth="2" />
              </svg>
              <div className="grid grid-cols-4 gap-2 mt-2 text-[10px] font-mono tabular-nums text-slate-300">
                <div>
                  <span className="text-cyan-300">∫f(t)dt:</span> {state.calculusField.totalIntegral.toFixed(4)}
                </div>
                <div>
                  <span className="text-emerald-300">Peak κ:</span> {state.calculusField.peakCurvature.toFixed(3)}
                </div>
                <div>
                  <span className="text-fuchsia-300">E_str:</span> {state.calculusField.stringEnergy.toFixed(3)}
                </div>
                <div>
                  <span className="text-amber-300">H(P39):</span> {state.calculusField.spectralEntropy.toFixed(3)} b
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/40 p-2.5 font-mono text-[11px]">
              <div className="text-slate-400 text-[10px] mb-1">Latest Correlated SHA-256 Digest</div>
              <div className="text-cyan-300 break-all leading-relaxed">{state.latestHash}</div>
            </div>
          </div>
        )}

        {activeTab === 'mathematica' && (
          <div className="space-y-3">
            {/* Dynamic Code Structuring */}
            <div className="rounded-xl border border-white/10 bg-black/50 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Dynamic Code Structuring (Safe AST Kernel)
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {state.compiledAst.nodeCount} nodes · depth {state.compiledAst.depth}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {DYNAMIC_MATH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleSelectPreset(preset.id)}
                    className={`px-2 py-1 rounded text-[10px] border cursor-pointer transition-colors ${
                      state.dbMetrics.dynamicPipeline.id === preset.id
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>

              <textarea
                value={exprDraft}
                onChange={(e) => setExprDraft(e.target.value)}
                rows={2}
                spellCheck={false}
                className="w-full rounded-lg bg-slate-950 border border-white/15 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200 focus:outline-none focus:border-emerald-400"
                placeholder="f(t, x, k, p, exp, h) e.g. sin(t * p * pi) * cos(t * k)"
              />

              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
                  <span>String Dim:</span>
                  <input
                    type="number"
                    min={3}
                    max={26}
                    value={stringDimDraft}
                    onChange={(e) => setStringDimDraft(Math.max(3, Math.min(26, Number(e.target.value) || 10)))}
                    className="w-14 rounded bg-slate-950 border border-white/15 px-1.5 py-0.5 text-center text-emerald-300"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleApplyDynamicCode()}
                  className="px-3 py-1 rounded-md text-[11px] font-medium bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                >
                  Compile AST & Sync DB
                </button>
              </div>

              {astError && (
                <div className="text-[11px] text-red-400 font-mono">{astError}</div>
              )}

              <div className="text-[10px] font-mono text-slate-400 break-all bg-slate-950/70 rounded p-2 border border-white/5">
                Prefix AST: {state.compiledAst.prefixForm}
              </div>
            </div>

            {/* High-Integer BigInt Mathematica Evaluation */}
            <div className="rounded-xl border border-white/10 bg-black/50 p-2.5 font-mono text-[11px] space-y-1.5">
              <div className="text-slate-300 font-semibold">
                BigInt Polynomial Residue P(x) mod P39 (deg {state.mathematicaEval.degree})
              </div>
              <div className="text-amber-300 break-all">{state.mathematicaEval.polynomialResidue}</div>
              <div className="text-slate-400 text-[10px]">Fermat Generator g^(17·d) mod P39</div>
              <div className="text-cyan-300 break-all">{state.mathematicaEval.fermatGeneratorResidue}</div>
            </div>
          </div>
        )}

        {activeTab === 'mining' && (
          <div className="space-y-3">
            {/* Worker Instance Pool Scaler */}
            <div className="rounded-xl border border-white/10 bg-black/50 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-cyan-200 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" />
                  True WebCrypto Mining Instances ({state.dbMetrics.instanceCount}/8)
                </span>
                <span className="font-mono text-emerald-300 tabular-nums">
                  Batch Scale: {state.dbMetrics.exponentialFactor.toFixed(2)}x
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={state.dbMetrics.instanceCount}
                  onChange={(e) => void quantumHashMonitorBus.setInstanceCount(Number(e.target.value))}
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <span className="font-mono text-xs text-white w-8 text-right tabular-nums">
                  {state.dbMetrics.instanceCount}w
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono tabular-nums">
                {Array.from({ length: state.dbMetrics.instanceCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-white/10 bg-slate-950/70 px-2 py-1 text-slate-300"
                  >
                    <div className="text-slate-500">Worker #{idx}</div>
                    <div className="text-emerald-300">
                      {(state.workerRates[idx] || 0).toLocaleString()} H/s
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Blockchain Correlation Feed */}
            <div className="rounded-xl border border-white/10 bg-black/50 p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-fuchsia-400" />
                Live Blockchain Correlation Stream
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-[10px] tabular-nums">
                {state.recentBatches
                  .slice()
                  .reverse()
                  .slice(0, 10)
                  .map((b, i) => (
                    <div
                      key={`${b.workerId}-${b.nonce}-${i}`}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-950/70 border border-white/5"
                    >
                      <span className={b.blockFound ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
                        w{b.workerId} · #{b.nonce}
                      </span>
                      <span className="text-cyan-300 truncate">{b.hash.slice(0, 20)}...</span>
                      <span className="text-fuchsia-300 shrink-0">
                        {(b.correlationScore * 100).toFixed(1)}% · {b.leadingZeroBits}b
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
