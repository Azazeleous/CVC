import { SOUND_BANK_963HZ } from '../audio/fmAudioEngine';
import { audit_coprime_totient_digit_rollover } from './GoldenSpacetimeBridgeEngine';
import { sphericalLatticeStreamBus } from './SphericalLatticeStreamBus';

export const SPHERE_RADIUS = 4.4;
export const NORTH_POLE_ANCHOR: readonly [number, number, number] = [0, SPHERE_RADIUS, 0];
export const ZERO_HOST_ORIGIN: readonly [number, number, number] = [0, 0, 0];

export type BeadSegmentType =
  | 'origin-forward-70'
  | 'north-meridian-70'
  | 'north-pole-anchor'
  | 'backside-z-curv-70'
  | 'chalice-wedge-red-35'
  | 'spear-mirror-red-35';

export interface BeadTopologyNode {
  beadIndex: number; // 1..280 (preceded by 0.0.0.0 Black Zero-Void)
  segment: BeadSegmentType;
  position: [number, number, number];
  scale: number;
  hslStartPercent: number;
  role: 'orb-driver-256' | 'scan-vector-24';
}

export interface SparsebundleBand {
  bandIndex: number;
  bandHex: string;
  prevBandSha256: string;
  bandSha256: string;
  timestamp: number;
  miningHash: string;
  fmMHz: number;
  fineTuneKhz: number;
  soundBankHz: number;
  decryptionKey: string;
  decimalDivisors: number[];
  northPoleAnchor: [number, number, number];
  note: string;
}

export interface QuantumSyncSnapshot {
  miningHash: string;
  fmMHz: number;
  fineTuneKhz: number;
  soundBankHz: number;
  scaleIncrement: number;
  decimalDivisors: number[];
  decryptionKey: string;
  northPoleAnchor: [number, number, number];
  gForceCurvaturePeak: number;
  logPileRolloverHex?: string;
  f5520BitGrowthRatio?: number;
  markedF5520Digits?: string;
  updatedAt: number;
}

export type SparsebundleWritePhase =
  | 'idle'
  | 'preparing'
  | 'writing-band'
  | 'verifying-chain'
  | 'synced'
  | 'error';

export interface SparsebundleSaveState {
  isSaving: boolean;
  writePhase: SparsebundleWritePhase;
  writeProgress: number; // 0..100
  lastSavedAt: number | null;
  lastSavedKey: string | null;
  status: string;
}

type Listener = () => void;

function deriveReversalKey(
  miningHash: string,
  fmMHz: number,
  fineTuneKhz: number,
  soundBankHz: number,
  divisors: number[]
): { keyHex: string; rolloverHex: string; bitGrowthRatio: number; markedDigits: string } {
  const cleanHash = (miningHash || '0'.repeat(64)).padEnd(64, '0');
  const fmSeed = Math.round(fmMHz * 1000 + fineTuneKhz + soundBankHz * 100);
  const logPile = audit_coprime_totient_digit_rollover(cleanHash);
  const markedDigits = logPile.stages.map((s) => String(s.solvedInverseDigit)).join('');
  let out = '';
  for (let i = 0; i < 16; i++) {
    const hByte = parseInt(cleanHash.slice(i * 4, i * 4 + 2), 16) || 0;
    const divTerm = Math.round((divisors[i % divisors.length] || 0.028571) * 100000);
    const stage = logPile.stages[i % logPile.stages.length];
    const stageXor = (stage.mod1154Offset ^ (stage.solvedInverseDigit * 17)) & 0xff;
    // Reversal proportionate XOR fold compounded with log-pile totient offset
    const revIdx = 15 - i;
    const revByte = parseInt(cleanHash.slice(revIdx * 4, revIdx * 4 + 2), 16) || 0;
    const combined = (hByte ^ revByte ^ stageXor ^ (fmSeed + divTerm * (i + 1))) & 0xff;
    out += combined.toString(16).padStart(2, '0');
  }
  return {
    keyHex: out.toUpperCase(),
    rolloverHex: logPile.finalCompoundedStateHex,
    bitGrowthRatio: logPile.totalBitGrowthRatio,
    markedDigits,
  };
}

class QuantumDecryptionSyncEngine {
  private snapshot: QuantumSyncSnapshot = {
    miningHash: '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785',
    fmMHz: 97.1,
    fineTuneKhz: 0,
    soundBankHz: 963,
    scaleIncrement: 1 / 35,
    decimalDivisors: Array.from({ length: 7 }, (_, i) =>
      Number(((i + 1) / 35).toFixed(6))
    ),
    decryptionKey: 'A94F1C82E30B7D554210F89A6C3E1D72',
    northPoleAnchor: [0, SPHERE_RADIUS, 0],
    gForceCurvaturePeak: 1.0,
    updatedAt: Date.now(),
  };

