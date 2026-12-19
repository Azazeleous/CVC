/**
 * Quasi-Cyclic Low-Density Parity-Check (QC-LDPC) Error Correction Codec over GF(2)
 *
 * Construction:
 * - Lifting factor Z = 16 (16x16 circulant permutation blocks)
 * - Parity-check matrix H = [H_D | I_M] where:
 *     - H_D is a 3 x 4 block matrix of shifted Z x Z identity circulants (M = 48 checks, K = 64 data bits)
 *     - Shift exponent matrix E is strictly 4-cycle free (girth >= 6):
 *         Row 0: [0, 0, 0, 0]
 *         Row 1: [0, 1, 3, 7]
 *         Row 2: [0, 2, 7, 13]
 *     - Systematic codeword length N = K + M = 112 bits (14 bytes per 8-byte data block), rate R = 64/112 = 0.5714
 * - Encoding: systematic parity vector p = H_D * d (mod 2), codeword c = [d | p]
 * - Decoding: Gallager iterative hard-decision bit-flipping with parity-bit fallback,
 *   guaranteed to correct single-bit errors anywhere and high-probability multi-bit errors per block.
 */

export const QC_LDPC_Z = 16;
export const QC_LDPC_KB = 4; // 4 * 16 = 64 information bits (8 bytes)
export const QC_LDPC_MB = 3; // 3 * 16 = 48 parity bits (6 bytes)
export const QC_LDPC_K = QC_LDPC_KB * QC_LDPC_Z; // 64
export const QC_LDPC_M = QC_LDPC_MB * QC_LDPC_Z; // 48
export const QC_LDPC_N = QC_LDPC_K + QC_LDPC_M; // 112
export const QC_LDPC_DATA_BYTES = QC_LDPC_K / 8; // 8 bytes
export const QC_LDPC_CODEWORD_BYTES = QC_LDPC_N / 8; // 14 bytes

// Girth >= 6 circulant shift matrix (pairwise row differences mod 16 are all distinct across columns)
export const QC_LDPC_SHIFT_MATRIX: readonly (readonly number[])[] = [
  [0, 0, 0, 0],
  [0, 1, 3, 7],
  [0, 2, 7, 13],
];

// Precompute sparse check-to-data adjacency and data-to-check adjacency for O(N) encoding/decoding
const CHECK_DATA_NEIGHBORS: number[][] = Array.from({ length: QC_LDPC_M }, (_, checkIdx) => {
  const rowBlock = Math.floor(checkIdx / QC_LDPC_Z);
  const r = checkIdx % QC_LDPC_Z;
  const neighbors: number[] = [];
  for (let colBlock = 0; colBlock < QC_LDPC_KB; colBlock++) {
    const shift = QC_LDPC_SHIFT_MATRIX[rowBlock][colBlock];
    const c = (r + shift) % QC_LDPC_Z;
    neighbors.push(colBlock * QC_LDPC_Z + c);
  }
  return neighbors;
});

const DATA_CHECK_NEIGHBORS: number[][] = Array.from({ length: QC_LDPC_K }, () => []);
for (let checkIdx = 0; checkIdx < QC_LDPC_M; checkIdx++) {
  for (const dataBit of CHECK_DATA_NEIGHBORS[checkIdx]) {
    DATA_CHECK_NEIGHBORS[dataBit].push(checkIdx);
  }
}

export interface QcLdpcBlockDecodeResult {
  dataBits: Uint8Array;
  initialSyndromeWeight: number;
  finalSyndromeWeight: number;
  syndromeBytes: number[];
  correctedBits: number;
  iterations: number;
  converged: boolean;
}

export interface QcLdpcEncodeBytesResult {
  encoded: Uint8Array;
  blockCount: number;
  codeRate: number;
  parityBitsPerBlock: number;
  firstBlockParityBytes: number[];
}

export interface QcLdpcDecodeBytesResult {
  raw: Uint8Array;
  blockCount: number;
  initialSyndromeWeight: number;
  finalSyndromeWeight: number;
  correctedBits: number;
  totalIterations: number;
  uncorrectableBlocks: number;
  qclSyndrome: number[];
}

function bytesToBits(bytes: Uint8Array, bitCount: number): Uint8Array {
  const bits = new Uint8Array(bitCount);
  for (let i = 0; i < bitCount; i++) {
    const byteIdx = i >> 3;
    const bitPos = 7 - (i & 7);
    bits[i] = byteIdx < bytes.length ? (bytes[byteIdx] >> bitPos) & 1 : 0;
  }
  return bits;
}

