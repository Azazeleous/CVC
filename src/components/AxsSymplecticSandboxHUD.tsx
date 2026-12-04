import * as d3 from 'd3';
import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  affineTorusBasisBus,
  type AffineTorusAuditSnapshot,
  type EnvelopeModeId,
  type SpiralCurveMode,
} from '../modules/AffineTorusBasisEngine';
import {
  exportTrajectoryCsv,
  exportTrajectoryJson,
  goldenSpacetimeBridgeBus,
  simulateRadialRotationTrajectory,
  type GoldenSpacetimeBridgeState,
} from '../modules/GoldenSpacetimeBridgeEngine';
import type {
  GaugeMode,
  MagneticFieldPresetId,
  SolverMethodId,
} from '../modules/SymplecticRouthianKernel';
import { FractalFloorSundialLensModal } from './FractalFloorSundialOverlay';

const SOLVER_OPTIONS: Array<{ id: SolverMethodId; short: string }> = [
  { id: 'routhian', short: 'ROUTHIAN' },
  { id: 'boris', short: 'BORIS' },
  { id: 'rk4', short: 'RK4' },
];

const FIELD_PRESETS: Array<{ id: MagneticFieldPresetId; label: string }> = [
  { id: 'uniform-axial', label: 'Uniform B_z' },
  { id: 'gradient-trap', label: 'Gradient Trap' },
  { id: 'magnetic-dipole', label: 'Dipole' },
];

const ENVELOPE_MODES: Array<{ id: EnvelopeModeId; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'exponential', label: 'Exponential' },
  { id: 'torsion-oscillator', label: 'Torsion' },
  { id: 'adiabatic-power', label: 'Adiabatic' },
];

const SPIRAL_MODES: Array<{ id: SpiralCurveMode; label: string }> = [
  { id: 'epitrochoid', label: 'Epitrochoid' },
  { id: 'archimedean', label: 'Archimedean' },
  { id: 'ulam-prime', label: 'Ulam Prime' },
  { id: 'golden-log', label: 'Golden Log' },
];

interface AxsSymplecticSandboxHUDProps {
  onOpenDashboardTab?: (tab: 'anomaly' | 'sync' | 'google' | 'twin' | 'pow') => void;
}

