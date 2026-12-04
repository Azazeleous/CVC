import * as THREE from 'three';

export type CryptoPulseKind =
  | 'hash-stream'
  | 'key'
  | 'packet'
  | 'block'
  | 'lattice-solve';

export interface LatticeCellTarget {
  index: number;
  ringIndex: number;
  phi: number;
  theta: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  tangentAzimuth: number;
  // Dynamic target weights in [0, 1] interpolated smoothly each frame
  targetSquareWeight: number;
  targetTriangleWeight: number;
  smoothSquareWeight: number;
  smoothTriangleWeight: number;
  targetEnergy: number;
  smoothEnergy: number;
  hashByteIdx: number;
}

export interface SphericalLatticeStreamSnapshot {
  activeHashHex: string;
  activeKeyHex: string;
  lastPulseKind: CryptoPulseKind;
  lastPulseLabel: string;
  lastPulseAt: number;
  packetSequence: number;
  squareCellCount: number;
  triangleCellCount: number;
  pulseIntensity: number;
  transitionMix: number;
  wavefrontPhi: number;
  entropyMean: number;
}

const DEFAULT_HASH =
  '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785';
const DEFAULT_KEY = 'A94F1C82E30B7D554210F89A6C3E1D72';

// 6 latitudinal circumferences inside each sphere -> 96 discrete cells total
const RING_LATITUDES = [-0.95, -0.58, -0.2, 0.2, 0.58, 0.95] as const;
const RING_CELL_COUNTS = [10, 16, 22, 22, 16, 10] as const;
export const LATTICE_CELL_COUNT = RING_CELL_COUNTS.reduce((a, b) => a + b, 0); // 96

function normalizeHex(hex: string, minLen = 64): string {
  const cleaned = (hex || '')
    .replace(/[^0-9a-fA-F]/g, '')
    .toLowerCase();
  if (!cleaned) return DEFAULT_HASH.slice(0, minLen);
  let out = cleaned;
  while (out.length < minLen) {
    out += cleaned;
  }
  return out.slice(0, minLen);
}

class SphericalLatticeStreamBus {
  private activeHashHex = DEFAULT_HASH;
  private activeKeyHex = DEFAULT_KEY;
  private lastPulseKind: CryptoPulseKind = 'hash-stream';
  private lastPulseLabel = 'Initial Totient-Merkle Lattice';
  private lastPulseAt = Date.now();
  private packetSequence = 1;

  // Dynamic continuous animation scalars stepped once per frame via advanceFrame(dt)
  private pulseIntensity = 0.0;
  private transitionMix = 0.0;
  private wavefrontPhi = -Math.PI * 0.5;
  private wavefrontActive = false;
  private entropyMean = 0.54;
  private lastAdvancedClock = -1;

  private readonly hashBytes = new Float32Array(32);
  private readonly keyBytes = new Float32Array(16);
  private readonly smoothHashBytes = new Float32Array(32);

  public readonly cells: LatticeCellTarget[] = [];
  private squareCellCount = 48;
  private triangleCellCount = 48;

  private listeners = new Set<() => void>();
  private lastNotifyTs = 0;

  constructor() {
    this.buildCanonicalCells();
    this.parseHexIntoBytes(this.activeHashHex, this.hashBytes, 32);
    this.parseHexIntoBytes(this.activeKeyHex, this.keyBytes, 16);
    this.smoothHashBytes.set(this.hashBytes);
    this.recomputeCellTargets(true);
  }

  private buildCanonicalCells(): void {
    let idx = 0;
    for (let r = 0; r < RING_LATITUDES.length; r++) {
      const phi = RING_LATITUDES[r];
      const count = RING_CELL_COUNTS[r];
      const cosPhi = Math.cos(phi);
      const sinPhi = Math.sin(phi);

      for (let c = 0; c < count; c++) {
        const theta = (c / count) * Math.PI * 2 + (r % 2) * (Math.PI / count);
        const nx = cosPhi * Math.cos(theta);
        const ny = sinPhi;
        const nz = cosPhi * Math.sin(theta);

        this.cells.push({
          index: idx,
          ringIndex: r,
          phi,
          theta,
          baseX: nx,
          baseY: ny,
          baseZ: nz,
          normalX: nx,
          normalY: ny,
          normalZ: nz,
          tangentAzimuth: theta,
          targetSquareWeight: 0.5,
          targetTriangleWeight: 0.5,
          smoothSquareWeight: 0.5,
          smoothTriangleWeight: 0.5,
          targetEnergy: 0.5,
          smoothEnergy: 0.5,
          hashByteIdx: idx % 32,
        });
        idx++;
      }
    }
  }

