import { useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  GitBranch,
  Layers,
   Play,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { sphericalLatticeStreamBus } from '../modules/SphericalLatticeStreamBus';

interface TwinNodeRecord {
  id: string;
  label: string;
  layer: number;
  type: string;
  primeId: number;
  stiffnessEst: number;
  healthIndex: number;
  reanchoredOrphan: boolean;
  merkleHash: string;
  children?: TwinNodeRecord[];
}

interface PublicDatasetItem {
  id: string;
  source: string;
  timestamp: number;
  metricName: string;
  value: number;
  volatility: number;
  metadata: Record<string, unknown>;
}

export function AutonomousDigitalTwinDashboard() {
  const [twinName, setTwinName] = useState('Nexus AXS Enterprise Twin');
  const [epoch, setEpoch] = useState(0);
  const [merkleRoot, setMerkleRoot] = useState('');
  const [nestedTree, setNestedTree] = useState<TwinNodeRecord[]>([]);
  const [datasets, setDatasets] = useState<PublicDatasetItem[]>([]);
  const [intervalReport, setIntervalReport] = useState<any>(null);
  const [runningInterval, setRunningInterval] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'tree' | 'datasets' | 'mcmc'>('tree');

  const fetchTwinState = async () => {
    try {
      const res = await fetch('/api/twin/state');
      const json = await res.json();
      if (res.ok && json.success) {
        setTwinName(json.twinName);
        setEpoch(json.epoch);
        setMerkleRoot(json.merkleRoot);
        setNestedTree(json.nestedTree || []);
      }
    } catch {
      // offline fallback
    }
  };

  const fetchDatasets = async () => {
    try {
      const res = await fetch('/api/twin/datasets');
      const json = await res.json();
      if (res.ok && json.success) {
        setDatasets(json.datasets || []);
      }
    } catch {
      // offline fallback
    }
  };

  useEffect(() => {
    void fetchTwinState();
    void fetchDatasets();
  }, []);

  const handleRunInterval = async () => {
    setRunningInterval(true);
    try {
      const res = await fetch('/api/twin/interval', { method: 'POST' });
      const json = await res.json();
      if (res.ok && json.success) {
        setIntervalReport(json.intervalReport);
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'packet',
          json.minedBlock?.hash || json.intervalReport?.merkleRoot || '',
          `Twin Epoch #${json.intervalReport?.epoch ?? ''} Merkle Anchored`
        );
        await fetchTwinState();
        await fetchDatasets();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setRunningInterval(false);
    }
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-fuchsia-400/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/30 text-fuchsia-300">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-fuchsia-200 tracking-wide">
              AUTONOMOUS DIGITAL TWIN &amp; PRIME-FFT t-FDP ENGINE
            </div>
            <div className="text-[11px] text-slate-400">
              Merkle Root: {merkleRoot.substring(0, 24)}... · Epoch #{epoch} · Golden-Angle Libra Scale Active
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={runningInterval}
            onClick={() => void handleRunInterval()}
            className="px-4 py-2 rounded-xl bg-fuchsia-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningInterval ? 'Running Interval...' : 'Run Autonomous Interval & Mine'}
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-white/10 pb-2">
        {(['tree', 'datasets', 'mcmc'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveSubTab(t)}
            className={`px-3 py-1.5 rounded-lg font-bold uppercase cursor-pointer ${
              activeSubTab === t ? 'bg-cyan-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {t === 'tree' ? 'Merkle Asset Hierarchy' : t === 'datasets' ? 'Public Datasets & Arbitrage' : 'Bayesian MCMC Calibration'}
          </button>
        ))}
      </div>

      {/* Tab 1: Merkle Asset Hierarchy */}
      {activeSubTab === 'tree' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-cyan-200 flex items-center gap-1.5">
              <GitBranch className="w-4 h-4 text-cyan-400" /> MERKLE TREE HIERARCHY &amp; LIBRA SCALE
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {nestedTree.map((node) => (
                <div key={node.id} className="p-3 rounded-xl bg-slate-900/90 border border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-white">{node.label}</span>
                    <span className="text-cyan-300">Prime #{node.primeId}</span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[10px] text-slate-400">
                    <span>Layer: {node.layer}</span>
                    <span>Stiffness: {node.stiffnessEst}</span>
                    <span>Health: {(node.healthIndex * 100).toFixed(1)}%</span>
                    <span>Hash: {node.merkleHash}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-emerald-200 flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-emerald-400" /> GOLDEN-ANGLE LIBRA EQUILIBRIUM
            </div>
            {intervalReport?.libraMetrics ? (
              <div className="space-y-2 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <span className="text-slate-400">Balance Score:</span>{' '}
                  <span className="text-emerald-300 font-bold">{intervalReport.libraMetrics.balanceScore}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <span className="text-slate-400">Imbalance Ratio:</span>{' '}
                  <span className="text-amber-300 font-bold">{intervalReport.libraMetrics.imbalanceRatio}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <span className="text-slate-400">Center of Mass:</span>{' '}
                  <span className="text-cyan-300 font-bold">{JSON.stringify(intervalReport.libraMetrics.centerOfMass)}</span>
                </div>
              </div>
            ) : (
              <div className="text-slate-400 text-[11px] p-4 bg-slate-950 rounded-xl">
                Run an autonomous interval to compute Libra rotational torque equilibrium and MCMC posteriors.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Public Datasets */}
      {activeSubTab === 'datasets' && (
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-200 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-400" /> INGESTED PUBLIC DATASETS (USGS, NOAA, GOOGLE FINANCE ARBITRAGE)
            </span>
            <button
              type="button"
              onClick={() => void fetchDatasets()}
              className="px-3 py-1 rounded-lg bg-white/10 text-white cursor-pointer"
            >
              Refresh Datasets
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {datasets.map((d) => (
              <div key={d.id} className="p-3 rounded-xl bg-slate-900/90 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-cyan-300">
                  <span>{d.source}</span>
                  <span>{new Date(d.timestamp).toLocaleTimeString()}</span>
                </div>
                <div className="text-white text-xs">{d.metricName}: <strong className="text-emerald-300">{d.value}</strong></div>
                <div className="text-[10px] text-slate-400">Volatility: {d.volatility} · {JSON.stringify(d.metadata)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: MCMC Calibration */}
      {activeSubTab === 'mcmc' && (
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
          <div className="font-bold text-cyan-200 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-cyan-400" /> ADAPTIVE METROPOLIS-HASTINGS MCMC DIAGNOSTICS
          </div>
          {intervalReport?.timingProfile ? (
            <div className="space-y-3 text-[11px]">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <div className="text-slate-400 text-[10px]">TOTAL INTERVAL TIME</div>
                  <div className="text-base font-bold text-cyan-300 mt-1">{intervalReport.timingProfile.totalIntervalMs} ms</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <div className="text-slate-400 text-[10px]">BAYESIAN MCMC TIME</div>
                  <div className="text-base font-bold text-fuchsia-300 mt-1">{intervalReport.timingProfile.bayesianMcmcMs} ms</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                  <div className="text-slate-400 text-[10px]">PRIME-FFT t-FDP TIME</div>
                  <div className="text-base font-bold text-emerald-300 mt-1">{intervalReport.timingProfile.primeFftLayoutMs} ms</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-white/10 space-y-1">
                <div className="text-slate-300 font-bold">Node MCMC Diagnostics:</div>
                <pre className="text-[10px] text-cyan-200 overflow-x-auto">
                  {JSON.stringify(intervalReport.timingProfile.mcmcDiagnostics, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="text-slate-400 text-[11px] p-4 bg-slate-950 rounded-xl">
              Run an autonomous interval to inspect MCMC acceptance rates and profiling telemetry.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
