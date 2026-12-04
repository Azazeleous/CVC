import { primeGeneratorService } from './PrimeGeneratorService';
import {
  compileMathAst,
  computeCalculusAndStringField,
  DYNAMIC_MATH_PRESETS,
  evaluateMathematicaPrimeKernel,
  type BigIntMathematicaEvaluation,
  type CalculusFieldReport,
  type CompiledMathAst,
} from './QuantumHashMathEngine';
import { torsionLorenzEngine } from './TorsionLorenzEngine';
import { goldenSpacetimeBridgeBus } from './GoldenSpacetimeBridgeEngine';
import { orbitalTwinLearningEngine } from './OrbitalTwinLearningEngine';
import { sphericalLatticeStreamBus } from './SphericalLatticeStreamBus';

export interface TrueMiningBatchEvent {
  workerId: number;
  nonce: number;
  hashesComputed: number;
  hashRateHps: number;
  hash: string;
  leadingZeroBits: number;
  difficultyBits: number;
  correlationScore: number;
  blockFound: boolean;
  prime39: string;
  expScale: number;
  polynomialDegree?: number;
  lorenzBatchMultiplier?: number;
  matchedPatternPrefix?: string;
  fastForwardSavedMs?: number;
  ts: number;
}

export interface MiningDbCorrelationRecord {
  ts: number;
  workerId: number;
  nonce: number;
  hash: string;
  primeSlice: string;
  difficultyBits: number;
  expScale: number;
  correlationScore: number;
  blockFound: boolean;
}

export interface DynamicPipelineConfig {
  id: string;
  name: string;
  expression: string;
  stringDimension: number;
  calculusOrder: number;
}

export interface MiningMetricsDbSnapshot {
  instanceCount: number;
  totalHashesComputed: string;
  verifiedBlocks: number;
  sparsebundleBands: number;
  latestPrime39: string;
  exponentialFactor: number;
  polynomialDegree: number;
  lastNonce: number;
  lastBlockHash: string;
  updatedAt: number;
  dynamicPipeline: DynamicPipelineConfig;
  blockchainCorrelationSeries: MiningDbCorrelationRecord[];
}

export interface QuantumHashMonitorState {
  monitorEnabled: boolean;
  miningActive: boolean;
  dbSynced: boolean;
  dbMetrics: MiningMetricsDbSnapshot;
  compiledAst: CompiledMathAst;
  mathematicaEval: BigIntMathematicaEvaluation;
  calculusField: CalculusFieldReport;
  workerRates: Record<number, number>;
  aggregateHashRateHps: number;
  recentBatches: TrueMiningBatchEvent[];
  latestHash: string;
  latestCorrelationScore: number;
}

class QuantumHashMonitorBus {
  private listeners = new Set<() => void>();
  private workers: Worker[] = [];
  private workerRates: Record<number, number> = {};
  private recentBatches: TrueMiningBatchEvent[] = [];
  private pendingHashesDelta = 0;
  private pendingBlockFound = false;
  private lastBatchForCommit: TrueMiningBatchEvent | null = null;
  private commitInFlight = false;
  private commitTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  private monitorEnabled = true;
  private miningActive = true;
  private dbSynced = false;

  private dbMetrics: MiningMetricsDbSnapshot = {
    instanceCount: 3,
    totalHashesComputed: '0',
    verifiedBlocks: 0,
    sparsebundleBands: 0,
    latestPrime39: primeGeneratorService.generate39DigitPrime().primeStr,
    exponentialFactor: 1.0,
    polynomialDegree: 3,
    lastNonce: 0,
    lastBlockHash: '0'.repeat(64),
    updatedAt: Date.now(),
    dynamicPipeline: { ...DYNAMIC_MATH_PRESETS[0] },
    blockchainCorrelationSeries: [],
  };

  private compiledAst: CompiledMathAst = compileMathAst(DYNAMIC_MATH_PRESETS[0].expression);
  private mathematicaEval: BigIntMathematicaEvaluation;
  private calculusField: CalculusFieldReport;
  private latestHash = '0'.repeat(64);
  private latestCorrelationScore = 0.5;

  constructor() {
    this.mathematicaEval = evaluateMathematicaPrimeKernel(
      this.dbMetrics.latestPrime39,
      this.latestHash,
      this.dbMetrics.polynomialDegree,
      this.dbMetrics.exponentialFactor,
      0
    );
    this.calculusField = computeCalculusAndStringField(
      this.compiledAst.ast,
      this.dbMetrics.latestPrime39,
      this.latestHash,
      this.dbMetrics.exponentialFactor,
      this.dbMetrics.polynomialDegree,
      this.dbMetrics.dynamicPipeline.stringDimension,
      64
    );
  }

