import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Gem, Lock, Unlock, Wind } from 'lucide-react';
import type { QuantumHashMonitorState } from '../modules/QuantumHashMonitorBus';
import {
  torsionLorenzEngine,
  type MemoryEngramSummary,
  type TorsionLorenzSnapshot,
} from '../modules/TorsionLorenzEngine';

interface MiningRechartsPanelProps {
  qhmState: QuantumHashMonitorState;
}

export function MiningRechartsPanel({ qhmState }: MiningRechartsPanelProps) {
  const [tlState, setTlState] = useState<TorsionLorenzSnapshot>(() =>
    torsionLorenzEngine.getSnapshot()
  );
  const [customDesc, setCustomDesc] = useState(
    'Lorenz-compressed mining block segment mapped across hypertesseract 6-orb Sephiroth lattice'
  );
  const [encodingBusy, setEncodingBusy] = useState(false);

  useEffect(() => {
    void torsionLorenzEngine.ensureEngramsLoaded();
    return torsionLorenzEngine.subscribe(() => {
      setTlState(torsionLorenzEngine.getSnapshot());
    });
  }, []);

  const chartData = useMemo(() => {
    const dbSeries = qhmState.dbMetrics.blockchainCorrelationSeries;
    const batches = qhmState.recentBatches;
    const count = Math.max(batches.length, dbSeries.length);

    if (count === 0) {
      return [
        {
          idx: 'T0',
          hashSpeed: qhmState.aggregateHashRateHps,
          polyComplexity: qhmState.dbMetrics.polynomialDegree,
          lorenzPct: Math.round(tlState.lorenzPercentile * 100),
        },
      ];
    }

    const rows = [];
    for (let i = 0; i < count; i++) {
      const b = batches[i];
      const db = dbSeries[i];
      rows.push({
        idx: `#${i + 1}`,
        hashSpeed: b
          ? b.hashRateHps
          : Math.round((db?.expScale ?? 1) * 180 + (db?.correlationScore ?? 0.5) * 400),
        polyComplexity:
          b?.polynomialDegree ?? qhmState.dbMetrics.polynomialDegree,
        lorenzPct: Math.round(
          ((b?.lorenzBatchMultiplier ?? tlState.lorenzBatchMultiplier) / 3.5) * 100
        ),
        corrPct: Math.round(
          ((b?.correlationScore ?? db?.correlationScore ?? 0.5) * 100)
        ),
      });
    }
    return rows.slice(-24);
  }, [
    qhmState.aggregateHashRateHps,
    qhmState.dbMetrics.blockchainCorrelationSeries,
    qhmState.dbMetrics.polynomialDegree,
    qhmState.recentBatches,
    tlState.lorenzBatchMultiplier,
    tlState.lorenzPercentile,
  ]);

  const handleEncodeCrystal = async () => {
    setEncodingBusy(true);
    const encoderOrbId = qhmState.dbMetrics.lastNonce % 256;
    const prefix = qhmState.latestHash.slice(0, 6);
    await torsionLorenzEngine.encodeAndStoreEngram({
      title: `Crystal-${prefix.toUpperCase()} (deg ${qhmState.dbMetrics.polynomialDegree})`,
      description: customDesc.trim() || 'Hypertesseract memory engram crystal',
      compressedPatternPrefix: prefix,
      hashRateHps: qhmState.aggregateHashRateHps,
      polynomialDegree: qhmState.dbMetrics.polynomialDegree,
      encoderOrbId,
    });
    setEncodingBusy(false);
  };

  const handleExportEngrams = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      architecture: 'Hypertesseractal-Cubed-6-Orb-Sierpinski-Sephiroth-Lattice',
      lorenzState: {
        x: tlState.lorenzX,
        y: tlState.lorenzY,
        z: tlState.lorenzZ,
        percentile: tlState.lorenzPercentile,
        batchMultiplier: tlState.lorenzBatchMultiplier,
      },
      torsionState: {
        strain: tlState.torsionStrain,
        tensileBarrier: tlState.tensileBarrier,
        fastForwardHits: tlState.fastForwardHits,
        totalTimeCompressedMs: tlState.totalTimeCompressedMs,
      },
      engrams: tlState.engrams,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `memory-engram-crystals-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDecodeCrystal = (engram: MemoryEngramSummary) => {
    void torsionLorenzEngine.decodeEngramWithOrb(engram.id, engram.encoderOrbId);
  };

  return (
    <div className="space-y-3">
      {/* Recharts Real-Time Mining Speed & Polynomial Complexity Telemetry */}
      <div className="rounded-xl border border-white/10 bg-black/55 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] mb-2">
          <span className="font-semibold text-cyan-200">
            Recharts Live DB Hashing Speed &amp; Polynomial Complexity
          </span>
          <span className="font-mono text-[10px] text-emerald-300 tabular-nums">
            Lorenz x{tlState.lorenzBatchMultiplier.toFixed(2)} ({(tlState.lorenzPercentile * 100).toFixed(0)}%)
          </span>
        </div>

        <div className="w-full h-40">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="hashSpeedFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
              <XAxis dataKey="idx" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis yAxisId="left" tick={{ fill: '#22d3ee', fontSize: 10 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fill: '#f59e0b', fontSize: 10 }} domain={[0, 20]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(2, 6, 23, 0.94)',
                  borderColor: 'rgba(34, 211, 238, 0.35)',
                  borderRadius: 8,
                  fontSize: 11,
                }}
              />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="hashSpeed"
                name="Speed (H/s)"
                stroke="#22d3ee"
                fill="url(#hashSpeedFill)"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="polyComplexity"
                name="Poly Degree"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="lorenzPct"
                name="Lorenz Scale %"
                stroke="#e879f9"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Coiled N/S Torsion Tensile & Lorenz Compression Telemetry */}
      <div className="grid grid-cols-3 gap-2 text-[10px] font-mono tabular-nums">
        <div className="rounded-lg border border-white/10 bg-black/45 p-2">
          <div className="text-slate-400">N/S Torsion Strain</div>
          <div className="text-cyan-300 font-semibold mt-0.5">
            {(tlState.torsionStrain * 100).toFixed(1)}% / {(tlState.tensileBarrier * 100).toFixed(0)}% barrier
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/45 p-2">
          <div className="text-slate-400">Fast-Forward Hits</div>
          <div className="text-emerald-300 font-semibold mt-0.5">
            {tlState.fastForwardHits} ({tlState.totalTimeCompressedMs} ms saved)
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/45 p-2">
          <div className="text-slate-400">Vortex &amp; FM Sync</div>
          <div className="text-fuchsia-300 font-semibold mt-0.5">
            {tlState.vortexAngularVel.toFixed(2)} rad/s · {tlState.fmCarrierMHz.toFixed(1)} MHz
          </div>
        </div>
      </div>

      {/* Rotational Torsional Damping Ratio: zeta = c / (2 * sqrt(kappa * I)) */}
      <div className="rounded-xl border border-amber-400/25 bg-black/50 p-2.5 space-y-2 text-[10px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-slate-200">
            Torsion Damping Ratio · ζ = c / (2√(κI))
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                tlState.dampingRegime === 'critically-damped'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : tlState.dampingRegime === 'underdamped'
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
              }`}
            >
              ζ = {tlState.dampingRatioZeta.toFixed(3)} · {tlState.dampingRegime}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded border border-white/10 bg-slate-950/75 px-2 py-1">
            <div className="text-[9px] text-slate-400">critical_damping (c_crit)</div>
            <div className="text-amber-200 font-semibold">
              {tlState.criticalDampingCoeff.toFixed(3)} N·m·s/rad
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-950/75 px-2 py-1">
            <div className="text-[9px] text-slate-400">ω_n / ω_d</div>
            <div className="text-cyan-200 font-semibold">
              {tlState.naturalOmega.toFixed(2)} / {tlState.dampedOmega.toFixed(2)} rad/s
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-950/75 px-2 py-1">
            <div className="text-[9px] text-slate-400">Torsion θ / θ̇</div>
            <div className="text-fuchsia-200 font-semibold">
              {tlState.angularDisplacementTheta.toFixed(2)} rad · {tlState.angularVelocityOmega.toFixed(2)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>c (N·m·s/rad)</span>
              <span className="text-slate-200">{tlState.dampingCoeffC.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={20}
              step={0.05}
              value={tlState.dampingCoeffC}
              onChange={(e) =>
                torsionLorenzEngine.setTorsionDampingParams({ c: Number(e.target.value) })
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>κ (N·m/rad)</span>
              <span className="text-slate-200">{tlState.torsionSpringKappa.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={30}
              step={0.1}
              value={tlState.torsionSpringKappa}
              onChange={(e) =>
                torsionLorenzEngine.setTorsionDampingParams({ kappa: Number(e.target.value) })
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>I (kg·m²)</span>
              <span className="text-slate-200">{tlState.momentOfInertiaI.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={10}
              step={0.05}
              value={tlState.momentOfInertiaI}
              onChange={(e) =>
                torsionLorenzEngine.setTorsionDampingParams({ I: Number(e.target.value) })
              }
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => torsionLorenzEngine.applyDampingRegimePreset('underdamped')}
            className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
          >
            Underdamped (ζ&lt;1)
          </button>
          <button
            type="button"
            onClick={() => torsionLorenzEngine.applyDampingRegimePreset('critical')}
            className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
          >
            Critical (c = c_crit)
          </button>
          <button
            type="button"
            onClick={() => torsionLorenzEngine.applyDampingRegimePreset('overdamped')}
            className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            Overdamped (ζ&gt;1)
          </button>
          <button
            type="button"
            onClick={() => torsionLorenzEngine.impulseTorsionTorque(3.6)}
            className="ml-auto px-2 py-0.5 rounded bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer"
          >
            Impulse Torque
          </button>
        </div>
      </div>

      {/* Sea-Floor Encrypted Memory Engram Encoder / Decoder Controls */}
      <div className="rounded-xl border border-cyan-500/25 bg-black/50 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-amber-200 flex items-center gap-1.5">
            <Gem className="w-3.5 h-3.5 text-amber-300" />
            Sea-Floor Memory Engram Crystals ({tlState.engrams.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => torsionLorenzEngine.triggerManualDecompressionRelease()}
              className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer"
              title="Unwind N/S Torsion Compression Through Circumference Rings"
            >
              <Wind className="w-3 h-3" />
              <span>Release Vortex</span>
            </button>
            <button
              type="button"
              onClick={handleExportEngrams}
              className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-slate-800 border border-white/15 text-slate-200 hover:border-cyan-400/40 cursor-pointer"
              title="Export Encrypted Memory Engram Crystal Descriptions"
            >
              <Download className="w-3 h-3" />
              <span>Export</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={customDesc}
            onChange={(e) => setCustomDesc(e.target.value)}
            maxLength={240}
            className="flex-1 rounded bg-slate-950 border border-white/15 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400"
            placeholder="Memory engram description..."
          />
          <button
            type="button"
            disabled={encodingBusy}
            onClick={() => void handleEncodeCrystal()}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Lock className="w-3 h-3" />
            <span>{encodingBusy ? 'Encrypting...' : 'Encode Engram'}</span>
          </button>
        </div>

        <div className="space-y-1 max-h-28 overflow-y-auto font-mono text-[10px]">
          {tlState.engrams.length === 0 ? (
            <div className="text-slate-500 py-2 text-center">
              Waiting for verified block or click Encode Engram to seed sea-floor crystal gems.
            </div>
          ) : (
            tlState.engrams
              .slice()
              .reverse()
              .slice(0, 8)
              .map((eng) => (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => handleDecodeCrystal(eng)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded border text-left cursor-pointer transition-colors ${
                    tlState.selectedEngramId === eng.id
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                      : 'bg-slate-950/75 border-white/10 text-slate-300 hover:border-amber-400/40'
                  }`}
                >
                  <span className="truncate">{eng.title}</span>
                  <span className="text-amber-300 shrink-0">
                    Orb #{eng.encoderOrbId} · Decode
                  </span>
                </button>
              ))
          )}
        </div>

        {tlState.lastDecodedEngram && (
          <div className="rounded-lg bg-slate-950/90 border border-emerald-400/30 p-2 font-mono text-[10px] space-y-1">
            <div className="flex items-center justify-between text-emerald-300">
              <span className="flex items-center gap-1 font-semibold">
                <Unlock className="w-3 h-3" />
                Decoded via Outer Orb #{tlState.lastDecodedEngram.decodedByOrbId}
              </span>
              <span className="text-slate-400">{tlState.lastDecodedEngram.id.slice(0, 8)}</span>
            </div>
            <div className="text-slate-300 break-words">
              {String(tlState.lastDecodedEngram.payload.description || '')}
            </div>
            <div className="text-cyan-300">
              Prefix {String(tlState.lastDecodedEngram.payload.compressedPatternPrefix || '')} ·
              Deg {String(tlState.lastDecodedEngram.payload.polynomialDegree || 3)} ·
              Saved {String(tlState.lastDecodedEngram.payload.timeCompressedMs || 0)} ms
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
