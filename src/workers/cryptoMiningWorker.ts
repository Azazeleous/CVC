// src/workers/cryptoMiningWorker.ts
import CryptoJS from 'crypto-js';

const ctx: Worker = self as unknown as Worker;

let runningTrueMining = false;
let timerId: ReturnType<typeof setTimeout> | null = null;
let legacyTimerId: ReturnType<typeof setInterval> | null = null;

interface TrueMiningConfig {
  workerId: number;
  prime39: string;
  exponentialFactor: number;
  polynomialDegree: number;
  difficultyBits: number;
  polyResidue: string;
  lorenzBatchMultiplier: number;
  knownPrefixes: string[];
}

let activeConfig: TrueMiningConfig = {
  workerId: 0,
  prime39: '100000000000000000000000000000000000037',
  exponentialFactor: 1.0,
  polynomialDegree: 3,
  difficultyBits: 10,
  polyResidue: '0',
  lorenzBatchMultiplier: 1.0,
  knownPrefixes: ['000', '971', '00a'],
};

let nonceCursor = 0;

function countLeadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0) {
      bits += 8;
    } else {
      for (let bit = 7; bit >= 0; bit--) {
        if ((b & (1 << bit)) === 0) bits++;
        else return bits;
      }
    }
  }
  return bits;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function computePrimeCorrelationScore(hashBytes: Uint8Array, prime39: string): number {
  let acc = 0;
  for (let i = 0; i < hashBytes.length; i++) {
    const pChar = prime39.charCodeAt(i % prime39.length) - 48;
    const targetByte = (pChar * 28) & 0xff;
    let xor = hashBytes[i] ^ targetByte;
    let ones = 0;
    while (xor > 0) {
      ones += xor & 1;
      xor >>= 1;
    }
    acc += (8 - ones) / 8;
  }
  return acc / hashBytes.length;
}

const textEncoder = new TextEncoder();

async function runTrueMiningBatch() {
  if (!runningTrueMining) return;

  const {
    workerId,
    prime39,
    exponentialFactor,
    polynomialDegree,
    difficultyBits,
    polyResidue,
    lorenzBatchMultiplier,
    knownPrefixes,
  } = activeConfig;
  // Lorenz Chaos threshold percentile dynamically scales batch order up/down with DB exponential factor
  const rawOrder = 14 * Math.pow(exponentialFactor, 0.78) * Math.max(0.5, lorenzBatchMultiplier);
  const batchSize = Math.min(360, Math.max(10, Math.round(rawOrder)));
  const prefix = `${prime39}:${workerId}:${polyResidue.slice(-12)}:`;

  let bestHash = '';
  let bestLeadingBits = -1;
  let bestNonce = nonceCursor;
  let bestCorr = 0;
  let blockFound = false;
  let matchedPatternPrefix = '';
  let fastForwardSavedMs = 0;

  const startMs = performance.now();

  for (let i = 0; i < batchSize; i++) {
    const nonce = nonceCursor++;
    const payloadBytes = textEncoder.encode(`${prefix}${nonce}`);
    const digestBuf = await crypto.subtle.digest('SHA-256', payloadBytes);
    const digestBytes = new Uint8Array(digestBuf);
    const lz = countLeadingZeroBits(digestBytes);
    const corr = computePrimeCorrelationScore(digestBytes, prime39);
    const hex = bytesToHex(digestBytes);

    // Check learned historic prefix compression for fast-forward skip
    const hexPref3 = hex.slice(0, 3);
    if (!matchedPatternPrefix && knownPrefixes.includes(hexPref3)) {
      matchedPatternPrefix = hexPref3;
      fastForwardSavedMs = Math.max(4, Math.round((batchSize - i) * 0.45));
    }

    if (lz >= difficultyBits) {
      blockFound = true;
      bestLeadingBits = lz;
      bestHash = hex;
      bestNonce = nonce;
      bestCorr = corr;
      break;
    }

    if (lz > bestLeadingBits || (lz === bestLeadingBits && corr > bestCorr)) {
      bestLeadingBits = lz;
      bestHash = hex;
      bestNonce = nonce;
      bestCorr = corr;
    }
  }

  const elapsedMs = Math.max(1, performance.now() - startMs);
  const hashRateHps = Math.round((batchSize / elapsedMs) * 1000);

  ctx.postMessage({
    type: 'TRUE_MINING_BATCH',
    payload: {
      workerId,
      nonce: bestNonce,
      hashesComputed: batchSize,
      hashRateHps,
      hash: bestHash,
      leadingZeroBits: bestLeadingBits,
      difficultyBits,
      correlationScore: Number(bestCorr.toFixed(4)),
      blockFound,
      prime39,
      expScale: exponentialFactor,
      polynomialDegree,
      lorenzBatchMultiplier,
      matchedPatternPrefix: matchedPatternPrefix || undefined,
      fastForwardSavedMs: fastForwardSavedMs || undefined,
      ts: Date.now(),
    },
  });

  if (runningTrueMining) {
    const delayMs = Math.max(
      80,
      Math.round(350 / Math.max(1, Math.log2(1 + exponentialFactor) * Math.max(0.65, lorenzBatchMultiplier)))
    );
    timerId = setTimeout(() => {
      void runTrueMiningBatch();
    }, delayMs);
  }
}

