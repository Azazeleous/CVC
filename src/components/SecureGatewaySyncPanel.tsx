import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Binary,
  CheckCircle2,
  Cloud,
  Database,
  GitMerge,
  Layers,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  secureSyncManager,
  type CloudTargetId,
  type ConflictRecord,
  type EncryptedPacket,
  type OfflineOutboxItem,
} from '../modules/SecureSyncManager';
import { secureApiClient } from '../modules/SecureApiPattern';

interface GatewayRegionInfo {
  id: CloudTargetId;
  provider: string;
  endpoint: string;
  jurisdiction: string;
  baseLatencyMs: number;
  circuitState: string;
}

interface RegionalWatermark {
  packetsIngested: number;
  lastSyncAt: number | null;
  qcLdpcBitsCorrected: number;
  rsBytesCorrected: number;
  conflictsResolved: number;
  status: 'IN_SYNC' | 'IDLE';
}

interface DataLakeConflictAudit {
  auditId: string;
  conflictId: string;
  region: CloudTargetId;
  causalRelation: string;
  resolutionStrategy: string;
  mergedVectorClock: Record<string, number>;
  resolvedFieldCount: number;
  recordedAt: number;
}

interface DataLakeState {
  clusterId: string;
  mergedVectorClock: Record<string, number>;
  totalQcLdpcBitsCorrected: number;
  totalRsBytesCorrected: number;
  totalConflictsReconciled: number;
  regionalWatermarks: Record<CloudTargetId, RegionalWatermark>;
  conflictAuditLog: DataLakeConflictAudit[];
}

interface GatewayJournalRow {
  ackId: string;
  idempotencyKey: string;
  region: CloudTargetId;
  packetId: string;
  algorithm: string;
  qcLdpcBlockCount?: number;
  qcLdpcCorrectedBits?: number;
  rsCorrectedBytes?: number;
  lakeConflictStatus?: string;
  sha256Envelope: string;
  receivedAt: number;
}

interface EccTestReport {
  mode: 'qc-ldpc' | 'rs-burst' | 'dual-layer';
  injectedSummary: string;
  correctedBitCount: number;
  qcLdpcIterations: number;
  qcLdpcSyndromeWeight: number;
  qcLdpcUncorrectableBlocks: number;
  correctedByteCount: number;
  hmacVerified: boolean;
  sequenceNumber: number;
}

