import { useEffect, useState } from 'react';
import {
  Cpu,
  Hash,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { PoWBlock, PoWHashScheme } from '../modules/ProofOfWorkMiningEngine';
import { sphericalLatticeStreamBus } from '../modules/SphericalLatticeStreamBus';

export function ProofOfWorkMiningConsole() {
  const [status, setStatus] = useState<any>(null);
  const [chain, setChain] = useState<PoWBlock[]>([]);
  const [activeScheme, setActiveScheme] = useState<PoWHashScheme>('totient-prime');
  const [difficulty, setDifficulty] = useState<number>(3);
  const [mining, setMining] = useState(false);
  const [lastBlock, setLastBlock] = useState<PoWBlock | null>(null);

  const fetchPowStatus = async () => {
    try {
      const res = await fetch('/api/pow/status');
      const json = await res.json();
      if (res.ok && json.success) {
        setStatus(json.status);
        setChain(json.chain || []);
        if (json.status?.activeScheme) setActiveScheme(json.status.activeScheme);
        if (json.status?.difficulty) setDifficulty(json.status.difficulty);
      }
    } catch {
      // offline fallback
    }
  };

  useEffect(() => {
    void fetchPowStatus();
  }, []);

  const handleMineBlock = async () => {
    setMining(true);
    try {
      const res = await fetch('/api/pow/mine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheme: activeScheme, difficulty }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setLastBlock(json.block);
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'block',
          json.block?.hash || '',
          `PoW Block #${json.block?.index ?? ''} (${activeScheme})`
        );
        await fetchPowStatus();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setMining(false);
    }
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <Hash className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-cyan-200 tracking-wide">
              MULTI-SCHEME DYNAMIC PROOF-OF-WORK MINING ENGINE
            </div>
            <div className="text-[11px] text-slate-400">
              Schemes: Totient-Prime · SHA-256 · Algebraic-Tensor · Dynamic Difficulty &amp; Nonce Profiling
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={mining}
          onClick={() => void handleMineBlock()}
          className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {mining ? 'Mining Block...' : 'Mine New PoW Block'}
        </button>
      </div>

      {/* Controls & Scheme Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-black/60 border border-white/10 items-center">
        <div className="lg:col-span-5 flex items-center gap-2">
          <span className="text-slate-400 text-[11px]">Hash Scheme:</span>
          {(['totient-prime', 'sha256', 'algebraic-tensor'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setActiveScheme(sc)}
              className={`px-3 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                activeScheme === sc ? 'bg-cyan-500 text-slate-950 border-cyan-300' : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              {sc.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="lg:col-span-4 flex items-center gap-3">
          <span className="text-slate-400 text-[11px] whitespace-nowrap">Difficulty: {difficulty}</span>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={difficulty}
            onChange={(e) => setDifficulty(parseInt(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        <div className="lg:col-span-3 text-right">
          <button
            type="button"
            onClick={() => void fetchPowStatus()}
            className="px-3 py-1.5 rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer"
          >
            Refresh Status
          </button>
        </div>
      </div>

      {/* Mined Block Details Card */}
      {lastBlock && (
        <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-400/40 space-y-2">
          <div className="flex items-center justify-between text-cyan-200 font-bold">
            <span className="flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Successfully Mined Block #{lastBlock.blockIndex}</span>
            <span>{lastBlock.solveTimeMs} ms · {lastBlock.hashRateHps.toLocaleString()} H/s</span>
          </div>
          <div className="p-2.5 rounded bg-black/70 border border-white/10 break-all text-[11px] text-emerald-300 font-mono">
            Hash: {lastBlock.hash}
          </div>
          <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-300">
            <div>Scheme: <strong className="text-cyan-300">{lastBlock.scheme}</strong></div>
            <div>Nonce: <strong className="text-amber-300">{lastBlock.nonce}</strong></div>
            <div>Miner: <strong className="text-fuchsia-300">{lastBlock.minerId}</strong></div>
          </div>
        </div>
      )}

      {/* Block Chain Ledger Table */}
      <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
        <div className="font-bold text-cyan-200 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-cyan-400" /> IMMUTABLE PROOF-OF-WORK BLOCKCHAIN LEDGER ({chain.length} BLOCKS)
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {chain.slice().reverse().map((b) => (
            <div key={b.blockIndex} className="p-3 rounded-xl bg-slate-900/90 border border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <span>Block #{b.blockIndex}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300">{b.scheme}</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate max-w-md">Hash: {b.hash}</div>
              </div>
              <div className="text-right text-[10px] text-slate-400">
                <div>Nonce: {b.nonce}</div>
                <div>{b.solveTimeMs} ms · {b.hashRateHps.toLocaleString()} H/s</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
