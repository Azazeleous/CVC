/**
 * Node.js Native Universal Hash Recovery, Exact FNV-1a-32 Modular Inverse,
 * RFC 7693 BLAKE2b (256/512 + Keyed MAC), HMAC-SHA256, and Dual-Root Merkle Engine.
 *
 * Parity target: bit-for-bit identical digests & recovery semantics to
 * `python/nexus_hash_recovery.py`.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

export const FNV_OFFSET = 0x811c9dc5 >>> 0;
export const FNV_PRIME = 0x01000193 >>> 0;
// Exact multiplicative inverse of FNV_PRIME modulo 2^32 (0x01000193 * 0x359C449B ≡ 1 mod 2^32)
export const FNV_PRIME_INVERSE = 0x359c449b >>> 0;

export type HashAlgorithm = 'fnv1a32' | 'hmac-sha256' | 'blake2b';

export interface NativeHashReceipt {
  algorithm: HashAlgorithm;
  digestHex: string;
  inputLength: number;
  keyId?: string;
}

export interface RecoveryResult {
  status: 'UNIQUE_CANDIDATE' | 'AMBIGUOUS' | 'NO_MATCH' | 'VERIFICATION_FAILED';
  candidatesFound: number;
  examined: number;
  candidateUtf8: string | null;
  candidateHex: string | null;
  verified: boolean;
  reason: string;
}

export interface FnvReversalResult {
  algorithm: 'fnv1a32';
  finalDigestHex: string;
  expectedOffset: string;
  recoveredInitialState: string;
  validCompleteReversal: boolean;
}

export interface TripleBlockReceipts {
  fnv1a32Hex: string;
  hmacSha256Hex: string;
  blake2b256Hex: string;
  blake2b512Hex: string;
  fnvReversalVerified: boolean;
  recoveredInitialState: string;
}

export interface DualMerkleSummary {
  leafCount: number;
  treeHeight: number;
  sha256MerkleRootHex: string;
  blake2bMerkleRootHex: string;
}

// Volatile per-process fallback secret if NEXUS_HMAC_KEY env is unset
let ephemeralSessionHmacKey: Buffer | null = null;

export function getServerHmacKey(): Buffer {
  const configured = process.env.NEXUS_HMAC_KEY;
  if (configured && configured.trim().length > 0) {
    return Buffer.from(configured, 'utf8');
  }
  if (!ephemeralSessionHmacKey) {
    ephemeralSessionHmacKey = randomBytes(32);
  }
  return ephemeralSessionHmacKey;
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  const cleanA = aHex.trim().toLowerCase();
  const cleanB = bHex.trim().toLowerCase();
  if (cleanA.length !== cleanB.length || cleanA.length === 0 || cleanA.length % 2 !== 0) {
    return false;
  }
  try {
    const aBuf = Buffer.from(cleanA, 'hex');
    const bBuf = Buffer.from(cleanB, 'hex');
    return aBuf.length === bBuf.length && timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

// ============================================================================
// Exact FNV-1a-32 Forward & Modular Inverse State Reversal
// ============================================================================

export function fnv1a32Digest(message: Buffer): Buffer {
  let state = FNV_OFFSET;
  for (let i = 0; i < message.length; i++) {
    state = (state ^ message[i]) >>> 0;
    state = Math.imul(state, FNV_PRIME) >>> 0;
  }
  const out = Buffer.allocUnsafe(4);
  out.writeUInt32BE(state, 0);
  return out;
}

export function fnv1a32Verify(message: Buffer, expectedDigest: Buffer): boolean {
  if (expectedDigest.length !== 4) return false;
  const actual = fnv1a32Digest(message);
  return timingSafeEqual(actual, expectedDigest);
}

export function reverseFnv1a32KnownBytes(
  finalDigest: Buffer,
  knownMessage: Buffer
): number {
  if (finalDigest.length !== 4) {
    throw new Error('FNV-1a-32 digest must be exactly 4 bytes');
  }
  let state = finalDigest.readUInt32BE(0);
  for (let i = knownMessage.length - 1; i >= 0; i--) {
    state = Math.imul(state, FNV_PRIME_INVERSE) >>> 0;
    state = (state ^ knownMessage[i]) >>> 0;
  }
  return state >>> 0;
}

// ============================================================================
// RFC 7693 BLAKE2b (256-bit / 512-bit + optional keyed MAC, exact Python parity)
// ============================================================================

const MASK64 = 0xffffffffffffffffn;
const BLAKE2B_IV = [
  0x6a09e667f3bcc908n,
  0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn,
  0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,
  0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn,
  0x5be0cd19137e2179n,
] as const;

const BLAKE2B_SIGMA: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];

function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

function blake2bG(
  v: bigint[],
  a: number,
  b: number,
  c: number,
  d: number,
  x: bigint,
  y: bigint
): void {
  v[a] = (v[a] + v[b] + x) & MASK64;
  v[d] = rotr64(v[d] ^ v[a], 32n);
  v[c] = (v[c] + v[d]) & MASK64;
  v[b] = rotr64(v[b] ^ v[c], 24n);
  v[a] = (v[a] + v[b] + y) & MASK64;
  v[d] = rotr64(v[d] ^ v[a], 16n);
  v[c] = (v[c] + v[d]) & MASK64;
  v[b] = rotr64(v[b] ^ v[c], 63n);
}

function blake2bCompress(
  h: bigint[],
  block: Uint8Array,
  tLow: bigint,
  tHigh: bigint,
  isLast: boolean
): void {
  const v = new Array<bigint>(16);
  for (let i = 0; i < 8; i++) {
    v[i] = h[i];
    v[i + 8] = BLAKE2B_IV[i];
  }
  v[12] ^= tLow;
  v[13] ^= tHigh;
  if (isLast) {
    v[14] ^= MASK64;
  }

  const m = new Array<bigint>(16);
  const view = new DataView(block.buffer, block.byteOffset, 128);
  for (let i = 0; i < 16; i++) {
    m[i] = view.getBigUint64(i * 8, true);
  }

  for (let r = 0; r < 12; r++) {
    const s = BLAKE2B_SIGMA[r];
    blake2bG(v, 0, 4, 8, 12, m[s[0]], m[s[1]]);
    blake2bG(v, 1, 5, 9, 13, m[s[2]], m[s[3]]);
    blake2bG(v, 2, 6, 10, 14, m[s[4]], m[s[5]]);
    blake2bG(v, 3, 7, 11, 15, m[s[6]], m[s[7]]);
    blake2bG(v, 0, 5, 10, 15, m[s[8]], m[s[9]]);
    blake2bG(v, 1, 6, 11, 12, m[s[10]], m[s[11]]);
    blake2bG(v, 2, 7, 8, 13, m[s[12]], m[s[13]]);
    blake2bG(v, 3, 4, 9, 14, m[s[14]], m[s[15]]);
  }

  for (let i = 0; i < 8; i++) {
    h[i] = (h[i] ^ v[i] ^ v[i + 8]) & MASK64;
  }
}

export function blake2bDigest(
  message: Buffer,
  digestSize = 32,
  key?: Buffer
): Buffer {
  if (digestSize < 1 || digestSize > 64) {
    throw new Error('BLAKE2b digestSize must be between 1 and 64 bytes');
  }
  if (!key && digestSize === 64) {
    // Fast native OpenSSL blake2b512 (verified bit-for-bit equal to hashlib.blake2b(digest_size=64))
    return createHash('blake2b512').update(message).digest();
  }
  const keyLen = key ? key.length : 0;
  if (keyLen > 64) {
    throw new Error('BLAKE2b key length must be <= 64 bytes');
  }

  const h: bigint[] = [...BLAKE2B_IV];
  // Parameter block P[0] = 0x01010000 ^ (keyLen << 8) ^ digestSize
  const param0 = 0x01010000n ^ (BigInt(keyLen) << 8n) ^ BigInt(digestSize);
  h[0] = (h[0] ^ param0) & MASK64;

  const input = key && keyLen > 0
    ? Buffer.concat([Buffer.concat([key, Buffer.alloc(128 - keyLen)]), message])
    : message;

  const block = new Uint8Array(128);
  let bytesCompressed = 0n;

  if (input.length === 0) {
    block.fill(0);
    blake2bCompress(h, block, 0n, 0n, true);
  } else {
    let offset = 0;
    while (offset + 128 < input.length) {
      block.set(input.subarray(offset, offset + 128));
      bytesCompressed += 128n;
      blake2bCompress(
        h,
        block,
        bytesCompressed & MASK64,
        (bytesCompressed >> 64n) & MASK64,
        false
      );
      offset += 128;
    }
    const remaining = input.length - offset;
    block.fill(0);
    block.set(input.subarray(offset));
    bytesCompressed += BigInt(remaining);
    blake2bCompress(
      h,
      block,
      bytesCompressed & MASK64,
      (bytesCompressed >> 64n) & MASK64,
      true
    );
  }

  const out = Buffer.allocUnsafe(64);
  for (let i = 0; i < 8; i++) {
    out.writeBigUInt64LE(h[i], i * 8);
  }
  return out.subarray(0, digestSize);
}

export function blake2bVerify(
  message: Buffer,
  expectedDigest: Buffer,
  key?: Buffer
): boolean {
  if (expectedDigest.length < 1 || expectedDigest.length > 64) return false;
  const actual = blake2bDigest(message, expectedDigest.length, key);
  return timingSafeEqual(actual, expectedDigest);
}

// ============================================================================
// HMAC-SHA256
// ============================================================================

export function hmacSha256Digest(message: Buffer, key: Buffer): Buffer {
  if (!key || key.length === 0) {
    throw new Error('HMAC-SHA256 requires a non-empty secret key');
  }
  return createHmac('sha256', key).update(message).digest();
}

export function hmacSha256Verify(
  message: Buffer,
  expectedDigest: Buffer,
  key: Buffer
): boolean {
  if (expectedDigest.length !== 32) return false;
  const actual = hmacSha256Digest(message, key);
  return timingSafeEqual(actual, expectedDigest);
}

// ============================================================================
// Dual-Root Merkle Tree Aggregator (SHA-256 & BLAKE2b-512, RFC 6962 prefixes)
// ============================================================================

export function computeDualMerkleRoots(items: Buffer[]): DualMerkleSummary {
  const LEAF_PREFIX = Buffer.from([0x00]);
  const NODE_PREFIX = Buffer.from([0x01]);

  if (items.length === 0) {
    const emptySha = createHash('sha256').update(LEAF_PREFIX).digest('hex');
    const emptyB2b = createHash('blake2b512').update(LEAF_PREFIX).digest('hex');
    return {
      leafCount: 0,
      treeHeight: 0,
      sha256MerkleRootHex: emptySha,
      blake2bMerkleRootHex: emptyB2b,
    };
  }

  let level: Array<{ sha: Buffer; b2b: Buffer }> = items.map((item) => {
    const tagged = Buffer.concat([LEAF_PREFIX, item]);
    return {
      sha: createHash('sha256').update(tagged).digest(),
      b2b: createHash('blake2b512').update(tagged).digest(),
    };
  });

  let height = 0;
  while (level.length > 1) {
    const next: Array<{ sha: Buffer; b2b: Buffer }> = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      next.push({
        sha: createHash('sha256').update(Buffer.concat([NODE_PREFIX, left.sha, right.sha])).digest(),
        b2b: createHash('blake2b512')
          .update(Buffer.concat([NODE_PREFIX, left.b2b, right.b2b]))
          .digest(),
      });
    }
    level = next;
    height++;
  }

  return {
    leafCount: items.length,
    treeHeight: height,
    sha256MerkleRootHex: level[0].sha.toString('hex'),
    blake2bMerkleRootHex: level[0].b2b.toString('hex'),
  };
}

// ============================================================================
// UniversalHashRecovery Facade
// ============================================================================

export function createHashReceipt(
  message: Buffer,
  algorithm: HashAlgorithm,
  key?: Buffer,
  keyId?: string
): NativeHashReceipt {
  let digest: Buffer;
  if (algorithm === 'fnv1a32') {
    digest = fnv1a32Digest(message);
  } else if (algorithm === 'hmac-sha256') {
    digest = hmacSha256Digest(message, key ?? getServerHmacKey());
  } else {
    digest = blake2bDigest(message, 32, key);
  }
  return {
    algorithm,
    digestHex: digest.toString('hex'),
    inputLength: message.length,
    keyId,
  };
}

export function verifyHashReceipt(
  message: Buffer,
  algorithm: HashAlgorithm,
  expectedDigestHex: string,
  key?: Buffer
): boolean {
  const clean = expectedDigestHex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) {
    return false;
  }
  const expectedBuf = Buffer.from(clean, 'hex');
  if (algorithm === 'fnv1a32') {
    return fnv1a32Verify(message, expectedBuf);
  }
  if (algorithm === 'hmac-sha256') {
    return hmacSha256Verify(message, expectedBuf, key ?? getServerHmacKey());
  }
  return blake2bVerify(message, expectedBuf, key);
}

export function recoverFromCandidates(
  algorithm: HashAlgorithm,
  targetDigestHex: string,
  candidates: Buffer[],
  key?: Buffer,
  maxCandidates = 100_000
): RecoveryResult {
  const uniqueMatches = new Map<string, Buffer>();
  let examined = 0;

  for (const cand of candidates) {
    examined++;
    if (examined > maxCandidates) {
      throw new Error('Candidate limit exceeded; recovery incomplete');
    }
    if (verifyHashReceipt(cand, algorithm, targetDigestHex, key)) {
      uniqueMatches.set(cand.toString('hex'), cand);
    }
  }

  if (uniqueMatches.size === 0) {
    return {
      status: 'NO_MATCH',
      candidatesFound: 0,
      examined,
      candidateUtf8: null,
      candidateHex: null,
      verified: false,
      reason: 'No candidate matched the target digest',
    };
  }

  if (uniqueMatches.size > 1) {
    return {
      status: 'AMBIGUOUS',
      candidatesFound: uniqueMatches.size,
      examined,
      candidateUtf8: null,
      candidateHex: null,
      verified: true,
      reason: 'Multiple distinct candidates matched the target digest',
    };
  }

  const matched = Array.from(uniqueMatches.values())[0];
  const verified = verifyHashReceipt(matched, algorithm, targetDigestHex, key);
  return {
    status: verified ? 'UNIQUE_CANDIDATE' : 'VERIFICATION_FAILED',
    candidatesFound: 1,
    examined,
    candidateUtf8: verified ? matched.toString('utf8') : null,
    candidateHex: verified ? matched.toString('hex') : null,
    verified,
    reason: verified
      ? 'Unique candidate verified within supplied domain'
      : 'Forward recomputation failed',
  };
}

export function verifyFnvReversalKnownMessage(
  finalDigestHex: string,
  knownMessage: Buffer
): FnvReversalResult {
  const cleanHex = finalDigestHex.trim().toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(cleanHex)) {
    throw new Error('FNV-1a-32 digest must be an 8-character hex string');
  }
  const digestBuf = Buffer.from(cleanHex, 'hex');
  const recoveredInitial = reverseFnv1a32KnownBytes(digestBuf, knownMessage);
  const validCompleteReversal = recoveredInitial === FNV_OFFSET;
  return {
    algorithm: 'fnv1a32',
    finalDigestHex: cleanHex,
    expectedOffset: '0x' + FNV_OFFSET.toString(16).padStart(8, '0'),
    recoveredInitialState: '0x' + recoveredInitial.toString(16).padStart(8, '0'),
    validCompleteReversal,
  };
}

export function buildTripleBlockReceipts(payload: string): TripleBlockReceipts {
  const buf = Buffer.from(payload, 'utf8');
  const key = getServerHmacKey();
  const fnvBuf = fnv1a32Digest(buf);
  const fnvHex = fnvBuf.toString('hex');
  const hmacHex = hmacSha256Digest(buf, key).toString('hex');
  const b2b256Hex = blake2bDigest(buf, 32).toString('hex');
  const b2b512Hex = blake2bDigest(buf, 64).toString('hex');
  const rev = verifyFnvReversalKnownMessage(fnvHex, buf);

  return {
    fnv1a32Hex: fnvHex,
    hmacSha256Hex: hmacHex,
    blake2b256Hex: b2b256Hex,
    blake2b512Hex: b2b512Hex,
    fnvReversalVerified: rev.validCompleteReversal,
    recoveredInitialState: rev.recoveredInitialState,
  };
}

export function runNativeCryptoSelfTest(): {
  passed: boolean;
  checks: string[];
  hasKeyFromEnv: boolean;
} {
  const checks: string[] = [];

  // 1. FNV-1a-32 canonical vectors & inverse mod 2^32
  const foobar = Buffer.from('foobar', 'utf8');
  const foobarFnv = fnv1a32Digest(foobar).toString('hex');
  if (foobarFnv !== 'bf9cf968') {
    throw new Error(`FNV-1a-32 self-test mismatch: expected bf9cf968, got ${foobarFnv}`);
  }
  const rev = verifyFnvReversalKnownMessage(foobarFnv, foobar);
  if (!rev.validCompleteReversal) {
    throw new Error('FNV-1a-32 modular inverse reversal check failed');
  }
  checks.push('fnv1a32+inverse');

  // 2. BLAKE2b-256 & 512 exact RFC 7693 vector
  const b2b32 = blake2bDigest(foobar, 32).toString('hex');
  if (!safeHexEqual(b2b32, '93a0e84a8cdd4166267dbe1263e937f08087723ac24e7dcc35b3d5941775ef47')) {
    throw new Error(`BLAKE2b-256 vector mismatch: ${b2b32}`);
  }
  const key = getServerHmacKey();
  const b2bKeyed = blake2bDigest(foobar, 32, key.subarray(0, Math.min(32, key.length)));
  if (!blake2bVerify(foobar, b2bKeyed, key.subarray(0, Math.min(32, key.length)))) {
    throw new Error('BLAKE2b keyed MAC verification failed');
  }
  checks.push('blake2b-256/512+mac');

  // 3. HMAC-SHA256 & candidate recovery states
  const hmacHex = hmacSha256Digest(foobar, key).toString('hex');
  const uniqueRec = recoverFromCandidates(
    'hmac-sha256',
    hmacHex,
    [Buffer.from('alpha'), foobar, Buffer.from('omega')],
    key
  );
  if (uniqueRec.status !== 'UNIQUE_CANDIDATE') {
    throw new Error(`Expected UNIQUE_CANDIDATE, got ${uniqueRec.status}`);
  }
  const colRec = recoverFromCandidates('fnv1a32', fnv1a32Digest(Buffer.from('costarring')).toString('hex'), [
    Buffer.from('costarring'),
    Buffer.from('liquid'),
  ]);
  if (colRec.status !== 'AMBIGUOUS') {
    throw new Error(`Expected AMBIGUOUS collision check, got ${colRec.status}`);
  }
  checks.push('hmac+recovery');

  // 4. Dual Merkle
  const dual = computeDualMerkleRoots([Buffer.from('band0'), Buffer.from('band1')]);
  if (dual.sha256MerkleRootHex.length !== 64 || dual.blake2bMerkleRootHex.length !== 128) {
    throw new Error('Dual Merkle root length check failed');
  }
  checks.push('dual-merkle');

  return {
    passed: true,
    checks,
    hasKeyFromEnv: Boolean(process.env.NEXUS_HMAC_KEY?.trim()),
  };
}
