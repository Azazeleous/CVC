import { useState } from 'react';
import { Navigation, Shield, Compass, Cpu, CheckCircle2, AlertTriangle, RefreshCw, Activity, Terminal, Upload, Network, Zap, Sparkles, Accessibility, Globe } from 'lucide-react';
import { routeOptimizer, OptimizedRouteResult } from '../modules/RouteOptimizationEngine';
import { secureSyncManager, EncryptedPacket } from '../modules/SecureSyncManager';
import { EntropyAreaChart } from './EntropyAreaChart';
import { PrimeTerminalView } from './PrimeTerminalView';
import { PolyglotGeminiIngestChatbox } from './PolyglotGeminiIngestChatbox';
import { CatalanAssociahedronSuite } from './CatalanAssociahedronSuite';
import { NexusV6EnterpriseDashboard } from './NexusV6EnterpriseDashboard';
import { GroverQuantumSimulatorPanel } from './GroverQuantumSimulatorPanel';
import { CanvasAccessibilityBridge } from './CanvasAccessibilityBridge';
import { TelecomGlobalLogisticsDashboard } from './TelecomGlobalLogisticsDashboard';

interface AdvancedModulesDashboardProps {
  onClose?: () => void;
}

export function AdvancedModulesDashboard({ onClose }: AdvancedModulesDashboardProps) {
  const [activeTab, setActiveTab] = useState<'route' | 'sync' | 'entropy' | 'primes' | 'ingest' | 'catalan' | 'v6' | 'grover' | 'accessibility' | 'telecom'>('telecom');
  
  // Route state
  const waypoints = routeOptimizer.getWaypoints();
  const [startId, setStartId] = useState('W1');
  const [endId, setEndId] = useState('W5');
  const [routeResult, setRouteResult] = useState<OptimizedRouteResult | null>(null);
  const [trafficCongestion, setTrafficCongestion] = useState<number>(1.2);

  // Sync state
  const [syncDataInput, setSyncDataInput] = useState('Nexus telemetry cluster state: OK');
  const [syncPacket, setSyncPacket] = useState<EncryptedPacket | null>(null);
  const [conflictStatus, setConflictStatus] = useState<string>('No offline conflicts detected.');

  const handleOptimizeRoute = () => {
    const res = routeOptimizer.optimizeRoute(startId, endId, {
      'W1->W2': trafficCongestion,
      'W2->W3': trafficCongestion * 0.9,
      'W4->W5': trafficCongestion * 1.1,
    });
    setRouteResult(res);
  };

  const handleRunSecureSync = () => {
    const packet = secureSyncManager.encryptAndEncode({ message: syncDataInput });
    setSyncPacket(packet);
    secureSyncManager.decodeAndDecrypt(packet);
  };

  const handleSimulateConflict = () => {
    const local = { deviceId: 'local-phone', timestamp: Date.now() - 5000, sequenceNumber: 12, vectorClock: { 'local': 5 }, data: { status: 'offline_edit_alpha' } };
    const remote = { deviceId: 'cloud-node', timestamp: Date.now() - 1000, sequenceNumber: 15, vectorClock: { 'cloud': 8 }, data: { status: 'cloud_master_beta' } };
    const resolution = secureSyncManager.resolveConflict(local, remote);
    setConflictStatus(`Resolved via ${resolution.resolutionStrategy}. Winning Data: ${JSON.stringify(resolution.resolvedData)}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-5xl max-h-[92vh] bg-black/90 border border-cyan-500/30 rounded-3xl shadow-[0_0_60px_rgba(0,255,204,0.25)] text-white overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/5">
          <div className="flex items-center gap-3">
            <Cpu className="w-5 h-5 text-cyan-400 animate-pulse" />
            <span className="font-mono text-sm font-bold tracking-wider text-cyan-200">
              NEXUS TELECOM CORE & GLOBAL LOGISTICS SUITE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-xs transition-colors"
          >
            CLOSE [ESC]
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap border-b border-white/10 bg-black/40">
          <button
            type="button"
            onClick={() => setActiveTab('telecom')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'telecom'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Globe className="w-3.5 h-3.5" /> TELECOM
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('accessibility')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'accessibility'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Accessibility className="w-3.5 h-3.5" /> A11Y
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('grover')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'grover'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> GROVER
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('v6')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'v6'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Zap className="w-3.5 h-3.5" /> V6
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('catalan')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'catalan'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Network className="w-3.5 h-3.5" /> CATALAN
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('route')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'route'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" /> ROUTE
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sync')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'sync'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> SYNC
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('entropy')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'entropy'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Activity className="w-3.5 h-3.5" /> ENTROPY
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('primes')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'primes'
                ? 'border-amber-400 text-amber-300 bg-amber-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" /> PRIMES
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ingest')}
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3.5 font-mono text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === 'ingest'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Upload className="w-3.5 h-3.5" /> AI CHAT
          </button>
        </div>

        {/* Tab Contents */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 scrollbar-thin scrollbar-thumb-white/20">
          {activeTab === 'telecom' ? (
            <TelecomGlobalLogisticsDashboard />
          ) : activeTab === 'accessibility' ? (
            <CanvasAccessibilityBridge />
          ) : activeTab === 'grover' ? (
            <GroverQuantumSimulatorPanel />
          ) : activeTab === 'v6' ? (
            <NexusV6EnterpriseDashboard />
          ) : activeTab === 'catalan' ? (
            <CatalanAssociahedronSuite />
          ) : activeTab === 'route' ? (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-cyan-300 flex items-center gap-2">
                    <Compass className="w-4 h-4" /> CALCULUS MATRIX ROUTE SOLVER
                  </span>
                  <span className="font-mono text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                    Mobile-Responsive Dashboard Ready
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
                  <div>
                    <label className="block text-white/60 mb-1">Start Waypoint</label>
                    <select
                      value={startId}
                      onChange={(e) => setStartId(e.target.value)}
                      className="w-full bg-black/60 border border-white/15 rounded-xl p-2.5 text-white focus:border-cyan-400 focus:outline-none"
                    >
                      {waypoints.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-white/60 mb-1">Destination Waypoint</label>
                    <select
                      value={endId}
                      onChange={(e) => setEndId(e.target.value)}
                      className="w-full bg-black/60 border border-white/15 rounded-xl p-2.5 text-white focus:border-cyan-400 focus:outline-none"
                    >
                      {waypoints.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-white/60 mb-1">Traffic Congestion Flux</label>
                    <input
                      type="range"
                      min={0.8}
                      max={3.0}
                      step={0.1}
                      value={trafficCongestion}
                      onChange={(e) => setTrafficCongestion(parseFloat(e.target.value))}
                      className="w-full mt-2 accent-cyan-400 cursor-pointer"
                    />
                    <div className="text-right text-[11px] text-cyan-300 mt-1">{trafficCongestion.toFixed(1)}x Factor</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOptimizeRoute}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-black font-mono font-bold text-xs hover:brightness-110 transition-all shadow-[0_0_20px_rgba(0,255,204,0.3)]"
                >
                  CALCULATE OPTIMAL PATH & JACOBIAN COST TENSOR
                </button>
              </div>

              {routeResult && (
                <div className="p-5 rounded-2xl bg-cyan-500/10 border border-cyan-400/40 space-y-4 animate-fadeIn">
                  <div className="flex items-center justify-between border-b border-cyan-400/20 pb-3">
                    <span className="font-mono text-xs font-bold text-cyan-200">OPTIMIZED ROUTE METRICS</span>
                    <span className="font-mono text-xs text-emerald-400">Confidence: {(routeResult.calculusConfidence * 100).toFixed(1)}%</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono text-center">
                    <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                      <div className="text-white/50 text-[10px]">TOTAL DISTANCE</div>
                      <div className="text-lg font-bold text-cyan-300 mt-1">{routeResult.totalDistanceKm} km</div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                      <div className="text-white/50 text-[10px]">ESTIMATED ETA</div>
                      <div className="text-lg font-bold text-emerald-300 mt-1">{routeResult.estimatedTimeMinutes} min</div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                      <div className="text-white/50 text-[10px]">FUEL CONSUMPTION</div>
                      <div className="text-lg font-bold text-amber-300 mt-1">{routeResult.fuelConsumptionLiters} L</div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                      <div className="text-white/50 text-[10px]">CARBON FOOTPRINT</div>
                      <div className="text-lg font-bold text-fuchsia-300 mt-1">{routeResult.carbonEmissionKg} kg</div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/60 border border-white/10 font-mono text-xs space-y-2">
                    <div className="text-white/60 text-[11px]">Waypoint Sequence:</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {routeResult.pathIds.map((id, idx) => (
                        <span key={id} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                          {idx + 1}. {id}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'sync' ? (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-4 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-300 flex items-center gap-2 font-bold">
                    <Shield className="w-4 h-4" /> E2E ENCRYPTION & QC-L ERROR CORRECTION
                  </span>
                  <span className="text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/30">
                    Distributed Cloud Synchronizer
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-white/60">Payload Data Stream</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={syncDataInput}
                      onChange={(e) => setSyncDataInput(e.target.value)}
                      className="flex-1 bg-black/60 border border-white/15 rounded-xl p-2.5 text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleRunSecureSync}
                      className="px-4 py-2.5 rounded-xl bg-emerald-500 text-black font-bold hover:brightness-110 transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> SYNC & ENCRYPT
                    </button>
                  </div>
                </div>

                {syncPacket && (
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/40 space-y-3 animate-fadeIn">
                    <div className="flex items-center justify-between text-[11px] text-emerald-300 font-bold">
                      <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> QC-L LATTICE SYNDROME VERIFIED</span>
                      <span>IV: {syncPacket.iv}</span>
                    </div>
                    <div className="bg-black/50 p-2.5 rounded border border-white/10 break-all text-[11px] text-white/80">
                      <span className="text-emerald-400 font-semibold">Ciphertext:</span> {syncPacket.ciphertext}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2 rounded bg-black/40 border border-white/5">
                        <span className="text-white/50">MAC Integrity:</span> <span className="text-cyan-300 font-semibold">{syncPacket.mac}</span>
                      </div>
                      <div className="p-2 rounded bg-black/40 border border-white/5">
                        <span className="text-white/50">QC-L Parity Syndrome:</span> <span className="text-amber-300 font-semibold">{JSON.stringify(syncPacket.qclSyndrome)}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-white/80 font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400" /> OFFLINE CONFLICT RESOLUTION PROTOCOL
                    </span>
                    <button
                      type="button"
                      onClick={handleSimulateConflict}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 transition-colors"
                    >
                      SIMULATE OFFLINE SPLIT-BRAIN CONFLICT
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-white/80 text-[11px]">
                    {conflictStatus}
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'entropy' ? (
            <EntropyAreaChart />
          ) : activeTab === 'primes' ? (
            <PrimeTerminalView />
          ) : (
            <PolyglotGeminiIngestChatbox />
          )}
        </div>
      </div>
    </div>
  );
}
