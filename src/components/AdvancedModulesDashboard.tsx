import { useEffect, useState } from 'react';
import { Navigation, Shield, Cpu, Activity, Terminal, Upload, Network, Zap, Sparkles, Accessibility, Globe, Sigma, CloudCog, GitBranch, Hash } from 'lucide-react';
import { PredictiveRouteLogisticsDashboard } from './PredictiveRouteLogisticsDashboard';
import { EntropyAreaChart } from './EntropyAreaChart';
import { PrimeTerminalView } from './PrimeTerminalView';
import { PolyglotGeminiIngestChatbox } from './PolyglotGeminiIngestChatbox';
import { CatalanAssociahedronSuite } from './CatalanAssociahedronSuite';
import { NexusV6EnterpriseDashboard } from './NexusV6EnterpriseDashboard';
import { GroverQuantumSimulatorPanel } from './GroverQuantumSimulatorPanel';
import { CanvasAccessibilityBridge } from './CanvasAccessibilityBridge';
import { TelecomGlobalLogisticsDashboard } from './TelecomGlobalLogisticsDashboard';
import { AlgebraicMatrixAnomalyDashboard } from './AlgebraicMatrixAnomalyDashboard';
import { SecureGatewaySyncPanel } from './SecureGatewaySyncPanel';
import { GoogleIntegrationsHub } from './GoogleIntegrationsHub';
import { AutonomousDigitalTwinDashboard } from './AutonomousDigitalTwinDashboard';
import { ProofOfWorkMiningConsole } from './ProofOfWorkMiningConsole';
import { SphericalLatticeCryptoConsole } from './SphericalLatticeCryptoConsole';
import { AiSeedStudioDashboard } from './AiSeedStudioDashboard';

export type DashboardTabId =
  | 'ai-seed'
  | 'telecom'
  | 'anomaly'
  | 'sync'
  | 'google'
  | 'twin'
  | 'pow'
  | 'lattice'
  | 'accessibility'
  | 'grover'
  | 'v6'
  | 'catalan'
  | 'route'
  | 'entropy'
  | 'primes'
  | 'ingest';

interface AdvancedModulesDashboardProps {
  onClose?: () => void;
  initialTab?: DashboardTabId;
}

export function AdvancedModulesDashboard({ onClose, initialTab = 'anomaly' }: AdvancedModulesDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-6xl max-h-[92vh] bg-black/92 border border-cyan-500/30 rounded-3xl shadow-[0_0_60px_rgba(0,255,204,0.25)] text-white overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/5">
          <div className="flex items-center gap-3">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <span className="font-mono text-sm font-bold tracking-wider text-cyan-200">
              NEXUS TELECOM CORE, ALGEBRAIC ANOMALY &amp; GOOGLE WORKSPACE SUITE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-xs transition-colors cursor-pointer"
          >
            CLOSE [ESC]
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap border-b border-white/10 bg-black/40">
          <button
            type="button"
            onClick={() => setActiveTab('ai-seed')}
            className={`flex-1 min-w-[100px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'ai-seed'
                ? 'border-cyan-400 text-cyan-200 bg-cyan-500/15'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> AI SEED
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('anomaly')}
            className={`flex-1 min-w-[92px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'anomaly'
                ? 'border-fuchsia-400 text-fuchsia-300 bg-fuchsia-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sigma className="w-3.5 h-3.5" /> MATRIX
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sync')}
            className={`flex-1 min-w-[92px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'sync'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> GATEWAY E2E
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('google')}
            className={`flex-1 min-w-[96px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'google'
                ? 'border-cyan-400 text-cyan-200 bg-cyan-500/15'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <CloudCog className="w-3.5 h-3.5" /> GOOGLE HUB
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('telecom')}
            className={`flex-1 min-w-[78px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
            className={`flex-1 min-w-[68px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'accessibility'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Accessibility className="w-3.5 h-3.5" /> A11Y
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lattice')}
            className={`flex-1 min-w-[76px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'lattice'
                ? 'border-cyan-400 text-cyan-200 bg-cyan-500/15'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> LATTICE
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('grover')}
            className={`flex-1 min-w-[72px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
            className={`flex-1 min-w-[54px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
            className={`flex-1 min-w-[78px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
            className={`flex-1 min-w-[72px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'route'
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" /> ROUTE
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('entropy')}
            className={`flex-1 min-w-[76px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
            className={`flex-1 min-w-[70px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'primes'
                ? 'border-amber-400 text-amber-300 bg-amber-500/10'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" /> PRIMES
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('twin')}
            className={`flex-1 min-w-[96px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'twin'
                ? 'border-fuchsia-400 text-fuchsia-200 bg-fuchsia-500/15'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" /> DIGITAL TWIN
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pow')}
            className={`flex-1 min-w-[96px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
              activeTab === 'pow'
                ? 'border-cyan-400 text-cyan-200 bg-cyan-500/15'
                : 'border-transparent text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            <Hash className="w-3.5 h-3.5" /> POW MINING
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ingest')}
            className={`flex-1 min-w-[76px] flex items-center justify-center gap-1.5 py-3 font-mono text-[11px] font-semibold transition-colors border-b-2 cursor-pointer ${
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
          {activeTab === 'ai-seed' ? (
            <AiSeedStudioDashboard />
          ) : activeTab === 'anomaly' ? (
            <AlgebraicMatrixAnomalyDashboard onOpenGoogleHub={() => setActiveTab('google')} />
          ) : activeTab === 'sync' ? (
            <SecureGatewaySyncPanel />
          ) : activeTab === 'google' ? (
            <GoogleIntegrationsHub />
          ) : activeTab === 'twin' ? (
            <AutonomousDigitalTwinDashboard />
          ) : activeTab === 'pow' ? (
            <ProofOfWorkMiningConsole />
          ) : activeTab === 'telecom' ? (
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
            <PredictiveRouteLogisticsDashboard />
          ) : activeTab === 'lattice' ? (
            <SphericalLatticeCryptoConsole />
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
