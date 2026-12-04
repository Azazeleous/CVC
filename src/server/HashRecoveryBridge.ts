/**
 * Server-side bridge between Express PoW/Sparsebundle workflows and the formatted
 * `python/nexus_hash_recovery.py` CLI engine.
 *
 * Isolates binary 8 MB UBIX/NETB bands inside `.nexus-sparsebundle/binary-merkle.sparsebundle`
 * so existing JSON sparsebundle shards under `.nexus-sparsebundle/bands/` are preserved.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { getServerHmacKey } from '../modules/UniversalHashRecoveryEngine';

const execFileAsync = promisify(execFile);

const SPARSEBUNDLE_ROOT = path.resolve(process.cwd(), '.nexus-sparsebundle');
const BINARY_BUNDLE_DIR = path.resolve(SPARSEBUNDLE_ROOT, 'binary-merkle.sparsebundle');
const AUDIT_SUMMARY_PATH = path.resolve(SPARSEBUNDLE_ROOT, 'binary-merkle-audit.json');
const PYTHON_SCRIPT_PATH = path.resolve(process.cwd(), 'python', 'nexus_hash_recovery.py');

export interface BinarySparsebundleAuditReport {
  pipeline_status: string;
  compute_backend: string;
  elapsed_seconds: number;
  timestamp_utc: string;
  stages: Array<Record<string, unknown>>;
  anchoredPackets?: string[];
  bundlePath?: string;
}

// Strict FIFO queue so rapid PoW mining bursts never race on the binary bands directory
let pipelineQueue: Promise<unknown> = Promise.resolve();

function enqueueBinaryTask<T>(fn: () => Promise<T>): Promise<T> {
  const next = pipelineQueue.then(fn, fn);
  pipelineQueue = next.catch(() => undefined);
  return next;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeTokenList(items: unknown, maxItems = 12, maxLen = 180): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, maxItems)
    .map((v) => String(v ?? '').replace(/[\r\n\0]/g, ' ').trim().slice(0, maxLen))
    .filter((v) => v.length > 0);
}

export async function runPythonRecoveryPipeline(options: {
  packets?: string[];
  contextTokens?: string[];
  digits?: number;
  maxBands?: number;
  edgeSamples?: number;
  workers?: number;
  auditOnly?: boolean;
}): Promise<BinarySparsebundleAuditReport> {
  return enqueueBinaryTask(async () => {
    await fs.mkdir(SPARSEBUNDLE_ROOT, { recursive: true });

    // Confine path strictly inside .nexus-sparsebundle
    if (!BINARY_BUNDLE_DIR.startsWith(SPARSEBUNDLE_ROOT + path.sep)) {
      throw new Error('Resolved binary sparsebundle directory escaped workspace boundary');
    }

    const args: string[] = [PYTHON_SCRIPT_PATH, '--bundle', BINARY_BUNDLE_DIR];

    if (options.auditOnly) {
      args.push('--audit-only');
    } else {
      const digits =
        options.digits === 0 ? 0 : clampInt(options.digits, 8, 6500, 128);
      const maxBands = clampInt(options.maxBands, 1, 6, 1);
      const edge = clampInt(options.edgeSamples, 2, 32, 8);
      args.push('--digits', String(digits), '--max-bands', String(maxBands), '--edge', String(edge));

      const cleanContext = sanitizeTokenList(options.contextTokens, 8, 64);
      if (cleanContext.length > 0) {
        args.push('--context', ...cleanContext);
      }

      const cleanPackets = sanitizeTokenList(options.packets, 12, 220);
      if (cleanPackets.length > 0) {
        args.push('--packets', ...cleanPackets);
      }
    }

    if (options.workers !== undefined) {
      args.push('--workers', String(clampInt(options.workers, 1, 8, 4)));
    }

    // Pass server HMAC key via environment variable (never CLI flags or logs)
    const hmacKeyUtf8 = getServerHmacKey().toString('utf8');
    const { stdout } = await execFileAsync('python3', args, {
      timeout: 45_000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        NEXUS_HMAC_KEY: hmacKeyUtf8,
      },
    });

    const parsed = JSON.parse(stdout.trim()) as BinarySparsebundleAuditReport;
    const enriched: BinarySparsebundleAuditReport = {
      ...parsed,
      anchoredPackets: sanitizeTokenList(options.packets, 12, 220),
      bundlePath: '.nexus-sparsebundle/binary-merkle.sparsebundle',
    };

    await fs.writeFile(AUDIT_SUMMARY_PATH, JSON.stringify(enriched, null, 2), 'utf8');
    return enriched;
  });
}

export async function getLatestBinaryAuditSummary(): Promise<{
  hasBundle: boolean;
  latestAudit: BinarySparsebundleAuditReport | null;
  merkleManifest: Record<string, unknown> | null;
  bandFiles: Array<{ name: string; sizeBytes: number }>;
}> {
  let latestAudit: BinarySparsebundleAuditReport | null = null;
  try {
    const raw = await fs.readFile(AUDIT_SUMMARY_PATH, 'utf8');
    latestAudit = JSON.parse(raw) as BinarySparsebundleAuditReport;
  } catch {
    // not created yet
  }

  let merkleManifest: Record<string, unknown> | null = null;
  try {
    const rawMerkle = await fs.readFile(
      path.join(BINARY_BUNDLE_DIR, 'merkle_commitment.json'),
      'utf8'
    );
    merkleManifest = JSON.parse(rawMerkle) as Record<string, unknown>;
  } catch {
    // not created yet
  }

  const bandFiles: Array<{ name: string; sizeBytes: number }> = [];
  try {
    const bandsPath = path.join(BINARY_BUNDLE_DIR, 'bands');
    const names = await fs.readdir(bandsPath);
    for (const name of names) {
      if (!/^[0-9a-fA-F]+$/.test(name)) continue;
      const st = await fs.stat(path.join(bandsPath, name));
      if (st.isFile()) {
        bandFiles.push({ name, sizeBytes: st.size });
      }
    }
    bandFiles.sort((a, b) => parseInt(a.name, 16) - parseInt(b.name, 16));
  } catch {
    // empty bands dir
  }

  return {
    hasBundle: bandFiles.length > 0,
    latestAudit,
    merkleManifest,
    bandFiles,
  };
}
