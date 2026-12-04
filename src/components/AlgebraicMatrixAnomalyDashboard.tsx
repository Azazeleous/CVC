import * as d3 from 'd3';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  Cpu,
  Grid,
  Play,
  Send,
  Sigma,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import {
  algebraicMatrixAnomalyEngine,
  evaluatePolyExp,
  LOGISTICS_DIMENSIONS,
  type AlgebraicAnomalySnapshot,
} from '../modules/AlgebraicMatrixAnomalyEngine';
import { secureApiClient } from '../modules/SecureApiPattern';

interface GeminiAnomalyBrief {
  headline: string;
  rootCauseDimension: string;
  stabilityAssessment: string;
  recommendedGatewayAction: string;
  confidencePct: number;
}

interface DecisionEntry {
  questionId?: string;
  answer?: unknown;
  confidence?: number;
}

interface AlgebraicMatrixAnomalyDashboardProps {
  onOpenGoogleHub?: () => void;
}

export function AlgebraicMatrixAnomalyDashboard({
  onOpenGoogleHub,
}: AlgebraicMatrixAnomalyDashboardProps) {
  const [snap, setSnap] = useState<AlgebraicAnomalySnapshot>(() =>
    algebraicMatrixAnomalyEngine.getSnapshot()
  );
  const [activeMatrixTab, setActiveMatrixTab] = useState<'H' | 'comm' | 'J'>('H');
  const [geminiBrief, setGeminiBrief] = useState<GeminiAnomalyBrief | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [triageResults, setTriageResults] = useState<DecisionEntry[] | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [gatewayReportAck, setGatewayReportAck] = useState<string | null>(null);

  useEffect(() => {
    return algebraicMatrixAnomalyEngine.subscribe(() => {
      setSnap(algebraicMatrixAnomalyEngine.getSnapshot());
    });
  }, []);

  const matrixToRender = useMemo(() => {
    if (activeMatrixTab === 'comm') return snap.commutatorMatrix;
    if (activeMatrixTab === 'J') return snap.jacobianMatrix;
    return snap.covarianceMatrix;
  }, [activeMatrixTab, snap]);

  // D3 PCA 6D->2D Biplot geometry
  const pcaPlot = useMemo(() => {
    const w = 420;
    const h = 230;
    const pad = 28;
    const pts = snap.points;
    const maxAbsX = Math.max(2.2, d3.max(pts, (p) => Math.abs(p.pc1)) || 2.2);
    const maxAbsY = Math.max(2.2, d3.max(pts, (p) => Math.abs(p.pc2)) || 2.2);
    const bound = Math.max(maxAbsX, maxAbsY) * 1.15;

    const xScale = d3.scaleLinear().domain([-bound, bound]).range([pad, w - pad]);
    const yScale = d3.scaleLinear().domain([-bound, bound]).range([h - pad, pad]);

    const e1 = snap.eigenModes[0]?.eigenvector || [1, 0, 0, 0, 0, 0];
    const e2 = snap.eigenModes[1]?.eigenvector || [0, 1, 0, 0, 0, 0];
    const arrowScale = bound * 0.72;
    const loadings = LOGISTICS_DIMENSIONS.map((dim, idx) => ({
      dim,
      x2: xScale((e1[idx] || 0) * arrowScale),
      y2: yScale((e2[idx] || 0) * arrowScale),
    }));

    const mappedPts = pts.map((p) => ({
      ...p,
      cx: xScale(p.pc1),
      cy: yScale(p.pc2),
    }));

    const r1 = Math.abs(xScale(bound * 0.48) - xScale(0));
    const r2 = Math.abs(xScale(bound * 0.82) - xScale(0));

    return {
      w,
      h,
      originX: xScale(0),
      originY: yScale(0),
      r1,
      r2,
      loadings,
      mappedPts,
    };
  }, [snap]);

  // D3 Polynomial-Exponential Trend & Derivative geometry
  const trendPlot = useMemo(() => {
    const w = 460;
    const h = 230;
    const padL = 38;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const pts = snap.points;
    const n = pts.length;

    const allVals = pts.flatMap((p) => [p.compositeScalar, p.fittedPolyExp]);
    const minY = Math.min(0, (d3.min(allVals) ?? 0) * 0.9);
    const maxY = Math.max(2.5, (d3.max(allVals) ?? 3) * 1.15);

    const xScale = d3.scaleLinear().domain([0, Math.max(1, n - 1)]).range([padL, w - padR]);
    const yScale = d3.scaleLinear().domain([minY, maxY]).range([h - padB, padT]);

    const bandThreshold = snap.sensitivitySigma * Math.max(0.18, snap.trendFit.rmse);

    const curveSamples = Array.from({ length: 48 }, (_, i) => {
      const tNorm = i / 47;
      const ev = evaluatePolyExp(tNorm, snap.trendFit);
      const x = xScale(tNorm * Math.max(1, n - 1));
      return {
        x,
        y: yScale(ev.value),
        yUpper: yScale(ev.value + bandThreshold),
        yLower: yScale(Math.max(minY, ev.value - bandThreshold)),
      };
    });

    const fitLine =
      d3
        .line<(typeof curveSamples)[number]>()
        .x((d) => d.x)
        .y((d) => d.y)(curveSamples) || '';

    const rawLine =
      d3
        .line<(typeof pts)[number]>()
        .x((_, idx) => xScale(idx))
        .y((d) => yScale(d.compositeScalar))(pts) || '';

    const upperLowerArea =
      d3
        .area<(typeof curveSamples)[number]>()
        .x((d) => d.x)
        .y0((d) => d.yLower)
        .y1((d) => d.yUpper)(curveSamples) || '';

    return {
      w,
      h,
      fitLine,
      rawLine,
      upperLowerArea,
      dots: pts.map((p, idx) => ({
        ...p,
        cx: xScale(idx),
        cy: yScale(p.compositeScalar),
      })),
    };
  }, [snap]);

  const handleRunGeminiBrief = async () => {
    setGeminiLoading(true);
    setGeminiError(null);
    try {
      const res = await fetch('/api/gemini/anomaly-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trendFit: snap.trendFit,
          eigenModes: snap.eigenModes,
          spectralConditionNumber: snap.spectralConditionNumber,
          commutatorFrobeniusNorm: snap.commutatorFrobeniusNorm,
          anomalyCount: snap.anomalyCount,
          latestSeverity: snap.latestSeverity,
          recentPoints: snap.points.slice(-5).map((p) => ({
            step: p.step,
            corridor: p.corridor,
            mahalanobisD: p.mahalanobisD,
            residualZ: p.residualZ,
            severity: p.severity,
            dominantDim: p.dominantDim,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Gemini synthesis failed (${res.status})`);
      }
      setGeminiBrief(json.brief);
    } catch (err) {
      setGeminiError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeminiLoading(false);
    }
  };

  const handleRunDecisionsTriage = async () => {
    setTriageLoading(true);
    setGeminiError(null);
    try {
      const latest = snap.points[snap.points.length - 1];
      const summary = `Corridor=${latest?.corridor || 'Pacific'}, Severity=${snap.latestSeverity}, AnomalyCount=${snap.anomalyCount}, PolyExpAlpha=${snap.trendFit.alpha}, Lyapunov=${snap.trendFit.lyapunovExponent}, SpectralCond=${snap.spectralConditionNumber}, LieCommNorm=${snap.commutatorFrobeniusNorm}, MahalanobisD=${latest?.mahalanobisD}, ResidualZ=${latest?.residualZ}, DominantDim=${latest?.dominantDim}`;
      const res = await fetch('/api/gemini/decision-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telemetrySummary: summary }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Decisions API failed (${res.status})`);
      }
      const answersMap = (json.answers || {}) as Record<string, { type?: string; noul?: number; choice?: string; score?: number; confidence?: number }>;
      const entries: DecisionEntry[] = Object.entries(answersMap).map(([questionId, ans]) => ({
        questionId,
        answer: ans.type === 'noul' ? `P(yes)=${ans.noul}` : ans.type === 'choice' ? ans.choice : ans.type === 'score' ? `score=${ans.score}` : ans,
        confidence: ans.confidence,
      }));
      setTriageResults(entries);
    } catch (err) {
      setGeminiError(err instanceof Error ? err.message : String(err));
    } finally {
      setTriageLoading(false);
    }
  };

  const handleDispatchGatewayAnomaly = async () => {
    const latest = snap.points[snap.points.length - 1];
    const resp = await secureApiClient.executeSecureRequest({
      endpoint: '/api/gateway/anomaly-report',
      method: 'POST',
      commandName: 'RECORD_ALGEBRAIC_ANOMALY',
      payload: {
        corridor: latest?.corridor || 'Global Mesh',
        severity: snap.latestSeverity,
        lyapunovExponent: snap.trendFit.lyapunovExponent,
        spectralConditionNumber: snap.spectralConditionNumber,
        commutatorNorm: snap.commutatorFrobeniusNorm,
        galoisParityHex: snap.galoisParityHex,
      },
    });
    if (resp.success && resp.data?.report) {
      setGatewayReportAck(`Recorded ${resp.data.report.reportId} (${resp.data.report.severity})`);
    } else {
      setGatewayReportAck(`Gateway error: ${resp.error || 'Unknown'}`);
    }
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Banner & Action Strip */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <Sigma className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-cyan-200 tracking-wide">
              ABSTRACT ALGEBRA &amp; CALCULUS MATRIX ANOMALY ENGINE
            </div>
            <div className="text-[11px] text-slate-400">
              GF(256) Parity 0x{snap.galoisParityHex} · so(6) Commutator [J,H] · Jacobi Eigen-Spectrum · y(t) = e^(αt) Σ c_k t^k
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
              snap.latestSeverity === 'EXPONENTIAL_ANOMALY'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : snap.latestSeverity === 'DRIFT_WARNING'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
            }`}
          >
            STATE: {snap.latestSeverity}
          </span>
          {onOpenGoogleHub && (
            <button
              type="button"
              onClick={onOpenGoogleHub}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
            >
              Export via Google Hub
            </button>
          )}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-black/60 border border-white/10 items-center">
        <div className="lg:col-span-3 flex items-center gap-2">
          <span className="text-slate-400 text-[11px]">Poly Degree:</span>
          {([2, 3, 4] as const).map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={() => algebraicMatrixAnomalyEngine.setPolyDegree(deg)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                snap.polyDegree === deg
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              d={deg}
            </button>
          ))}
        </div>

        <div className="lg:col-span-4 flex items-center gap-3">
          <span className="text-slate-400 text-[11px] whitespace-nowrap">
            Threshold: {snap.sensitivitySigma.toFixed(2)}σ
          </span>
          <input
            type="range"
            min={1.4}
            max={3.5}
            step={0.05}
            value={snap.sensitivitySigma}
            onChange={(e) => algebraicMatrixAnomalyEngine.setSensitivitySigma(parseFloat(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        <div className="lg:col-span-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => algebraicMatrixAnomalyEngine.toggleStreaming()}
            className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer ${
              snap.streaming
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            }`}
          >
            {snap.streaming ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {snap.streaming ? 'Pause Stream' : 'Live Stream'}
          </button>

          <button
            type="button"
            onClick={() => algebraicMatrixAnomalyEngine.injectExponentialAnomaly(3.3)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 hover:bg-rose-500/30 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> Inject Exponential Shock
          </button>

          <button
            type="button"
            onClick={() => void handleDispatchGatewayAnomaly()}
            className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-slate-200 hover:bg-white/15 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> Log to Gateway
          </button>
        </div>
      </div>

      {gatewayReportAck && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-200 text-[11px]">
          Gateway Sync Journal: {gatewayReportAck}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3 rounded-xl bg-black/60 border border-white/10">
          <div className="text-[10px] text-slate-400">GROWTH EXPONENT α</div>
          <div className="text-base font-bold text-cyan-300 mt-1">{snap.trendFit.alpha >= 0 ? '+' : ''}{snap.trendFit.alpha}</div>
        </div>
        <div className="p-3 rounded-xl bg-black/60 border border-white/10">
          <div className="text-[10px] text-slate-400">TREND R² / RMSE</div>
          <div className="text-base font-bold text-emerald-300 mt-1">
            {snap.trendFit.rSquared.toFixed(3)} / {snap.trendFit.rmse.toFixed(2)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-black/60 border border-white/10">
          <div className="text-[10px] text-slate-400">SPECTRAL κ(H)</div>
          <div className="text-base font-bold text-amber-300 mt-1">{snap.spectralConditionNumber}</div>
        </div>
        <div className="p-3 rounded-xl bg-black/60 border border-white/10">
          <div className="text-[10px] text-slate-400">||[J, H]||_F COMMUTATOR</div>
          <div className="text-base font-bold text-fuchsia-300 mt-1">{snap.commutatorFrobeniusNorm}</div>
        </div>
        <div className="p-3 rounded-xl bg-black/60 border border-white/10">
          <div className="text-[10px] text-slate-400">ANOMALIES / WARNINGS</div>
          <div className="text-base font-bold text-rose-300 mt-1">
            {snap.anomalyCount} / {snap.warningCount}
          </div>
        </div>
      </div>

      {/* High-Dimensional Visualizations: PCA Biplot + Poly-Exp Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 6D->2D PCA Eigen-Projection Biplot */}
        <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-cyan-200 font-bold flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-cyan-400" /> 6D → 2D JACOBI EIGEN-BIPLOT (PC1 × PC2)
            </span>
            <span className="text-[10px] text-slate-400">
              Var: {((snap.eigenModes[0]?.explainedVariancePct || 0) + (snap.eigenModes[1]?.explainedVariancePct || 0)).toFixed(1)}%
            </span>
          </div>

          <svg viewBox={`0 0 ${pcaPlot.w} ${pcaPlot.h}`} className="w-full h-56 bg-slate-950/80 rounded-xl border border-white/5">
            <circle cx={pcaPlot.originX} cy={pcaPlot.originY} r={pcaPlot.r1} fill="none" stroke="rgba(34,211,238,0.18)" strokeDasharray="3 3" />
            <circle cx={pcaPlot.originX} cy={pcaPlot.originY} r={pcaPlot.r2} fill="none" stroke="rgba(244,63,94,0.28)" strokeDasharray="4 4" />
            <line x1={12} y1={pcaPlot.originY} x2={pcaPlot.w - 12} y2={pcaPlot.originY} stroke="rgba(255,255,255,0.12)" />
            <line x1={pcaPlot.originX} y1={12} x2={pcaPlot.originX} y2={pcaPlot.h - 12} stroke="rgba(255,255,255,0.12)" />

            {pcaPlot.loadings.map((l) => (
              <g key={l.dim}>
                <line
                  x1={pcaPlot.originX}
                  y1={pcaPlot.originY}
                  x2={l.x2}
                  y2={l.y2}
                  stroke="rgba(56,189,248,0.55)"
                  strokeWidth={1.3}
                />
                <text x={l.x2 + 4} y={l.y2} fill="#94a3b8" fontSize="9">
                  {l.dim}
                </text>
              </g>
            ))}

            {pcaPlot.mappedPts.map((pt) => {
              const fill =
                pt.severity === 'EXPONENTIAL_ANOMALY'
                  ? '#fb7185'
                  : pt.severity === 'DRIFT_WARNING'
                    ? '#fbbf24'
                    : '#34d399';
              return (
                <circle
                  key={pt.id}
                  cx={pt.cx}
                  cy={pt.cy}
                  r={pt.severity === 'EXPONENTIAL_ANOMALY' ? 5.2 : 3.2}
                  fill={fill}
                  fillOpacity={0.88}
                  stroke={pt.severity === 'EXPONENTIAL_ANOMALY' ? '#ffffff' : 'none'}
                  strokeWidth={1}
                />
              );
            })}
          </svg>
        </div>

        {/* Polynomial-Exponential Trend & Analytical Envelope */}
        <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-emerald-200 font-bold flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-emerald-400" /> POLYNOMIAL-EXPONENTIAL TREND &amp; ±σ ENVELOPE
            </span>
            <span className="text-[10px] text-slate-400">
              λ_L = {snap.trendFit.lyapunovExponent}
            </span>
          </div>

          <svg viewBox={`0 0 ${trendPlot.w} ${trendPlot.h}`} className="w-full h-56 bg-slate-950/80 rounded-xl border border-white/5">
            <path d={trendPlot.upperLowerArea} fill="rgba(16,185,129,0.12)" />
            <path d={trendPlot.fitLine} fill="none" stroke="#34d399" strokeWidth={2} strokeDasharray="5 3" />
            <path d={trendPlot.rawLine} fill="none" stroke="#22d3ee" strokeWidth={1.6} />

            {trendPlot.dots.map((pt) => {
              if (pt.severity === 'NOMINAL') return null;
              return (
                <g key={pt.id}>
                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={pt.severity === 'EXPONENTIAL_ANOMALY' ? 5.5 : 4}
                    fill={pt.severity === 'EXPONENTIAL_ANOMALY' ? '#fb7185' : '#fbbf24'}
                    stroke="#020617"
                    strokeWidth={1.2}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Matrix Tensor Heatmap & Jacobi Eigen-Spectrum */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-cyan-200 flex items-center gap-1.5">
              <Grid className="w-4 h-4 text-cyan-400" /> 6×6 CALCULUS &amp; LIE MATRIX TENSOR
            </span>
            <div className="flex gap-1">
              {([
                { id: 'H', label: 'Hessian H' },
                { id: 'comm', label: 'Lie [J,H]' },
                { id: 'J', label: 'Skew J' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveMatrixTab(t.id)}
                  className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    activeMatrixTab === t.id ? 'bg-cyan-500 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-6 gap-1">
            {matrixToRender.flatMap((row, rIdx) =>
              row.map((val, cIdx) => {
                const intensity = Math.min(1, Math.abs(val) / 1.5);
                const bg =
                  val >= 0
                    ? `rgba(34, 211, 238, ${(0.08 + intensity * 0.45).toFixed(2)})`
                    : `rgba(244, 63, 94, ${(0.08 + intensity * 0.45).toFixed(2)})`;
                return (
                  <div
                    key={`${rIdx}-${cIdx}`}
                    style={{ backgroundColor: bg }}
                    title={`${LOGISTICS_DIMENSIONS[rIdx]} × ${LOGISTICS_DIMENSIONS[cIdx]} = ${val}`}
                    className="py-2 text-center rounded border border-white/10 text-[10px] font-semibold text-white"
                  >
                    {val.toFixed(2)}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-6 p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-400" /> EIGEN-SPECTRUM &amp; RECENT RESIDUALS
            </span>
            <span className="text-[10px] text-slate-400">Trace = {snap.matrixTrace}</span>
          </div>

          <div className="space-y-1.5">
            {snap.eigenModes.slice(0, 4).map((mode) => (
              <div key={mode.index} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/5 text-[11px]">
                <span className="text-cyan-300 font-bold">λ{mode.index} ({mode.dominantDim})</span>
                <span className="text-slate-200">{mode.eigenvalue.toFixed(4)}</span>
                <span className="text-emerald-300">{mode.explainedVariancePct}% var</span>
              </div>
            ))}
          </div>

          <div className="max-h-32 overflow-y-auto border-t border-white/10 pt-2 space-y-1">
            {snap.points.slice(-6).reverse().map((pt) => (
              <div key={pt.id} className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-slate-900/80">
                <span className="text-slate-300">#{pt.step} {pt.corridor}</span>
                <span className="text-cyan-300">D_M={pt.mahalanobisD}</span>
                <span className="text-amber-300">z={pt.residualZ}</span>
                <span className="text-slate-400">GF:{pt.galoisTagHex}</span>
                <span
                  className={
                    pt.severity === 'EXPONENTIAL_ANOMALY'
                      ? 'text-rose-300 font-bold'
                      : pt.severity === 'DRIFT_WARNING'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }
                >
                  {pt.severity}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Server-Side Gemini 4 Hydrogen & Decisions API Integration */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-fuchsia-400/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-fuchsia-200 flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-fuchsia-400" />
            GEMINI 4 HYDROGEN SYNTHESIS &amp; DECISIONS API TRIAGE
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={geminiLoading}
              onClick={() => void handleRunGeminiBrief()}
              className="px-3 py-1.5 rounded-lg bg-fuchsia-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {geminiLoading ? 'Synthesizing...' : 'Gemini Eigen Synthesis'}
            </button>
            <button
              type="button"
              disabled={triageLoading}
              onClick={() => void handleRunDecisionsTriage()}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-bold hover:bg-cyan-500/30 disabled:opacity-50 cursor-pointer"
            >
              {triageLoading ? 'Evaluating...' : 'Decisions API Triage'}
            </button>
          </div>
        </div>

        {geminiError && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-[11px]">
            {geminiError}
          </div>
        )}

        {geminiBrief && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-black/60 border border-fuchsia-400/25">
            <div>
              <div className="text-fuchsia-300 font-bold">{geminiBrief.headline}</div>
              <div className="text-slate-300 mt-1">{geminiBrief.stabilityAssessment}</div>
            </div>
            <div className="space-y-1 text-[11px]">
              <div><span className="text-slate-400">Root Dimension:</span> <span className="text-cyan-300">{geminiBrief.rootCauseDimension}</span></div>
              <div><span className="text-slate-400">Gateway Action:</span> <span className="text-emerald-300">{geminiBrief.recommendedGatewayAction}</span></div>
              <div><span className="text-slate-400">Confidence:</span> <span className="text-amber-300">{geminiBrief.confidencePct}%</span></div>
            </div>
          </div>
        )}

        {triageResults && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {triageResults.map((d, idx) => (
              <div key={d.questionId || idx} className="p-2.5 rounded-xl bg-black/60 border border-cyan-400/25 text-[11px]">
                <div className="text-cyan-300 font-bold uppercase">{d.questionId}</div>
                <div className="text-white mt-1">Answer: {JSON.stringify(d.answer)}</div>
                {typeof d.confidence === 'number' && (
                  <div className="text-emerald-300 text-[10px]">Calibrated conf: {(d.confidence * 100).toFixed(1)}%</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