function bitsToBytes(bits: Uint8Array, byteCount: number): Uint8Array {
  const out = new Uint8Array(byteCount);
  for (let i = 0; i < bits.length && (i >> 3) < byteCount; i++) {
    if (bits[i] & 1) {
      out[i >> 3] |= 1 << (7 - (i & 7));
    }
  }
  return out;
}

/**
 * Computes syndrome s = H * c^T (mod 2) for a 112-bit codeword.
 */
export function qcLdpcComputeSyndrome(codewordBits: Uint8Array): { syndrome: Uint8Array; weight: number } {
  const syndrome = new Uint8Array(QC_LDPC_M);
  let weight = 0;
  for (let checkIdx = 0; checkIdx < QC_LDPC_M; checkIdx++) {
    const neighbors = CHECK_DATA_NEIGHBORS[checkIdx];
    let parity = codewordBits[QC_LDPC_K + checkIdx] & 1;
    for (let j = 0; j < neighbors.length; j++) {
      parity ^= codewordBits[neighbors[j]] & 1;
    }
    syndrome[checkIdx] = parity;
    weight += parity;
  }
  return { syndrome, weight };
}

/**
 * Encodes a 64-bit information vector into a systematic 112-bit QC-LDPC codeword.
 */
export function qcLdpcEncodeBlock(dataBits: Uint8Array): Uint8Array {
  const codeword = new Uint8Array(QC_LDPC_N);
  for (let i = 0; i < QC_LDPC_K; i++) {
    codeword[i] = dataBits[i] & 1;
  }
  for (let checkIdx = 0; checkIdx < QC_LDPC_M; checkIdx++) {
    const neighbors = CHECK_DATA_NEIGHBORS[checkIdx];
    let p = 0;
    for (let j = 0; j < neighbors.length; j++) {
      p ^= codeword[neighbors[j]];
    }
    codeword[QC_LDPC_K + checkIdx] = p;
  }
  return codeword;
}

/**
 * Iterative Gallager Bit-Flipping QC-LDPC decoder with parity-bit fallback.
 */
export function qcLdpcDecodeBlock(receivedBits: Uint8Array, maxIterations = 12): QcLdpcBlockDecodeResult {
  const cw = new Uint8Array(QC_LDPC_N);
  cw.set(receivedBits.subarray(0, QC_LDPC_N));

  let { syndrome, weight } = qcLdpcComputeSyndrome(cw);
  const initialSyndromeWeight = weight;
  const initialSyndromeBytes = Array.from(bitsToBytes(syndrome, 6));

  let iterations = 0;
  let correctedBits = 0;

  while (weight > 0 && iterations < maxIterations) {
    iterations += 1;

    // Count unsatisfied parity checks per data bit (degree = 3 for all data bits)
    let maxViolations = 0;
    const violations = new Uint8Array(QC_LDPC_K);
    for (let bitIdx = 0; bitIdx < QC_LDPC_K; bitIdx++) {
      const checks = DATA_CHECK_NEIGHBORS[bitIdx];
      let v = 0;
      for (let j = 0; j < checks.length; j++) {
        v += syndrome[checks[j]];
      }
      violations[bitIdx] = v;
      if (v > maxViolations) maxViolations = v;
    }

    if (maxViolations >= 2) {
      // Flip the single highest-violation data bit per iteration to prevent oscillation
      let bestBit = -1;
      for (let bitIdx = 0; bitIdx < QC_LDPC_K; bitIdx++) {
        if (violations[bitIdx] === maxViolations) {
          bestBit = bitIdx;
          break;
        }
      }
      if (bestBit >= 0) {
        cw[bestBit] ^= 1;
        correctedBits += 1;
      }
    } else {
      // No data bit has >= 2 unsatisfied checks; remaining unsatisfied checks are flipped parity bits
      for (let checkIdx = 0; checkIdx < QC_LDPC_M; checkIdx++) {
        if (syndrome[checkIdx] === 1) {
          cw[QC_LDPC_K + checkIdx] ^= 1;
          correctedBits += 1;
        }
      }
    }

    const next = qcLdpcComputeSyndrome(cw);
    syndrome = next.syndrome;
    weight = next.weight;
  }

  return {
    dataBits: cw.slice(0, QC_LDPC_K),
    initialSyndromeWeight,
    finalSyndromeWeight: weight,
    syndromeBytes: initialSyndromeBytes,
    correctedBits,
    iterations,
    converged: weight === 0,
  };
}

/**
 * Encodes an arbitrary byte buffer into concatenated 14-byte QC-LDPC (112, 64) blocks.
 */
