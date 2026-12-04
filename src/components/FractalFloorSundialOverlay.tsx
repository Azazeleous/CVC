import { Html } from '@react-three/drei';
import * as d3 from 'd3';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  goldenSpacetimeBridgeBus,
  simulateRadialRotationTrajectory,
  exportTrajectoryCsv,
  exportTrajectoryJson,
} from '../modules/GoldenSpacetimeBridgeEngine';
import {
  sampleAtomicSundialClock,
  type AtomicSundialReadout,
} from '../modules/SymplecticRouthianKernel';

interface SundialTransitionAngles {
  cycleRad: number;
  msRad: number;
  usRad: number;
  nsRad: number;
  vernierRad: number;
  psDecadeRad: number;
}

const TWO_PI = Math.PI * 2;

export function FractalFloorSundialSvg({
  size = 640,
  variant = 'floor',
}: {
  size?: number;
  variant?: 'floor' | 'lens';
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const prevAnglesRef = useRef<SundialTransitionAngles>({
    cycleRad: 0,
    msRad: 0,
    usRad: 0,
    nsRad: 0,
    vernierRad: 0,
    psDecadeRad: 0,
  });

  const [readout, setReadout] = useState<AtomicSundialReadout>(() =>
    sampleAtomicSundialClock(0)
  );
  const [physicsMetrics, setPhysicsMetrics] = useState<{
    energyH: number;
    lCanZ: number;
    windingNu: number;
  }>(() => {
    const live = goldenSpacetimeBridgeBus.getLiveSandbox();
    return {
      energyH: live.energy0,
      lCanZ: live.LCanZ0,
      windingNu: live.windingNu,
    };
  });

  // Precompute static tick geometry once so 360 degree + 100 vernier ticks stay zero-allocation
  const staticGeometry = useMemo(() => {
    const degreeTicks = Array.from({ length: 360 }, (_, deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const isMinute = deg % 60 === 0;
      const isMajor = deg % 15 === 0;
      const rOuter = 316;
      const rInner = isMinute ? 286 : isMajor ? 298 : 308;
      return {
        deg,
        isMinute,
        isMajor,
        x1: Math.cos(rad) * rInner,
        y1: Math.sin(rad) * rInner,
        x2: Math.cos(rad) * rOuter,
        y2: Math.sin(rad) * rOuter,
        labelX: Math.cos(rad) * 268,
        labelY: Math.sin(rad) * 268,
        minuteLabel: `${deg / 60}m`,
      };
    });

    const vernierNotches = Array.from({ length: 100 }, (_, i) => {
      const rad = ((i / 100) * 360 - 90) * (Math.PI / 180);
      const isDecade = i % 10 === 0;
      const rOuter = 132;
      const rInner = isDecade ? 104 : 119;
      return {
        idx: i,
        isDecade,
        x1: Math.cos(rad) * rInner,
        y1: Math.sin(rad) * rInner,
        x2: Math.cos(rad) * rOuter,
        y2: Math.sin(rad) * rOuter,
        labelX: Math.cos(rad) * 90,
        labelY: Math.sin(rad) * 90,
        decadeLabel: `${i / 10}`,
      };
    });

    return { degreeTicks, vernierNotches };
  }, []);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    const cycleArcGen = d3
      .arc<{ endAngle: number }>()
      .innerRadius(286)
      .outerRadius(314)
      .startAngle(0)
      .cornerRadius(2);

    const msArcGen = d3
      .arc<{ endAngle: number }>()
      .innerRadius(226)
      .outerRadius(248)
      .startAngle(0)
      .cornerRadius(3);

    const usArcGen = d3
      .arc<{ endAngle: number }>()
      .innerRadius(186)
      .outerRadius(206)
      .startAngle(0)
      .cornerRadius(3);

    const nsArcGen = d3
      .arc<{ endAngle: number }>()
      .innerRadius(148)
      .outerRadius(166)
      .startAngle(0)
      .cornerRadius(3);

    const psSectorGen = d3
      .arc<{ startAngle: number; endAngle: number }>()
      .innerRadius(104)
      .outerRadius(132)
      .cornerRadius(2);

    const tweenArc = (
      selector: string,
      fromAngle: number,
      toAngle: number,
      gen: d3.Arc<unknown, { endAngle: number }>,
      durationMs: number
    ) => {
      const targetAngle = toAngle < fromAngle ? toAngle + TWO_PI : toAngle;
      const interp = d3.interpolateNumber(fromAngle, targetAngle);
      svg
        .select<SVGPathElement>(selector)
        .transition()
        .duration(durationMs)
        .ease(d3.easeLinear)
        .attrTween('d', () => (t: number) => gen({ endAngle: interp(t) % TWO_PI }) ?? '');
    };

    const tickUpdate = () => {
      const live = goldenSpacetimeBridgeBus.getLiveSandbox();
      const subNs = (live.stepCount * 17 + Math.round(live.simTime * 1e3)) % 1000;
      const next = sampleAtomicSundialClock(subNs);
      setReadout(next);
      setPhysicsMetrics({
        energyH: live.conservationRows[0]?.finalEnergy ?? live.energy0,
        lCanZ: live.LCanZ0,
        windingNu: live.windingNu,
      });

      const prev = prevAnglesRef.current;
      const cycleRad = next.sundialAngleRad;
      const msRad = ((next.millis + next.micros / 1000) / 1000) * TWO_PI;
      const usRad = ((next.micros + next.nanos / 1000) / 1000) * TWO_PI;
      const nsRad = ((next.nanos + next.sub100PsDigit / 10) / 1000) * TWO_PI;
      const vernierRad = (((next.nanos * 10 + next.sub100PsDigit) % 100) / 100) * TWO_PI;
      const psDecadeRad = (next.sub100PsDigit / 10) * TWO_PI;

      // D3 transitions for all concentric 6m -> 100ps arcs & hands
      tweenArc('.sundial-arc-cycle', prev.cycleRad, cycleRad, cycleArcGen, 105);
      tweenArc('.sundial-arc-ms', prev.msRad, msRad, msArcGen, 105);
      tweenArc('.sundial-arc-us', prev.usRad, usRad, usArcGen, 105);
      tweenArc('.sundial-arc-ns', prev.nsRad, nsRad, nsArcGen, 105);

      const psEnd = psDecadeRad + TWO_PI / 10;
      const psStartInterp = d3.interpolateNumber(
        prev.psDecadeRad,
        psDecadeRad < prev.psDecadeRad ? psDecadeRad + TWO_PI : psDecadeRad
      );
      svg
        .select<SVGPathElement>('.sundial-arc-100ps')
        .transition()
        .duration(105)
        .ease(d3.easeCubicOut)
        .attrTween('d', () => (t: number) => {
          const s = psStartInterp(t) % TWO_PI;
          return psSectorGen({ startAngle: s, endAngle: s + TWO_PI / 10 }) ?? '';
        });

      const cycleDeg = (cycleRad * 180) / Math.PI;
      const prevCycleDeg = (prev.cycleRad * 180) / Math.PI;
      const targetCycleDeg = cycleDeg < prevCycleDeg ? cycleDeg + 360 : cycleDeg;
      const degInterp = d3.interpolateNumber(prevCycleDeg, targetCycleDeg);

      svg
        .select<SVGGElement>('.sundial-gnomon-hand')
        .transition()
        .duration(105)
        .ease(d3.easeLinear)
        .attrTween('transform', () => (t: number) => `rotate(${degInterp(t) % 360})`);

      const vernierDeg = (vernierRad * 180) / Math.PI;
      const prevVernierDeg = (prev.vernierRad * 180) / Math.PI;
      const targetVernierDeg = vernierDeg < prevVernierDeg ? vernierDeg + 360 : vernierDeg;
      const vDegInterp = d3.interpolateNumber(prevVernierDeg, targetVernierDeg);

      svg
        .select<SVGGElement>('.sundial-vernier-hand')
        .transition()
        .duration(105)
        .ease(d3.easeLinear)
        .attrTween('transform', () => (t: number) => `rotate(${vDegInterp(t) % 360})`);

      void psEnd;

      prevAnglesRef.current = {
        cycleRad,
        msRad,
        usRad,
        nsRad,
        vernierRad,
        psDecadeRad,
      };
    };

    tickUpdate();
    const timer = window.setInterval(tickUpdate, 115);
    return () => {
      window.clearInterval(timer);
      svg.selectAll('*').interrupt();
    };
  }, []);

  const pad2 = (v: number) => String(v).padStart(2, '0');
  const pad3 = (v: number) => String(v).padStart(3, '0');

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="-340 -340 680 680"
      role="img"
      aria-label="360-degree 6-minute atomic sundial clock overlay down to 100-picosecond precision"
      className="select-none overflow-visible"
    >
      <defs>
        <radialGradient id={`sundial-bg-${variant}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(7, 11, 20, 0.88)" />
          <stop offset="72%" stopColor="rgba(6, 12, 24, 0.62)" />
          <stop offset="100%" stopColor="rgba(4, 9, 18, 0.14)" />
        </radialGradient>
        <linearGradient id={`gnomon-grad-${variant}`} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#fef08a" stopOpacity="0.98" />
        </linearGradient>
      </defs>

      {/* Outer translucent floor backdrop */}
      <circle
        cx={0}
        cy={0}
        r={326}
        fill={`url(#sundial-bg-${variant})`}
        stroke="rgba(34, 211, 238, 0.32)"
        strokeWidth={1.5}
      />

      {/* Concentric calibration tracks */}
      <circle cx={0} cy={0} r={316} fill="none" stroke="rgba(245, 158, 11, 0.55)" strokeWidth={1.6} />
      <circle cx={0} cy={0} r={286} fill="none" stroke="rgba(245, 158, 11, 0.25)" strokeWidth={1} />
      <circle cx={0} cy={0} r={237} fill="none" stroke="rgba(34, 211, 238, 0.16)" strokeWidth={20} />
      <circle cx={0} cy={0} r={196} fill="none" stroke="rgba(167, 139, 250, 0.14)" strokeWidth={18} />
      <circle cx={0} cy={0} r={157} fill="none" stroke="rgba(52, 211, 153, 0.14)" strokeWidth={16} />
      <circle cx={0} cy={0} r={132} fill="none" stroke="rgba(52, 211, 153, 0.38)" strokeWidth={1.2} />
      <circle cx={0} cy={0} r={104} fill="none" stroke="rgba(34, 211, 238, 0.28)" strokeWidth={1} />

      {/* D3-transitioned concentric time-scale progress arcs */}
      <path className="sundial-arc-cycle" fill="rgba(245, 158, 11, 0.26)" />
      <path className="sundial-arc-ms" fill="rgba(34, 211, 238, 0.72)" />
      <path className="sundial-arc-us" fill="rgba(167, 139, 250, 0.72)" />
      <path className="sundial-arc-ns" fill="rgba(52, 211, 153, 0.72)" />
      <path className="sundial-arc-100ps" fill="rgba(52, 211, 153, 0.35)" stroke="#34d399" strokeWidth={1.2} />

      {/* 360-degree / 6-minute bezel ticks */}
      <g>
        {staticGeometry.degreeTicks.map((tk) => (
          <g key={tk.deg}>
            <line
              x1={tk.x1}
              y1={tk.y1}
              x2={tk.x2}
              y2={tk.y2}
              stroke={
                tk.isMinute
                  ? '#fbbf24'
                  : tk.isMajor
                    ? '#22d3ee'
                    : 'rgba(148, 163, 184, 0.36)'
              }
              strokeWidth={tk.isMinute ? 2.4 : tk.isMajor ? 1.4 : 0.75}
            />
            {tk.isMinute && (
              <text
                x={tk.labelX}
                y={tk.labelY}
                fill="#fde68a"
                fontSize={13}
                fontWeight={700}
                fontFamily="monospace"
                textAnchor="middle"
                dominantBaseline="central"
              >
                {tk.minuteLabel}
              </text>
            )}
          </g>
        ))}
      </g>

      {/* Inner 100-picosecond decade vernier notches */}
      <g>
        {staticGeometry.vernierNotches.map((vn) => (
          <g key={vn.idx}>
            <line
              x1={vn.x1}
              y1={vn.y1}
              x2={vn.x2}
              y2={vn.y2}
              stroke={vn.isDecade ? '#34d399' : 'rgba(52, 211, 153, 0.35)'}
              strokeWidth={vn.isDecade ? 1.8 : 0.8}
            />
            {vn.isDecade && (
              <text
                x={vn.labelX}
                y={vn.labelY}
                fill="#a7f3d0"
                fontSize={10}
                fontWeight={600}
                fontFamily="monospace"
                textAnchor="middle"
                dominantBaseline="central"
              >
                {vn.decadeLabel}
              </text>
            )}
          </g>
        ))}
      </g>

      {/* Ring unit labels at 12 o'clock */}
      <g fontFamily="monospace" fontSize={8.5} fill="#cbd5e1" textAnchor="middle">
        <text x={0} y={-254} fill="#22d3ee">
          ms {pad3(readout.millis)}
        </text>
        <text x={0} y={-212} fill="#c4b5fd">
          µs {pad3(readout.micros)}
        </text>
        <text x={0} y={-172} fill="#6ee7b7">
          ns {pad3(readout.nanos)} · {readout.sub100PsDigit}00ps
        </text>
      </g>

      {/* Main 360-degree / 6-minute Gnomon Sweep Hand (D3-transitioned) */}
      <g className="sundial-gnomon-hand">
        <polygon points="-4,0 0,-312 4,0" fill={`url(#gnomon-grad-${variant})`} />
        <circle cx={0} cy={-312} r={4.5} fill="#fef08a" />
      </g>

      {/* Inner 100-picosecond Vernier Needle (D3-transitioned) */}
      <g className="sundial-vernier-hand">
        <line x1={0} y1={0} x2={0} y2={-130} stroke="#34d399" strokeWidth={2.2} />
        <circle cx={0} cy={-130} r={3.5} fill="#6ee7b7" />
      </g>

      {/* Central Precision Telemetry Hub */}
      <circle
        cx={0}
        cy={0}
        r={74}
        fill="rgba(4, 9, 18, 0.94)"
        stroke="rgba(34, 211, 238, 0.45)"
        strokeWidth={1.4}
      />
      <g fontFamily="monospace" textAnchor="middle">
        <text x={0} y={-36} fontSize={8.5} fill="#94a3b8" letterSpacing="0.08em">
          360° SUNDIAL · 6m
        </text>
        <text x={0} y={-15} fontSize={16} fontWeight={700} fill="#fef08a">
          {pad2(readout.wholeMinutes)}:{pad2(readout.wholeSeconds)}
        </text>
        <text x={0} y={4} fontSize={10} fontWeight={600} fill="#22d3ee">
          {pad3(readout.millis)}.{pad3(readout.micros)}.{pad3(readout.nanos)}.{readout.sub100PsDigit}
        </text>
        <text x={0} y={20} fontSize={8.5} fill="#34d399">
          {readout.sundialAngleDeg.toFixed(3)}° · {readout.sub100PsDigit * 100}ps
        </text>
        <text x={0} y={35} fontSize={7.8} fill="#cbd5e1">
          H={physicsMetrics.energyH.toFixed(3)} · ν={physicsMetrics.windingNu.toFixed(3)}
        </text>
        <text x={0} y={48} fontSize={7.2} fill="#64748b">
          #{readout.tick100PsInCycle}
        </text>
      </g>
    </svg>
  );
}