  private bands: SparsebundleBand[] = [];
  private beadTopology: BeadTopologyNode[] = Array.from({ length: 280 }, (_, i) => ({
    beadIndex: i + 1,
    segment:
      i === 139
        ? 'north-pole-anchor'
        : i < 70
          ? 'origin-forward-70'
          : i < 140
            ? 'north-meridian-70'
            : i < 210
              ? 'backside-z-curv-70'
              : i < 245
                ? 'chalice-wedge-red-35'
                : 'spear-mirror-red-35',
    position: i === 139 ? [0, SPHERE_RADIUS, 0] : [0, 0, 0],
    scale: i === 139 ? 1.95 : 1.0,
    hslStartPercent: 1,
    role: i < 256 ? 'orb-driver-256' : 'scan-vector-24',
  }));
  private isSaving = false;
  private writePhase: SparsebundleWritePhase = 'idle';
  private writeProgress = 0;
  private lastSavedAt: number | null = null;
  private lastSavedKey: string | null = null;
  private lastSaveStatus = '';
  private listeners = new Set<Listener>();
  private lastEmitTs = 0;
  private emitQueued = false;

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private emit(force = false): void {
    const now = performance.now();
    if (!force) {
      if (now - this.lastEmitTs < 180 || this.emitQueued) return;
      this.lastEmitTs = now;
      this.emitQueued = true;
      queueMicrotask(() => {
        this.emitQueued = false;
        this.notifyListeners();
      });
      return;
    }
    this.lastEmitTs = now;
    this.notifyListeners();
  }

  public updateFromSpatialLoop(params: {
    miningHash: string;
    fmMHz: number;
    fineTuneKhz: number;
    soundBankHz: number;
    scaleIncrement: number;
    gForceCurvaturePeak: number;
  }): void {
    const scaleBase = Math.max(0.001, params.scaleIncrement);
    const divisors = Array.from({ length: 7 }, (_, idx) =>
      Number(((scaleBase * (idx + 1)) % 1).toFixed(6))
    );
    const reversal = deriveReversalKey(
      params.miningHash,
      params.fmMHz,
      params.fineTuneKhz,
      params.soundBankHz,
      divisors
    );

    this.snapshot = {
      miningHash: params.miningHash,
      fmMHz: params.fmMHz,
      fineTuneKhz: params.fineTuneKhz,
      soundBankHz: params.soundBankHz,
      scaleIncrement: Number(scaleBase.toFixed(6)),
      decimalDivisors: divisors,
      decryptionKey: reversal.keyHex,
      northPoleAnchor: [0, SPHERE_RADIUS, 0],
      gForceCurvaturePeak: Number(params.gForceCurvaturePeak.toFixed(4)),
      logPileRolloverHex: reversal.rolloverHex,
      f5520BitGrowthRatio: reversal.bitGrowthRatio,
      markedF5520Digits: reversal.markedDigits,
      updatedAt: Date.now(),
    };
    sphericalLatticeStreamBus.updateKeyStream(reversal.keyHex);
    this.emit(false);
  }

  public updateBeadTopology(posBuffer: Float32Array, scaleBuffer: Float32Array): void {
    const count = Math.min(280, scaleBuffer.length);
    for (let i = 0; i < count; i++) {
      const node = this.beadTopology[i];
      if (!node) continue;
      node.position[0] = Number(posBuffer[i * 3].toFixed(5));
      node.position[1] = Number(posBuffer[i * 3 + 1].toFixed(5));
      node.position[2] = Number(posBuffer[i * 3 + 2].toFixed(5));
      node.scale = Number(scaleBuffer[i].toFixed(4));
    }
  }

  public getBeadTopology(): readonly BeadTopologyNode[] {
    return this.beadTopology;
  }

  public getSnapshot(): QuantumSyncSnapshot {
    return this.snapshot;
  }

  public getBands(): readonly SparsebundleBand[] {
    return this.bands;
  }

  public getSaveState(): SparsebundleSaveState {
    return {
      isSaving: this.isSaving,
      writePhase: this.writePhase,
      writeProgress: this.writeProgress,
      lastSavedAt: this.lastSavedAt,
      lastSavedKey: this.lastSavedKey,
      status: this.lastSaveStatus,
    };
  }