export function qcLdpcEncodeBytes(raw: Uint8Array): QcLdpcEncodeBytesResult {
  const blockCount = Math.max(1, Math.ceil(raw.length / QC_LDPC_DATA_BYTES));
  const encoded = new Uint8Array(blockCount * QC_LDPC_CODEWORD_BYTES);
  let firstBlockParityBytes: number[] = [0, 0, 0, 0, 0, 0];

  for (let b = 0; b < blockCount; b++) {
    const chunk = new Uint8Array(QC_LDPC_DATA_BYTES);
    const start = b * QC_LDPC_DATA_BYTES;
    const end = Math.min(raw.length, start + QC_LDPC_DATA_BYTES);
    if (start < raw.length) {
      chunk.set(raw.subarray(start, end), 0);
    }
    const dataBits = bytesToBits(chunk, QC_LDPC_K);
    const cwBits = qcLdpcEncodeBlock(dataBits);
    const cwBytes = bitsToBytes(cwBits, QC_LDPC_CODEWORD_BYTES);
    encoded.set(cwBytes, b * QC_LDPC_CODEWORD_BYTES);
    if (b === 0) {
      firstBlockParityBytes = Array.from(cwBytes.subarray(QC_LDPC_DATA_BYTES, QC_LDPC_CODEWORD_BYTES));
    }
  }

  return {
    encoded,
    blockCount,
    codeRate: Number((QC_LDPC_K / QC_LDPC_N).toFixed(4)),
    parityBitsPerBlock: QC_LDPC_M,
    firstBlockParityBytes,
  };
}

/**
 * Decodes concatenated QC-LDPC (112, 64) blocks back to the original byte buffer.
 */
export function qcLdpcDecodeBytes(encoded: Uint8Array, expectedByteLength: number): QcLdpcDecodeBytesResult {
  const blockCount = Math.floor(encoded.length / QC_LDPC_CODEWORD_BYTES);
  const fullDecoded = new Uint8Array(blockCount * QC_LDPC_DATA_BYTES);

  let initialSyndromeWeight = 0;
  let finalSyndromeWeight = 0;
  let correctedBits = 0;
  let totalIterations = 0;
  let uncorrectableBlocks = 0;
  let firstSyndrome: number[] = [0, 0, 0, 0, 0, 0];

  for (let b = 0; b < blockCount; b++) {
    const cwBytes = encoded.subarray(b * QC_LDPC_CODEWORD_BYTES, (b + 1) * QC_LDPC_CODEWORD_BYTES);
    const cwBits = bytesToBits(cwBytes, QC_LDPC_N);
    const res = qcLdpcDecodeBlock(cwBits);
    const dataBytes = bitsToBytes(res.dataBits, QC_LDPC_DATA_BYTES);
    fullDecoded.set(dataBytes, b * QC_LDPC_DATA_BYTES);

    initialSyndromeWeight += res.initialSyndromeWeight;
    finalSyndromeWeight += res.finalSyndromeWeight;
    correctedBits += res.correctedBits;
    totalIterations += res.iterations;
    if (!res.converged) uncorrectableBlocks += 1;
    if (b === 0) firstSyndrome = res.syndromeBytes;
  }

  return {
    raw: fullDecoded.slice(0, expectedByteLength),
    blockCount,
    initialSyndromeWeight,
    finalSyndromeWeight,
    correctedBits,
    totalIterations,
    uncorrectableBlocks,
    qclSyndrome: firstSyndrome,
  };
}

/**
 * Injects distributed channel bit flips across QC-LDPC codewords (1-2 bit flips per codeword)
 * to simulate realistic wireless/edge transit noise.
 */
export function injectQcLdpcBitErrors(encoded: Uint8Array, totalBitFlips: number): Uint8Array {
  const out = new Uint8Array(encoded);
  const blockCount = Math.floor(out.length / QC_LDPC_CODEWORD_BYTES);
  if (blockCount === 0) return out;

  const clampedFlips = Math.max(1, Math.min(blockCount * 2, totalBitFlips));
  for (let i = 0; i < clampedFlips; i++) {
    const blockIdx = i % blockCount;
    const pass = Math.floor(i / blockCount);
    // Spread bit position cleanly across distinct bytes inside the codeword
    const bitInBlock = ((i * 17 + pass * 41 + 5) % QC_LDPC_N);
    const byteIdx = blockIdx * QC_LDPC_CODEWORD_BYTES + (bitInBlock >> 3);
    const bitMask = 1 << (7 - (bitInBlock & 7));
    out[byteIdx] ^= bitMask;
  }
  return out;
}
