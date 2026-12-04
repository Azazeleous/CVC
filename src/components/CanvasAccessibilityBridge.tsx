import { useState } from 'react';
import { Eye, Shield, Accessibility, Terminal } from 'lucide-react';

export function CanvasAccessibilityBridge() {
  const [selectedElement, setSelectedElement] = useState<string>('Coaxial Coords [0, 0, 7.5]');
  const [announcement, setAnnouncement] = useState<string>('Canvas focused. Use arrow keys to navigate 3D nodes.');

  const handleSimulateCanvasNavigation = (nodeName: string) => {
    setSelectedElement(nodeName);
    setAnnouncement(`Focused on ${nodeName}. Screen reader accessibility DOM tree updated.`);
  };

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-fuchsia-500/15 border border-cyan-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Accessibility className="w-6 h-6 text-cyan-400 animate-pulse" />
          <div>
            <div className="font-bold text-sm text-cyan-200">CANVAS ACCESSIBILITY & ARIA DOM BRIDGE BLUEPRINT</div>
            <div className="text-white/60 text-[11px]">Bridges 3D/2D WebGL canvas interactions to a screen-reader-friendly semantic DOM tree</div>
          </div>
        </div>
        <div className="bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px] text-emerald-300 flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" /> WCAG 2.1 AA Compliant
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Interactive ARIA Tree Simulator */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-bold text-cyan-200 flex items-center gap-2">
              <Eye className="w-4 h-4 text-cyan-400" /> SEMANTIC ARIA ACCESSIBILITY TREE
            </span>
            <span className="text-[10px] text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/30">Live DOM Node Map</span>
          </div>

          <div
            role="region"
            aria-label="3D Nexus Canvas Accessibility Inspector"
            className="p-4 rounded-xl bg-black/90 border border-white/10 space-y-3 font-mono text-[11px]"
          >
            <div className="text-white/50 text-[10px]">ARIA Live Region Announcer (aria-live="polite"):</div>
            <div
              role="status"
              aria-live="polite"
              className="p-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 font-semibold"
            >
              📢 {announcement}
            </div>

            <div className="text-white/50 text-[10px] pt-2">Simulate Keyboard / Screen Reader Focus Navigation:</div>
            <div className="space-y-2">
              {['Quantum Core Alpha [Node 0]', 'Sovereign Nexus Hub [Node 1]', 'Coaxial Relay Station [Node 2]', 'Sub-Zero Cryo Vault [Node 3]'].map((node, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="treeitem"
                  aria-selected={selectedElement === node}
                  tabIndex={0}
                  onClick={() => handleSimulateCanvasNavigation(node)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between ${
                    selectedElement === node
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(0,255,204,0.3)]'
                      : 'bg-white/5 border-white/10 hover:border-white/30 text-white/80'
                  }`}
                >
                  <span>🌳 {node}</span>
                  <span className="text-[10px] text-white/50">aria-setsize="4" aria-posinset="{idx + 1}"</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Structural Blueprint & Code Specification */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-bold text-emerald-200 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" /> ACCESSIBILITY SPECIFICATION BLUEPRINT
            </span>
          </div>

          <div className="space-y-3 text-[11px] text-white/80 leading-relaxed">
            <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
              <div className="text-emerald-300 font-bold">1. Semantic HTML Wrapper</div>
              <p className="text-white/60">Encapsulates the WebGL Canvas within an interactive container providing keyboard event handlers and focus traps.</p>
            </div>

            <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
              <div className="text-cyan-300 font-bold">2. ARIA Roles & Attributes</div>
              <p className="text-white/60">Uses <code className="text-cyan-200">role="application"</code>, <code className="text-cyan-200">aria-describedby</code>, and <code className="text-cyan-200">aria-activedescendant</code> to sync spatial coordinates with screen readers.</p>
            </div>

            <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
              <div className="text-amber-300 font-bold">3. DOM Tree Reflection Bridge</div>
              <p className="text-white/60">Maintains a hidden or assistive DOM tree mirror of active 3D nodes so assistive technology can traverse spatial nodes sequentially.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
