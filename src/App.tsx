/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { NexusCanvas } from './components/NexusCanvas';
import { FmTransceiverOverlay } from './components/FmTransceiverOverlay';
import { HashSidebarOverlay } from './components/HashSidebarOverlay';
import { AdvancedModulesDashboard, type DashboardTabId } from './components/AdvancedModulesDashboard';
import { GselTerminalDock } from './components/GselTerminalDock';
import { GselDualColumnToolbar } from './components/GselDualColumnToolbar';
import { SpirographQuantumTracker } from './components/SpirographQuantumTracker';
import { OrbHtmxTunnelModal } from './components/OrbHtmxTunnelModal';
import { QuantumSparsebundlePanel } from './components/QuantumSparsebundlePanel';
import { QuantumHashMonitorOverlay } from './components/QuantumHashMonitorOverlay';
import { AxsSymplecticSandboxHUD } from './components/AxsSymplecticSandboxHUD';
import { TerminalVisualStage } from './components/TerminalVisualStage';
import { SidePocketDoors } from './components/SidePocketDoors';
import { terminalVisualBus } from './modules/TerminalVisualBus';
import { P2PAudioFMProvider } from './hooks/useP2PAudioFM';
import { ModularPackingProvider, useModularPacking } from './hooks/useModularPacking';
import { Cpu } from 'lucide-react';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Nexus Workspace boundary caught error:', error, info);
  }

  public render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-mono">
          <div className="max-w-lg w-full p-6 rounded-2xl bg-black border border-rose-500/40 space-y-4">
            <div className="text-rose-300 font-bold text-sm">WORKSPACE RECOVERY GUARD</div>
            <div className="text-xs text-slate-300">{this.state.error.message}</div>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Restore Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NexusWorkspace() {
  const [showModules, setShowModules] = useState(false);
  const [dashboardTab, setDashboardTab] = useState<DashboardTabId>('anomaly');
  const [terminalOnly, setTerminalOnly] = useState(() =>
    terminalVisualBus.isTerminalOnlyMode()
  );
  const { getPanelLayout, minimizeAll } = useModularPacking();
  const modulesLayout = getPanelLayout('nexus-modules');
  const { x, y, width, height } = modulesLayout.iconRect;

  useEffect(() => {
    return terminalVisualBus.subscribe(() => {
      setTerminalOnly(terminalVisualBus.isTerminalOnlyMode());
    });
  }, []);

  const openModulesOnTab = (tab: DashboardTabId) => {
    setDashboardTab(tab);
    setShowModules(true);
  };

  return (
    <div className="relative w-screen h-screen bg-black overflow-hidden">
      {/* Centralized 100% Visual Background Container */}
      <NexusCanvas onOpenSeedStudio={() => openModulesOnTab('ai-seed')} />
      <TerminalVisualStage />

      {/* Side Pop-Out Pocket Doors & Staggered Peek-Click Tabs */}
      <SidePocketDoors />

      {!terminalOnly && (
        <>
          <HashSidebarOverlay />

          {/* Right-Side Pocket Door Icon: Nexus Modules & Settings (Double-click minimizes all open panels) */}
          <button
            type="button"
            onClick={() => openModulesOnTab('anomaly')}
            onDoubleClick={(e) => {
              e.stopPropagation();
              minimizeAll();
            }}
            style={{ left: x, top: y, width, height }}
            title="Open Architectural Modules & Settings (Double-click to reset all panels to side pocket)"
            aria-label="Open Nexus Modules and Settings"
            className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border border-cyan-400/40 text-cyan-200 hover:text-white hover:border-cyan-400 transition-all duration-300 backdrop-blur-md shadow-[0_0_20px_rgba(0,255,204,0.2)] cursor-pointer ${
              modulesLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
            }`}
          >
            <Cpu className="w-4 h-4 text-cyan-400" />
          </button>

          <FmTransceiverOverlay />
          <GselDualColumnToolbar onOpenSettings={() => openModulesOnTab('anomaly')} />
          <GselTerminalDock />
          <SpirographQuantumTracker />
          <QuantumSparsebundlePanel />
          <QuantumHashMonitorOverlay />
          <AxsSymplecticSandboxHUD onOpenDashboardTab={(tab) => openModulesOnTab(tab)} />
          <OrbHtmxTunnelModal />

          {showModules && (
            <AdvancedModulesDashboard
              initialTab={dashboardTab}
              onClose={() => setShowModules(false)}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <P2PAudioFMProvider>
        <ModularPackingProvider>
          <NexusWorkspace />
        </ModularPackingProvider>
      </P2PAudioFMProvider>
    </AppErrorBoundary>
  );
}