export function SecureGatewaySyncPanel() {
  const [regions, setRegions] = useState<GatewayRegionInfo[]>([]);
  const [journal, setJournal] = useState<GatewayJournalRow[]>([]);
  const [dataLake, setDataLake] = useState<DataLakeState | null>(null);
  const [stats, setStats] = useState({ totalRequests: 0, deduplicatedCount: 0, lastRegion: 'gcp-us-east5' });
  const [selectedRegion, setSelectedRegion] = useState<CloudTargetId>('gcp-us-east5');
  const [offlineMode, setOfflineMode] = useState(false);
  const [payloadText, setPayloadText] = useState(
    'node=west-hub; fleet_fuel=42.8L; cold_chain_temp=2.1C; ecc_mode=QC-LDPC+RS'
  );
  const [activePacket, setActivePacket] = useState<EncryptedPacket | null>(null);
  const [eccReport, setEccReport] = useState<EccTestReport | null>(null);
  const [eccError, setEccError] = useState<string | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<string>(
    'Ready for AES-256-GCM + RS-GF(256) + QC-LDPC(112,64) regional-to-data-lake sync.'
  );
  const [outbox, setOutbox] = useState<OfflineOutboxItem[]>(() => secureSyncManager.getOutbox());
  const [conflictResult, setConflictResult] = useState<ConflictRecord | null>(null);
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);
  const [syncStats, setSyncStats] = useState(() => secureSyncManager.getStatus());
  const [isDispatching, setIsDispatching] = useState(false);

  const refreshGateway = async () => {
    try {
      const res = await fetch('/api/gateway/regions');
      const json = await res.json();
      if (res.ok && json.success) {
        setRegions(json.regions || []);
        setJournal(json.journal || []);
        if (json.stats) setStats(json.stats);
        if (json.dataLake) setDataLake(json.dataLake);
      }
    } catch {
      // preserve last known local state while offline
    }
  };

  useEffect(() => {
    void refreshGateway();
    return secureSyncManager.subscribe(() => {
      setOutbox(secureSyncManager.getOutbox());
      setSyncStats(secureSyncManager.getStatus());
    });
  }, []);

  const handleSelectRegion = (region: CloudTargetId) => {
    setSelectedRegion(region);
    secureApiClient.setActiveRegion(region);
  };

  const handleEncryptAndDispatch = async () => {
    setIsDispatching(true);
    setEccError(null);
    try {
      const dataObj = {
        telemetryNote: payloadText,
        region: selectedRegion,
        timestamp: Date.now(),
      };

      if (offlineMode) {
        const queued = await secureSyncManager.queueOfflineMutation(dataObj, selectedRegion);
        setActivePacket(queued.packet);
        setEccReport(null);
        setGatewayStatus(
          `Offline-First Mode active: encrypted QC-LDPC + RS packet ${queued.packet.id} stored in local outbox.`
        );
        return;
      }

      const packet = await secureSyncManager.encryptAndEncodeAsync(dataObj, selectedRegion);
      setActivePacket(packet);
      setEccReport(null);

      const resp = await secureApiClient.executeSecureRequest({
        endpoint: '/api/gateway/sync',
        method: 'POST',
        cloudRegion: selectedRegion,
        idempotencyKey: packet.id,
        commandName: 'E2E_QCLDPC_RS_LAKE_SYNC',
        payload: {
          packet,
          vectorClock: secureSyncManager.getStatus().vectorClock,
          eccTelemetry: {
            qcLdpcBlockCount: packet.qcLdpc.blockCount,
            qcLdpcCorrectedBits: packet.qcLdpc.correctedBits,
            qcLdpcSyndromeWeight: packet.qcLdpc.initialSyndromeWeight,
            rsCorrectedBytes: packet.correctedByteCount,
          },
        },
      });

      if (resp.success) {
        if (resp.data?.dataLake) setDataLake(resp.data.dataLake);
        setGatewayStatus(
          `Data Lake ACK ${resp.data?.ackId || ''} via ${selectedRegion} · conflict=${resp.data?.entry?.lakeConflictStatus || 'causal_advance'} · deduplicated=${String(Boolean(resp.data?.deduplicated))}`
        );
        await refreshGateway();
      } else {
        setGatewayStatus(`Gateway rejected dispatch: ${resp.error || 'Unknown error'}`);
      }
    } finally {
      setIsDispatching(false);
    }
  };

  const runEccRecoveryTest = async (mode: 'qc-ldpc' | 'rs-burst' | 'dual-layer') => {
    if (!activePacket) return;
    setEccError(null);
    try {
      let noisyPacket: EncryptedPacket;
      let injectedSummary = '';

      if (mode === 'qc-ldpc') {
        noisyPacket = secureSyncManager.corruptWireBits(activePacket, 12);
        injectedSummary = '12 channel bit flips across QC-LDPC(112,64) codewords';
      } else if (mode === 'rs-burst') {
        noisyPacket = secureSyncManager.corruptWirePacket(activePacket, 3);
        injectedSummary = '3 corrupted bytes in GF(256) Reed-Solomon payload block';
      } else {
        noisyPacket = secureSyncManager.corruptDualLayerWire(activePacket, 3, 10);
        injectedSummary = '10 QC-LDPC transit bit flips + 3 RS-GF(256) burst byte errors';
      }

      const recovered = await secureSyncManager.decodeAndDecryptAsync(noisyPacket);
      setEccReport({
        mode,
        injectedSummary,
        correctedBitCount: recovered.correctedBitCount,
        qcLdpcIterations: recovered.qcLdpcIterations,
        qcLdpcSyndromeWeight: recovered.qcLdpcSyndromeWeight,
        qcLdpcUncorrectableBlocks: recovered.qcLdpcUncorrectableBlocks,
        correctedByteCount: recovered.correctedByteCount,
        hmacVerified: recovered.hmacVerified,
        sequenceNumber: recovered.payload.sequenceNumber,
      });

      // If online, also report the recovered ECC telemetry to the centralized data lake
      if (!offlineMode) {
        const telemetryPacket: EncryptedPacket = {
          ...activePacket,
          id: `${activePacket.id}-${mode}-ecc`,
          correctedByteCount: recovered.correctedByteCount,
          errorCorrected: true,
          qcLdpc: {
            ...activePacket.qcLdpc,
            initialSyndromeWeight: recovered.qcLdpcSyndromeWeight,
            correctedBits: recovered.correctedBitCount,
            iterations: recovered.qcLdpcIterations,
          },
        };
        const resp = await secureApiClient.executeSecureRequest({
          endpoint: '/api/gateway/sync',
          method: 'POST',
          cloudRegion: selectedRegion,
          idempotencyKey: telemetryPacket.id,
          commandName: 'ECC_RECOVERY_AUDIT',
          payload: {
            packet: telemetryPacket,
            vectorClock: secureSyncManager.getStatus().vectorClock,
            eccTelemetry: {
              qcLdpcBlockCount: telemetryPacket.qcLdpc.blockCount,
              qcLdpcCorrectedBits: recovered.correctedBitCount,
              qcLdpcSyndromeWeight: recovered.qcLdpcSyndromeWeight,
              rsCorrectedBytes: recovered.correctedByteCount,
            },
          },
        });
        if (resp.success) {
          await refreshGateway();
        }
      }
    } catch (err) {
      setEccError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFlushOutbox = async () => {
    if (offlineMode) {
      setGatewayStatus('Switch Offline-First Field Mode back to ONLINE before flushing queued mutations.');
      return;
    }
    const items = await secureSyncManager.flushOfflineOutbox();
    const syncedNow = items.filter((i) => i.status === 'synced').length;
    setGatewayStatus(`Replayed outbox via idempotent gateway headers (${syncedNow}/${items.length} synced to Data Lake).`);
    await refreshGateway();
  };

  const handleRunCrdtConflict = (mode: 'concurrent' | 'causal') => {
    setReconcileMessage(null);
    const now = Date.now();
    const local = {
      deviceId: 'regional-edge-west',
      timestamp: now - 1200,
      hlcCounter: 19,
      sequenceNumber: 14,
      vectorClock:
        mode === 'concurrent'
          ? { 'regional-edge-west': 7, 'central-datalake': 4 }
          : { 'regional-edge-west': 8, 'central-datalake': 5 },
      data: {
        corridorStatus: 'REROUTED_OFFLINE_BYPASS',
        fuelReserveLiters: 148.5,
        eccIntegrity: 'QC-LDPC+RS_VERIFIED',
      },
    };
    const remote = {
      deviceId: 'central-datalake',
      timestamp: now - 250,
      hlcCounter: 21,
      sequenceNumber: 16,
      vectorClock:
        mode === 'concurrent'
          ? { 'regional-edge-west': 5, 'central-datalake': 9 }
          : { 'regional-edge-west': 6, 'central-datalake': 5 },
      data: {
        corridorStatus: 'CONGESTION_MITIGATION',
        gatewayRegion: selectedRegion,
        eccIntegrity: 'QC-LDPC+RS_VERIFIED',
      },
    };
    const record = secureSyncManager.resolveConflict(local, remote);
    setConflictResult(record);
  };

  const handleCommitConflictToLake = async () => {
    if (!conflictResult) return;
    if (offlineMode) {
      setReconcileMessage('Offline Mode active — switch online to commit CRDT reconciliation to Data Lake.');
      return;
    }
    try {
      const res = await fetch('/api/gateway/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region: selectedRegion,
          conflictId: conflictResult.conflictId,
          causalRelation: conflictResult.causalRelation,
          resolutionStrategy: conflictResult.resolutionStrategy,
          mergedVectorClock: conflictResult.mergedVectorClock,
          resolvedFieldCount: Object.keys(conflictResult.resolvedData).length,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (json.dataLake) setDataLake(json.dataLake);
        setReconcileMessage(`Committed audit ${json.audit.auditId} into ${json.dataLake?.clusterId || 'Data Lake'}.`);
        await refreshGateway();
      } else {
        setReconcileMessage(json.error || 'Failed to persist reconciliation.');
      }
    } catch {
      setReconcileMessage('Network unreachable while committing reconciliation.');
    }
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Header & Centralized Data Lake Telemetry */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-400/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-emerald-200">
                REGIONAL-TO-DATA-LAKE E2E SYNC &amp; QC-LDPC ERROR CORRECTION ENGINE
              </div>
              <div className="text-[11px] text-slate-400">
                AES-256-GCM + HMAC-SHA256 · QC-LDPC(112,64) Girth-6 Circulant ECC · RS-GF(256) · Causal Vector Clock CRDT
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOfflineMode((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              offlineMode
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            }`}
          >
            {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {offlineMode ? 'OFFLINE-FIRST FIELD MODE' : 'DATA LAKE ONLINE'}
          </button>
        </div>

        {/* Centralized Data Lake Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-black/50 border border-white/10">
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-cyan-400" /> DATA LAKE CLUSTER
            </div>
            <div className="text-xs font-bold text-cyan-200 mt-1 truncate">
              {dataLake?.clusterId || 'central-datalake-us-core-01'}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              {stats.totalRequests} ingested · {stats.deduplicatedCount} deduped
            </div>
          </div>
          <div className="p-3 rounded-xl bg-black/50 border border-white/10">
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <Binary className="w-3.5 h-3.5 text-emerald-400" /> QC-LDPC BITS REPAIRED
            </div>
            <div className="text-base font-bold text-emerald-300 mt-0.5 tabular-nums">
              {dataLake?.totalQcLdpcBitsCorrected ?? 0} bits
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Z=16 · R=0.5714 · Gallager BF</div>
          </div>
          <div className="p-3 rounded-xl bg-black/50 border border-white/10">
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-400" /> RS-GF(256) BURSTS REPAIRED
            </div>
            <div className="text-base font-bold text-amber-300 mt-0.5 tabular-nums">
              {dataLake?.totalRsBytesCorrected ?? 0} bytes
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">t=4 symbols/chunk · Forney</div>
          </div>
          <div className="p-3 rounded-xl bg-black/50 border border-white/10">
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <GitMerge className="w-3.5 h-3.5 text-fuchsia-400" /> CRDT CONFLICTS RESOLVED
            </div>
            <div className="text-base font-bold text-fuchsia-300 mt-0.5 tabular-nums">
              {dataLake?.totalConflictsReconciled ?? 0}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
              Clock keys: {Object.keys(dataLake?.mergedVectorClock || {}).length}
            </div>
          </div>
        </div>

        {/* Regional Nodes -> Data Lake Watermarks */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {regions.map((r) => {
            const active = selectedRegion === r.id;
            const wm = dataLake?.regionalWatermarks?.[r.id];
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelectRegion(r.id)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-500/15 border-emerald-400 text-white'
                    : 'bg-black/50 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-cyan-200 truncate">{r.id}</span>
                  <span className="text-[10px] text-emerald-300 shrink-0">
                    {wm?.status || 'IDLE'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1">
                  {r.provider} · {r.baseLatencyMs}ms
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5 tabular-nums">
                  {wm?.packetsIngested ?? 0} pkts · {wm?.qcLdpcBitsCorrected ?? 0}b QC-L · {wm?.rsBytesCorrected ?? 0}B RS
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* E2E Encryption + Dual-Layer QC-LDPC & Reed-Solomon Workbench */}
      <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-cyan-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-cyan-400" /> E2E ENCRYPTION &amp; DUAL-LAYER QC-LDPC + RS(n,k) WORKBENCH
          </span>
          <span className="text-[10px] text-slate-400 tabular-nums">
            Node: {syncStats.deviceId} · Seq #{syncStats.sequenceNumber}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            aria-label="Regional node telemetry payload"
            className="flex-1 min-w-[240px] bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="button"
            disabled={isDispatching}
            onClick={() => void handleEncryptAndDispatch()}
            className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isDispatching ? 'animate-spin' : ''}`} />
            {offlineMode ? 'Encrypt & Queue Offline' : 'Encrypt & Sync to Lake'}
          </button>
        </div>

        {/* Fault Injection & Error Correction Controls */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!activePacket}
            onClick={() => void runEccRecoveryTest('qc-ldpc')}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Binary className="w-3.5 h-3.5" /> Inject 12-Bit Noise &amp; QC-LDPC Recover
          </button>
          <button
            type="button"
            disabled={!activePacket}
            onClick={() => void runEccRecoveryTest('rs-burst')}
            className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5" /> Inject 3-Byte Burst &amp; RS Recover
          </button>
          <button
            type="button"
            disabled={!activePacket}
            onClick={() => void runEccRecoveryTest('dual-layer')}
            className="px-3 py-1.5 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/40 text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-40 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" /> Dual-Layer Stress (QC-LDPC + RS)
          </button>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 text-[11px] text-emerald-300">
          {gatewayStatus}
        </div>

        {eccError && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-[11px] text-rose-200">
            ECC Recovery Error: {eccError}
          </div>
        )}

        {activePacket && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 space-y-2.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-200 font-bold">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> {activePacket.id} · {activePacket.algorithm}
              </span>
              <span className="tabular-nums text-[10px] text-slate-300">
                {activePacket.qcLdpc.blockCount} QC-LDPC blocks · Rate {activePacket.qcLdpc.codeRate} · RS Parity {activePacket.rsParitySymbols}B
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div className="p-2 rounded bg-black/50 border border-white/10 break-all">
                <div className="text-[10px] text-slate-400 mb-0.5">QC-LDPC Wire Frame (Base64)</div>
                <span className="text-cyan-200">{activePacket.qcLdpcEncodedBase64.slice(0, 64)}...</span>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10 break-all">
                <div className="text-[10px] text-slate-400 mb-0.5">QC-L Parity Vector (6B / Block 0)</div>
                <span className="text-emerald-200 tabular-nums">
                  [{activePacket.qclSyndrome.map((b) => '0x' + b.toString(16).padStart(2, '0')).join(', ')}]
                </span>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10 break-all">
                <div className="text-[10px] text-slate-400 mb-0.5">HMAC-SHA256 Auth Tag</div>
                <span className="text-amber-200">{activePacket.hmacSha256Hex.slice(0, 40)}...</span>
              </div>
            </div>

            {eccReport && (
              <div className="p-3 rounded-lg bg-cyan-500/10 border border-cyan-400/40 space-y-1.5 text-cyan-100">
                <div className="font-bold text-cyan-200">
                  RECOVERED: {eccReport.injectedSummary}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10px] tabular-nums">
                  <div>
                    <span className="text-slate-400 block">QC-LDPC Syndrome Wt</span>
                    <span className="text-cyan-200 font-bold">{eccReport.qcLdpcSyndromeWeight}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">QC-LDPC Bits Fixed</span>
                    <span className="text-emerald-300 font-bold">
                      {eccReport.correctedBitCount} ({eccReport.qcLdpcIterations} iters)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">RS Bytes Fixed</span>
                    <span className="text-amber-300 font-bold">{eccReport.correctedByteCount} B</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">HMAC-SHA256</span>
                    <span className={eccReport.hmacVerified ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                      {eccReport.hmacVerified ? 'VERIFIED' : 'FAILED'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">AES-GCM Plaintext</span>
                    <span className="text-emerald-200 font-bold">Seq #{eccReport.sequenceNumber} OK</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Offline Outbox & CRDT Conflict Resolution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Offline Outbox + Server Journal */}
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-amber-200 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-amber-400" /> OFFLINE OUTBOX ({syncStats.queuedCount} QUEUED) &amp; LAKE JOURNAL
            </span>
            <button
              type="button"
              onClick={() => void handleFlushOutbox()}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              Flush Outbox
            </button>
          </div>

          <div className="max-h-36 overflow-y-auto space-y-1.5">
            {outbox.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-2">
                No offline encrypted packets queued. Toggle Offline-First Field Mode to test store-and-forward replay.
              </div>
            ) : (
              outbox
                .slice(-6)
                .reverse()
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-900/90 border border-white/10 text-[10px]"
                  >
                    <span className="text-cyan-200 truncate">
                      {item.id} → {item.cloudTarget}
                    </span>
                    <span
                      className={
                        item.status === 'synced' ? 'text-emerald-300 font-bold shrink-0' : 'text-amber-300 font-bold shrink-0'
                      }
                    >
                      {item.status.toUpperCase()}
                    </span>
                  </div>
                ))
            )}
          </div>

          <div className="border-t border-white/10 pt-2">
            <div className="text-[10px] text-slate-400 mb-1.5">CENTRALIZED DATA LAKE INGESTION JOURNAL</div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {journal.length === 0 ? (
                <div className="text-[10px] text-slate-500 py-1">No packets ingested into the data lake yet.</div>
              ) : (
                journal.slice(0, 6).map((row) => (
                  <div
                    key={row.ackId}
                    className="flex items-center justify-between gap-2 text-[10px] px-2 py-1 rounded bg-white/5 tabular-nums"
                  >
                    <span className="text-emerald-300 truncate">{row.ackId}</span>
                    <span className="text-slate-300 shrink-0">
                      {row.qcLdpcCorrectedBits ?? 0}b QC-L · {row.rsCorrectedBytes ?? 0}B RS
                    </span>
                    <span className="text-slate-500 shrink-0">{row.sha256Envelope.slice(0, 10)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Causal Vector Clock & CRDT Conflict Resolution */}
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-fuchsia-200 flex items-center gap-1.5">
              <GitMerge className="w-4 h-4 text-fuchsia-400" /> CRDT &amp; VECTOR CLOCK CONFLICT PROTOCOL
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => handleRunCrdtConflict('concurrent')}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                Concurrent Split-Brain
              </button>
              <button
                type="button"
                onClick={() => handleRunCrdtConflict('causal')}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                Causal Dominance
              </button>
            </div>
          </div>

          {!conflictResult ? (
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 text-slate-400 text-[11px] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              Trigger a Concurrent Split-Brain or Causal Dominance merge to inspect Vector Clock ordering and field-level LWW resolution.
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-fuchsia-500/10 border border-fuchsia-400/30 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-fuchsia-200 flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4" /> {conflictResult.causalRelation.toUpperCase()}
                </span>
                <span className="text-emerald-300">{conflictResult.resolutionStrategy}</span>
              </div>
              <div className="text-[10px] text-slate-300 tabular-nums">
                Merged Vector Clock: {JSON.stringify(conflictResult.mergedVectorClock)}
              </div>
              <div className="p-2 rounded bg-black/60 border border-white/10 text-cyan-200 break-words">
                Resolved Payload: {JSON.stringify(conflictResult.resolvedData)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400">
                  Winners: {JSON.stringify(conflictResult.fieldWinners)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCommitConflictToLake()}
                  className="px-2.5 py-1 rounded-lg bg-fuchsia-500/25 border border-fuchsia-400/50 text-fuchsia-100 hover:bg-fuchsia-500/35 font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Commit Merge to Data Lake
                </button>
              </div>
              {reconcileMessage && <div className="text-[10px] text-emerald-300">{reconcileMessage}</div>}
            </div>
          )}

          {dataLake && dataLake.conflictAuditLog.length > 0 && (
            <div className="border-t border-white/10 pt-2">
              <div className="text-[10px] text-slate-400 mb-1">DATA LAKE RECONCILIATION AUDIT</div>
              <div className="max-h-24 overflow-y-auto space-y-1">
                {dataLake.conflictAuditLog
                  .slice(-4)
                  .reverse()
                  .map((a) => (
                    <div
                      key={a.auditId}
                      className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-white/5"
                    >
                      <span className="text-fuchsia-300">{a.auditId}</span>
                      <span className="text-slate-300">{a.region}</span>
                      <span className="text-emerald-300">{a.resolutionStrategy}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
