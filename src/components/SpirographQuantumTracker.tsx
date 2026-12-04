import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Minimize2, Compass } from 'lucide-react';
import { useModularPacking } from '../hooks/useModularPacking';
import { nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import type { CornerZone } from '../utils/modularPacking';

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

export function SpirographQuantumTracker() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [coords, setCoords] = useState({ t: 0, px: 0, py: 0, topoPct: 95.0, latDeg: 0, lonDeg: 0 });
  const { getPanelLayout, togglePanel, doubleClickExpand, setPanelMode, setPanelCorner } =
    useModularPacking();

  const panelLayout = getPanelLayout('spirograph-hud');
  const isActive = panelLayout.mode !== 'minimized';

  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId = 0;
    let t = 0;
    let frameCounter = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      t += 0.02;
      frameCounter++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;

      // 4D Tracing Spirograph via Ray casting mathematical projection
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(0, 255, 204, 0.35)';
      ctx.lineWidth = 1.5;

      const R = Math.min(canvas.width, canvas.height) * 0.22;
      const r = R * 0.36;
      const p = R * 0.61;

      for (let theta = 0; theta < Math.PI * 8; theta += 0.05) {
        const x = cx + (R - r) * Math.cos(theta + t) + p * Math.cos(((R - r) / r) * (theta + t));
        const y = cy + (R - r) * Math.sin(theta + t) - p * Math.sin(((R - r) / r) * (theta + t));

        if (theta === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      const px = cx + Math.sin(t * 3) * (R * 1.15);
      const py = cy + Math.cos(t * 2) * (R * 0.85);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 255, 204, 0.85)';
      ctx.font = '11px monospace';
      ctx.fillText(
        `SPIRO_4D t:${t.toFixed(2)} px:[${px.toFixed(0)},${py.toFixed(0)}]`,
        px + 8,
        py - 8
      );

      if (frameCounter % 10 === 0) {
        const vectors = nexusNodeTunnelBus.getScanVectors();
        const activeVec = vectors[Math.floor(frameCounter / 10) % vectors.length];
        setCoords({
          t,
          px,
          py,
          topoPct: activeVec?.topographyPercentile ?? 95.0,
          latDeg: activeVec?.latDeg ?? 0,
          lonDeg: activeVec?.lonDeg ?? 0,
        });
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [isActive]);

  if (!isActive) {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('spirograph-hud')}
        onDoubleClick={() => doubleClickExpand('spirograph-hud')}
        style={{ left: x, top: y, width, height }}
        className={`fixed z-40 flex items-center justify-center rounded-xl bg-black/80 border border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-400 transition-all duration-300 backdrop-blur-md shadow-[0_0_16px_rgba(0,0,0,0.6)] cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
        title="Enable 4D Spirograph Eye Focus & Telemetry Overlay"
        aria-label="Toggle 4D Spirograph Eye Overlay"
      >
        <Eye className="w-4 h-4" />
      </button>
    );
  }

  const { x, y, width, height } = panelLayout.rect;

  return (
    <>
      <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-20" />
      <div
        style={{ left: x, top: y, width, maxHeight: height }}
        onDoubleClick={() => doubleClickExpand('spirograph-hud')}
        className="fixed z-30 flex flex-col p-3 rounded-2xl bg-black/85 border border-cyan-500/40 text-cyan-200 font-mono text-xs backdrop-blur-xl shadow-2xl transition-all duration-200"
      >
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10 select-none cursor-pointer">
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-bold truncate">4D Quantum Eye</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {CORNERS.map((c) => (
              <button
                key={c.zone}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPanelCorner('spirograph-hud', c.zone);
                }}
                className={`px-1 py-0.5 rounded text-[10px] border ${
                  panelLayout.corner === c.zone
                    ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                    : 'border-white/10 text-white/50 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelMode('spirograph-hud', 'minimized');
              }}
              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
              title="Minimize Eye Overlay"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="space-y-1 text-[11px] text-slate-300 tabular-nums">
          <div className="flex justify-between">
            <span className="text-slate-400">Phase t:</span>
            <span className="text-cyan-300">{coords.t.toFixed(2)} rad</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Ray Vector:</span>
            <span className="text-amber-300">
              [{coords.px.toFixed(0)}, {coords.py.toFixed(0)}]
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Scan Grid (24):</span>
            <span className="text-emerald-300">
              {coords.latDeg.toFixed(1)}°, {coords.lonDeg.toFixed(1)}°
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Topo Opacity:</span>
            <span className="text-cyan-300">{coords.topoPct.toFixed(1)}%</span>
          </div>
          <button
            type="button"
            onClick={() => setPanelMode('spirograph-hud', 'minimized')}
            className="mt-2 w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[11px]"
          >
            <EyeOff className="w-3.5 h-3.5" /> Hide Overlay
          </button>
        </div>
      </div>
    </>
  );
}
