import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Hash,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import type { PoWBlock, PoWHashScheme } from '../modules/ProofOfWorkMiningEngine';
import { sphericalLatticeStreamBus } from '../modules/SphericalLatticeStreamBus';

interface BinaryAuditStage {
  stage?: number | string;
  name?: string;
  status?: string;
  compute_backend?: string;
  allocated_8mb_bands?: number;
  verified_ubix_entries?: number;
  verified_netb_frames?: number;
  merkle_dual_root_verified?: boolean;
  recovered_netb_status?: string;
  netb_and_merkle?: {
    merkle_sha256_root?: string;
    merkle_blake2b_root?: string;
    anchor?: string;
  };
}

interface BinaryAuditReport {
  pipeline_status: string;
  compute_backend: string;
  elapsed_seconds: number;
  timestamp_utc: string;
  stages: BinaryAuditStage[];
}

export function ProofOfWorkMiningConsole() {
  const [chain, setChain] = useState<PoWBlock[]>([]);
  const [activeScheme, setActiveScheme] = useState<PoWHashScheme>('blake2b-merkle');
  const [difficulty, setDifficulty] = useState<number>(3);
  const [burstCount, setBurstCount] = useState<number>(1);
  const [autoVerifyStages, setAutoVerifyStages] = useState<boolean>(true);
  const [mining, setMining] = useState(false);
  const [lastBlock, setLastBlock] = useState<PoWBlock | null>(null);
  const [binaryAudit, setBinaryAudit] = useState<BinaryAuditReport | null>(null);
  const [mineError, setMineError] = useState<string | null>(null);

  // Universal Hash Recovery & FNV-1a-32 Reversal Workbench state
  const [recAlgo, setRecAlgo] = useState<'fnv1a32' | 'hmac-sha256' | 'blake2b'>('blake2b');
  const [recMessage, setRecMessage] = useState<string>('NETB_AUDIT_FRAME_001|0.0.0.0:963');
  const [recTargetDigest, setRecTargetDigest] = useState<string>('');
  const [recCandidatesText, setRecCandidatesText] = useState<string>(
    'DECOY_PACKET_00\nNETB_AUDIT_FRAME_001|0.0.0.0:963\nDECOY_PACKET_99'
  );
  const [recBusy, setRecBusy] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [recOutput, setRecOutput] = useState<{
    kind: 'hash' | 'recover' | 'reverse';
    payload: Record<string, unknown>;
  } | null>(null);

  const fetchPowStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/pow/status');
      const json = await res.json();
      if (res.ok && json.success) {
        const list = (json.chain || []) as PoWBlock[];
        setChain(list);
        if (list.length > 0) {
          setLastBlock(list[list.length - 1]);
        }
        if (json.status?.activeScheme) setActiveScheme(json.status.activeScheme);
        if (json.status?.difficulty) setDifficulty(json.status.difficulty);
        if (json.binaryAuditSummary?.latestAudit) {
          setBinaryAudit(json.binaryAuditSummary.latestAudit);
        }
      }
    } catch {
      // keep existing UI state
    }
  }, []);

  useEffect(() => {
    void fetchPowStatus();
  }, [fetchPowStatus]);

  const handleMineBlock = async () => {
    setMining(true);
    setMineError(null);
    try {
      const res = await fetch('/api/pow/mine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheme: activeScheme,
          difficulty,
          burstCount,
          anchorBinary: autoVerifyStages,
          autoVerify: autoVerifyStages,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      if (json.block) {
        setLastBlock(json.block);
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'block',
          json.block?.hash || '',
          `PoW Block #${json.block?.blockIndex ?? ''} (${activeScheme})`
        );
      }
      if (json.binaryAudit) {
        setBinaryAudit(json.binaryAudit);
      }
      await fetchPowStatus();
    } catch (err) {
      setMineError(err instanceof Error ? err.message : String(err));
    } finally {
      setMining(false);
    }
  };

  const runHashDigest = async () => {
    setRecBusy(true);
    setRecError(null);
    try {
      const res = await fetch('/api/recovery/hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: recMessage, algorithm: recAlgo }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      if (json.receipt?.digestHex) {
        setRecTargetDigest(json.receipt.digestHex);
      }
      setRecOutput({ kind: 'hash', payload: json });
    } catch (err) {
      setRecError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecBusy(false);
    }
  };

  const runCandidateRecovery = async () => {
    if (!recTargetDigest.trim()) {
      setRecError('Compute or enter a Target Digest Hex before running candidate recovery.');
      return;
    }
    setRecBusy(true);
    setRecError(null);
    try {
      const candidates = recCandidatesText
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const res = await fetch('/api/recovery/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          algorithm: recAlgo,
          targetDigestHex: recTargetDigest.trim(),
          candidates,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setRecOutput({ kind: 'recover', payload: json.recovery });
    } catch (err) {
      setRecError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecBusy(false);
    }
  };

  const runFnvInverseCheck = async () => {
    setRecBusy(true);
    setRecError(null);
    try {
      let digestToTest = recTargetDigest.trim();
      if (!/^[0-9a-fA-F]{8}$/.test(digestToTest)) {
        const hashRes = await fetch('/api/recovery/hash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: recMessage, algorithm: 'fnv1a32' }),
        });
        const hashJson = await hashRes.json();
        if (!hashRes.ok || !hashJson.success) {
          throw new Error(hashJson.error || 'Failed computing FNV-1a-32 digest');
        }
        digestToTest = hashJson.receipt.digestHex;
        setRecTargetDigest(digestToTest);
      }

      const res = await fetch('/api/recovery/fnv-reverse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          finalDigestHex: digestToTest,
          knownMessage: recMessage,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setRecOutput({ kind: 'reverse', payload: json.reversal });
    } catch (err) {
      setRecError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecBusy(false);
    }
  };

  const loadLatestBlockIntoRecovery = () => {
    if (!lastBlock) return;
    const summary = `POW_BLK#${lastBlock.blockIndex}|${lastBlock.scheme}|${lastBlock.hash}`;
    setRecMessage(summary);
    setRecCandidatesText(
      `DECOY_ALPHA_00\n${summary}\nDECOY_OMEGA_99`
    );
    if (recAlgo === 'fnv1a32' && lastBlock.tripleReceipts?.fnv1a32Hex) {
      setRecTargetDigest(lastBlock.tripleReceipts.fnv1a32Hex);
    } else if (lastBlock.tripleReceipts?.blake2b256Hex) {
      setRecAlgo('blake2b');
      setRecTargetDigest('');
    }
  };

  const stage23 = binaryAudit?.stages?.find((s) => String(s.stage) === '2+3');
  const stage4 = binaryAudit?.stages?.find((s) => Number(s.stage) === 4);

  return (
    <div className="space-y-4 font-mono text-xs text-slate-100">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <Hash className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">
              Proof-of-Work &amp; Dual-Root Merkle Mining Engine
            </div>
            <div className="text-[11px] text-slate-400">
              Schemes: BLAKE2b-Merkle · Totient-Prime · SHA-256 · Algebraic-Tensor · UBIX/NETB Band Anchoring
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={burstCount}
            onChange={(e) => setBurstCount(Number(e.target.value))}
            aria-label="Mining burst count"
            className="px-3 py-2 rounded-xl bg-black/70 border border-white/15 text-xs text-slate-200 cursor-pointer"
          >
            <option value={1}>1 Block</option>
            <option value={3}>3-Block Burst</option>
            <option value={5}>5-Block Burst</option>
          </select>

          <button
            type="button"
            disabled={mining}
            onClick={() => void handleMineBlock()}
            className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-semibold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{mining ? 'Mining & Auditing...' : burstCount > 1 ? `Mine ${burstCount}-Block Burst` : 'Mine PoW Block'}</span>
          </button>
        </div>
      </div>

      {/* Controls & Scheme Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-black/60 border border-white/10 items-center">
        <div className="lg:col-span-6 flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400 text-[11px] mr-1">Scheme:</span>
          {(['blake2b-merkle', 'totient-prime', 'sha256', 'algebraic-tensor'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setActiveScheme(sc)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                activeScheme === sc
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              {sc.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="lg:col-span-3 flex items-center gap-2.5">
          <span className="text-slate-400 text-[11px] whitespace-nowrap tabular-nums">
            Difficulty: {difficulty}
          </span>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={difficulty}
            onChange={(e) => setDifficulty(parseInt(e.target.value, 10))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        <div className="lg:col-span-3 flex items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoVerifyStages}
              onChange={(e) => setAutoVerifyStages(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Stage 1–4 Anchor</span>
          </label>
          <button
            type="button"
            onClick={() => void fetchPowStatus()}
            title="Refresh mining & audit status"
            className="px-2.5 py-1.5 rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {mineError && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/50 text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{mineError}</span>
        </div>
      )}

      {/* Latest Mined Block + Triple HashReceipt + Dual Merkle Roots */}
      {lastBlock && (
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-cyan-400/35 space-y-2.5 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2 text-cyan-200 font-semibold">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>
                Block #{lastBlock.blockIndex} · {lastBlock.scheme} · Nonce {lastBlock.nonce}
              </span>
            </span>
            <span className="text-slate-300">
              {lastBlock.solveTimeMs} ms · {lastBlock.hashRateHps.toLocaleString()} H/s
            </span>
          </div>

          <div className="text-[11px] text-emerald-300 break-all">
            Block Digest: {lastBlock.hash}
          </div>

          {lastBlock.tripleReceipts && (
            <div className="pt-2 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div>
                FNV-1a-32: <span className="text-cyan-300">{lastBlock.tripleReceipts.fnv1a32Hex}</span>
                {' · '}
                <span className={lastBlock.tripleReceipts.fnvReversalVerified ? 'text-emerald-300' : 'text-rose-300'}>
                  Inverse {lastBlock.tripleReceipts.recoveredInitialState} ({lastBlock.tripleReceipts.fnvReversalVerified ? 'Verified' : 'Mismatch'})
                </span>
              </div>
              <div className="truncate">
                HMAC-SHA256: <span className="text-slate-200">{lastBlock.tripleReceipts.hmacSha256Hex}</span>
              </div>
              <div className="md:col-span-2 truncate">
                BLAKE2b-256: <span className="text-amber-300">{lastBlock.tripleReceipts.blake2b256Hex}</span>
              </div>
            </div>
          )}

          {lastBlock.dualMerkle && (
            <div className="pt-2 border-t border-white/10 space-y-1 text-[10px] text-slate-400">
              <div className="truncate">
                Chain Dual-Merkle ({lastBlock.dualMerkle.leafCount} leaves, height {lastBlock.dualMerkle.treeHeight}) · SHA-256 Root: {lastBlock.dualMerkle.sha256MerkleRootHex}
              </div>
              <div className="truncate text-cyan-300/90">
                BLAKE2b-512 Root: {lastBlock.dualMerkle.blake2bMerkleRootHex}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stage 1-4 Python Sparsebundle Pipeline Verdict */}
      {binaryAudit && (
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-emerald-400/30 space-y-2 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>8 MB UBIX / NETB Pipeline: {binaryAudit.pipeline_status}</span>
            </span>
            <span className="text-[11px] text-slate-400">
              Backend: {binaryAudit.compute_backend} · {binaryAudit.elapsed_seconds}s
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
            <span>8 MB Bands: {stage23?.allocated_8mb_bands ?? 1}</span>
            <span>UBIX Verified: {stage4?.verified_ubix_entries ?? 0}</span>
            <span>NETB Frames: {stage4?.verified_netb_frames ?? 0}</span>
            <span>Dual Merkle Proof: {stage4?.merkle_dual_root_verified ? 'Verified' : 'Pending'}</span>
          </div>
        </div>
      )}

      {/* Interactive Universal Hash Recovery & FNV-1a-32 Inverse Verification */}
      <div className="p-4 rounded-2xl bg-black/65 border border-white/15 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-white font-semibold">
            <SearchCheck className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Universal Hash Recovery &amp; FNV-1a-32 Inverse Workbench</span>
          </div>
          <button
            type="button"
            onClick={loadLatestBlockIntoRecovery}
            disabled={!lastBlock}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-cyan-200 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Load Latest Mined Block
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Backend Algorithm</label>
            <select
              value={recAlgo}
              onChange={(e) => setRecAlgo(e.target.value as 'fnv1a32' | 'hmac-sha256' | 'blake2b')}
              className="w-full rounded-lg bg-black/75 border border-white/15 px-2.5 py-1.5 text-white"
            >
              <option value="blake2b">BLAKE2b-256 (RFC 7693)</option>
              <option value="hmac-sha256">HMAC-SHA256 (Server Secret)</option>
              <option value="fnv1a32">FNV-1a-32 (+ Modular Inverse)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Input Message / Known Bytes</label>
            <input
              type="text"
              value={recMessage}
              onChange={(e) => setRecMessage(e.target.value)}
              className="w-full rounded-lg bg-black/75 border border-white/15 px-2.5 py-1.5 text-white"
              placeholder="Payload bytes to hash or reverse"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Target Digest Hex</label>
            <input
              type="text"
              value={recTargetDigest}
              onChange={(e) => setRecTargetDigest(e.target.value)}
              className="w-full rounded-lg bg-black/75 border border-white/15 px-2.5 py-1.5 text-amber-200 tabular-nums"
              placeholder="Auto-filled on Compute Digest or paste digest hex"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Candidate Recovery Domain (lines or commas)</label>
            <textarea
              rows={2}
              value={recCandidatesText}
              onChange={(e) => setRecCandidatesText(e.target.value)}
              className="w-full rounded-lg bg-black/75 border border-white/15 px-2.5 py-1.5 text-slate-200"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={recBusy}
            onClick={() => void runHashDigest()}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            Compute Digest
          </button>
          <button
            type="button"
            disabled={recBusy}
            onClick={() => void runCandidateRecovery()}
            className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            Recover Candidate
          </button>
          <button
            type="button"
            disabled={recBusy}
            onClick={() => void runFnvInverseCheck()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-emerald-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reverse FNV-1a-32 State</span>
          </button>
        </div>

        {recError && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/50 text-rose-200">
            {recError}
          </div>
        )}

        {recOutput && (
          <pre className="p-3 rounded-lg bg-slate-950 border border-white/10 text-[11px] text-emerald-200 overflow-x-auto tabular-nums">
            {JSON.stringify(recOutput.payload, null, 2)}
          </pre>
        )}
      </div>

      {/* Block Chain Ledger */}
      <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
        <div className="font-semibold text-white flex items-center gap-1.5 tabular-nums">
          <Layers className="w-4 h-4 text-cyan-400" />
          <span>Proof-of-Work Ledger ({chain.length} Blocks)</span>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto tabular-nums">
          {chain
            .slice()
            .reverse()
            .map((b) => (
              <div
                key={b.blockIndex}
                className="p-3 rounded-xl bg-slate-900/90 border border-white/10 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <span>Block #{b.blockIndex}</span>
                    <span className="text-[11px] text-cyan-300">{b.scheme}</span>
                    {b.tripleReceipts?.fnvReversalVerified && (
                      <span className="text-[11px] text-emerald-300">FNV-Inv OK</span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate max-w-md">
                    Hash: {b.hash}
                  </div>
                </div>
                <div className="text-right text-[10px] text-slate-400 shrink-0">
                  <div>Nonce {b.nonce} · FNV {b.tripleReceipts?.fnv1a32Hex || '—'}</div>
                  <div>{b.solveTimeMs} ms · {b.hashRateHps.toLocaleString()} H/s</div>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
