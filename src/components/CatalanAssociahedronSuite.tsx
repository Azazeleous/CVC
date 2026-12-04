import { useState, useEffect } from 'react';
import { Network, GitBranch, Play, Pause, RotateCcw, Layers, CheckCircle2, Code, RefreshCw } from 'lucide-react';
import { catalanEngine, CanonicalTreeInfo } from '../modules/CatalanBinaryTrees';
import { TamariLatticeAssociahedronModule } from './TamariLatticeAssociahedronModule';

export function CatalanAssociahedronSuite() {
  const trees = catalanEngine.getCanonicalTrees();
  const [suiteView, setSuiteView] = useState<'trees' | 'tamari'>('tamari'); // Default to interactive Tamari Lattice Associahedron
  const [selectedTreeIndex, setSelectedTreeIndex] = useState<number>(2); // Balanced fork default
  const [traversalMode, setTraversalMode] = useState<'in' | 'pre' | 'post'>('in');
  const [traversalStep, setTraversalStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [catalanN, setCatalanN] = useState<number>(3);
  const [exportOutput, setExportOutput] = useState<string>('');

  const currentTree: CanonicalTreeInfo = trees[selectedTreeIndex];

  // Traversal sequence animation
  const sequence = traversalMode === 'in' ? currentTree.inOrder : traversalMode === 'pre' ? currentTree.preOrder : currentTree.postOrder;

  useEffect(() => {
    let timer: any;
    if (isPlaying) {
      timer = setInterval(() => {
        setTraversalStep((prev) => (prev + 1) % sequence.length);
      }, 900);
    }
    return () => clearInterval(timer);
  }, [isPlaying, sequence.length]);

  const handleExportTikZ = () => {
    setExportOutput(catalanEngine.exportTikZ(selectedTreeIndex));
  };

  const handleExportAscii = () => {
    setExportOutput(catalanEngine.exportAscii(selectedTreeIndex));
  };

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-fuchsia-500/15 border border-cyan-400/40 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Network className="w-6 h-6 text-cyan-400 animate-pulse" />
          <div>
            <div className="font-bold text-sm text-cyan-200">CATALAN BINARY TREES & STASHEFF ASSOCIAHEDRON SUITE</div>
            <div className="text-white/60 text-[11px]">Rigorous combinatorial enumeration of C3 trees, Tamari lattices, and bijections</div>
          </div>
        </div>
        
        {/* Sub-View Toggle */}
        <div className="flex bg-black/70 p-1 rounded-xl border border-white/15">
          <button
            type="button"
            onClick={() => setSuiteView('tamari')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
              suiteView === 'tamari' ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/40' : 'text-white/60 hover:text-white'
            }`}
          >
            Tamari Lattice (Interactive Graph)
          </button>
          <button
            type="button"
            onClick={() => setSuiteView('trees')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
              suiteView === 'trees' ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40' : 'text-white/60 hover:text-white'
            }`}
          >
            Canonical Trees & Traversals
          </button>
        </div>
      </div>

      {suiteView === 'tamari' ? (
        <TamariLatticeAssociahedronModule />
      ) : (
        <div className="space-y-6">
          {/* 5 Canonical Trees Selector Grid */}
          <div className="space-y-3">
            <div className="text-white/70 text-[11px] flex items-center gap-2">
              <GitBranch className="w-3.5 h-3.5 text-cyan-400" /> CANONICAL TREES ({trees.length} BSTs with Keys 1, 2, 3)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {trees.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedTreeIndex(idx);
                    setTraversalStep(0);
                    setIsPlaying(false);
                  }}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    selectedTreeIndex === idx
                      ? 'bg-cyan-500/20 border-cyan-400 shadow-[0_0_20px_rgba(0,255,204,0.25)]'
                      : 'bg-black/50 border-white/10 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-white/50 mb-1">
                    <span>TREE #{idx + 1}</span>
                    <span className="text-cyan-300">Root: {t.root}</span>
                  </div>
                  <div className="font-bold text-white/90 text-xs mb-1 truncate">{t.name}</div>
                  <div className="text-[10px] text-white/60">Height: {t.height}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Tree Detailed Morphology & Notations */}
          <div className="p-5 rounded-2xl bg-black/70 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold">Tree #{selectedTreeIndex + 1}</span>
                <span className="font-bold text-sm text-cyan-200">{currentTree.name}</span>
              </div>
              <span className="text-emerald-400 text-[11px] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Height = {currentTree.height}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-[11px]">
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="text-white/50 text-[10px] mb-1">MORPHOLOGY</div>
                <div className="text-white/90">{currentTree.morphology}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="text-white/50 text-[10px] mb-1">POLISH NOTATION (PREFIX)</div>
                <div className="text-cyan-300 font-mono">{currentTree.prefixNotation}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="text-white/50 text-[10px] mb-1">REVERSE POLISH (POSTFIX)</div>
                <div className="text-amber-300 font-mono">{currentTree.postfixNotation}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="text-white/50 text-[10px] mb-1">DYCK WORD / PARENTHESES</div>
                <div className="text-fuchsia-300 font-mono">{currentTree.dyckWord}</div>
              </div>
            </div>
          </div>

          {/* Traversal Simulator & Recurrence Engine */}
          <div className="p-5 rounded-2xl bg-black/70 border border-white/15 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-cyan-200">TRAVERSAL SIMULATOR & IN-ORDER INVARIANT</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTraversalMode('pre')}
                  className={`px-3 py-1 rounded-lg ${traversalMode === 'pre' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40' : 'bg-white/5 text-white/60'}`}
                >
                  Pre-Order
                </button>
                <button
                  type="button"
                  onClick={() => setTraversalMode('in')}
                  className={`px-3 py-1 rounded-lg ${traversalMode === 'in' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40' : 'bg-white/5 text-white/60'}`}
                >
                  In-Order [1,2,3]
                </button>
                <button
                  type="button"
                  onClick={() => setTraversalMode('post')}
                  className={`px-3 py-1 rounded-lg ${traversalMode === 'post' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40' : 'bg-white/5 text-white/60'}`}
                >
                  Post-Order
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-black font-bold hover:brightness-110 flex items-center gap-1.5"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'PAUSE' : 'PLAY ANIMATION'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setTraversalStep(0);
                  }}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/70"
                  title="Reset"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 font-mono">
                {sequence.map((nodeVal, idx) => (
                  <div
                    key={idx}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold border transition-all ${
                      traversalStep === idx
                        ? 'bg-cyan-500 text-black border-cyan-300 scale-110 shadow-[0_0_15px_rgba(0,255,204,0.4)]'
                        : 'bg-black/60 border-white/20 text-white/70'
                    }`}
                  >
                    {nodeVal}
                  </div>
                ))}
              </div>
            </div>

            {/* Catalan Recurrence OEIS A000108 Calculator */}
            <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-cyan-300 font-bold">Catalan Recurrence (OEIS A000108)</div>
                <div className="flex items-center gap-3">
                  <span className="text-white/60">n =</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={catalanN}
                    onChange={(e) => setCatalanN(parseInt(e.target.value) || 0)}
                    className="w-20 bg-black/60 border border-white/20 rounded-lg p-1.5 text-center text-cyan-300"
                  />
                  <span className="text-emerald-300 font-bold">C({catalanN}) = {catalanEngine.computeCatalan(catalanN)}</span>
                </div>
                <div className="text-[10px] text-white/50">Cn = (2n)! / ((n + 1)! n!)</div>
              </div>

              <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-amber-300 font-bold flex items-center gap-2">
                  <Code className="w-4 h-4" /> Tree Classifier & Export
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleExportTikZ}
                    className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-cyan-300 text-[11px] font-bold"
                  >
                    Export LaTeX TikZ
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAscii}
                    className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 text-[11px] font-bold"
                  >
                    Export ASCII Art
                  </button>
                </div>
                {exportOutput && (
                  <div className="p-2.5 rounded bg-black/80 border border-white/10 text-[10px] text-cyan-200 font-mono overflow-x-auto">
                    <pre>{exportOutput}</pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
