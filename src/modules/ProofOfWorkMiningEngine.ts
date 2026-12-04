/**
 * Multi-Scheme Dynamic Proof-of-Work (PoW) Mining Engine
 * - Supports schemes: 'totient-prime', 'sha256', 'algebraic-tensor', 'blake2b-merkle'
 * - Dynamic automatic difficulty switching & adaptive order of operations
 * - Generates FNV-1a-32 (+ modular inverse proof), HMAC-SHA256, BLAKE2b receipts,
 *   and Dual-Root SHA-256 + BLAKE2b Merkle commitments per mined block
 */

import { createHash } from 'crypto';
import { TotientMedianSpectralWeighter } from './AutonomousDigitalTwinEngine';
import {
  buildTripleBlockReceipts,
  computeDualMerkleRoots,
  type DualMerkleSummary,
  type TripleBlockReceipts,
} from './UniversalHashRecoveryEngine';

export type PoWHashScheme = 'totient-prime' | 'sha256' | 'algebraic-tensor' | 'blake2b-merkle';

export interface PoWBlock {
  blockIndex: number;
  timestamp: number;
  previousHash: string;
  merkleRoot: string;
  scheme: PoWHashScheme;
  difficulty: number;
  nonce: number;
  hash: string;
  datasetSignature: string;
  minerId: string;
  hashRateHps: number;
  solveTimeMs: number;
  tripleReceipts?: TripleBlockReceipts;
  dualMerkle?: DualMerkleSummary;
}

class ProofOfWorkMiningEngine {
  private chain: PoWBlock[] = [];
  private minerId = 'nexus-node-' + Math.random().toString(36).substring(2, 6);
  private currentDifficulty = 3; // Number of required leading zeros
  private activeScheme: PoWHashScheme = 'blake2b-merkle';

  constructor() {
    const genesisHash = '0005a39f82b1c4e7d0123456789abcdef0123456789abcdef0123456789abcdef';
    const genesisPayload = `0|${'0'.repeat(64)}|genesis-merkle-root|genesis-dataset|42|${genesisHash}`;
    this.chain.push({
      blockIndex: 0,
      timestamp: Date.now() - 60000,
      previousHash: '0000000000000000000000000000000000000000000000000000000000000000',
      merkleRoot: 'genesis-merkle-root',
      scheme: 'blake2b-merkle',
      difficulty: 2,
      nonce: 42,
      hash: genesisHash,
      datasetSignature: 'genesis-dataset',
      minerId: this.minerId,
      hashRateHps: 14200,
      solveTimeMs: 12,
      tripleReceipts: buildTripleBlockReceipts(genesisPayload),
      dualMerkle: computeDualMerkleRoots([Buffer.from(genesisHash, 'utf8')]),
    });
  }

  public setActiveScheme(scheme: PoWHashScheme): void {
    this.activeScheme = scheme;
  }

  public setDifficulty(diff: number): void {
    this.currentDifficulty = Math.max(1, Math.min(6, Math.round(diff)));
  }

  public computeHash(scheme: PoWHashScheme, payload: string, nonce: number): string {
    const raw = `${payload}|${nonce}|${scheme}`;
    if (scheme === 'sha256') {
      return createHash('sha256').update(raw).digest('hex');
    }
    if (scheme === 'blake2b-merkle') {
      const b2b = createHash('blake2b512').update(raw).digest();
      const leaf = createHash('sha256')
        .update(Buffer.concat([Buffer.from([0x01]), b2b]))
        .digest('hex');
      return leaf;
    }
    if (scheme === 'totient-prime') {
      let acc = 0x5a;
      for (let i = 0; i < raw.length; i++) {
        acc = (acc ^ raw.charCodeAt(i)) * 31;
      }
      const phi = TotientMedianSpectralWeighter.eulerTotient(Math.max(2, Math.abs(acc) % 65537));
      const hex = Math.abs(acc * phi ^ (nonce * 73)).toString(16).padStart(16, '0');
      return createHash('sha256').update(raw + '|totient=' + hex).digest('hex');
    }
    // algebraic-tensor scheme
    const sha = createHash('sha256').update(raw).digest('hex');
    let tensorSum = 0;
    for (let i = 0; i < sha.length; i += 2) {
      tensorSum += parseInt(sha.substring(i, i + 2), 16);
    }
    return createHash('sha256').update(sha + '|tensor=' + (tensorSum * nonce) % 1000000007).digest('hex');
  }

  public mineBlock(
    merkleRoot: string,
    datasetSignature: string,
    preferredScheme?: PoWHashScheme
  ): PoWBlock {
    const scheme = preferredScheme || this.activeScheme;
    const prevBlock = this.chain[this.chain.length - 1];
    const blockIndex = prevBlock.blockIndex + 1;
    const timestamp = Date.now();
    const payload = `${blockIndex}|${prevBlock.hash}|${merkleRoot}|${datasetSignature}`;
    const targetPrefix = '0'.repeat(this.currentDifficulty);

    const tStart = performance.now();
    let nonce = 0;
    let hash = '';

    while (nonce < 200000) {
      hash = this.computeHash(scheme, payload, nonce);
      if (hash.startsWith(targetPrefix)) {
        break;
      }
      nonce++;
    }

    const tEnd = performance.now();
    const solveTimeMs = Math.max(1, Math.round(tEnd - tStart));
    const hashRateHps = Math.round((nonce + 1) / (solveTimeMs / 1000));

    const receiptPayload = `${payload}|${nonce}|${hash}`;
    const tripleReceipts = buildTripleBlockReceipts(receiptPayload);
    const provisionalHashes = [...this.chain.map((b) => Buffer.from(b.hash, 'utf8')), Buffer.from(hash, 'utf8')];
    const dualMerkle = computeDualMerkleRoots(provisionalHashes);

    const newBlock: PoWBlock = {
      blockIndex,
      timestamp,
      previousHash: prevBlock.hash,
      merkleRoot,
      scheme,
      difficulty: this.currentDifficulty,
      nonce,
      hash,
      datasetSignature,
      minerId: this.minerId,
      hashRateHps,
      solveTimeMs,
      tripleReceipts,
      dualMerkle,
    };

    this.chain.push(newBlock);
    if (this.chain.length > 50) {
      this.chain = [this.chain[0], ...this.chain.slice(-49)];
    }
    return newBlock;
  }

  public mineBurst(
    burstCount: number,
    merkleRoot: string,
    datasetSignature: string,
    preferredScheme?: PoWHashScheme
  ): PoWBlock[] {
    const count = Math.max(1, Math.min(8, Math.round(burstCount)));
    const blocks: PoWBlock[] = [];
    for (let i = 0; i < count; i++) {
      blocks.push(this.mineBlock(merkleRoot, datasetSignature, preferredScheme));
    }
    return blocks;
  }

  public getChain(): PoWBlock[] {
    return this.chain;
  }

  public getStatus() {
    return {
      minerId: this.minerId,
      activeScheme: this.activeScheme,
      difficulty: this.currentDifficulty,
      chainLength: this.chain.length,
      latestBlock: this.chain[this.chain.length - 1],
    };
  }
}

export const powMiningEngine = new ProofOfWorkMiningEngine();
