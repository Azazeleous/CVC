import { useEffect, useRef, useState } from 'react';
import { Activity, Pause, Play, Volume2 } from 'lucide-react';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';

type TimebaseMs = 0.5 | 1 | 2;

export function FmOscilloscope() {
  const {
    engine,
    audioActive,
    frequencyMHz,
    fineTuneKhz,
    soundBankHz,
    transmitting,
    txSource,
    activateAudio,
  } = useP2PAudioFM();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timebaseMs, setTimebaseMs] = useState<TimebaseMs>(1);
  const [paused, setPaused] = useState(false);
  const [readout, setReadout] = useState({
    rmsPct: 0,
    devPct: 0,
    bassPct: 0,
    midPct: 0,
    highPct: 0,
    liveAudio: false,
  });

  const timebaseRef = useRef(timebaseMs);
  timebaseRef.current = timebaseMs;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const freqRef = useRef(frequencyMHz);
  freqRef.current = frequencyMHz;
  const fineRef = useRef(fineTuneKhz);
  fineRef.current = fineTuneKhz;
  const busHzRef = useRef(soundBankHz);
  busHzRef.current = soundBankHz;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phaseOffset = 0;
    let lastReadoutTs = 0;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let cssW = canvas.clientWidth || 640;
    let cssH = canvas.clientHeight || 136;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cssW = Math.max(200, canvas.clientWidth || 640);
      cssH = Math.max(96, canvas.clientHeight || 136);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const drawFrame = (now: number) => {
      rafId = window.requestAnimationFrame(drawFrame);
      if (pausedRef.current) return;

      const metrics = engine.sampleRealtimeMetrics();
      const wf = metrics.waveform;
      const wfLen = wf.length;
      const busHz = busHzRef.current || engine.getSoundBankBusHz() || 963;
      const tbSec = (timebaseRef.current * 8) / 1000; // 8 horizontal graticule divisions

      if (now - lastReadoutTs > 140) {
        lastReadoutTs = now;
        setReadout({
          rmsPct: Number((metrics.rms * 100).toFixed(2)),
          devPct: Number((metrics.carrierDeviation * 100).toFixed(1)),
          bassPct: Math.round(metrics.bass * 100),
          midPct: Math.round(metrics.mid * 100),
          highPct: Math.round(metrics.high * 100),
          liveAudio: metrics.active,
        });
      }

      phaseOffset += 0.045;

      // Background & Graticule
      ctx.fillStyle = '#030710';
      ctx.fillRect(0, 0, cssW, cssH);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const cols = 8;
      const rows = 4;
      for (let c = 1; c < cols; c++) {
        const gx = Math.round((c / cols) * cssW) + 0.5;
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, cssH);
      }
      for (let r = 1; r < rows; r++) {
        const gy = Math.round((r / rows) * cssH) + 0.5;
        ctx.moveTo(0, gy);
        ctx.lineTo(cssW, gy);
      }
      ctx.stroke();

      // Center zero-crossing axis
      const midY = cssH * 0.5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(cssW, Math.round(midY) + 0.5);
      ctx.stroke();

      // Rising-edge zero-crossing trigger search on sub-carrier waveform
      let triggerIdx = 0;
      if (metrics.active && wfLen > 4) {
        const searchLimit = Math.floor(wfLen * 0.5);
        for (let i = 1; i < searchLimit; i++) {
          if (wf[i - 1] < 0 && wf[i] >= 0) {
            triggerIdx = i;
            break;
          }
        }
      }

      const sampleCount = Math.min(256, Math.max(128, Math.floor(cssW * 0.65)));
      const fineShiftRatio = fineRef.current / 50; // -1..+1
      const fmBeta = metrics.active
        ? 2.2 + metrics.carrierDeviation * 5.5
        : 1.35 + Math.abs(fineShiftRatio) * 1.1;

      // Trace 1: 963Hz (active Sound Bank) FM Carrier Signal (Cyan)
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let carrierPhase = phaseOffset * 2.4;
      const baseCycles = busHz * tbSec;
      const dPhaseBase = (Math.PI * 2 * baseCycles) / sampleCount;

      for (let s = 0; s < sampleCount; s++) {
        const u = s / (sampleCount - 1);
        const x = u * cssW;
        const idx = (triggerIdx + Math.floor(u * (wfLen * 0.5))) % wfLen;
        const modSample = metrics.active
          ? wf[idx]
          : Math.sin(u * Math.PI * 4 + phaseOffset + freqRef.current) * 0.22;

        carrierPhase += dPhaseBase * (1 + fineShiftRatio * 0.08 + modSample * fmBeta * 0.14);
        const yVal = Math.sin(carrierPhase) * (metrics.active ? 0.68 : 0.42);
        const y = midY - yVal * (cssH * 0.39);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Trace 2: Sub-carrier Audio Modulation Envelope / Live Time-Domain (Amber)
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      for (let s = 0; s < sampleCount; s++) {
        const u = s / (sampleCount - 1);
        const x = u * cssW;
        const idx = (triggerIdx + Math.floor(u * (wfLen * 0.5))) % wfLen;
        const audioSample = metrics.active
          ? Math.max(-1, Math.min(1, wf[idx] * 1.65))
          : Math.sin(u * Math.PI * 2 * (1.5 + Math.abs(fineShiftRatio)) + phaseOffset) *
            Math.cos(u * Math.PI * 5 - phaseOffset * 0.6) *
            0.35;

        const y = midY - audioSample * (cssH * 0.41);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [engine]);

  return (
    <div className="pt-3 mt-3 border-t border-slate-800/80 space-y-2 font-mono text-xs">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
            <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>FM Carrier &amp; Sub-Carrier Oscilloscope</span>
          </div>
          <div className="flex items-center gap-2.5 text-[11px] text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-cyan-300">
              <span aria-hidden="true" className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
              {soundBankHz.toFixed(0)} Hz Carrier ({frequencyMHz.toFixed(1)} MHz{' '}
              {fineTuneKhz >= 0 ? `+${fineTuneKhz}` : fineTuneKhz} kHz)
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span aria-hidden="true" className="w-2.5 h-0.5 bg-amber-400 inline-block" />
              Sub-Carrier Mod ({transmitting ? `TX ${txSource.toUpperCase()}` : 'RX Monitor'})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!audioActive && (
            <button
              type="button"
              onClick={() => void activateAudio()}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-[11px] whitespace-nowrap transition-colors cursor-pointer"
            >
              <Volume2 className="w-3 h-3" />
              Enable Audio
            </button>
          )}
          <div
            className="flex items-center bg-slate-900/90 border border-slate-800 rounded-md p-0.5"
            role="group"
            aria-label="Oscilloscope timebase"
          >
            {([0.5, 1, 2] as TimebaseMs[]).map((tb) => (
              <button
                key={tb}
                type="button"
                onClick={() => setTimebaseMs(tb)}
                className={`px-2 py-0.5 rounded text-[10px] tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                  timebaseMs === tb
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tb}ms/div
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            title={paused ? 'Resume waveform capture' : 'Hold waveform capture'}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-300 hover:text-white text-[11px] whitespace-nowrap transition-colors cursor-pointer"
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {paused ? 'Run' : 'Hold'}
          </button>
        </div>
      </div>

      {/* Live Dual-Trace Canvas */}
      <div className="relative w-full h-32 rounded-lg overflow-hidden border border-slate-800 bg-[#030710]">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-label="Live 963Hz FM carrier and sub-carrier audio modulation oscilloscope"
        />
      </div>

      {/* Numeric Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className={readout.liveAudio ? 'text-emerald-300' : 'text-slate-400'}>
            {readout.liveAudio ? 'Live WebAudio Signal' : 'Reference Standby (Audio Off)'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Mod RMS: {readout.rmsPct.toFixed(2)}%</span>
          <span aria-hidden="true">·</span>
          <span>Peak Deviation: {readout.devPct.toFixed(1)}%</span>
        </div>
        <div className="flex items-center gap-2">
          <span>Bass {readout.bassPct}%</span>
          <span aria-hidden="true">·</span>
          <span>Mid {readout.midPct}%</span>
          <span aria-hidden="true">·</span>
          <span>High {readout.highPct}%</span>
        </div>
      </div>
    </div>
  );
}
