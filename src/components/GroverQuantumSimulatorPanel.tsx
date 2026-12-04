import { useState, useEffect } from 'react';
import { Cpu, Play, RotateCcw, Sparkles, CheckCircle2 } from 'lucide-react';
import { groverSimulator, GroverState } from '../modules/GroverQuantumSimulator';
import { GroverHeatmapGrid } from './GroverHeatmapGrid';

export function GroverQuantumSimulatorPanel() {
  const [state, setState] = useState<GroverState>(groverSimulator.getState());
  const [autoPlay, setAutoPlay] = useState<boolean>(false);

  useEffect(() => {
    let timer: any;
    if (autoPlay) {
      timer = setInterval(() => {
        setState(groverSimulator.stepIteration());
      }, 800);
    }
    return () => clearInterval(timer);
  }, [autoPlay]);

  const handleStep = () => {
    setAutoPlay(false);
    setState(groverSimulator.stepIteration());
  };

  const handleReset = () => {
    setAutoPlay(false);
    groverSimulator.reset();
    setState(groverSimulator.getState());
  };

  const handleQubitsChange = (q: number) => {
    setAutoPlay(false);
    groverSimulator.setQubits(q);
    setState(groverSimulator.getState());
  };

  const handleTargetChange = (t: number) => {
    setAutoPlay(false);
    groverSimulator.setTargetState(t);
    setState(groverSimulator.getState());
  };

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-fuchsia-500/15 border border-cyan-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Cpu className="w-6 h-6 text-cyan-400 animate-pulse" />
          <div>
            <div className="font-bold text-sm text-cyan-200">GROVER'S QUANTUM SEARCH ALGORITHM SIMULATOR</div>
            <div className="text-white/60 text-[11px]">Amplitude amplification & oracle phase inversion across N = {state.searchSpaceSize} search states</div>
          </div>
        </div>
        <div className="bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px] text-cyan-300">
          Optimal Iterations: ~{state.optimalIterations}
        </div>
      </div>

      {/* Control Configuration Panel */}
      <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-white/60 mb-1.5">Qubit Count (n)</label>
            <div className="flex gap-2">
              {[2, 3, 4].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleQubitsChange(q)}
                  className={`flex-1 py-2 rounded-xl border font-bold transition-all ${
                    state.qubits === q
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(0,255,204,0.3)]'
                      : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  {q} Qubits ({1 << q})
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-white/60 mb-1.5">Target Winning State</label>
            <select
              value={state.targetState}
              onChange={(e) => handleTargetChange(parseInt(e.target.value))}
              className="w-full bg-black/60 border border-white/15 rounded-xl p-2.5 text-white focus:border-cyan-400 focus:outline-none"
            >
              {Array.from({ length: state.searchSpaceSize }).map((_, idx) => (
                <option key={idx} value={idx}>
                  |{idx.toString(2).padStart(state.qubits, '0')}⟩ (Dec: {idx})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleStep}
              className="flex-1 py-2.5 rounded-xl bg-cyan-500 text-black font-bold hover:brightness-110 transition-all flex items-center justify-center gap-1.5 shadow-[0_0_15px_rgba(0,255,204,0.3)]"
            >
              <Play className="w-3.5 h-3.5" /> STEP ({state.iteration})
            </button>
            <button
              type="button"
              onClick={() => setAutoPlay(!autoPlay)}
              className={`px-4 py-2.5 rounded-xl border font-bold transition-colors ${
                autoPlay
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
              }`}
            >
              {autoPlay ? 'PAUSE' : 'AUTO'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70"
              title="Reset Circuit"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col justify-center items-end bg-black/50 p-3 rounded-xl border border-white/10">
            <div className="text-white/50 text-[10px]">SUCCESS PROBABILITY</div>
            <div className="text-lg font-bold text-emerald-300 mt-0.5">{state.successProbability}%</div>
          </div>
        </div>
      </div>

      {/* Probability Amplitude Distribution Bar Chart */}
      <div className="p-6 rounded-2xl bg-black/85 border border-cyan-500/30 space-y-4 shadow-[0_0_40px_rgba(0,255,204,0.15)]">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="font-bold text-cyan-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" /> PROBABILITY AMPLITUDE CONVERGENCE
          </span>
          <span className="text-[11px] text-white/60">
            Iteration {state.iteration} / Optimal {state.optimalIterations}
          </span>
        </div>

        <div className="space-y-3 pt-2">
          {state.amplitudes.map((amp, idx) => {
            const isTarget = idx === state.targetState;
            return (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-bold ${isTarget ? 'text-amber-300' : 'text-white/80'}`}>
                    {amp.stateStr} {isTarget && '★ [TARGET ORACLE]'}
                  </span>
                  <span className="tabular-nums text-cyan-300 font-semibold">{amp.probability}% (Amp: {amp.amplitude})</span>
                </div>
                <div className="w-full h-4 bg-white/5 rounded-full overflow-hidden p-0.5 border border-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isTarget
                        ? 'bg-gradient-to-r from-amber-400 to-emerald-400 shadow-[0_0_15px_rgba(245,158,11,0.5)]'
                        : 'bg-cyan-500/50'
                    }`}
                    style={{ width: `${Math.max(2, amp.probability)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {state.successProbability > 85 && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-400/40 flex items-center gap-2 text-emerald-300 font-bold animate-fadeIn">
            <CheckCircle2 className="w-4 h-4" />
            <span>Optimal Amplitude Amplification Achieved! High confidence target identification.</span>
          </div>
        )}
      </div>

      {/* 2D Probability Heatmap Grid */}
      <GroverHeatmapGrid groverState={state} />
    </div>
  );
}
