import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  HardDrive,
  KeyRound,
  Loader2,
  Minimize2,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useModularPacking } from '../hooks/useModularPacking';
import {
  quantumDecryptionEngine,
  QuantumSyncSnapshot,
  SparsebundleBand,
  SparsebundleSaveState,
} from '../modules/QuantumDecryptionSyncEngine';
import type { CornerZone } from '../utils/modularPacking';

const PHASE_LABELS: Record<SparsebundleSaveState['writePhase'], string> = {
  idle: 'Ready to write',
  preparing: 'Hashing key & divisors',
  'writing-band': 'Writing Sparsebundle band',
  'verifying-chain': 'Updating SHA chain & Info.plist',
  synced: 'Persisted to storage',
  error: 'Write error',
};

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

interface BinaryAuditSummary {
  hasBundle: boolean;
  latestAudit: {
    pipeline_status: string;
    compute_backend: string;
    elapsed_seconds: number;
    stages: Array<{
      stage?: number | string;
      status?: string;
      allocated_8mb_bands?: number;
      verified_ubix_entries?: number;
      verified_netb_frames?: number;
      merkle_dual_root_verified?: boolean;
      merkle_sha256_root?: string;
      merkle_blake2b_root?: string;
      netb_and_merkle?: {
        merkle_sha256_root?: string;
        merkle_blake2b_root?: string;
      };
    }>;
  } | null;
  merkleManifest: {
    leaf_count?: number;
    tree_height?: number;
    sha256_merkle_root?: string;
    blake2b_merkle_root?: string;
  } | null;
  bandFiles: Array<{ name: string; sizeBytes: number }>;
}