  private parseHexIntoBytes(hex: string, target: Float32Array, byteLen: number): void {
    const norm = normalizeHex(hex, byteLen * 2);
    for (let i = 0; i < byteLen; i++) {
      const v = parseInt(norm.slice(i * 2, i * 2 + 2), 16);
      target[i] = Number.isFinite(v) ? v / 255 : 0.5;
    }
  }

  private recomputeCellTargets(snapImmediate = false): void {
    let sq = 0;
    let tri = 0;
    let entSum = 0;

    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      const bHash = this.hashBytes[cell.hashByteIdx];
      const bKey = this.keyBytes[i % 16];
      const mixVal = (bHash * 0.72 + bKey * 0.28 + Math.sin(cell.phi * 3.0 + cell.theta * 2.0) * 0.08 + 1) % 1;

      // Parity & nibble bit determine square vs triangle assignment along circumference
      const rawInt = Math.round(bHash * 255) ^ Math.round(bKey * 255) ^ (cell.index * 13);
      const isSquare = (rawInt & 1) === 0;
      const dominance = 0.22 + 0.78 * mixVal;

      if (isSquare) {
        cell.targetSquareWeight = dominance;
        cell.targetTriangleWeight = 0.14 * (1 - mixVal);
        sq++;
      } else {
        cell.targetTriangleWeight = dominance;
        cell.targetSquareWeight = 0.14 * (1 - mixVal);
        tri++;
      }

      cell.targetEnergy = 0.28 + 0.72 * ((bHash + bKey) * 0.5);
      entSum += bHash;

      if (snapImmediate) {
        cell.smoothSquareWeight = cell.targetSquareWeight;
        cell.smoothTriangleWeight = cell.targetTriangleWeight;
        cell.smoothEnergy = cell.targetEnergy;
      }
    }

