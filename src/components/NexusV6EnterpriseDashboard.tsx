import { useState } from 'react';
import { Cpu, Zap, ShieldCheck, Terminal, HardDrive, RefreshCw, CheckCircle2, Play } from 'lucide-react';
import { nexusV6Engine, BellmanMetrics, PoWResult } from '../modules/NexusV6Engine';

export function NexusV6EnterpriseDashboard() {
  const codecs = nexusV6Engine.getCodecs();
  const [bellman, setBellman] = useState<BellmanMetrics>(nexusV6Engine.getBellmanMetrics());
  const [arxResult, setArxResult] = useState(nexusV6Engine.runARXAudit());
  const [powResult, setPowResult] = useState<PoWResult | null>(null);
  const [miningActive, setMiningActive] = useState<boolean>(false);
  const quine = nexusV6Engine.getQuineManifest();

  const handleRunBellmanStep = () => {
    const updated = nexusV6Engine.stepBellmanOptimization();
    setBellman({ ...updated });
  };

  const handleRunARX = () => {
    const res = nexusV6Engine.runARXAudit();
    setArxResult({ ...res });
  };

  const handleRunPoWMining = () => {
    setMiningActive(true);
    setPowResult(null);
    setTimeout(() => {
      const res = nexusV6Engine.minePoWBlock(3);
      setPowResult(res);
      setMiningActive(false);
    }, 800);
  };

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-blue-500/15 border border-emerald-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Cpu className="w-6 h-6 text-emerald-400 animate-pulse" />
          <div>
            <div className="font-bold text-sm text-emerald-200">NEXUS V6.0 ENTERPRISE MESH & ARX MINING SOLVER</div>
            <div className="text-white/60 text-[11px]">Production-grade concurrent I/O mesh, stationary Bellman dissipation, and ARX crossover</div>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px] text-emerald-300">
          <ShieldCheck className="w-3.5 h-3.5" /> <span>Quine Verified</span>
        </div>
      </div>

      {/* Grid of V6 Capabilities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Multi-Codec Compression Harvesting */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-bold text-cyan-200 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-cyan-400" /> MULTI-CODEC HARVESTING
            </span>
            <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">Magic-Header OK</span>
          </div>

          <div className="space-y-2.5">
            {codecs.map((c) => (
              <div key={c.codec} className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-cyan-300 w-16">{c.codec}</span>
                  <span className="text-white/60 text-[10px]">Ratio: {c.compressionRatio}x</span>
                </div>
                <div className="flex items-center gap-4 text-right">
                  <span className="text-amber-300">{c.latencyMs} ms</span>
                  <span className="text-fuchsia-300 w-16">{c.dissipationMw} mW</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Stationary Bellman Dissipation Controller */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)] flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="font-bold text-emerald-200 flex items-center gap-2">
                <Zap className="w-4 h-4 text-emerald-400" /> BELLMAN DISSIPATION CONTROLLER
              </span>
              <button
                type="button"
                onClick={handleRunBellmanStep}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/30 transition-colors flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Optimize
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">CAS UPDATES</div>
                <div className="text-lg font-bold text-cyan-300 mt-1">{bellman.updates}</div>
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">COLLISIONS</div>
                <div className="text-lg font-bold text-amber-300 mt-1">{bellman.collisions}</div>
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">MW SAVED</div>
                <div className="text-lg font-bold text-emerald-300 mt-1">{Math.round(bellman.totalDissipationMwSaved)}</div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/70">
              V(s) = max_a &#123; R(s,a) - &lambda; * P_dissipation(s,a) + &gamma; * E[V(s')] &#125;
            </div>
          </div>
        </div>
      </div>

      {/* Bidirectional ARX & PoW Solver Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Bidirectional 256-Bit ARX Crossover */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-bold text-amber-200 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-amber-400" /> 256-BIT ARX & CROSSOVER
            </span>
            <button
              type="button"
              onClick={handleRunARX}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40 hover:bg-amber-500/30 transition-colors"
            >
              Audit Reversibility
            </button>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
              <div className="text-white/50 text-[10px]">Forward Path Final (Hex):</div>
              <div className="text-cyan-300 break-all font-mono text-[11px]">{arxResult.forwardHex}</div>
            </div>
            <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
              <div className="text-white/50 text-[10px]">Backward Path Final (Hex):</div>
              <div className="text-fuchsia-300 break-all font-mono text-[11px]">{arxResult.backwardHex}</div>
            </div>
            <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
              <div className="text-white/50 text-[10px]">Middle Inline XOR Intersection:</div>
              <div className="text-emerald-300 break-all font-mono text-[11px]">{arxResult.middleXor}</div>
            </div>
          </div>
        </div>

        {/* Double-SHA256 Midstate PoW Miner */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)] flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="font-bold text-fuchsia-200 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-fuchsia-400" /> MIDSTATE POW BLOCK MINER
              </span>
              <button
                type="button"
                onClick={handleRunPoWMining}
                disabled={miningActive}
                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-500 to-cyan-500 text-black font-bold hover:brightness-110 transition-all flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> {miningActive ? 'MINING...' : 'MINE BLOCK'}
              </button>
            </div>

            {powResult ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/40 space-y-2 animate-fadeIn">
                <div className="flex items-center justify-between text-emerald-300 font-bold">
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> BLOCK MINED SUCCESS</span>
                  <span>Nonce: #{powResult.nonce}</span>
                </div>
                <div className="bg-black/60 p-2.5 rounded border border-white/10 break-all text-[11px] text-cyan-300">
                  Hash: {powResult.hashHex}
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-black/50 border border-white/10 text-center text-white/50">
                {miningActive ? 'Searching nonce space with midstate caching...' : 'Ready to mine synthetic 80-byte block header.'}
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-[10px] text-white/50 flex items-center justify-between">
            <span>Quine Source SHA-256: {quine.sha256.substring(0, 16)}...</span>
            <span className="text-cyan-400">{quine.version}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
