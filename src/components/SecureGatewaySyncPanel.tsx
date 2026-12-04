import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  GitMerge,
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

interface GatewayJournalRow {
  ackId: string;
  idempotencyKey: string;
  region: CloudTargetId;
  packetId: string;
  algorithm: string;
  sha256Envelope: string;
  receivedAt: number;
}

export function SecureGatewaySyncPanel() {
  const [regions, setRegions] = useState<GatewayRegionInfo[]>([]);
  const [journal, setJournal] = useState<GatewayJournalRow[]>([]);
  const [stats, setStats] = useState({ totalRequests: 0, deduplicatedCount: 0, lastRegion: 'gcp-us-east5' });
  const [selectedRegion, setSelectedRegion] = useState<CloudTargetId>('gcp-us-east5');
  const [offlineMode, setOfflineMode] = useState(false);
  const [payloadText, setPayloadText] = useState('corridor=SFO-TYO; fuel_flux=418.2L/h; symplectic_verified=true');
  const [activePacket, setActivePacket] = useState<EncryptedPacket | null>(null);
  const [eccResult, setEccResult] = useState<string | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<string>('Ready for AES-256-GCM + RS(n,k) dispatch.');
  const [outbox, setOutbox] = useState<OfflineOutboxItem[]>(() => secureSyncManager.getOutbox());
  const [conflictResult, setConflictResult] = useState<ConflictRecord | null>(null);
  const [syncStats, setSyncStats] = useState(() => secureSyncManager.getStatus());

  const refreshGateway = async () => {
    try {
      const res = await fetch('/api/gateway/regions');
      const json = await res.json();
      if (res.ok && json.success) {
        setRegions(json.regions || []);
        setJournal(json.journal || []);
        if (json.stats) setStats(json.stats);
      }
    } catch {
      // keep existing state when offline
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
    const dataObj = {
      telemetryNote: payloadText,
      region: selectedRegion,
      timestamp: Date.now(),
    };

    if (offlineMode) {
      const queued = await secureSyncManager.queueOfflineMutation(dataObj, selectedRegion);
      setActivePacket(queued.packet);
      setEccResult(null);
      setGatewayStatus(`Offline-First Field Mode active: encrypted packet ${queued.packet.id} stored in local outbox.`);
      return;
    }

    const packet = await secureSyncManager.encryptAndEncodeAsync(dataObj, selectedRegion);
    setActivePacket(packet);
    setEccResult(null);

    const resp = await secureApiClient.executeSecureRequest({
      endpoint: '/api/gateway/sync',
      method: 'POST',
      cloudRegion: selectedRegion,
      idempotencyKey: packet.id,
      commandName: 'E2E_RS_GATEWAY_SYNC',
      payload: {
        packet,
        vectorClock: secureSyncManager.getStatus().vectorClock,
      },
    });

    if (resp.success) {
      setGatewayStatus(
        `Gateway ACK ${resp.data?.ackId || ''} on ${selectedRegion} (deduplicated=${String(Boolean(resp.data?.deduplicated))})`
      );
      await refreshGateway();
    } else {
      setGatewayStatus(`Gateway rejected dispatch: ${resp.error || 'Unknown error'}`);
    }
  };

  const handleTestReedSolomonNoise = async () => {
    if (!activePacket) return;
    const noisy = secureSyncManager.corruptWirePacket(activePacket, 3);
    const recovered = await secureSyncManager.decodeAndDecryptAsync(noisy);
    setEccResult(
      `Injected 3 byte flips across transit wire -> Berlekamp-Massey + Forney repaired ${recovered.correctedByteCount} bytes · HMAC verified=${recovered.hmacVerified} · AES-GCM plaintext seq #${recovered.payload.sequenceNumber}`
    );
  };

  const handleFlushOutbox = async () => {
    if (offlineMode) {
      setGatewayStatus('Switch Offline-First Field Mode back to ONLINE before flushing queued mutations.');
      return;
    }
    const items = await secureSyncManager.flushOfflineOutbox();
    const syncedNow = items.filter((i) => i.status === 'synced').length;
    setGatewayStatus(`Replayed outbox via idempotent gateway headers (${syncedNow}/${items.length} synced).`);
    await refreshGateway();
  };

  const handleRunCrdtConflict = (mode: 'concurrent' | 'causal') => {
    const now = Date.now();
    const local = {
      deviceId: 'field-node-alpha',
      timestamp: now - 1200,
      hlcCounter: 19,
      sequenceNumber: 14,
      vectorClock: mode === 'concurrent' ? { 'field-node-alpha': 7, 'cloud-hub': 4 } : { 'field-node-alpha': 8, 'cloud-hub': 5 },
      data: {
        corridorStatus: 'REROUTED_OFFLINE_BYPASS',
        fuelReserveKg: 1480,
        eccIntegrity: 'RS_VERIFIED',
      },
    };
    const remote = {
      deviceId: 'cloud-hub',
      timestamp: now - 250,
      hlcCounter: 21,
      sequenceNumber: 16,
      vectorClock: mode === 'concurrent' ? { 'field-node-alpha': 5, 'cloud-hub': 9 } : { 'field-node-alpha': 6, 'cloud-hub': 5 },
      data: {
        corridorStatus: 'CONGESTION_MITIGATION',
        gatewayRegion: selectedRegion,
        eccIntegrity: 'RS_VERIFIED',
      },
    };
    const record = secureSyncManager.resolveConflict(local, remote);
    setConflictResult(record);
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Header & Multi-Cloud Region Cards */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-400/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-emerald-200">
                MULTI-CLOUD SECURE API GATEWAY &amp; OFFLINE-FIRST CRDT ENGINE
              </div>
              <div className="text-[11px] text-slate-400">
                WebCrypto AES-256-GCM + HMAC-SHA256 · Systematic RS(n,k) over GF(256) · Idempotent Replay Journal
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOfflineMode((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer ${
              offlineMode
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            }`}
          >
            {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {offlineMode ? 'OFFLINE-FIRST FIELD MODE' : 'MULTI-CLOUD ONLINE'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {regions.map((r) => {
            const active = selectedRegion === r.id;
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
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-200">{r.id}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    {r.circuitState}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1">{r.provider}</div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">{r.jurisdiction} · {r.baseLatencyMs}ms</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* E2E Encryption + Reed-Solomon Error Correction Workbench */}
      <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-bold text-cyan-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-cyan-400" /> END-TO-END PAYLOAD ENCRYPTION &amp; RS(n,k) FORWARD ERROR CORRECTION
          </span>
          <span className="text-[10px] text-slate-400">
            Requests: {stats.totalRequests} · Deduplicated: {stats.deduplicatedCount}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            className="flex-1 min-w-[240px] bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleEncryptAndDispatch()}
            className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {offlineMode ? 'Encrypt & Queue Offline' : 'Encrypt & Dispatch'}
          </button>
          <button
            type="button"
            disabled={!activePacket}
            onClick={() => void handleTestReedSolomonNoise()}
            className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 disabled:opacity-40 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" /> Inject 3-Byte Noise &amp; RS Recover
          </button>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 text-[11px] text-emerald-300">
          {gatewayStatus}
        </div>

        {activePacket && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-200 font-bold">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Packet {activePacket.id} ({activePacket.algorithm})
              </span>
              <span>Target: {activePacket.cloudTarget} · RS Parity: {activePacket.rsParitySymbols}B</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div className="p-2 rounded bg-black/50 border border-white/10 break-all">
                <span className="text-slate-400">RS-Encoded Wire Base64: </span>
                <span className="text-cyan-200">{activePacket.rsEncodedBase64.slice(0, 96)}...</span>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10 break-all">
                <span className="text-slate-400">HMAC-SHA256: </span>
                <span className="text-amber-200">{activePacket.hmacSha256Hex}</span>
              </div>
            </div>
            {eccResult && (
              <div className="p-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-100">
                {eccResult}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Offline Outbox & CRDT Conflict Resolution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Offline Outbox + Server Journal */}
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-200 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-amber-400" /> OFFLINE OUTBOX ({syncStats.queuedCount} QUEUED) &amp; GATEWAY JOURNAL
            </span>
            <button
              type="button"
              onClick={() => void handleFlushOutbox()}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 font-bold cursor-pointer"
            >
              Flush Outbox
            </button>
          </div>

          <div className="max-h-40 overflow-y-auto space-y-1.5">
            {outbox.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-2">No offline encrypted packets queued. Toggle Offline-First Field Mode to test store-and-forward.</div>
            ) : (
              outbox.slice(-6).reverse().map((item) => (
                <div key={item.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-900/90 border border-white/10 text-[10px]">
                  <span className="text-cyan-200">{item.id} → {item.cloudTarget}</span>
                  <span className={item.status === 'synced' ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                    {item.status.toUpperCase()}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-white/10 pt-2">
            <div className="text-[10px] text-slate-400 mb-1.5">RECENT PERSISTED MULTI-CLOUD ACKS</div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {journal.slice(0, 6).map((row) => (
                <div key={row.ackId} className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-white/5">
                  <span className="text-emerald-300">{row.ackId}</span>
                  <span className="text-slate-300">{row.region}</span>
                  <span className="text-slate-500">{row.sha256Envelope.slice(0, 12)}</span>
                </div>
              ))}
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
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-bold cursor-pointer"
              >
                Concurrent Split-Brain
              </button>
              <button
                type="button"
                onClick={() => handleRunCrdtConflict('causal')}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 font-bold cursor-pointer"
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
              <div className="flex items-center justify-between">
                <span className="font-bold text-fuchsia-200 flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4" /> {conflictResult.causalRelation.toUpperCase()}
                </span>
                <span className="text-emerald-300">{conflictResult.resolutionStrategy}</span>
              </div>
              <div className="text-[10px] text-slate-300">
                Merged Vector Clock: {JSON.stringify(conflictResult.mergedVectorClock)}
              </div>
              <div className="p-2 rounded bg-black/60 border border-white/10 text-cyan-200 break-words">
                Resolved Payload: {JSON.stringify(conflictResult.resolvedData)}
              </div>
              <div className="text-[10px] text-slate-400">
                Field Winners: {JSON.stringify(conflictResult.fieldWinners)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
