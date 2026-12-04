import { useEffect, useRef, useState } from 'react';
import { Terminal, Play, Square, RefreshCw, ShieldCheck, Hash } from 'lucide-react';
import { primeGeneratorService, PrimeRecord } from '../modules/PrimeGeneratorService';

export function PrimeTerminalView() {
  const [primes, setPrimes] = useState<PrimeRecord[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  const generateNewPrime = () => {
    const record = primeGeneratorService.generate39DigitPrime();
    setPrimes((prev) => [record, ...prev.slice(-49)]);
    window.dispatchEvent(new CustomEvent('nexus-ripple', { detail: { type: 'prime' } }));
  };

  useEffect(() => {
    // Generate initial primes
    const initial: PrimeRecord[] = [];
    for (let i = 0; i < 5; i++) {
      initial.push(primeGeneratorService.generate39DigitPrime());
    }
    setPrimes(initial);
  }, []);

  useEffect(() => {
    let interval: any;
    if (isStreaming) {
      interval = setInterval(() => {
        generateNewPrime();
      }, 1200);
    }
    return () => clearInterval(interval);
  }, [isStreaming]);

  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollTop = 0;
    }
  }, [primes]);

  return (
    <div className="space-y-4 font-mono text-xs">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
        <div className="flex items-center gap-2 text-cyan-300 font-bold">
          <Terminal className="w-4 h-4" />
          <span>39-DIGIT PRIME NUMBER GENERATION SERVICE</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={generateNewPrime}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 transition-colors flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> GENERATE ONE
          </button>
          <button
            type="button"
            onClick={() => setIsStreaming(!isStreaming)}
            className={`px-3 py-1.5 rounded-xl border transition-colors flex items-center gap-1 ${
              isStreaming
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            }`}
          >
            {isStreaming ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isStreaming ? 'STOP STREAM' : 'STREAM STREAMING'}
          </button>
        </div>
      </div>

      {/* Scrolling Terminal View */}
      <div
        ref={terminalEndRef}
        className="h-[340px] overflow-y-auto p-4 rounded-2xl bg-black/85 border border-cyan-500/30 shadow-[0_0_30px_rgba(0,255,204,0.15)] space-y-3 font-mono text-[11px] scrollbar-thin scrollbar-thumb-cyan-500/30"
      >
        <div className="text-white/40 border-b border-white/10 pb-2 mb-3 flex items-center justify-between">
          <span>[NEXUS_PRIME_DAEMON v3.9] - Miller-Rabin Probabilistic Verification Active</span>
          <span className="text-cyan-400">BUFFER SIZE: {primes.length} / 50</span>
        </div>

        {primes.map((p, idx) => (
          <div
            key={p.id}
            className={`p-3 rounded-xl border transition-all ${
              idx === 0
                ? 'bg-cyan-500/10 border-cyan-400/50 shadow-[0_0_15px_rgba(0,255,204,0.15)]'
                : 'bg-white/5 border-white/10 hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] text-white/50 mb-1">
              <span className="text-cyan-300 font-bold flex items-center gap-1">
                <Hash className="w-3 h-3" /> 39-DIGIT PRIME #{p.id}
              </span>
              <span className="tabular-nums text-white/70">{p.timestamp}</span>
            </div>
            <div className="text-cyan-200 font-bold tracking-wider break-all bg-black/50 p-2 rounded border border-white/5 font-mono text-xs">
              {p.primeStr}
            </div>
            <div className="flex items-center justify-between mt-2 text-[10px] text-white/50">
              <span>Hex: <span className="text-amber-300">{p.hexValue}</span></span>
              <span className="text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> {p.certainty}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