  public async ensureStarted(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const res = await fetch('/api/mining/metrics');
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.metrics) {
          this.applyDbMetrics(data.metrics as MiningMetricsDbSnapshot);
          this.dbSynced = true;
        }
      }
    } catch {
      // keep local seed if server temporarily busy
    }

    void torsionLorenzEngine.ensureEngramsLoaded();
    void orbitalTwinLearningEngine.ensureStarted();
    this.recomputeMathKernels();
    if (this.miningActive) {
      this.syncWorkerPool();
    }

    if (!this.commitTimer) {
      this.commitTimer = setInterval(() => {
        void this.flushDbCommit();
      }, 1800);
    }

    this.emit();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const cb of this.listeners) {
      cb();
    }
  }

  public getState(): QuantumHashMonitorState {
    let aggRate = 0;
    for (const k of Object.keys(this.workerRates)) {
      aggRate += this.workerRates[Number(k)] || 0;
    }
    return {
      monitorEnabled: this.monitorEnabled,
      miningActive: this.miningActive,
      dbSynced: this.dbSynced,
      dbMetrics: this.dbMetrics,
      compiledAst: this.compiledAst,
      mathematicaEval: this.mathematicaEval,
      calculusField: this.calculusField,
      workerRates: { ...this.workerRates },
      aggregateHashRateHps: aggRate,
      recentBatches: this.recentBatches,
      latestHash: this.latestHash,
      latestCorrelationScore: this.latestCorrelationScore,
    };
  }

  public isMonitorEnabled(): boolean {
    return this.monitorEnabled;
  }

  public setMonitorEnabled(enabled: boolean): void {
    this.monitorEnabled = enabled;
    this.emit();
  }

  public toggleMonitorEnabled(): void {
    this.monitorEnabled = !this.monitorEnabled;
    this.emit();
  }

  public setMiningActive(active: boolean): void {
    this.miningActive = active;
    if (active) {
      this.syncWorkerPool();
    } else {
      this.stopAllWorkers();
    }
    this.emit();
  }

  public async regenerate39DigitPrime(): Promise<string> {
    const rec = primeGeneratorService.generate39DigitPrime();
    this.dbMetrics = {
      ...this.dbMetrics,
      latestPrime39: rec.primeStr,
    };
    this.recomputeMathKernels();
    this.pushConfigToWorkers();
    sphericalLatticeStreamBus.triggerCryptoPulse('key', rec.primeStr.slice(0, 32), '39-Digit Prime Key Rotated');
    this.emit();

    try {
      const res = await fetch('/api/mining/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prime39: rec.primeStr }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.metrics) {
          this.applyDbMetrics(data.metrics as MiningMetricsDbSnapshot);
        }
      }
    } catch {
      // local state already updated
    }
    return rec.primeStr;
  }

  public async setInstanceCount(count: number): Promise<void> {
    const clamped = Math.max(1, Math.min(8, Math.floor(count)));
    this.dbMetrics = {
      ...this.dbMetrics,
      instanceCount: clamped,
    };
    if (this.miningActive) {
      this.syncWorkerPool();
    }
    this.emit();

    try {
      const res = await fetch('/api/mining/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceCount: clamped }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.metrics) {
          this.applyDbMetrics(data.metrics as MiningMetricsDbSnapshot);
        }
      }
    } catch {
      // handled gracefully
    }
  }

  public async updateDynamicPipeline(pipeline: Partial<DynamicPipelineConfig>): Promise<CompiledMathAst> {
    const nextPipeline: DynamicPipelineConfig = {
      ...this.dbMetrics.dynamicPipeline,
      ...pipeline,
    };
    const compiled = compileMathAst(nextPipeline.expression);
    this.compiledAst = compiled;
    if (compiled.ok) {
      this.dbMetrics = {
        ...this.dbMetrics,
        dynamicPipeline: nextPipeline,
      };
      this.recomputeMathKernels();
      this.emit();

      try {
        const res = await fetch('/api/mining/configure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dynamicPipeline: nextPipeline }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.success && data.metrics) {
            this.applyDbMetrics(data.metrics as MiningMetricsDbSnapshot);
          }
        }
      } catch {
        // ignore network hiccup
      }
    } else {
      this.emit();
    }
    return compiled;
  }

  private applyDbMetrics(next: MiningMetricsDbSnapshot): void {
    this.dbMetrics = next;
    if (next.lastBlockHash && next.lastBlockHash !== '0'.repeat(64) && this.latestHash === '0'.repeat(64)) {
      this.latestHash = next.lastBlockHash;
    }
    const astCheck = compileMathAst(next.dynamicPipeline.expression);
    if (astCheck.ok) {
      this.compiledAst = astCheck;
    }
    this.recomputeMathKernels();
  }

  private recomputeMathKernels(): void {
    this.mathematicaEval = evaluateMathematicaPrimeKernel(
      this.dbMetrics.latestPrime39,
      this.latestHash,
      this.dbMetrics.polynomialDegree,
      this.dbMetrics.exponentialFactor,
      this.dbMetrics.lastNonce
    );
    this.calculusField = computeCalculusAndStringField(
      this.compiledAst.ast,
      this.dbMetrics.latestPrime39,
      this.latestHash,
      this.dbMetrics.exponentialFactor,
      this.dbMetrics.polynomialDegree,
      this.dbMetrics.dynamicPipeline.stringDimension,
      64
    );
  }

  private computeDifficultyBits(): number {
    return Math.min(15, 9 + Math.floor(Math.log2(Math.max(1, this.dbMetrics.exponentialFactor)) * 0.8));
  }

  private syncWorkerPool(): void {
    const targetCount = this.dbMetrics.instanceCount;
    const tl = torsionLorenzEngine.getSnapshot();

    while (this.workers.length > targetCount) {
      const removedIdx = this.workers.length - 1;
      const w = this.workers.pop();
      w?.postMessage({ type: 'STOP_TRUE_MINING' });
      w?.terminate();
      delete this.workerRates[removedIdx];
    }

    while (this.workers.length < targetCount) {
      const workerId = this.workers.length;
      const w = new Worker(new URL('../workers/cryptoMiningWorker.ts', import.meta.url), {
        type: 'module',
      });
      w.onmessage = (event) => {
        if (event.data?.type === 'TRUE_MINING_BATCH') {
          this.handleBatchResult(event.data.payload as TrueMiningBatchEvent);
        }
      };
      w.postMessage({
        type: 'START_TRUE_MINING',
        workerId,
        prime39: this.dbMetrics.latestPrime39,
        exponentialFactor: this.dbMetrics.exponentialFactor,
        polynomialDegree: this.dbMetrics.polynomialDegree,
        difficultyBits: this.computeDifficultyBits(),
        polyResidue: this.mathematicaEval.polynomialResidue,
        lorenzBatchMultiplier: tl.lorenzBatchMultiplier,
        knownPrefixes: tl.knownPatternPrefixes,
      });
      this.workers.push(w);
    }

    this.pushConfigToWorkers();
  }

  private pushConfigToWorkers(): void {
    const diff = this.computeDifficultyBits();
    const tl = torsionLorenzEngine.getSnapshot();
    for (let i = 0; i < this.workers.length; i++) {
      this.workers[i].postMessage({
        type: 'UPDATE_TRUE_MINING',
        prime39: this.dbMetrics.latestPrime39,
        exponentialFactor: this.dbMetrics.exponentialFactor,
        polynomialDegree: this.dbMetrics.polynomialDegree,
        difficultyBits: diff,
        polyResidue: this.mathematicaEval.polynomialResidue,
        lorenzBatchMultiplier: tl.lorenzBatchMultiplier,
        knownPrefixes: tl.knownPatternPrefixes,
      });
    }
  }

  private stopAllWorkers(): void {
    while (this.workers.length > 0) {
      const w = this.workers.pop();
      w?.postMessage({ type: 'STOP_TRUE_MINING' });
      w?.terminate();
    }
    this.workerRates = {};
  }

  private handleBatchResult(batch: TrueMiningBatchEvent): void {
    const enrichedBatch: TrueMiningBatchEvent = {
      ...batch,
      polynomialDegree: batch.polynomialDegree ?? this.dbMetrics.polynomialDegree,
      lorenzBatchMultiplier:
        batch.lorenzBatchMultiplier ?? torsionLorenzEngine.getSnapshot().lorenzBatchMultiplier,
    };

    this.workerRates[enrichedBatch.workerId] = enrichedBatch.hashRateHps;
    this.latestHash = enrichedBatch.hash;
    this.latestCorrelationScore = enrichedBatch.correlationScore;
    this.recentBatches = [...this.recentBatches.slice(-29), enrichedBatch];

    if (enrichedBatch.matchedPatternPrefix && enrichedBatch.fastForwardSavedMs) {
      torsionLorenzEngine.recordPatternCompression(
        enrichedBatch.matchedPatternPrefix,
        enrichedBatch.fastForwardSavedMs
      );
    }

    this.pendingHashesDelta += enrichedBatch.hashesComputed;
    sphericalLatticeStreamBus.updateHashStream(enrichedBatch.hash, enrichedBatch.correlationScore);
    if (enrichedBatch.blockFound) {
      this.pendingBlockFound = true;
      sphericalLatticeStreamBus.triggerCryptoPulse(
        'block',
        enrichedBatch.hash,
        `Block #${this.dbMetrics.verifiedBlocks + 1} (${enrichedBatch.hash.slice(0, 8)}..)`
      );
      window.dispatchEvent(
        new CustomEvent('nexus-ripple', { detail: { type: 'prime', hash: enrichedBatch.hash } })
      );
      // Compress verified PoW block & learned pattern into an encrypted Sea-Floor Memory Engram Crystal
      const encoderOrbId = (enrichedBatch.nonce + enrichedBatch.workerId * 37) % 256;
      const prefix = enrichedBatch.hash.slice(0, 6);
      torsionLorenzEngine.recordPatternCompression(prefix.slice(0, 3), 24);
      void torsionLorenzEngine.encodeAndStoreEngram({
        title: `Block-Engram #${this.dbMetrics.verifiedBlocks + 1} (${prefix})`,
        description: `Fast-forwarded PoW hash ${enrichedBatch.hash.slice(0, 14)}.. @ deg ${this.dbMetrics.polynomialDegree}, Lorenz x${(enrichedBatch.lorenzBatchMultiplier ?? 1).toFixed(2)}`,
        compressedPatternPrefix: prefix,
        hashRateHps: enrichedBatch.hashRateHps,
        polynomialDegree: this.dbMetrics.polynomialDegree,
        encoderOrbId,
      });
    }
    this.lastBatchForCommit = enrichedBatch;

    // Update live UI-facing BigInt & Calculus kernels smoothly
    let localTotal = 0n;
    try {
      localTotal = BigInt(this.dbMetrics.totalHashesComputed);
    } catch {
      localTotal = 0n;
    }
    this.dbMetrics = {
      ...this.dbMetrics,
      totalHashesComputed: (localTotal + BigInt(enrichedBatch.hashesComputed)).toString(),
      verifiedBlocks: enrichedBatch.blockFound
        ? this.dbMetrics.verifiedBlocks + 1
        : this.dbMetrics.verifiedBlocks,
      lastNonce: enrichedBatch.nonce,
      lastBlockHash: enrichedBatch.blockFound ? enrichedBatch.hash : this.dbMetrics.lastBlockHash,
    };

    this.recomputeMathKernels();
    goldenSpacetimeBridgeBus.syncHashSeed(enrichedBatch.hash);
    const orbitPhase = (Date.now() * 0.00036) % (Math.PI * 2);
    orbitalTwinLearningEngine.ingestHashTelemetry({
      hashHex: enrichedBatch.hash,
      nonce: enrichedBatch.nonce,
      correlationScore: enrichedBatch.correlationScore,
      leadingZeroBits: enrichedBatch.leadingZeroBits,
      orbitAngleA: orbitPhase,
      orbitAngleC: -orbitPhase + Math.PI * 0.5,
    });
    this.pushConfigToWorkers();
    this.emit();

    if (enrichedBatch.blockFound) {
      void this.flushDbCommit();
    }
  }

  private async flushDbCommit(): Promise<void> {
    if (this.commitInFlight || this.pendingHashesDelta <= 0 || !this.lastBatchForCommit) return;
    this.commitInFlight = true;

    const hashesDelta = Math.min(500000, this.pendingHashesDelta);
    const blockFound = this.pendingBlockFound;
    const sample = this.lastBatchForCommit;

    this.pendingHashesDelta = Math.max(0, this.pendingHashesDelta - hashesDelta);
    this.pendingBlockFound = false;

    try {
      const res = await fetch('/api/mining/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hashesDelta,
          workerId: sample.workerId,
          nonce: sample.nonce,
          hash: sample.hash,
          prime39: this.dbMetrics.latestPrime39,
          difficultyBits: sample.difficultyBits,
          correlationScore: sample.correlationScore,
          blockFound,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.metrics) {
          this.dbSynced = true;
          this.applyDbMetrics(data.metrics as MiningMetricsDbSnapshot);
          this.pushConfigToWorkers();
          this.emit();
        }
      }
    } catch {
      // restore unsaved delta for retry
      this.pendingHashesDelta += hashesDelta;
      if (blockFound) this.pendingBlockFound = true;
    } finally {
      this.commitInFlight = false;
    }
  }
}

export const quantumHashMonitorBus = new QuantumHashMonitorBus();