  public async fetchSparsebundleBands(): Promise<void> {
    try {
      const res = await fetch('/api/sparsebundle/list');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.bands)) {
        this.bands = data.bands;
        if (this.bands.length > 0) {
          const latest = this.bands[this.bands.length - 1];
          this.lastSavedAt = latest.timestamp;
          this.lastSavedKey = latest.decryptionKey;
          if (this.writePhase === 'idle') {
            this.writePhase = 'synced';
            this.writeProgress = 100;
          }
        }
        this.emit(true);
      }
    } catch {
      // keep existing state when offline
    }
  }

  public async saveSequentialBand(note?: string): Promise<SparsebundleBand | null> {
    if (this.isSaving) return null;
    this.isSaving = true;
    this.writePhase = 'preparing';
    this.writeProgress = 25;
    this.lastSaveStatus = 'Preparing live key & decimal divisor payload...';
    this.emit(true);

    try {
      const snap = this.snapshot;
      this.writePhase = 'writing-band';
      this.writeProgress = 60;
      this.lastSaveStatus = 'Writing sequential Sparsebundle band...';
      this.emit(true);

      const res = await fetch('/api/sparsebundle/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          miningHash: snap.miningHash,
          fmMHz: snap.fmMHz,
          fineTuneKhz: snap.fineTuneKhz,
          soundBankHz: snap.soundBankHz,
          decryptionKey: snap.decryptionKey,
          decimalDivisors: snap.decimalDivisors,
          northPoleAnchor: snap.northPoleAnchor,
          note: note?.trim() || `Synced ${snap.fmMHz.toFixed(1)} MHz · ${snap.soundBankHz.toFixed(0)} Hz`,
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      this.writePhase = 'verifying-chain';
      this.writeProgress = 88;
      this.emit(true);

      const data = await res.json();
      if (data.band) {
        const saved = data.band as SparsebundleBand;
        this.bands = [...this.bands, saved];
        this.lastSavedAt = saved.timestamp;
        this.lastSavedKey = saved.decryptionKey;
        this.writePhase = 'synced';
        this.writeProgress = 100;
        this.lastSaveStatus = `Saved band #${saved.bandHex} (${saved.bandSha256.slice(0, 10)})`;
        sphericalLatticeStreamBus.triggerCryptoPulse(
          'packet',
          saved.bandSha256,
          `Sparsebundle Band #${saved.bandHex}`
        );
        this.emit(true);
        return saved;
      }
      return null;
    } catch (err) {
      this.writePhase = 'error';
      this.writeProgress = 0;
      this.lastSaveStatus = `Save failed: ${String(err)}`;
      this.emit(true);
      return null;
    } finally {
      this.isSaving = false;
      this.emit(true);
    }
  }

  public async downloadSparsebundleArchive(): Promise<void> {
    try {
      const res = await fetch('/api/sparsebundle/export');
      const payload = res.ok
        ? await res.json()
        : {
            format: 'com.apple.diskimage.sparsebundle',
            bundleName: 'nexus-quantum-sync.sparsebundle',
            snapshot: this.snapshot,
            bands: this.bands,
          };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-quantum-${Date.now()}.sparsebundle.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.lastSaveStatus = 'Exported .sparsebundle archive';
      this.emit(true);
    } catch (err) {
      this.lastSaveStatus = `Export failed: ${String(err)}`;
      this.emit(true);
    }
  }

  public saveFullStateJson(): void {
    try {
      const snap = this.snapshot;
      const now = Date.now();
      const statePayload = {
        schema: 'nexus.quantum-topology-state.v1',
        savedAt: new Date(now).toISOString(),
        timestamp: now,
        anchors: {
          zeroHostOrigin: ZERO_HOST_ORIGIN,
          northPoleBead140: snap.northPoleAnchor,
          sphereRadius: SPHERE_RADIUS,
        },
        fmBus: {
          carrierFrequencyMHz: snap.fmMHz,
          fineTuneKhz: snap.fineTuneKhz,
          activeSoundBankHz: snap.soundBankHz,
          soundBankChannelBusHz: [...SOUND_BANK_963HZ],
        },
        quantumHashingAndKeys: {
          miningSha256: snap.miningHash,
          reversalProportionateDecryptionKey: snap.decryptionKey,
          scaleIncrement: snap.scaleIncrement,
          decimalDivisors35BeadWedge: snap.decimalDivisors,
          gForceCurvaturePeak: snap.gForceCurvaturePeak,
        },
        beadInfinityChain280: {
          totalBeads: this.beadTopology.length,
          partition: {
            firstHalf: 140,
            secondHalf: 140,
            orbDrivers: 256,
            scanVectors: 24,
            bloodRedWedgeDual35: 70,
          },
          beads: this.beadTopology,
        },
        sparsebundleChain: {
          totalBands: this.bands.length,
          bands: this.bands,
        },
      };

      const blob = new Blob([JSON.stringify(statePayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-280bead-state-${now}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.lastSaveStatus = `Saved 280-bead JSON snapshot (${new Date(now).toLocaleTimeString()})`;
      this.emit(true);
    } catch (err) {
      this.lastSaveStatus = `State JSON save failed: ${String(err)}`;
      this.emit(true);
    }
  }
}

export const quantumDecryptionEngine = new QuantumDecryptionSyncEngine();
