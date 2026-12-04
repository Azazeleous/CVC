import React from 'react';
import { Grid, Sparkles } from 'lucide-react';
import { GroverState } from '../modules/GroverQuantumSimulator';

interface GroverHeatmapGridProps {
  groverState: GroverState;
}

export function GroverHeatmapGrid({ groverState }: GroverHeatmapGridProps) {
  const { amplitudes, targetState, searchSpaceSize, iteration } = groverState;

  // Determine grid columns based on search space size (e.g. 4x4 or 2x2)
  const cols = searchSpaceSize <= 4 ? 2 : 4;

  return (
    <div className="p-5 rounded-2xl bg-black/80 border border-cyan-500/30 space-y-4 shadow-[0_0_30px_rgba(0,255,204,0.15)]">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <span className="font-mono text-xs font-bold text-cyan-200 flex items-center gap-2">
          <Grid className="w-4 h-4 text-cyan-400" /> 2D PROBABILITY DISTRIBUTION HEATMAP (ITERATION {iteration})
        </span>
        <span className="font-mono text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
          State Space N = {searchSpaceSize}
        </span>
      </div>

      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {amplitudes.map((amp, idx) => {
          const isTarget = idx === targetState;
          const prob = amp.probability; // 0 to 100
          // Color intensity mapping based on probability
          const intensity = Math.min(1.0, Math.max(0.1, prob / 100));

          return (
            <div
              key={idx}
              className={`p-4 rounded-xl border flex flex-col justify-between transition-all duration-300 ${
                isTarget
                  ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)]'
                  : 'bg-black/60 border-white/10 hover:border-white/30'
              }`}
              style={{
                backgroundColor: isTarget
                  ? `rgba(245, 158, 11, ${0.15 + intensity * 0.4})`
                  : `rgba(0, 255, 204, ${0.05 + intensity * 0.35})`,
              }}
            >
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className={isTarget ? 'text-amber-300 font-bold' : 'text-cyan-300'}>
                  {amp.stateStr}
                </span>
                {isTarget && <span className="text-[10px] text-amber-400 font-bold">TARGET</span>}
              </div>

              <div className="my-3 text-center">
                <div className="text-xl font-bold font-mono tracking-tight text-white tabular-nums">
                  {prob}%
                </div>
                <div className="text-[10px] text-white/60 font-mono">
                  Amp: {amp.amplitude}
                </div>
              </div>

              <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isTarget ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                  style={{ width: `${Math.max(4, prob)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[10px] text-white/50 font-mono text-center">
        Heatmap cell background intensity scales dynamically with quantum state probability amplitude.
      </div>
    </div>
  );
}
