import { useState } from 'react';
import { Network, RefreshCw, ArrowRight, GitBranch, Sparkles } from 'lucide-react';
import { catalanEngine, CanonicalTreeInfo } from '../modules/CatalanBinaryTrees';

interface TamariEdge {
  from: number;
  to: number;
  rotationType: 'Left Rotate' | 'Right Rotate';
  description: string;
}

export function TamariLatticeAssociahedronModule() {
  const trees = catalanEngine.getCanonicalTrees();
  const [activeTreeIdx, setActiveTreeIdx] = useState<number>(2); // Start at balanced fork (index 2)
  const [transitionAnim, setTransitionAnim] = useState<boolean>(false);
  const [lastRotation, setLastRotation] = useState<string>('Initial State (Balanced Fork)');

  // Tamari lattice pentagon graph edges (rotation graph between the 5 C3 trees)
  const pentagonEdges: TamariEdge[] = [
    { from: 0, to: 1, rotationType: 'Right Rotate', description: 'Rotate root 3 right -> Tree #2' },
    { from: 1, to: 2, rotationType: 'Right Rotate', description: 'Rotate root 3 right -> Tree #3 (Balanced)' },
    { from: 2, to: 3, rotationType: 'Right Rotate', description: 'Rotate root 2 right -> Tree #4' },
    { from: 3, to: 4, rotationType: 'Right Rotate', description: 'Rotate root 1 right -> Tree #5 (Right Chain)' },
    { from: 4, to: 0, rotationType: 'Left Rotate',  description: 'Wrap-around cyclic Tamari rotation -> Left Chain' },
  ];

  const handleRotate = (targetIdx: number, edge: TamariEdge) => {
    setTransitionAnim(true);
    setTimeout(() => {
      setActiveTreeIdx(targetIdx);
      setLastRotation(`${edge.rotationType}: ${edge.description}`);
      setTransitionAnim(false);
    }, 300);
  };

  const currentTree: CanonicalTreeInfo = trees[activeTreeIdx];

  // Pentagon coordinates for visual 2D graph layout
  const coords = [
    { x: 120, y: 50, label: 'T1 (Left Chain)' },
    { x: 280, y: 50, label: 'T2 (Left Zig)' },
    { x: 340, y: 180, label: 'T3 (Balanced)' },
    { x: 200, y: 260, label: 'T4 (Right Zig)' },
    { x: 60, y: 180, label: 'T5 (Right Chain)' },
  ];

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-fuchsia-500/15 via-cyan-500/10 to-blue-500/15 border border-fuchsia-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Network className="w-6 h-6 text-fuchsia-400 animate-pulse" />
          <div>
            <div className="font-bold text-sm text-fuchsia-200">STASHEFF ASSOCIAHEDRON (TAMARI LATTICE PENTAGON K4)</div>
            <div className="text-white/60 text-[11px]">Interactive 2D rotation graph for the 5 canonical binary search trees</div>
          </div>
        </div>
        <div className="bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px] text-fuchsia-300">
          Active: Tree #{activeTreeIdx + 1}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Interactive 2D Pentagon Rotation Graph */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 flex flex-col items-center justify-center space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="text-white/60 text-[11px] text-center">Click any node or rotation edge below to execute elementary tree rotations</div>
          
          <div className="relative w-[360px] h-[300px] bg-black/90 rounded-2xl border border-fuchsia-500/30 p-4">
            <svg className="absolute inset-0 w-full h-full">
              {/* Edges */}
              {pentagonEdges.map((e, idx) => {
                const p1 = coords[e.from];
                const p2 = coords[e.to];
                const isCurrentActive = activeTreeIdx === e.from;
                return (
                  <g key={idx} className="cursor-pointer group" onClick={() => handleRotate(e.to, e)}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={isCurrentActive ? '#00ffcc' : 'rgba(255,255,255,0.3)'}
                      strokeWidth={isCurrentActive ? 3 : 1.5}
                      className="transition-all hover:stroke-cyan-400"
                    />
                    <circle
                      cx={(p1.x + p2.x) / 2}
                      cy={(p1.y + p2.y) / 2}
                      r={10}
                      fill="#111"
                      stroke={isCurrentActive ? '#00ffcc' : '#f43f5e'}
                      strokeWidth={1.5}
                    />
                    <text
                      x={(p1.x + p2.x) / 2}
                      y={(p1.y + p2.y) / 2 + 3}
                      fill="#fff"
                      fontSize="9"
                      textAnchor="middle"
                      className="font-mono select-none pointer-events-none"
                    >
                      ⟳
                    </text>
                  </g>
                );
              })}

              {/* Vertices */}
              {coords.map((c, idx) => {
                const isActive = activeTreeIdx === idx;
                return (
                  <g
                    key={idx}
                    className="cursor-pointer"
                    onClick={() => {
                      setActiveTreeIdx(idx);
                      setLastRotation(`Selected Vertex T${idx + 1} directly.`);
                    }}
                  >
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isActive ? 22 : 18}
                      fill={isActive ? 'rgba(0,255,204,0.25)' : 'rgba(255,255,255,0.08)'}
                      stroke={isActive ? '#00ffcc' : 'rgba(255,255,255,0.4)'}
                      strokeWidth={isActive ? 2.5 : 1.5}
                      className="transition-all hover:scale-110"
                    />
                    <text
                      cx={c.x}
                      cy={c.y}
                      x={c.x}
                      y={c.y + 4}
                      fill={isActive ? '#00ffcc' : '#fff'}
                      fontSize="11"
                      fontWeight="bold"
                      textAnchor="middle"
                      className="font-mono select-none pointer-events-none"
                    >
                      T{idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="text-[11px] text-cyan-300 bg-cyan-500/10 px-3 py-1.5 rounded-xl border border-cyan-400/30 text-center">
            Last Action: <span className="text-white font-bold">{lastRotation}</span>
          </div>
        </div>

        {/* Active Tree Inspector & Rotation Controls */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 flex flex-col justify-between shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-cyan-200">ACTIVE TREE INSPECTOR</span>
              </div>
              <span className="text-emerald-400 text-[11px]">Height: {currentTree.height}</span>
            </div>

            <div className={`space-y-3 transition-opacity duration-300 ${transitionAnim ? 'opacity-20' : 'opacity-100'}`}>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <span className="text-white/60">Tree Morphology:</span>
                <span className="text-cyan-300 font-bold">{currentTree.name}</span>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <span className="text-white/60">Root Node:</span>
                <span className="text-amber-300 font-bold">{currentTree.root}</span>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <span className="text-white/60">Prefix (Polish):</span>
                <span className="text-fuchsia-300 font-mono">{currentTree.prefixNotation}</span>
              </div>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <span className="text-white/60">Dyck Word:</span>
                <span className="text-emerald-300 font-mono">{currentTree.dyckWord}</span>
              </div>
            </div>
          </div>

          {/* Quick Rotation Buttons */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="text-white/50 text-[10px]">TAMARI LATTICE ADJACENT ROTATIONS:</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const edge = pentagonEdges.find((e) => e.from === activeTreeIdx)!;
                  if (edge) handleRotate(edge.to, edge);
                }}
                className="py-2.5 px-3 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 transition-colors flex items-center justify-center gap-1.5 font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Rotate Right <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const prevEdge = pentagonEdges.find((e) => e.to === activeTreeIdx)!;
                  if (prevEdge) handleRotate(prevEdge.from, { ...prevEdge, rotationType: 'Left Rotate' });
                }}
                className="py-2.5 px-3 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/30 transition-colors flex items-center justify-center gap-1.5 font-bold"
              >
                <Sparkles className="w-3.5 h-3.5" /> Rotate Left
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
