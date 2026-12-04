import * as d3 from 'd3';
import { useEffect, useMemo, useState } from 'react';
import {
  goldenSpacetimeBridgeBus,
  type GoldenSpacetimeBridgeState,
} from '../modules/GoldenSpacetimeBridgeEngine';
import {
  WINDING_PRESETS,
  type GaugeMode,
  type MagneticFieldPresetId,
  type SolverMethodId,
  type WindingRatioPresetId,
} from '../modules/SymplecticRouthianKernel';

const fmtVec = (v: readonly [number, number, number]) =>
  `(${v[0].toFixed(3)}, ${v[1].toFixed(3)}, ${v[2].toFixed(3)})`;

const FIELD_PRESETS: Array<{ id: MagneticFieldPresetId; label: string }> = [
  { id: 'uniform-axial', label: 'Uniform Axial B_z' },
  { id: 'gradient-trap', label: 'Gradient Trap (∇B≠0)' },
  { id: 'magnetic-dipole', label: 'Magnetic Dipole' },
];

export function GoldenSpacetimeBridgePanel() {
  const [bridge, setBridge] = useState<GoldenSpacetimeBridgeState>(() =>
    goldenSpacetimeBridgeBus.getState()
  );

  useEffect(() => {
    return goldenSpacetimeBridgeBus.subscribe(() => {
      setBridge(goldenSpacetimeBridgeBus.getState());
    });
  }, []);

  const { horizonReport, logPileReport, dampingReport, torusAudit, liveSandbox } = bridge;

  const dampingSvgPaths = useMemo(() => {
    const pts = dampingReport.samples;
    if (pts.length < 2) {
      return { cons: '', under: '', crit: '', over: '' };
    }
    const w = 420;
    const h = 96;
    const midY = h * 0.52;
    const mapX = (i: number) => (i / (pts.length - 1)) * w;
    const mapY = (val: number) => Math.max(6, Math.min(h - 6, midY - val * 28));
    const toPath = (fn: (i: number) => number) =>
      pts
        .map((_, i) => `${i === 0 ? 'M' : 'L'}${mapX(i).toFixed(1)},${mapY(fn(i)).toFixed(1)}`)
        .join(' ');
    return {
      cons: toPath((i) => pts[i].thetaConservative),
      under: toPath((i) => pts[i].thetaUnderdamped),
      crit: toPath((i) => pts[i].thetaCritical),
      over: toPath((i) => pts[i].thetaOverdamped),
    };
  }, [dampingReport.samples]);

  const poincarePlot = useMemo(() => {
    const traj = torusAudit.phaseTrajectory;
    const punctures = liveSandbox.poincarePunctures;
    const w = 420;
    const h = 112;
    const rExtent = d3.extent([...traj.map((d) => d.r), ...punctures.map((p) => p.r)]) as
      | [number, number]
      | [undefined, undefined];
    const prExtent = d3.extent([...traj.map((d) => d.pr), ...punctures.map((p) => p.pr)]) as
      | [number, number]
      | [undefined, undefined];

    const rMin = Math.min(liveSandbox.rMinBound, rExtent[0] ?? 0.8);
    const rMax = Math.max(liveSandbox.rMaxBound, rExtent[1] ?? 3.2);
    const pMin = Math.min(-1.2, prExtent[0] ?? -1.2);
    const pMax = Math.max(1.2, prExtent[1] ?? 1.2);

    const xScale = d3.scaleLinear().domain([rMin * 0.92, rMax * 1.05]).range([24, w - 16]);
    const yScale = d3.scaleLinear().domain([pMin * 1.1, pMax * 1.1]).range([h - 16, 14]);

    const phaseLine = d3
      .line<typeof traj[number]>()
      .x((d) => xScale(d.r))
      .y((d) => yScale(d.pr))
      .curve(d3.curveCatmullRom);

    return {
      path: phaseLine(traj) ?? '',
      rMinX: xScale(liveSandbox.rMinBound),
      rMaxX: xScale(liveSandbox.rMaxBound),
      zeroY: yScale(0),
      punctures: punctures.map((pt) => ({
        x: xScale(pt.r),
        y: yScale(pt.pr),
        isLatest: pt.shellId === liveSandbox.shellId,
      })),
    };
  }, [torusAudit, liveSandbox]);

  return (
    <div className="space-y-3 text-[10px] font-mono tabular-nums">
      {/* 1. Magnetic Field Preset, U(1) Gauge Toggle & Winding Ratio Selector */}
      <div className="rounded-xl border border-cyan-500/25 bg-black/55 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-cyan-200">
            Symplectic Splitting, 4D Routhian &amp; U(1) Gauge Sandbox
          </span>
          <span className="text-emerald-300">
            {torusAudit.gaugeVerification.invariantVerified
              ? 'Gauge Invariant Exact'
              : 'Gauge Drifting'}
          </span>
        </div>

        {/* Solver Switcher + Magnetic Preset Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap gap-1">
            {(['routhian', 'boris', 'rk4'] as SolverMethodId[]).map((sid) => (
              <button
                key={sid}
                type="button"
                onClick={() => goldenSpacetimeBridgeBus.setActiveSolver(sid)}
                className={`px-2 py-1 rounded text-[10px] border cursor-pointer whitespace-nowrap transition-colors ${
                  bridge.activeSolver === sid
                    ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
                    : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                SOLVER: {sid.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => goldenSpacetimeBridgeBus.applyRadialKick(0.42)}
            className="px-2 py-1 rounded text-[10px] border border-amber-400/55 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
          >
            Radial Kick (+Δp_r)
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {FIELD_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => goldenSpacetimeBridgeBus.setBridgeFieldParams({ fieldPreset: p.id })}
              className={`px-2 py-1 rounded text-[10px] border cursor-pointer whitespace-nowrap transition-colors ${
                bridge.fieldPreset === p.id
                  ? 'bg-cyan-500/25 border-cyan-400/55 text-cyan-100'
                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Gauge Toggle & Winding Ratio */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="text-[9px] text-slate-400">DEC / U(1) Gauge Choice</div>
            <div className="flex gap-1">
              {(['symmetric', 'landau'] as GaugeMode[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => goldenSpacetimeBridgeBus.setBridgeFieldParams({ gaugeMode: g })}
                  className={`flex-1 px-2 py-1 rounded text-[10px] border cursor-pointer whitespace-nowrap transition-colors ${
                    bridge.gaugeMode === g
                      ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-100'
                      : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {g === 'symmetric' ? 'Symmetric ½(B×x)' : 'Landau (-By,0,0)'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[9px] text-slate-400">Torus Winding Ratio ν = ω₁/ω₂</div>
            <select
              value={bridge.windingId}
              onChange={(e) =>
                goldenSpacetimeBridgeBus.setBridgeFieldParams({
                  windingId: e.target.value as WindingRatioPresetId,
                })
              }
              className="w-full rounded bg-slate-950 border border-white/15 px-2 py-1 text-[10px] text-amber-200 focus:outline-none focus:border-cyan-400"
            >
              {(Object.keys(WINDING_PRESETS) as WindingRatioPresetId[]).map((wid) => (
                <option key={wid} value={wid}>
                  {WINDING_PRESETS[wid].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[9.5px] bg-slate-950/75 border border-white/10 rounded px-2 py-1.5">
          <div>
            <span className="text-slate-400">max|v_sym − v_landau|:</span>{' '}
            <span className="text-emerald-300">
              {torusAudit.gaugeVerification.maxVelocityDiff.toExponential(2)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Momentum Shift |q∇χ|:</span>{' '}
            <span className="text-amber-300">
              {torusAudit.gaugeVerification.canonicalMomentumShiftMag.toFixed(4)}
            </span>
          </div>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Magnetic Field B_0 (T)</span>
              <span className="text-cyan-200">{bridge.magneticBz.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={4.0}
              step={0.05}
              value={bridge.magneticBz}
              onChange={(e) =>
                goldenSpacetimeBridgeBus.setBridgeFieldParams({
                  magneticBz: Number(e.target.value),
                })
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Curvature Spin ω_0 (rad/s)</span>
              <span className="text-amber-200">{bridge.initialOmega0.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={2.5}
              step={0.05}
              value={bridge.initialOmega0}
              onChange={(e) =>
                goldenSpacetimeBridgeBus.setBridgeFieldParams({
                  initialOmega0: Number(e.target.value),
                })
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>
        </div>

        {/* Side-by-side Conservation Audit Columns: RK4 vs Boris vs Symplectic Routhian */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1 pr-2">Integrator</th>
                <th className="py-1 pr-2">|ΔL_can,z| / L₀</th>
                <th className="py-1 pr-2">|ΔE| / E₀</th>
                <th className="py-1">Guarantee</th>
              </tr>
            </thead>
            <tbody>
              {liveSandbox.conservationRows.map((row) => (
                <tr key={row.method} className="border-b border-white/5 text-slate-200">
                  <td className="py-1 pr-2 font-semibold text-cyan-200">{row.method}</td>
                  <td className="py-1 pr-2 text-amber-300">{row.relErrLCanZ.toExponential(2)}</td>
                  <td className="py-1 pr-2 text-cyan-300">{row.relErrEnergy.toExponential(2)}</td>
                  <td
                    className={`py-1 ${
                      row.grade === 'Symplectic Exact'
                        ? 'text-emerald-300 font-semibold'
                        : row.grade === 'Volume-Preserving'
                          ? 'text-sky-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {row.grade}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Live Poincaré Surface-of-Section & Routhian V_eff Mirror Boundaries */}
      <div className="rounded-xl border border-emerald-400/25 bg-black/55 p-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-emerald-200">
            Poincaré Section (r, p_r) @ θ ≡ 0 · Routhian V_eff(r, z) ≤ E₀
          </span>
          <span className="text-slate-300">
            Bounds [{liveSandbox.rMinBound} .. {liveSandbox.rMaxBound}] · {liveSandbox.poincarePunctures.length} pts · ν={liveSandbox.windingNu.toFixed(3)}
          </span>
        </div>

        <svg viewBox="0 0 420 112" className="w-full h-28 bg-slate-950/85 rounded-lg border border-white/5">
          <line
            x1="0"
            y1={poincarePlot.zeroY}
            x2="420"
            y2={poincarePlot.zeroY}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="3 3"
          />
          <line
            x1={poincarePlot.rMinX}
            y1="8"
            x2={poincarePlot.rMinX}
            y2="104"
            stroke="rgba(245, 158, 11, 0.4)"
            strokeDasharray="4 2"
          />
          <line
            x1={poincarePlot.rMaxX}
            y1="8"
            x2={poincarePlot.rMaxX}
            y2="104"
            stroke="rgba(245, 158, 11, 0.4)"
            strokeDasharray="4 2"
          />
          <path d={poincarePlot.path} fill="none" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.45" />
          {poincarePlot.punctures.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={pt.isLatest ? 2.7 : 1.9}
              fill={pt.isLatest ? '#fef08a' : '#a855f7'}
              fillOpacity={pt.isLatest ? 0.95 : 0.6}
            />
          ))}
        </svg>

        <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
          <div>
            <span className="text-slate-400">r_hat:</span>{' '}
            <span className="text-amber-200">{fmtVec(horizonReport.baselineRhs.r_hat)}</span>
          </div>
          <div>
            <span className="text-slate-400">L_can,z(0) / E₀:</span>{' '}
            <span className="text-emerald-200">
              {torusAudit.LCanZ0.toFixed(4)} / {torusAudit.energy0.toFixed(4)}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Euler Totient & Higher-Prime Log-Pile Inverse HMAC Rollover */}
      <div className="rounded-xl border border-amber-400/25 bg-black/55 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-amber-200">
            Euler Totient φ(p) · F_5520 Inverse HMAC Rollover
          </span>
          <span className="text-emerald-300">
            {logPileReport.f5520DigitCount}d · {logPileReport.f5520BitLength}b · {logPileReport.totalBitGrowthRatio}x
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1 pr-2">Prime p</th>
                <th className="py-1 pr-2">φ(p)</th>
                <th className="py-1 pr-2">mod 1154</th>
                <th className="py-1 pr-2">F_5520 / Inv</th>
                <th className="py-1">Bit Growth</th>
              </tr>
            </thead>
            <tbody>
              {logPileReport.stages.map((st) => (
                <tr key={st.prime} className="border-b border-white/5 text-slate-200">
                  <td className="py-1 pr-2 text-cyan-300 font-semibold">{st.prime}</td>
                  <td className="py-1 pr-2">{st.phiP.toLocaleString()}</td>
                  <td className="py-1 pr-2 text-amber-200">{st.mod1154Offset}</td>
                  <td className="py-1 pr-2 text-emerald-300">
                    {st.markedDigitF5520}→{st.solvedInverseDigit}{' '}
                    {st.rolloverVerified ? 'Match' : 'Miss'}
                  </td>
                  <td className="py-1">{st.bitGrowthRatio.toFixed(2)}x</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Four-Regime Damping Continuation */}
      <div className="rounded-xl border border-white/10 bg-black/55 p-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-slate-200">
            Four-Regime Damping Continuation (0 .. {dampingReport.horizonDigitSpace})
          </span>
          <span className="text-slate-300">
            H(0) = {dampingReport.hamiltonianInvariantH.toFixed(4)} (Δ{' '}
            {dampingReport.maxHamiltonianDrift.toExponential(1)})
          </span>
        </div>

        <svg viewBox="0 0 420 96" className="w-full h-24 bg-slate-950/80 rounded-lg border border-white/5">
          <path d={dampingSvgPaths.cons} fill="none" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.6" />
          <path d={dampingSvgPaths.under} fill="none" stroke="#22d3ee" strokeWidth="1.7" />
          <path d={dampingSvgPaths.crit} fill="none" stroke="#34d399" strokeWidth="1.5" />
          <path d={dampingSvgPaths.over} fill="none" stroke="#f59e0b" strokeWidth="1.4" strokeDasharray="4 2" />
        </svg>
      </div>
    </div>
  );
}
