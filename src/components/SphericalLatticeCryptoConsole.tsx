import React, { useEffect, useState } from 'react';
import { sphericalLatticeStreamBus } from '../modules/SphericalLatticeStreamBus';

interface LatticeCell {
  cellId: string;
  shape: 'triangle' | 'square';
  latitude: number;
  longitude: number;
  centerXYZ: [number, number, number];
  encodedPayloadHex: string;
  isLocked: boolean;
  entropyScore: number;
}

export function SphericalLatticeCryptoConsole() {
  const [loading, setLoading] = useState(false);
  const [radius, setRadius] = useState(5.0);
  const [cellsCount, setCellsCount] = useState(0);
  const [merkleRoot, setMerkleRoot] = useState('');
  const [latticeHash, setLatticeHash] = useState('');
  const [cells, setCells] = useState<LatticeCell[]>([]);
  const [secretInput, setSecretInput] = useState('AXS-POST-QUANTUM-LATTICE-SECRET-2026');
  const [targetPrefix, setTargetPrefix] = useState('00');
  const [solveResult, setSolveResult] = useState<any>(null);

  const fetchState = async () => {
    try {
      const res = await fetch('/api/lattice/state');
      const data = await res.json();
      if (data.success) {
        setRadius(data.radius);
        setCellsCount(data.cellsCount);
        setMerkleRoot(data.merkleRoot);
        setLatticeHash(data.latticeStateHash);
        setCells(data.cells || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchState();
  }, []);

  const handleEncode = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/lattice/encode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretKey: secretInput }),
      });
      const data = await res.json();
      if (data.success) {
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'key',
          data.merkleRoot || secretInput,
          'Lattice Secret Key Encoded'
        );
        await fetchState();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSolve = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/lattice/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPrefix }),
      });
      const data = await res.json();
      if (data.success) {
        setSolveResult(data);
        setMerkleRoot(data.merkleRoot);
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'lattice-solve',
          data.merkleRoot || targetPrefix,
          `Lattice Solved (${data.matchedCellId || 'root'})`
        );
        await fetchState();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const trianglesCount = cells.filter((c) => c.shape === 'triangle').length;
  const squaresCount = cells.filter((c) => c.shape === 'square').length;

  return (
    <div className="bg-slate-900/95 border border-cyan-500/40 rounded-2xl p-6 text-slate-100 shadow-2xl backdrop-blur-md max-w-6xl mx-auto my-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 border-b border-cyan-500/30 pb-4">
        <div>
          <h2 className="text-2xl font-black text-cyan-400 tracking-wider flex items-center gap-3">
            <span className="w-3 h-3 bg-cyan-400 rounded-full animate-ping"></span>
            Spherical Lattice Cryptographic Encoder
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Circumference tessellated into triangular and square dual lattices for post-quantum cryptographic encoding.
          </p>
        </div>
        <div className="flex items-center gap-3 bg-slate-800/80 px-4 py-2 rounded-xl border border-cyan-500/20 text-xs font-mono">
          <div>Radius: <span className="text-cyan-300">{radius}m</span></div>
          <div className="w-px h-4 bg-slate-700"></div>
          <div>Total Cells: <span className="text-amber-300">{cellsCount}</span></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="bg-slate-800/70 border border-slate-700/60 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider mb-3">Lattice Geometry Metrics</h3>
            <div className="space-y-2.5 text-sm font-mono">
              <div className="flex justify-between bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400">Triangular Cells:</span>
                <span className="text-sky-400 font-bold">{trianglesCount}</span>
              </div>
              <div className="flex justify-between bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400">Square Cells:</span>
                <span className="text-emerald-400 font-bold">{squaresCount}</span>
              </div>
              <div className="flex justify-between bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400">Lattice State Hash:</span>
                <span className="text-amber-300 truncate max-w-[160px]" title={latticeHash}>{latticeHash || '---'}</span>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-700/40">
            <div className="text-xs text-slate-400 truncate font-mono">Merkle Root: <span className="text-cyan-300">{merkleRoot}</span></div>
          </div>
        </div>

        <div className="bg-slate-800/70 border border-slate-700/60 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider mb-3">Secret Key Injection</h3>
            <p className="text-xs text-slate-400 mb-3">Embed keys across spherical triangles and squares for error-corrected homomorphic retrieval.</p>
            <input
              type="text"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              className="w-full bg-slate-900 border border-cyan-500/40 rounded-lg px-3 py-2 text-sm text-cyan-200 font-mono focus:outline-none focus:border-cyan-400 mb-3"
              placeholder="Enter secret cryptographic payload..."
            />
          </div>
          <button
            onClick={handleEncode}
            disabled={loading}
            className="w-full bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold py-2.5 px-4 rounded-xl shadow-lg transition-all text-sm disabled:opacity-50"
          >
            {loading ? 'Encoding...' : 'Encode Across Spherical Lattice'}
          </button>
        </div>

        <div className="bg-slate-800/70 border border-slate-700/60 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider mb-3">Lattice Challenge Solver</h3>
            <p className="text-xs text-slate-400 mb-3">Solve post-quantum lattice proof of work via spherical geometric constraint matching.</p>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={targetPrefix}
                onChange={(e) => setTargetPrefix(e.target.value)}
                className="w-24 bg-slate-900 border border-cyan-500/40 rounded-lg px-3 py-2 text-sm text-cyan-200 font-mono focus:outline-none focus:border-cyan-400"
                placeholder="Prefix"
              />
              <button
                onClick={handleSolve}
                disabled={loading}
                className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold py-2.5 px-4 rounded-xl shadow-lg transition-all text-sm disabled:opacity-50"
              >
                {loading ? 'Solving...' : 'Solve Lattice'}
              </button>
            </div>
          </div>
          {solveResult && (
            <div className="bg-slate-900/80 p-2.5 rounded-lg border border-emerald-500/30 text-xs font-mono">
              <div className="text-emerald-400 font-bold">Solved: {String(solveResult.solved)}</div>
              <div className="text-slate-300">Matched Cell: {solveResult.matchedCellId}</div>
              <div className="text-slate-400">Attempts: {solveResult.attempts}</div>
            </div>
          )}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider mb-3">Spherical Circumference Facet Cells (Sample View)</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 max-h-72 overflow-y-auto pr-2">
          {cells.map((cell) => (
            <div
              key={cell.cellId}
              className={`p-3 rounded-xl border text-xs font-mono transition-all ${
                cell.shape === 'triangle'
                  ? 'bg-sky-950/40 border-sky-500/30 text-sky-200'
                  : 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span className="font-bold text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                  {cell.shape}
                </span>
                <span className={`w-2 h-2 rounded-full ${cell.isLocked ? 'bg-amber-400' : 'bg-emerald-400'}`}></span>
              </div>
              <div className="text-[11px] font-semibold text-slate-200 truncate">{cell.cellId}</div>
              <div className="text-[10px] text-slate-400 truncate mt-1">Hash: {cell.encodedPayloadHex.substring(0, 8)}...</div>
              <div className="text-[10px] text-cyan-300 mt-1">Ent: {cell.entropyScore}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