export function FractalFloorSundial3DOverlay() {
  return (
    <group position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={0.82}>
      <Html
        transform
        distanceFactor={10}
        zIndexRange={[8, 0]}
        center
        style={{ pointerEvents: 'none' }}
      >
        <FractalFloorSundialSvg size={640} variant="floor" />
      </Html>
    </group>
  );
}

export function FractalFloorSundialLensModal({ onClose }: { onClose: () => void }) {
  const [exportNote, setExportNote] = useState<string>('');

  const comparison = useMemo(() => {
    const dt = (2 * Math.PI) / 100;
    const boris = simulateRadialRotationTrajectory({ method: 'boris', dt, steps: 100 });
    const rk4 = simulateRadialRotationTrajectory({ method: 'rk4', dt, steps: 100 });
    return { boris, rk4 };
  }, []);

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setExportNote(`Exported ${filename}`);
  };

  return (
    <div
      role="dialog"
      aria-label="360-Degree Fractal Floor Sundial SVG Inspection"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col items-center gap-3 p-4 rounded-xl bg-slate-950 border border-white/15 text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.85)] max-w-[540px] w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between w-full gap-3 border-b border-white/10 pb-2">
          <div className="text-xs font-semibold text-cyan-200 whitespace-nowrap">
            360° Fractal Floor Sundial · 6m to 100ps D3 Transitions
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded border border-white/10 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close sundial overlay"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <FractalFloorSundialSvg size={420} variant="lens" />

        <div className="w-full grid grid-cols-2 gap-2 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-[10px] font-mono tabular-nums">
          <div>
            <div className="text-slate-400">Boris ΔH / ΔL_can,z (t = 2π)</div>
            <div className="text-emerald-300">
              {comparison.boris.deltaH.toExponential(2)} /{' '}
              {comparison.boris.deltaLCanZ.toExponential(2)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">RK4 ΔH / ΔL_can,z (t = 2π)</div>
            <div className="text-rose-300">
              {comparison.rk4.deltaH.toExponential(2)} /{' '}
              {comparison.rk4.deltaLCanZ.toExponential(2)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <span className="text-[10px] font-mono text-slate-400">
            {exportNote || '100-step radial-rotational trajectory ready'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  'boris_trajectory.csv',
                  exportTrajectoryCsv(comparison.boris.history),
                  'text/csv;charset=utf-8'
                )
              }
              className="px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30 cursor-pointer whitespace-nowrap"
            >
              Download CSV
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  'boris_trajectory.json',
                  exportTrajectoryJson(comparison.boris.history, comparison.boris.metadata),
                  'application/json;charset=utf-8'
                )
              }
              className="px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap"
            >
              Download JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