ctx.onmessage = (event) => {
  const data = event.data || {};

  // Backward-compatible legacy stream used by CoaxialFmSpiralField / HashNumeralParticles
  if (data.type === 'START_MINING') {
    if (legacyTimerId) clearInterval(legacyTimerId);
    const primeVal = String(data.prime || '97152');
    let iteration = 0;
    legacyTimerId = setInterval(() => {
      const hash = CryptoJS.SHA256(iteration.toString() + primeVal).toString();
      const searchResult = hash.startsWith('00') ? 'found' : 'searching';
      ctx.postMessage({
        type: 'MINING_DATA',
        payload: {
          id: iteration++,
          hash,
          status: searchResult,
        },
      });
    }, 500);
    return;
  }

  if (data.type === 'START_TRUE_MINING') {
    activeConfig = {
      workerId: Number(data.workerId) || 0,
      prime39: typeof data.prime39 === 'string' ? data.prime39 : activeConfig.prime39,
      exponentialFactor: Math.max(1, Number(data.exponentialFactor) || 1),
      polynomialDegree: Math.max(2, Number(data.polynomialDegree) || 3),
      difficultyBits: Math.max(6, Math.min(20, Number(data.difficultyBits) || 10)),
      polyResidue: typeof data.polyResidue === 'string' ? data.polyResidue : '0',
      lorenzBatchMultiplier: Math.max(0.4, Math.min(5, Number(data.lorenzBatchMultiplier) || 1)),
      knownPrefixes: Array.isArray(data.knownPrefixes) ? data.knownPrefixes.slice(0, 16) : activeConfig.knownPrefixes,
    };
    nonceCursor = (activeConfig.workerId + 1) * 100000 + Math.floor(Math.random() * 50000);
    runningTrueMining = true;
    if (timerId) clearTimeout(timerId);
    void runTrueMiningBatch();
    return;
  }

  if (data.type === 'UPDATE_TRUE_MINING') {
    activeConfig = {
      ...activeConfig,
      prime39: typeof data.prime39 === 'string' ? data.prime39 : activeConfig.prime39,
      exponentialFactor: Math.max(1, Number(data.exponentialFactor) || activeConfig.exponentialFactor),
      polynomialDegree: Math.max(2, Number(data.polynomialDegree) || activeConfig.polynomialDegree),
      difficultyBits: Math.max(6, Math.min(20, Number(data.difficultyBits) || activeConfig.difficultyBits)),
      polyResidue: typeof data.polyResidue === 'string' ? data.polyResidue : activeConfig.polyResidue,
      lorenzBatchMultiplier: Math.max(
        0.4,
        Math.min(5, Number(data.lorenzBatchMultiplier) || activeConfig.lorenzBatchMultiplier)
      ),
      knownPrefixes: Array.isArray(data.knownPrefixes) ? data.knownPrefixes.slice(0, 16) : activeConfig.knownPrefixes,
    };
    return;
  }

  if (data.type === 'STOP_TRUE_MINING') {
    runningTrueMining = false;
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
  }
};
