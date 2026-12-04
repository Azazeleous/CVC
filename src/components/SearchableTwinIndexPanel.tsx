import * as d3 from 'd3';
import { RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  orbitalTwinLearningEngine,
  type AdaptiveTwinSystemState,
  type QuadId,
} from '../modules/OrbitalTwinLearningEngine';
import {
  sampleAtomicSundialClock,
  type AtomicSundialReadout,
} from '../modules/SymplecticRouthianKernel';

export function SearchableTwinIndexPanel() {
  const [twinState, setTwinState] = useState<AdaptiveTwinSystemState>(() =>
    orbitalTwinLearningEngine.getState()
  );
  const [sundial, setSundial] = useState<AtomicSundialReadout>(() =>
    sampleAtomicSundialClock()
  );
  const [synthesizing, setSynthesizing] = useState(false);

  useEffect(() => {
    void orbitalTwinLearningEngine.ensureStarted();
    const unsub = orbitalTwinLearningEngine.subscribe(() => {
      setTwinState(orbitalTwinLearningEngine.getState());
    });
    const timer = window.setInterval(() => {
      setSundial(sampleAtomicSundialClock(Math.floor(performance.now() * 1000) % 1000));
    }, 120);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const d3TotientChart = useMemo(() => {
    const timeline = twinState.totientTimeline;
    if (timeline.length < 2) return { bitPath: '', projPath: '', points: [] as Array<{ x: number; y: number; prime: number; ratio: number }> };

    const w = 420;
    const h = 110;
    const padX = 28;
    const padY = 14;
    const xScale = d3
      .scaleLinear()
      .domain([0, timeline.length - 1])
      .range([padX, w - 14]);
    const maxBit = d3.max(timeline, (d) => d.bitGrowthRatio) ?? 4;
    const yBit = d3
      .scaleLinear()
      .domain([0.8, Math.max(2.5, maxBit * 1.1)])
      .range([h - padY, padY]);
    const maxProj = d3.max(timeline, (d) => d.phiLogProj) ?? 32;
    const yProj = d3
      .scaleLinear()
      .domain([8, Math.max(24, maxProj * 1.1)])
      .range([h - padY, padY]);

    const bitLine = d3
      .line<typeof timeline[number]>()
      .x((_, i) => xScale(i))
      .y((d) => yBit(d.bitGrowthRatio))
      .curve(d3.curveStepAfter);

    const projLine = d3
      .line<typeof timeline[number]>()
      .x((_, i) => xScale(i))
      .y((d) => yProj(d.phiLogProj))
      .curve(d3.curveMonotoneX);

    return {
      bitPath: bitLine(timeline) ?? '',
      projPath: projLine(timeline) ?? '',
      points: timeline.slice(-8).map((d, idx, arr) => ({
        x: xScale(timeline.length - arr.length + idx),
        y: yBit(d.bitGrowthRatio),
        prime: d.prime,
        ratio: d.bitGrowthRatio,
      })),
    };
  }, [twinState.totientTimeline]);

  const handleSynthesizePolicy = async () => {
    setSynthesizing(true);
    try {
      await orbitalTwinLearningEngine.synthesizeForesightPolicy();
    } finally {
      setSynthesizing(false);
    }
  };

  const quadOrder: QuadId[] = ['A', 'D', 'B', 'C'];

  return (
    <div className="space-y-3 text-[10px] font-mono tabular-nums">
      {/* 1. 360° 6-Minute / 100-Picosecond Atomic Sundial Telemetry */}
      <div className="rounded-xl border border-amber-400/25 bg-black/55 p-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-amber-200">
            Atomic Sundial Clock (360° = 6m · 100 ps Resolution)
          </span>
          <span className="text-cyan-300 font-semibold">
            {sundial.sundialAngleDeg.toFixed(3)}° / 360°
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-300 bg-slate-950/80 border border-white/10 rounded px-2 py-1">
          <span className="text-[11px] font-semibold tracking-tight">{sundial.formattedClock}</span>
          <span className="text-[9.5px] text-slate-400">
            Tick {Number(sundial.tick100PsInCycle).toLocaleString()} / 3.6T (100ps)
          </span>
        </div>
      </div>

      {/* 2. Four-Orbital Twin Pairing & Adaptive Learning Memory */}
      <div className="rounded-xl border border-cyan-500/25 bg-black/55 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-cyan-200">
            Paired Inverse Computation Twins (B &amp; D Frozen · A &amp; C Orbiting)
          </span>
          <span className="text-slate-300">
            Cycles {twinState.evolutionCycles} · Matches {twinState.totalInverseMatches}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => orbitalTwinLearningEngine.setAutoAlternating(!twinState.autoAlternating)}
            className={`px-2 py-1 rounded border text-[10px] cursor-pointer whitespace-nowrap transition-colors ${
              twinState.autoAlternating
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-slate-900 border-white/15 text-slate-400'
            }`}
          >
            {twinState.autoAlternating ? 'Lock-Step Auto-Alternate On' : 'Lock-Step Auto-Alternate Off'}
          </button>
          <button
            type="button"
            onClick={() =>
              orbitalTwinLearningEngine.setDynamicCrossPairing(!twinState.dynamicCrossPairing)
            }
            className={`px-2 py-1 rounded border text-[10px] cursor-pointer whitespace-nowrap transition-colors ${
              twinState.dynamicCrossPairing
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                : 'bg-slate-900 border-white/15 text-slate-400'
            }`}
          >
            {twinState.dynamicCrossPairing ? 'Dynamic Cross-Match On' : 'Fixed A↔D / B↔C'}
          </button>
          <button
            type="button"
            onClick={() => void handleSynthesizePolicy()}
            disabled={synthesizing}
            className="flex items-center gap-1 px-2 py-1 rounded border border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 text-[10px] cursor-pointer whitespace-nowrap ml-auto disabled:opacity-50"
          >
            {synthesizing ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>Evolve Foresight</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1 pr-2">Quad / Twin</th>
                <th className="py-1 pr-2">Motion</th>
                <th className="py-1 pr-2">Role · Proc</th>
                <th className="py-1 pr-2">Hardness</th>
                <th className="py-1 pr-2">Precision</th>
                <th className="py-1">Digit Pair</th>
              </tr>
            </thead>
            <tbody>
              {quadOrder.map((qid) => {
                const q = twinState.quadrants[qid];
                return (
                  <tr key={qid} className="border-b border-white/5 text-slate-200">
                    <td className="py-1 pr-2 font-semibold text-cyan-300">
                      {q.quadId} ↔ {q.pairedTwinId}
                    </td>
                    <td className="py-1 pr-2 text-slate-300">
                      {q.motionState === 'frozen'
                        ? 'Frozen'
                        : q.motionState === 'orbiting-primary'
                          ? 'Orbit +'
                          : 'Orbit -'}
                    </td>
                    <td className="py-1 pr-2">
                      <button
                        type="button"
                        onClick={() => orbitalTwinLearningEngine.rotateProcedureManual(qid)}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/15 hover:border-cyan-400/50 text-amber-200 cursor-pointer whitespace-nowrap"
                        title="Click to step procedure and role"
                      >
                        {q.role} · {q.procedure}
                      </button>
                    </td>
                    <td className="py-1 pr-2 text-fuchsia-300">H{q.hardness}</td>
                    <td className="py-1 pr-2 text-slate-300">±{q.regionPrecisionDeg.toFixed(3)}°</td>
                    <td className="py-1 text-emerald-300">
                      {q.primalDigit}→{q.inverseDigit} ({q.inverseMatchesCount})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Learned Telemetry Weights */}
        <div className="grid grid-cols-5 gap-1 text-[9px] text-slate-300 bg-slate-950/75 border border-white/10 rounded px-2 py-1.5">
          <div>
            <span className="text-slate-500">Stride:</span>{' '}
            <span className="text-cyan-300">{(twinState.weights.stride * 100).toFixed(1)}%</span>
          </div>
          <div>
            <span className="text-slate-500">Ladder:</span>{' '}
            <span className="text-amber-300">{(twinState.weights.ladder * 100).toFixed(1)}%</span>
          </div>
          <div>
            <span className="text-slate-500">Shift:</span>{' '}
            <span className="text-emerald-300">{(twinState.weights.shiftBit * 100).toFixed(1)}%</span>
          </div>
          <div>
            <span className="text-slate-500">Hardness:</span>{' '}
            <span className="text-fuchsia-300">{(twinState.weights.hardnessBias * 100).toFixed(0)}%</span>
          </div>
          <div>
            <span className="text-slate-500">Foresight:</span>{' '}
            <span className="text-sky-300">{(twinState.weights.foresightGain * 100).toFixed(0)}%</span>
          </div>
        </div>
        <div className="text-[9.5px] font-sans text-slate-400 leading-snug">
          {twinState.aiForesightPolicy}
        </div>
      </div>

      {/* 3. D3 Totient Projection & Bit-Growth Ratio Timeline */}
      <div className="rounded-xl border border-white/10 bg-black/55 p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-sans font-semibold text-slate-200">
            D3 Totient φ(p) Projection &amp; Bit-Growth Ratio
          </span>
          <span className="text-slate-400">Cyan φ(p) log2 · Amber Bit Growth</span>
        </div>
        <svg viewBox="0 0 420 110" className="w-full h-24 bg-slate-950/85 rounded-lg border border-white/5">
          <path d={d3TotientChart.projPath} fill="none" stroke="#22d3ee" strokeWidth="1.6" />
          <path d={d3TotientChart.bitPath} fill="none" stroke="#f59e0b" strokeWidth="1.8" />
          {d3TotientChart.points.map((pt, i) => (
            <circle key={i} cx={pt.x} cy={pt.y} r="2.8" fill="#34d399" />
          ))}
        </svg>
      </div>

      {/* 4. Searchable Inner-Sphere Lat/Lon Precision Digit Index */}
      <div className="rounded-xl border border-emerald-400/25 bg-black/55 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-sans font-semibold text-emerald-200">
            Searchable Inner-Sphere Lat/Lon Rolling Digit Index
          </span>
          <span className="text-slate-400">
            {twinState.matchedIndexCells.length} / {twinState.indexCells.length} cells
          </span>
        </div>

        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={twinState.searchQuery}
            onChange={(e) => orbitalTwinLearningEngine.setSearchQuery(e.target.value)}
            placeholder="Search digit, prime, lat/lon, tag, stride/ladder/shift..."
            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-[11px] text-cyan-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />
          {twinState.searchQuery && (
            <button
              type="button"
              onClick={() => orbitalTwinLearningEngine.setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="max-h-44 overflow-y-auto overflow-x-auto">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1 pr-2">Pair</th>
                <th className="py-1 pr-2">Lat/Lon Precision</th>
                <th className="py-1 pr-2">Prime · Mod</th>
                <th className="py-1 pr-2">Digit → Inv</th>
                <th className="py-1 pr-2">Growth</th>
                <th className="py-1">Match Base</th>
              </tr>
            </thead>
            <tbody>
              {twinState.matchedIndexCells.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-3 text-center text-slate-500">
                    No matching cells in inner-sphere index for query.
                  </td>
                </tr>
              ) : (
                twinState.matchedIndexCells
                  .slice()
                  .reverse()
                  .slice(0, 16)
                  .map((cell) => {
                    const selected = twinState.selectedCellId === cell.id;
                    return (
                      <tr
                        key={cell.id}
                        onClick={() =>
                          orbitalTwinLearningEngine.setSelectedCell(selected ? null : cell.id)
                        }
                        className={`border-b border-white/5 cursor-pointer transition-colors ${
                          selected ? 'bg-amber-500/20 text-amber-100' : 'hover:bg-white/5 text-slate-200'
                        }`}
                      >
                        <td className="py-1 pr-2 text-cyan-300 font-semibold">
                          {cell.quadId}↔{cell.pairedTwinId}
                        </td>
                        <td className="py-1 pr-2 text-slate-300 whitespace-nowrap">
                          {cell.formattedCoords}
                        </td>
                        <td className="py-1 pr-2 text-amber-200">
                          {cell.prime} · {cell.mod1154Offset}
                        </td>
                        <td className="py-1 pr-2 text-emerald-300">
                          {cell.markedDigitF5520}→{cell.solvedInverseDigit}{' '}
                          {cell.matched ? 'Match' : 'Miss'}
                        </td>
                        <td className="py-1 pr-2">{cell.bitGrowthRatio.toFixed(2)}x</td>
                        <td className="py-1 text-fuchsia-300">{cell.tagHex}</td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