export function QuantumSparsebundlePanel() {
  const { getPanelLayout, togglePanel, doubleClickExpand, setPanelMode, setPanelCorner } =
    useModularPacking();

  const panelLayout = getPanelLayout('quantum-sparsebundle');
  const isMinimized = panelLayout.mode === 'minimized';

  const [snapshot, setSnapshot] = useState<QuantumSyncSnapshot>(() =>
    quantumDecryptionEngine.getSnapshot()
  );
  const [bands, setBands] = useState<readonly SparsebundleBand[]>(() =>
    quantumDecryptionEngine.getBands()
  );
  const [saveState, setSaveState] = useState<SparsebundleSaveState>(() =>
    quantumDecryptionEngine.getSaveState()
  );
  const [note, setNote] = useState('');

  const [binarySummary, setBinarySummary] = useState<BinaryAuditSummary | null>(null);
  const [binaryBusy, setBinaryBusy] = useState(false);
  const [binaryError, setBinaryError] = useState<string | null>(null);

  const fetchBinaryAudit = useCallback(async () => {
    try {
      const res = await fetch('/api/sparsebundle/binary-audit');
      const json = await res.json();
      if (res.ok && json.success) {
        setBinarySummary(json.summary);
      }
    } catch {
      // ignore offline fetch failure
    }
  }, []);

  useEffect(() => {
    void quantumDecryptionEngine.fetchSparsebundleBands();
    void fetchBinaryAudit();
    return quantumDecryptionEngine.subscribe(() => {
      setSnapshot(quantumDecryptionEngine.getSnapshot());
      setBands(quantumDecryptionEngine.getBands());
      setSaveState(quantumDecryptionEngine.getSaveState());
    });
  }, [fetchBinaryAudit]);

  const runBinaryBandBuildOrAudit = async (auditOnly: boolean) => {
    setBinaryBusy(true);
    setBinaryError(null);
    try {
      const snap = quantumDecryptionEngine.getSnapshot();
      const packet = `QKEY|${snap.fmMHz.toFixed(1)}MHz|${snap.soundBankHz.toFixed(0)}Hz|${snap.decryptionKey}|${snap.miningHash.slice(0, 24)}`;
      const res = await fetch('/api/recovery/pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auditOnly,
          packets: [packet, `DIV_ANCHOR|${snap.scaleIncrement.toFixed(6)}`],
          contextTokens: [snap.decryptionKey.slice(0, 12), snap.miningHash.slice(0, 12)],
          digits: 128,
          maxBands: 1,
          edgeSamples: 8,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      if (json.summary) {
        setBinarySummary(json.summary);
      } else {
        await fetchBinaryAudit();
      }
    } catch (err) {
      setBinaryError(err instanceof Error ? err.message : String(err));
    } finally {
      setBinaryBusy(false);
    }
  };

  const lastSavedFormatted = saveState.lastSavedAt
    ? new Date(saveState.lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Never saved';

  const isLiveKeyPersisted =
    Boolean(saveState.lastSavedKey) && saveState.lastSavedKey === snapshot.decryptionKey;

  if (isMinimized) {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('quantum-sparsebundle')}
        onDoubleClick={() => doubleClickExpand('quantum-sparsebundle')}
        style={{ left: x, top: y, width, height }}
        title={`Quantum Decryption & Sparsebundle (${bands.length} bands · Last saved: ${lastSavedFormatted})`}
        aria-label="Open Quantum Decryption and Sparsebundle Storage"
        className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border border-red-500/45 text-red-300 hover:text-white hover:border-red-400 transition-all duration-300 backdrop-blur-md shadow-[0_0_16px_rgba(220,38,38,0.25)] cursor-pointer ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <KeyRound className="w-4 h-4" />
      </button>
    );
  }

  const { x, y, width, height } = panelLayout.rect;

  const handleSaveBand = async (e: React.FormEvent) => {
    e.preventDefault();
    await quantumDecryptionEngine.saveSequentialBand(note);
    setNote('');
  };

  const stage4 = binarySummary?.latestAudit?.stages?.find((s) => Number(s.stage) === 4);
  const shaRoot =
    binarySummary?.merkleManifest?.sha256_merkle_root ||
    stage4?.merkle_sha256_root ||
    '';
  const b2bRoot =
    binarySummary?.merkleManifest?.blake2b_merkle_root ||
    stage4?.merkle_blake2b_root ||
    '';

  return (
    <div
      style={{ left: x, top: y, width, maxHeight: height }}
      onDoubleClick={() => doubleClickExpand('quantum-sparsebundle')}
      className="fixed z-30 flex flex-col p-4 rounded-2xl bg-[#05070d]/92 border border-white/15 backdrop-blur-xl shadow-2xl text-xs text-slate-200 overflow-hidden transition-all duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-white/10 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <HardDrive className="w-4 h-4 text-red-400 shrink-0" />
          <span className="font-semibold text-white truncate">
            Quantum Key Sync &amp; Sparsebundle
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {CORNERS.map((c) => (
            <button
              key={c.zone}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPanelCorner('quantum-sparsebundle', c.zone);
              }}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                panelLayout.corner === c.zone
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                  : 'border-white/10 text-white/50 hover:text-white'
              }`}
              title={`Snap to ${c.zone}`}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPanelMode('quantum-sparsebundle', 'minimized');
            }}
            aria-label="Minimize Quantum Sparsebundle Panel"
            title="Minimize"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
        {/* Live Reversal Proportionate Decryption Key Readout */}
        <div className="space-y-1.5 pb-2.5 border-b border-white/10">
          <div className="text-[11px] text-slate-400">
            Reversal Proportionate Decryption Key
          </div>
          <div className="font-mono text-sm font-semibold text-red-400 tracking-wider break-all tabular-nums">
            {snapshot.decryptionKey}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400 tabular-nums">
            <span className="text-cyan-300">{snapshot.fmMHz.toFixed(1)} MHz</span>
            <span aria-hidden="true">·</span>
            <span>{snapshot.fineTuneKhz >= 0 ? `+${snapshot.fineTuneKhz}` : snapshot.fineTuneKhz} kHz</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">{snapshot.soundBankHz.toFixed(0)} Hz Bus</span>
            <span aria-hidden="true">·</span>
            <span>N-Pole [{snapshot.northPoleAnchor.map((v) => v.toFixed(1)).join(', ')}]</span>
          </div>
        </div>

        {/* Live SHA-256 Digest & 35-Bead Blood-Red 45° Decimal Divisors */}
        <div className="space-y-1.5 pb-2.5 border-b border-white/10 font-mono text-[11px] tabular-nums">
          <div className="flex items-center justify-between text-slate-400">
            <span>SHA-256 Digest</span>
            <span>G-Curve {snapshot.gForceCurvaturePeak.toFixed(4)}</span>
          </div>
          <div className="text-cyan-200/90 break-all text-[10px]">
            {snapshot.miningHash}
          </div>
          <div className="text-slate-400 pt-1">
            35-Bead 45° Decimal Divisors ({snapshot.scaleIncrement.toFixed(6)} step)
          </div>
          <div className="text-red-300/90 leading-relaxed">
            {snapshot.decimalDivisors.map((d) => d.toFixed(5)).join(' · ')}
          </div>
        </div>

        {/* Binary 8 MB UBIX/NETB Sparsebundle & Dual-Root Merkle Verification */}
        <div className="space-y-2 pb-2.5 border-b border-white/10 font-mono text-[11px] tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300 font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>8 MB UBIX / NETB &amp; Dual Merkle</span>
            </span>
            <span className={binarySummary?.hasBundle ? 'text-emerald-300' : 'text-amber-300'}>
              {binarySummary?.hasBundle
                ? `${binarySummary.bandFiles.length} x 8MB Band`
                : 'Not Built'}
            </span>
          </div>

          {binarySummary?.hasBundle && (
            <div className="space-y-0.5 text-[10px] text-slate-400">
              <div>
                UBIX Entries: {stage4?.verified_ubix_entries ?? 0} · NETB Frames: {stage4?.verified_netb_frames ?? 0} · Status: {binarySummary.latestAudit?.pipeline_status || 'SYNCED'}
              </div>
              {shaRoot && <div className="truncate text-slate-300">SHA-256 Root: {shaRoot}</div>}
              {b2bRoot && <div className="truncate text-cyan-300/90">BLAKE2b-512 Root: {b2bRoot}</div>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={binaryBusy}
              onClick={() => void runBinaryBandBuildOrAudit(false)}
              className="px-2.5 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {binaryBusy ? 'Running Pipeline...' : 'Anchor 8MB Key Band'}
            </button>
            <button
              type="button"
              disabled={binaryBusy || !binarySummary?.hasBundle}
              onClick={() => void runBinaryBandBuildOrAudit(true)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              Audit Bands &amp; Merkle
            </button>
          </div>

          {binaryError && (
            <div className="text-[10px] text-rose-300 break-words">{binaryError}</div>
          )}
        </div>

        {/* Visual Storage Status Indicator: Last Saved Timestamp & Write-to-Storage Progress */}
        <div
          className="space-y-2 pb-2.5 border-b border-white/10"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              {saveState.isSaving ? (
                <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin shrink-0" />
              ) : saveState.writePhase === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              ) : isLiveKeyPersisted ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}
              <span
                className={`font-medium truncate ${
                  saveState.isSaving
                    ? 'text-cyan-200'
                    : saveState.writePhase === 'error'
                      ? 'text-red-300'
                      : isLiveKeyPersisted
                        ? 'text-emerald-300'
                        : 'text-amber-200'
                }`}
              >
                {saveState.isSaving
                  ? PHASE_LABELS[saveState.writePhase]
                  : saveState.writePhase === 'error'
                    ? PHASE_LABELS.error
                    : isLiveKeyPersisted
                      ? 'Live key state synced'
                      : saveState.lastSavedAt
                        ? 'Live key delta pending save'
                        : PHASE_LABELS.idle}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
              {saveState.writeProgress}%
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              style={{ width: `${Math.max(0, Math.min(100, saveState.writeProgress))}%` }}
              className={`h-full transition-all duration-150 ${
                saveState.writePhase === 'error'
                  ? 'bg-red-500'
                  : saveState.isSaving
                    ? 'bg-cyan-400'
                    : isLiveKeyPersisted
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
              }`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
            <span>Last saved: {lastSavedFormatted}</span>
            <span>{bands.length} JSON bands stored</span>
          </div>
        </div>

        {/* Sequential Sparsebundle Save Form & Export */}
        <form onSubmit={handleSaveBand} className="space-y-2 pb-2.5 border-b border-white/10">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Sparsebundle Chain ({bands.length} sequential bands)</span>
            <span className="font-mono text-slate-500">0.0.0.0 Void Locked</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Band snapshot label (optional)"
              className="flex-1 min-w-[140px] bg-black/70 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={saveState.isSaving}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/85 hover:bg-red-500 disabled:opacity-50 text-white font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saveState.isSaving ? 'Saving...' : 'Save Band'}
            </button>
            <button
              type="button"
              onClick={() => quantumDecryptionEngine.saveFullStateJson()}
              title="Serialize 280-bead topology, FM bus frequencies, and decryption keys to JSON"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              Save State
            </button>
            <button
              type="button"
              onClick={() => {
                void quantumDecryptionEngine.downloadSparsebundleArchive();
              }}
              title="Download portable Sparsebundle archive"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>
          {saveState.status && (
            <div className="text-[11px] font-mono text-emerald-300">{saveState.status}</div>
          )}
        </form>

        {/* Sequential Bands Ledger */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-slate-400">Stored Sequential Bands</div>
          {bands.length === 0 ? (
            <div className="text-[11px] text-slate-500 py-2">
              No Sparsebundle bands saved yet. Click Save Band to append Band #0.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {[...bands].reverse().map((b) => (
                <div
                  key={b.bandHex}
                  className="py-1.5 border-b border-white/5 last:border-b-0 font-mono text-[10px] tabular-nums space-y-0.5"
                >
                  <div className="flex items-center justify-between text-slate-200">
                    <span>
                      Band #{b.bandHex} · {b.fmMHz.toFixed(1)} MHz · {b.soundBankHz.toFixed(0)} Hz
                    </span>
                    <span className="text-slate-400">
                      {new Date(b.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-red-300/90 truncate">Key: {b.decryptionKey}</div>
                  <div className="text-slate-500 truncate">
                    SHA: {b.bandSha256.slice(0, 16)} &larr; Prev {b.prevBandSha256.slice(0, 12)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