export function AxsSymplecticSandboxHUD({ onOpenDashboardTab }: AxsSymplecticSandboxHUDProps) {
  const [bridge, setBridge] = useState<GoldenSpacetimeBridgeState>(() =>
    goldenSpacetimeBridgeBus.getState()
  );
  const [affineAudit, setAffineAudit] = useState<AffineTorusAuditSnapshot>(() =>
    affineTorusBasisBus.getSnapshot()
  );
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'poincare' | 'affine'>('poincare');
  const [sundialLensOpen, setSundialLensOpen] = useState(false);

  useEffect(() => {
    const unsubBridge = goldenSpacetimeBridgeBus.subscribe(() => {
      setBridge(goldenSpacetimeBridgeBus.getState());
    });
    const unsubAffine = affineTorusBasisBus.subscribe(() => {
      setAffineAudit(affineTorusBasisBus.getSnapshot());
    });
    return () => {
      unsubBridge();
      unsubAffine();
    };
  }, []);

  const live = bridge.liveSandbox;
  const activeSolver = bridge.activeSolver;
  const gaugeMode = bridge.gaugeMode;

  const poincarePlot = useMemo(() => {
    const pts = live.poincarePunctures;
    const w = 396;
    const h = 116;
    const rVals = pts.map((p) => p.r);
    const prVals = pts.map((p) => p.pr);
    const rExtent = d3.extent(rVals) as [number, number] | [undefined, undefined];
    const prExtent = d3.extent(prVals) as [number, number] | [undefined, undefined];

    const rMin = Math.min(live.rMinBound, rExtent[0] ?? 0.9, 0.85);
    const rMax = Math.max(live.rMaxBound, rExtent[1] ?? 2.8, 2.75);
    const prAbs = Math.max(1.25, Math.abs(prExtent[0] ?? 0), Math.abs(prExtent[1] ?? 0));

    const xScale = d3.scaleLinear().domain([rMin * 0.9, rMax * 1.06]).range([26, w - 14]);
    const yScale = d3.scaleLinear().domain([-prAbs * 1.15, prAbs * 1.15]).range([h - 16, 12]);

    // Group punctures by excitation shell to show distinct KAM invariant curves
    const shells = new Map<number, Array<{ x: number; y: number }>>();
    pts.forEach((p) => {
      const mapped = { x: xScale(p.r), y: yScale(p.pr) };
      const arr = shells.get(p.shellId) ?? [];
      arr.push(mapped);
      shells.set(p.shellId, arr);
    });

    const curR =
      activeSolver === 'routhian'
        ? live.sr
        : activeSolver === 'boris'
          ? Math.hypot(live.bx[0], live.bx[1])
          : Math.hypot(live.rx[0], live.rx[1]);

    let curPr = live.spr;
    if (activeSolver === 'boris') {
      const rb = Math.max(1e-6, curR);
      curPr = (live.bx[0] * live.bvCentered[0] + live.bx[1] * live.bvCentered[1]) / rb;
    } else if (activeSolver === 'rk4') {
      const rr = Math.max(1e-6, curR);
      curPr = live.rp[0] * (live.rx[0] / rr) + live.rp[1] * (live.rx[1] / rr);
    }

    return {
      shells: Array.from(shells.entries()),
      rMinX: xScale(live.rMinBound),
      rMaxX: xScale(live.rMaxBound),
      zeroY: yScale(0),
      liveDot: { x: xScale(curR), y: yScale(curPr) },
    };
  }, [live, activeSolver]);

  const toggleGauge = () => {
    const next: GaugeMode = gaugeMode === 'symmetric' ? 'landau' : 'symmetric';
    goldenSpacetimeBridgeBus.setBridgeFieldParams({ gaugeMode: next });
  };

  const activeRow = live.conservationRows.find((r) =>
    activeSolver === 'routhian'
      ? r.method.startsWith('Symplectic')
      : activeSolver === 'boris'
        ? r.method.startsWith('Boris')
        : r.method.startsWith('RK4')
  ) ?? live.conservationRows[0];

  const bishopOrthoErr = Math.abs(
    live.bishopT[0] * live.bishopN1[0] +
      live.bishopT[1] * live.bishopN1[1] +
      live.bishopT[2] * live.bishopN1[2]
  );

  return (
    <>
      {/* Top-Left AXS Core Platform Sandbox Header Controls */}
      <header className="fixed top-4 left-4 z-30 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-slate-950/92 border border-white/15 text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,0.72)] max-w-[calc(100vw-2rem)]">
        <span className="text-xs font-semibold tracking-tight text-cyan-200 whitespace-nowrap shrink-0">
          AXS Core Sandbox
        </span>

        <span aria-hidden="true" className="text-slate-600 text-xs">
          ·
        </span>

        {/* SOLVER: ROUTHIAN | BORIS | RK4 */}
        <div
          role="group"
          aria-label="Symplectic Solver Selector"
          className="flex items-center gap-1 bg-black/60 p-0.5 rounded-lg border border-white/10"
        >
          {SOLVER_OPTIONS.map((opt) => {
            const active = activeSolver === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => goldenSpacetimeBridgeBus.setActiveSolver(opt.id)}
                className={`px-2 py-1 rounded text-[10px] font-mono font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/55'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                SOLVER: {opt.short}
              </button>
            );
          })}
        </div>

        {/* GAUGE: SYMMETRIC <-> LANDAU */}
        <button
          type="button"
          onClick={toggleGauge}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-medium border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
            gaugeMode === 'symmetric'
              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
              : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
          }`}
          title="Discrete U(1) gauge transform A -> A + nabla chi, p -> p + q nabla chi"
        >
          GAUGE: {gaugeMode === 'symmetric' ? 'SYMMETRIC' : 'LANDAU'}
        </button>

        <div className="hidden xl:flex items-center gap-2 text-[10px] font-mono tabular-nums text-slate-300 whitespace-nowrap">
          <span>
            ν = <strong className="text-violet-300">{live.windingNu.toFixed(3)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            relErr(L){' '}
            <strong className="text-emerald-300">
              {activeRow.relErrLCanZ.toExponential(1)}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            relErr(E){' '}
            <strong className="text-cyan-300">
              {activeRow.relErrEnergy.toExponential(1)}
            </strong>
          </span>
        </div>
        {onOpenDashboardTab && (
          <div className="flex items-center gap-1 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={() => onOpenDashboardTab('anomaly')}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold bg-fuchsia-500/15 border border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/25 cursor-pointer whitespace-nowrap"
            >
              MATRIX
            </button>
            <button
              type="button"
              onClick={() => onOpenDashboardTab('sync')}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap"
            >
              GATEWAY
            </button>
            <button
              type="button"
              onClick={() => onOpenDashboardTab('google')}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
            >
              GOOGLE HUB
            </button>
            <button
              type="button"
              onClick={() => onOpenDashboardTab('twin')}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer whitespace-nowrap"
            >
              TWIN
            </button>
            <button
              type="button"
              onClick={() => onOpenDashboardTab('pow')}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap"
            >
              POW
            </button>
          </div>
        )}
      </header>

      {/* Bottom-Right Poincaré Surface-of-Section & Conservation Audit Console Drawer */}
      <aside
        aria-label="Poincare and Conservation Console Drawer"
        className="fixed bottom-4 right-4 z-30 w-[420px] max-w-[calc(100vw-2rem)] rounded-xl bg-slate-950/92 border border-white/15 text-slate-100 shadow-[0_16px_44px_rgba(0,0,0,0.8)] overflow-hidden"
      >
        {/* Drawer Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-black/55">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-violet-200 whitespace-nowrap">
              POINCARÉ (r, p_r) &amp; Conservation Audit
            </span>
            <span className="text-[10px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
              {live.poincarePunctures.length} pts · ν={live.windingNu.toFixed(3)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => goldenSpacetimeBridgeBus.applyRadialKick(0.42)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-mono font-semibold bg-amber-500/25 border border-amber-400/60 text-amber-100 hover:bg-amber-500/35 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              title="Excite radial oscillation (+Delta p_r) with exact L_can,z conservation"
            >
              <Zap className="w-3 h-3 text-amber-300" />
              <span>Radial Kick (+Δp_r)</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              className="p-1 rounded border border-white/10 text-slate-400 hover:text-white cursor-pointer"
              title={drawerOpen ? 'Collapse console drawer' : 'Expand console drawer'}
            >
              {drawerOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {drawerOpen && (
          <div className="p-3 space-y-2.5 max-h-[58vh] overflow-y-auto text-[10px] font-mono tabular-nums">
            {/* Console Tab Switcher: Poincare & Audit vs Affine Torus Basis */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/70 border border-white/10">
              <button
                type="button"
                onClick={() => setDrawerTab('poincare')}
                className={`flex-1 px-2 py-1 rounded text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  drawerTab === 'poincare'
                    ? 'bg-violet-500/25 text-violet-100 border border-violet-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Poincaré &amp; Conservation
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('affine')}
                className={`flex-1 px-2 py-1 rounded text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  drawerTab === 'affine'
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Affine Torus x(n) &amp; FNV-1a
              </button>
            </div>

            {drawerTab === 'affine' ? (
              <div className="space-y-2">
                {/* Auto-Optimize & Dynamic Phase Pipeline */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-black/60 border border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      affineTorusBasisBus.setAutoOptimize(!affineAudit.autoOptimizer.enabled)
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] border cursor-pointer whitespace-nowrap transition-colors ${
                      affineAudit.autoOptimizer.enabled
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : affineAudit.autoOptimizer.yieldedByUser
                          ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                          : 'bg-slate-900 border-white/15 text-slate-300'
                    }`}
                    title="Toggle self-optimizing adaptive parameter convergence"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>
                      Auto-AI:{' '}
                      {affineAudit.autoOptimizer.enabled
                        ? 'ON'
                        : affineAudit.autoOptimizer.yieldedByUser
                          ? 'YIELDED'
                          : 'PAUSED'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 text-[9px]">
                    <span className="text-slate-400">Phase:</span>
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200">
                      {affineAudit.autoOptimizer.currentPhase}
                    </span>
                    <span className="text-slate-500">
                      #{affineAudit.autoOptimizer.cycleCount}
                    </span>
                  </div>
                </div>

                {/* Dynamic Damping Envelope & Multi-Spiral Geometry Selectors */}
                <div className="space-y-1.5 p-2 rounded bg-black/50 border border-white/10">
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>Envelope ℰ_ζ(t)</span>
                    <span className="text-cyan-300">
                      Active: {affineAudit.current.resolvedEnvelope} (ζ={affineAudit.zeta.toFixed(2)})
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {ENVELOPE_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          affineTorusBasisBus.updateConfig({ envelopeMode: m.id }, 'user')
                        }
                        className={`px-1.5 py-0.5 rounded text-[9px] border cursor-pointer truncate transition-colors ${
                          affineAudit.config.envelopeMode === m.id
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                            : 'bg-slate-900/90 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
                    <span>Curve Geometry</span>
                    <span className="text-amber-300">{affineAudit.coupling.fieldPreset}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {SPIRAL_MODES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          affineTorusBasisBus.updateConfig({ spiralMode: s.id }, 'user')
                        }
                        className={`px-1.5 py-0.5 rounded text-[9px] border cursor-pointer truncate transition-colors ${
                          affineAudit.config.spiralMode === s.id
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                            : 'bg-slate-900/90 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Eccentricity, Tilt & Helical Drift Controls */}
                <div className="grid grid-cols-2 gap-2 p-2 rounded bg-black/50 border border-white/10">
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Primary Eccentricity e₁</span>
                      <span className="text-cyan-300">{affineAudit.config.eccentricity1.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.9}
                      step={0.02}
                      value={affineAudit.config.eccentricity1}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig(
                          { eccentricity1: Number(e.target.value) },
                          'user'
                        )
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Secondary Eccentricity e₂</span>
                      <span className="text-violet-300">{affineAudit.config.eccentricity2.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.9}
                      step={0.02}
                      value={affineAudit.config.eccentricity2}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig(
                          { eccentricity2: Number(e.target.value) },
                          'user'
                        )
                      }
                      className="w-full accent-violet-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Plane 1 Tilt θ₁ (eff {affineAudit.basis.effectiveTilt1Deg.toFixed(0)}°)</span>
                      <span className="text-emerald-300">{affineAudit.config.tilt1Deg.toFixed(0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={-80}
                      max={80}
                      step={1}
                      value={affineAudit.config.tilt1Deg}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig({ tilt1Deg: Number(e.target.value) }, 'user')
                      }
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Plane 2 Tilt θ₂ (eff {affineAudit.basis.effectiveTilt2Deg.toFixed(0)}°)</span>
                      <span className="text-amber-300">{affineAudit.config.tilt2Deg.toFixed(0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={-80}
                      max={80}
                      step={1}
                      value={affineAudit.config.tilt2Deg}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig({ tilt2Deg: Number(e.target.value) }, 'user')
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Helical Pitch z</span>
                      <span className="text-cyan-200">{affineAudit.config.helicalPitchZ.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-1.5}
                      max={1.5}
                      step={0.05}
                      value={affineAudit.config.helicalPitchZ}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig(
                          { helicalPitchZ: Number(e.target.value) },
                          'user'
                        )
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Guiding Drift v_y</span>
                      <span className="text-amber-200">{affineAudit.config.vDrift[1].toFixed(3)}</span>
                    </div>
                    <input
                      type="range"
                      min={-0.1}
                      max={0.1}
                      step={0.005}
                      value={affineAudit.config.vDrift[1]}
                      onChange={(e) =>
                        affineTorusBasisBus.updateConfig(
                          { vDrift: [0, Number(e.target.value), 0] },
                          'user'
                        )
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Live Basis Vector Inspector {c, u1, v1, u2, v2} */}
                <div className="p-2 rounded bg-black/55 border border-white/10 space-y-1 text-[9px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>
                      Basis in ℝ³ · B_z={affineAudit.coupling.magneticBz.toFixed(2)} · I={affineAudit.coupling.momentOfInertiaI.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => affineTorusBasisBus.resetTime()}
                      className="text-cyan-300 hover:text-white cursor-pointer"
                    >
                      Reset t=0
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    <div>
                      <span className="text-slate-400">c(t):</span>{' '}
                      <span className="text-slate-200">
                        ({affineAudit.basis.c.map((n) => n.toFixed(2)).join(', ')})
                      </span>
                    </div>
                    <div>
                      <span className="text-cyan-300">u₁:</span>{' '}
                      <span>({affineAudit.basis.u1.map((n) => n.toFixed(2)).join(', ')})</span>{' '}
                      <span className="text-emerald-300 ml-1">v₁:</span>{' '}
                      <span>({affineAudit.basis.v1.map((n) => n.toFixed(2)).join(', ')})</span>
                    </div>
                    <div>
                      <span className="text-violet-300">u₂:</span>{' '}
                      <span>({affineAudit.basis.u2.map((n) => n.toFixed(2)).join(', ')})</span>{' '}
                      <span className="text-amber-300 ml-1">v₂:</span>{' '}
                      <span>({affineAudit.basis.v2.map((n) => n.toFixed(2)).join(', ')})</span>
                    </div>
                  </div>
                </div>

                {/* Higher-Order O(1) Kinematics: Acceleration, Inertial Load, Curvature, Bishop Torsion & Quadrature */}
                <div className="grid grid-cols-3 gap-1.5 px-2 py-1.5 rounded bg-black/50 border border-white/10 text-[9px]">
                  <div>
                    <div className="text-slate-400">‖ẍ‖ / ‖I·ẍ‖</div>
                    <div className="text-amber-300">
                      {affineAudit.current.accelMag.toFixed(2)} /{' '}
                      {affineAudit.current.inertialForceMag.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">κ / Bishop τ</div>
                    <div className="text-violet-300">
                      {affineAudit.current.curvatureKappa.toFixed(3)} /{' '}
                      {affineAudit.current.bishopTorsion.toFixed(3)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Arc s / ∫τ</div>
                    <div className="text-emerald-300">
                      {affineAudit.current.accumulatedArcLengthS.toFixed(1)}m /{' '}
                      {affineAudit.current.accumulatedProperTimeTau.toFixed(2)}s
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Pace dt/ds</div>
                    <div className="text-cyan-300">{affineAudit.current.paceDtDs.toFixed(4)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">d/dt · d²/dt² Err</div>
                    <div className="text-cyan-200">
                      {affineAudit.verification.derivativeCheckError.toExponential(1)} /{' '}
                      {affineAudit.verification.accelCheckError.toExponential(1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Poincaré Match</div>
                    <div className="text-emerald-300">
                      {affineAudit.verification.poincareMatchError.toExponential(1)}
                    </div>
                  </div>
                </div>

                {/* Precomputed Poincare Ellipse x_Poincare(k) = (c+u2) + u1 cos(2pi k nu) + v1 sin(2pi k nu) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>Precomputed Poincaré (φ₂ = 2πk)</span>
                    <span className="text-amber-300">ν = {affineAudit.windingNu.toFixed(4)}</span>
                  </div>
                  <svg
                    viewBox="0 0 396 78"
                    className="w-full h-[78px] bg-black/80 rounded-lg border border-white/10"
                  >
                    {(() => {
                      const pts = affineAudit.poincarePunctures;
                      const xExt = d3.extent(pts, (p) => p.x[0]) as [number, number];
                      const zExt = d3.extent(pts, (p) => p.x[2]) as [number, number];
                      const sx = d3
                        .scaleLinear()
                        .domain([(xExt[0] ?? -5) - 0.8, (xExt[1] ?? 5) + 0.8])
                        .range([18, 378]);
                      const sy = d3
                        .scaleLinear()
                        .domain([(zExt[0] ?? -5) - 0.8, (zExt[1] ?? 5) + 0.8])
                        .range([68, 10]);
                      return pts.map((p, idx) => (
                        <circle
                          key={p.k}
                          cx={sx(p.x[0])}
                          cy={sy(p.x[2])}
                          r={idx === 0 ? 3.2 : 1.9}
                          fill={idx === 0 ? '#22d3ee' : '#fbbf24'}
                          fillOpacity={idx === 0 ? 1 : 0.78}
                        />
                      ));
                    })()}
                  </svg>
                </div>

                {/* Tamper-Evident FNV-1a Chain + SHA-256 + Higher-Prime PQ Parity & EU 2026 Provenance */}
                <div
                  className={`p-2 rounded border space-y-1 text-[9px] ${
                    affineAudit.verification.integrityVerified
                      ? 'bg-black/65 border-emerald-500/35'
                      : 'bg-rose-950/55 border-rose-400/65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {affineAudit.verification.integrityVerified ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      )}
                      <span
                        className={
                          affineAudit.verification.integrityVerified
                            ? 'text-emerald-200 font-semibold'
                            : 'text-rose-200 font-semibold'
                        }
                      >
                        Integrity: {affineAudit.verification.statusLabel}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (affineAudit.verification.tamperSimulated) {
                          affineTorusBasisBus.clearTamperAndReverify();
                        } else {
                          affineTorusBasisBus.triggerTamperTest();
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[8.5px] border cursor-pointer whitespace-nowrap ${
                        affineAudit.verification.tamperSimulated
                          ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                          : 'bg-rose-500/20 border-rose-400/50 text-rose-200 hover:bg-rose-500/30'
                      }`}
                    >
                      {affineAudit.verification.tamperSimulated
                        ? 'Re-Verify & Clear'
                        : 'Test Tamper'}
                    </button>
                  </div>

                  {affineAudit.verification.tamperReason && (
                    <div className="text-rose-200 text-[8.5px]">
                      {affineAudit.verification.tamperReason}
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span className="text-slate-400">FNV-1a 32/64 Chain:</span>
                    <span className="text-cyan-300">
                      {affineAudit.verification.fnvChain32Hex} · {affineAudit.verification.fnvChain64Hex}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">PQ Prime Parity (mod 1e9+7):</span>
                    <span className="text-amber-300">
                      {affineAudit.verification.pqPrimeLatticeParityHex} · F5520[{affineAudit.verification.pqF5520Offset}]={affineAudit.verification.pqF5520Digit}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">SHA-256 Digest:</span>
                    <span className="text-emerald-300 truncate">
                      {affineAudit.verification.sha256DigestHex}
                    </span>
                  </div>
                </div>

                {/* EU 2026 Provenance Ledger & Audit Export */}
                <div className="p-2 rounded bg-black/55 border border-white/10 space-y-1 text-[8.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-300 font-semibold">
                      EU 2026 Provenance Ledger ({affineAudit.provenanceLedger.length})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const csv = affineTorusBasisBus.exportAuditBundleCsv();
                          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = 'eu2026_affine_provenance.csv';
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(url);
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/15 text-slate-200 hover:text-white cursor-pointer"
                      >
                        Audit CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const json = affineTorusBasisBus.exportAuditBundleJson();
                          const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = 'eu2026_affine_audit.json';
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(url);
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/15 text-emerald-200 hover:text-white cursor-pointer"
                      >
                        Audit JSON
                      </button>
                    </div>
                  </div>
                  <div className="max-h-20 overflow-y-auto space-y-0.5 pr-1">
                    {affineAudit.provenanceLedger.slice(0, 5).map((entry) => (
                      <div key={entry.id} className="text-slate-400 truncate">
                        <span className="text-cyan-300">[{entry.actor}]</span>{' '}
                        <span className="text-violet-300">{entry.phase}</span> ·{' '}
                        <span className="text-slate-200">{entry.rationale}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
            {/* Magnetic Field Presets & Reset Row */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex flex-wrap gap-1">
                {FIELD_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => goldenSpacetimeBridgeBus.setBridgeFieldParams({ fieldPreset: p.id })}
                    className={`px-2 py-0.5 rounded text-[9.5px] border cursor-pointer whitespace-nowrap transition-colors ${
                      bridge.fieldPreset === p.id
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => goldenSpacetimeBridgeBus.resetSandboxOrbit()}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] border border-white/10 bg-slate-900 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                title="Reset orbit to initial shell"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Live Poincaré Surface-of-Section Plot (theta = 0 mod 2pi) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9.5px] text-slate-400">
                <span>Section θ ≡ 0 (mod 2π) · V_eff(r, z) ≤ E₀</span>
                <span className="text-amber-300">
                  Bounds [{live.rMinBound} .. {live.rMaxBound}] · Kicks {live.kickCount}
                </span>
              </div>
              <svg
                viewBox="0 0 396 116"
                className="w-full h-[116px] bg-black/80 rounded-lg border border-white/10"
              >
                <line
                  x1="0"
                  y1={poincarePlot.zeroY}
                  x2="396"
                  y2={poincarePlot.zeroY}
                  stroke="rgba(255,255,255,0.1)"
                  strokeDasharray="3 3"
                />
                <line
                  x1={poincarePlot.rMinX}
                  y1="6"
                  x2={poincarePlot.rMinX}
                  y2="110"
                  stroke="rgba(245, 158, 11, 0.35)"
                  strokeDasharray="4 2"
                />
                <line
                  x1={poincarePlot.rMaxX}
                  y1="6"
                  x2={poincarePlot.rMaxX}
                  y2="110"
                  stroke="rgba(245, 158, 11, 0.35)"
                  strokeDasharray="4 2"
                />
                {poincarePlot.shells.map(([shellKey, pts]) => {
                  const isLatest = shellKey === live.shellId;
                  return pts.map((pt, idx) => (
                    <circle
                      key={`${shellKey}-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isLatest ? 2.5 : 1.7}
                      fill={isLatest ? '#fef08a' : '#a855f7'}
                      fillOpacity={isLatest ? 0.95 : 0.55}
                    />
                  ));
                })}
                <circle
                  cx={poincarePlot.liveDot.x}
                  cy={poincarePlot.liveDot.y}
                  r="3.8"
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1.5"
                />
              </svg>
            </div>

            {/* Action-Angle T^2 & Bishop Frame Readout */}
            <div className="grid grid-cols-3 gap-1.5 px-2 py-1.5 rounded bg-black/50 border border-white/10 text-[9.5px]">
              <div>
                <div className="text-slate-400">Action-Angle (u,v)</div>
                <div className="text-violet-300">
                  ({live.u.toFixed(3)}, {live.v.toFixed(3)})
                </div>
              </div>
              <div>
                <div className="text-slate-400">Winding ν = ω₁/ω₂</div>
                <div className="text-emerald-300">
                  {live.windingNu.toFixed(4)} ({live.omega1.toFixed(2)}/{live.omega2.toFixed(2)})
                </div>
              </div>
              <div>
                <div className="text-slate-400">Bishop T·N₁ Ortho</div>
                <div className="text-cyan-300">{bishopOrthoErr.toExponential(1)}</div>
              </div>
            </div>

            {/* Side-by-Side Conservation Audit Dataset */}
            <table className="w-full text-left border-collapse text-[9.5px]">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-1 pr-1.5">Solver</th>
                  <th className="py-1 pr-1.5">relErr(L)</th>
                  <th className="py-1 pr-1.5">relErr(E)</th>
                  <th className="py-1">Property</th>
                </tr>
              </thead>
              <tbody>
                {live.conservationRows.map((row) => {
                  const isRowActive =
                    (activeSolver === 'routhian' && row.method.startsWith('Symplectic')) ||
                    (activeSolver === 'boris' && row.method.startsWith('Boris')) ||
                    (activeSolver === 'rk4' && row.method.startsWith('RK4'));
                  return (
                    <tr
                      key={row.method}
                      className={`border-b border-white/5 ${
                        isRowActive ? 'bg-cyan-500/10 text-white font-semibold' : 'text-slate-300'
                      }`}
                    >
                      <td className="py-1 pr-1.5 truncate max-w-[130px]">{row.method}</td>
                      <td className="py-1 pr-1.5 text-amber-300">{row.relErrLCanZ.toExponential(2)}</td>
                      <td className="py-1 pr-1.5 text-cyan-300">{row.relErrEnergy.toExponential(2)}</td>
                      <td
                        className={`py-1 whitespace-nowrap ${
                          row.grade === 'Symplectic Exact'
                            ? 'text-emerald-300'
                            : row.grade === 'Volume-Preserving'
                              ? 'text-sky-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {row.grade}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* U(1) Gauge Invariance Readout & Sundial / Trajectory Export Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-black/50 border border-white/10 text-[9.5px]">
              <span className="text-slate-400">
                max|v_sym − v_landau|:{' '}
                <strong className="text-emerald-300">
                  {live.gaugeVerification.maxVelocityDiff.toExponential(2)}
                </strong>
              </span>
              <span className="text-slate-400">
                |q∇χ|:{' '}
                <strong className="text-amber-300">
                  {live.gaugeVerification.canonicalMomentumShiftMag.toFixed(4)}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setSundialLensOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[9.5px] border border-cyan-400/45 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3 h-3 text-cyan-300" />
                <span>360° Sundial Overlay</span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const simMethod = activeSolver === 'rk4' ? 'rk4' : 'boris';
                    const res = simulateRadialRotationTrajectory({
                      method: simMethod,
                      B: [0, 0, bridge.magneticBz],
                    });
                    const csv = exportTrajectoryCsv(res.history);
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${simMethod}_trajectory.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[9.5px] border border-white/15 bg-slate-900 text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-2.5 h-2.5 text-amber-300" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const simMethod = activeSolver === 'rk4' ? 'rk4' : 'boris';
                    const res = simulateRadialRotationTrajectory({
                      method: simMethod,
                      B: [0, 0, bridge.magneticBz],
                    });
                    const json = exportTrajectoryJson(res.history, res.metadata);
                    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${simMethod}_trajectory.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[9.5px] border border-white/15 bg-slate-900 text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-2.5 h-2.5 text-emerald-300" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>
              </>
            )}
          </div>
        )}
      </aside>

      {sundialLensOpen && (
        <FractalFloorSundialLensModal onClose={() => setSundialLensOpen(false)} />
      )}
    </>
  );
}