    this.squareCellCount = sq;
    this.triangleCellCount = tri;
    this.entropyMean = entSum / Math.max(1, this.cells.length);
  }

  public updateHashStream(hashHex: string, correlationScore = 0.5): void {
    const clean = normalizeHex(hashHex, 64);
    if (clean === this.activeHashHex) return;

    this.activeHashHex = clean;
    this.parseHexIntoBytes(clean, this.hashBytes, 32);
    this.recomputeCellTargets(false);

    // Subtle transition ripple on regular hash stream updates
    this.transitionMix = Math.min(1.0, this.transitionMix + 0.35 + correlationScore * 0.25);
    this.pulseIntensity = Math.min(1.4, Math.max(this.pulseIntensity, 0.28 + correlationScore * 0.22));
    this.emitThrottled();
  }

  public updateKeyStream(keyHex: string): void {
    const clean = normalizeHex(keyHex, 32).toUpperCase();
    if (clean === this.activeKeyHex) return;

    // Count changed nibbles to decide if a prominent key transition occurred
    let diffCount = 0;
    for (let i = 0; i < Math.min(clean.length, this.activeKeyHex.length); i++) {
      if (clean[i] !== this.activeKeyHex[i]) diffCount++;
    }

    this.activeKeyHex = clean;
    this.parseHexIntoBytes(clean, this.keyBytes, 16);
    this.recomputeCellTargets(false);

    if (diffCount >= 14) {
      this.triggerCryptoPulse('key', clean, `Key Shift (${clean.slice(0, 8)}..)`);
    } else {
      this.transitionMix = Math.min(1.0, this.transitionMix + 0.3);
    }
  }

  public triggerCryptoPulse(
    kind: CryptoPulseKind,
    hexPayload?: string,
    label?: string
  ): void {
    if (hexPayload) {
      if (kind === 'key') {
        this.activeKeyHex = normalizeHex(hexPayload, 32).toUpperCase();
        this.parseHexIntoBytes(this.activeKeyHex, this.keyBytes, 16);
      } else {
        this.activeHashHex = normalizeHex(hexPayload, 64);
        this.parseHexIntoBytes(this.activeHashHex, this.hashBytes, 32);
      }
      this.recomputeCellTargets(false);
    }

    this.lastPulseKind = kind;
    this.lastPulseLabel =
      label ||
      (kind === 'key'
        ? 'Cryptographic Key Transition'
        : kind === 'block'
          ? 'Verified PoW Block Anchored'
          : kind === 'lattice-solve'
            ? 'Spherical Lattice Challenge Solved'
            : 'Encrypted Data Packet Processed');
    this.lastPulseAt = Date.now();
    this.packetSequence += 1;

    // Launch polar-to-polar wavefront & pulse envelope
    this.pulseIntensity = kind === 'block' || kind === 'lattice-solve' ? 1.35 : 1.1;
    this.transitionMix = 1.0;
    this.wavefrontPhi = -Math.PI * 0.55;
    this.wavefrontActive = true;

    this.emitThrottled(true);
  }

  /**
   * Called inside R3F useFrame; deduplicated by elapsed clock so multiple mounted spheres
   * share the same frame-coherent damped transition without stepping multiple times per frame.
   */
  public advanceFrame(elapsedSeconds: number, dtRaw: number): void {
    if (Math.abs(elapsedSeconds - this.lastAdvancedClock) < 1e-5) return;
    this.lastAdvancedClock = elapsedSeconds;

    const dt = Math.min(0.05, Math.max(0.001, dtRaw));

    // Exponential damping for pulse & transition smoothness
    this.pulseIntensity = THREE.MathUtils.damp(this.pulseIntensity, 0, 2.4, dt);
    this.transitionMix = THREE.MathUtils.damp(this.transitionMix, 0, 3.0, dt);

    if (this.wavefrontActive) {
      this.wavefrontPhi += dt * 3.4;
      if (this.wavefrontPhi > Math.PI * 0.65) {
        this.wavefrontActive = false;
      }
    }

    for (let i = 0; i < 32; i++) {
      this.smoothHashBytes[i] = THREE.MathUtils.damp(
        this.smoothHashBytes[i],
        this.hashBytes[i],
        5.5,
        dt
      );
    }

    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      cell.smoothSquareWeight = THREE.MathUtils.damp(
        cell.smoothSquareWeight,
        cell.targetSquareWeight,
        4.8,
        dt
      );
      cell.smoothTriangleWeight = THREE.MathUtils.damp(
        cell.smoothTriangleWeight,
        cell.targetTriangleWeight,
        4.8,
        dt
      );
      cell.smoothEnergy = THREE.MathUtils.damp(
        cell.smoothEnergy,
        cell.targetEnergy,
        5.2,
        dt
      );
    }
  }

  public getSmoothHashByte(index: number): number {
    return this.smoothHashBytes[index & 31];
  }

  public getFrameScalars(): {
    pulseIntensity: number;
    transitionMix: number;
    wavefrontPhi: number;
    wavefrontActive: boolean;
    entropyMean: number;
    lastPulseKind: CryptoPulseKind;
    squareCellCount: number;
    triangleCellCount: number;
  } {
    return {
      pulseIntensity: this.pulseIntensity,
      transitionMix: this.transitionMix,
      wavefrontPhi: this.wavefrontPhi,
      wavefrontActive: this.wavefrontActive,
      entropyMean: this.entropyMean,
      lastPulseKind: this.lastPulseKind,
      squareCellCount: this.squareCellCount,
      triangleCellCount: this.triangleCellCount,
    };
  }

  public getSnapshot(): SphericalLatticeStreamSnapshot {
    return {
      activeHashHex: this.activeHashHex,
      activeKeyHex: this.activeKeyHex,
      lastPulseKind: this.lastPulseKind,
      lastPulseLabel: this.lastPulseLabel,
      lastPulseAt: this.lastPulseAt,
      packetSequence: this.packetSequence,
      squareCellCount: this.squareCellCount,
      triangleCellCount: this.triangleCellCount,
      pulseIntensity: Number(this.pulseIntensity.toFixed(3)),
      transitionMix: Number(this.transitionMix.toFixed(3)),
      wavefrontPhi: Number(this.wavefrontPhi.toFixed(3)),
      entropyMean: Number(this.entropyMean.toFixed(3)),
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitThrottled(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastNotifyTs < 140) return;
    this.lastNotifyTs = now;
    for (const cb of this.listeners) {
      cb();
    }
  }
}

export const sphericalLatticeStreamBus = new SphericalLatticeStreamBus();
