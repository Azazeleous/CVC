export interface MemoryEngramSummary {
  id: string;
  createdAt: number;
  title: string;
  description: string;
  crystalHue: number;
  seaFloorRadius: number;
  seaFloorAngle: number;
  compressedPatternPrefix: string;
  hashRateHps: number;
  polynomialDegree: number;
  lorenzPercentile: number;
  torsionTensile: number;
  timeCompressedMs: number;
  encoderOrbId: number;
  latticeSignature: string;
  encryptedSizeBytes?: number;
}

export interface DecodedEngramPayload {
  id: string;
  decodedByOrbId: number;
  payload: Record<string, unknown>;
  decodedAt: number;
}

export type DampingRegime = 'underdamped' | 'critically-damped' | 'overdamped';

export interface TorsionLorenzSnapshot {
  lorenzX: number;
  lorenzY: number;
  lorenzZ: number;
  lorenzPercentile: number; // 0..1 applied percentile of multiplication
  lorenzBatchMultiplier: number; // dynamic scale up/down for computational batch order
  torsionStrain: number; // 0..1+ normalized internal N/S coiled string strain
  tensileBarrier: number; // barrier set by Lorenz chaos threshold
  compressionPhase: number; // 0..1 build-up before snap/decompression release
  decompressionPulse: number; // 0..1 burst unwinding outward along circumference rings
  beaconPulse: number; // 0..1 synced equatorial beacon emittance
  vortexAngularVel: number; // internal vortex angular speed united with FM lines
  // Rotational Torsion Oscillator: zeta = c / (2 * sqrt(kappa * I))
  dampingCoeffC: number; // c: rotational viscous damping coefficient (N·m·s/rad)
  torsionSpringKappa: number; // kappa: torsion spring constant / rotational stiffness (N·m/rad)
  momentOfInertiaI: number; // I: moment of inertia (kg·m^2)
  criticalDampingCoeff: number; // c_crit = 2 * sqrt(kappa * I)
  dampingRatioZeta: number; // zeta = c / (2 * sqrt(kappa * I))
  dampingRegime: DampingRegime;
  naturalOmega: number; // omega_n = sqrt(kappa / I) (rad/s)
  dampedOmega: number; // omega_d = omega_n * sqrt(1 - zeta^2) for zeta < 1
  angularDisplacementTheta: number; // theta (rad)
  angularVelocityOmega: number; // d(theta)/dt (rad/s)
  fmCarrierMHz: number;
  fmBusHz: number;
  fmRms: number;
  fastForwardHits: number;
  totalTimeCompressedMs: number;
  knownPatternPrefixes: string[];
  engrams: MemoryEngramSummary[];
  selectedEngramId: string | null;
  lastDecodedEngram: DecodedEngramPayload | null;
}

export interface HypertesseractSephirothLatticePayload {
  architecture: 'Hypertesseractal-Cubed-6-Orb-Sierpinski-Sephiroth-Lattice';
  hypercube4DVertices: Array<[number, number, number, number]>;
  cubed6OrbEncoders: Array<{ axis: string; orbId: number; coords: [number, number, number] }>;
  sephirothNodes: Array<{ name: string; index: number; coords: [number, number, number] }>;
  sierpinskiDepth: number;
  beaconSyncedHz: number;
  carrierMHz: number;
}

const SEPHIROTH_NAMES = [
  'Keter',
  'Chokhmah',
  'Binah',
  'Chesed',
  'Gevurah',
  'Tiferet',
  'Netzach',
  'Hod',
  'Yesod',
  'Malkuth',
];

const SEPHIROTH_COORDS: Array<[number, number, number]> = [
  [0, 2.2, 0],
  [1.1, 1.5, 0.35],
  [-1.1, 1.5, -0.35],
  [1.1, 0.55, 0.45],
  [-1.1, 0.55, -0.45],
  [0, 0, 0],
  [0.95, -0.7, 0.4],
  [-0.95, -0.7, -0.4],
  [0, -1.35, 0],
  [0, -2.15, 0],
];

function computeTorsionDampingMetrics(cRaw: number, kappaRaw: number, inertiaRaw: number) {
  const c = Math.max(0.0, Math.min(40.0, cRaw));
  const kappa = Math.max(0.1, Math.min(60.0, kappaRaw));
  const I = Math.max(0.1, Math.min(25.0, inertiaRaw));
  const criticalDampingCoeff = 2 * Math.sqrt(kappa * I);
  const dampingRatioZeta = criticalDampingCoeff > 0 ? c / criticalDampingCoeff : 0;
  const naturalOmega = Math.sqrt(kappa / I);
  const dampedOmega =
    dampingRatioZeta < 1
      ? naturalOmega * Math.sqrt(Math.max(0, 1 - dampingRatioZeta * dampingRatioZeta))
      : 0;
  const dampingRegime: DampingRegime =
    Math.abs(dampingRatioZeta - 1) <= 0.025
      ? 'critically-damped'
      : dampingRatioZeta < 1
      ? 'underdamped'
      : 'overdamped';
  return {
    dampingCoeffC: c,
    torsionSpringKappa: kappa,
    momentOfInertiaI: I,
    criticalDampingCoeff,
    dampingRatioZeta,
    dampingRegime,
    naturalOmega,
    dampedOmega,
  };
}

const INITIAL_DAMPING = computeTorsionDampingMetrics(1.45, 7.2, 1.6);

class TorsionLorenzEngine {
  private listeners = new Set<() => void>();
  private state: TorsionLorenzSnapshot = {
    lorenzX: 0.9,
    lorenzY: 1.1,
    lorenzZ: 18.5,
    lorenzPercentile: 0.54,
    lorenzBatchMultiplier: 1.48,
    torsionStrain: 0.38,
    tensileBarrier: 0.78,
    compressionPhase: 0.38,
    decompressionPulse: 0.15,
    beaconPulse: 0.5,
    vortexAngularVel: 1.4,
    ...INITIAL_DAMPING,
    angularDisplacementTheta: 0.35,
    angularVelocityOmega: 0.0,
    fmCarrierMHz: 97.1,
    fmBusHz: 963,
    fmRms: 0.08,
    fastForwardHits: 0,
    totalTimeCompressedMs: 0,
    knownPatternPrefixes: ['000', '971', '00a', '1f4', '39e', '7e2'],
    engrams: [],
    selectedEngramId: null,
    lastDecodedEngram: null,
  };

  private engramsLoaded = false;
  private lastEmitMs = 0;
  private emitQueued = false;

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) {
      cb();
    }
  }

  private emit(force = false): void {
    const now = performance.now();
    if (!force) {
      if (now - this.lastEmitMs < 140 || this.emitQueued) return;
      this.lastEmitMs = now;
      this.emitQueued = true;
      queueMicrotask(() => {
        this.emitQueued = false;
        this.notifyListeners();
      });
      return;
    }
    this.lastEmitMs = now;
    this.notifyListeners();
  }

  public getSnapshot(): TorsionLorenzSnapshot {
    return this.state;
  }

  /**
   * Exponential torsion by distance relative to speed-affected elements.
   */
  public exponentialDistanceTorsion(distance: number, speed: number): number {
    const clampedDist = Math.max(0.01, Math.min(6.0, distance));
    const speedFactor = Math.max(0.1, Math.min(4.0, speed));
    return Math.exp(clampedDist * speedFactor * 0.28) * (1 + this.state.torsionStrain * 0.65);
  }

  public setTorsionDampingParams(params: {
    c?: number;
    kappa?: number;
    I?: number;
  }): TorsionLorenzSnapshot {
    const metrics = computeTorsionDampingMetrics(
      params.c ?? this.state.dampingCoeffC,
      params.kappa ?? this.state.torsionSpringKappa,
      params.I ?? this.state.momentOfInertiaI
    );
    this.state = {
      ...this.state,
      ...metrics,
    };
    this.emit(true);
    return this.state;
  }

  public applyDampingRegimePreset(
    preset: 'underdamped' | 'critical' | 'overdamped'
  ): TorsionLorenzSnapshot {
    const kappa = this.state.torsionSpringKappa;
    const I = this.state.momentOfInertiaI;
    const cCrit = 2 * Math.sqrt(kappa * I);
    const nextC =
      preset === 'underdamped'
        ? Number((cCrit * 0.22).toFixed(3))
        : preset === 'critical'
        ? Number(cCrit.toFixed(3))
        : Number((cCrit * 1.85).toFixed(3));
    const metrics = computeTorsionDampingMetrics(nextC, kappa, I);
    this.state = {
      ...this.state,
      ...metrics,
      angularDisplacementTheta: 1.15,
      angularVelocityOmega: 0.45,
    };
    this.emit(true);
    return this.state;
  }

  public impulseTorsionTorque(torqueImpulse = 2.4): void {
    const nextOmega = Math.max(
      -18,
      Math.min(18, this.state.angularVelocityOmega + torqueImpulse / Math.max(0.1, this.state.momentOfInertiaI))
    );
    this.state = {
      ...this.state,
      angularVelocityOmega: nextOmega,
      decompressionPulse: Math.max(this.state.decompressionPulse, 0.72),
    };
    this.emit(true);
  }

  public stepPhysics(
    dtRaw: number,
    elapsed: number,
    fmCarrierMHz: number,
    fmBusHz: number,
    fmRms: number,
    hashRateHps: number,
    expFactor: number
  ): TorsionLorenzSnapshot {
    const dt = Math.min(0.035, Math.max(0.002, dtRaw));
    const subDt = dt * 0.55;

    // 1. Lorenz Chaos Attractor step (sigma=10, rho=28, beta=8/3)
    const sigma = 10;
    const rho = 28;
    const beta = 8 / 3;
    const x = this.state.lorenzX;
    const y = this.state.lorenzY;
    const z = this.state.lorenzZ;

    const dx = sigma * (y - x);
    const dy = x * (rho - z) - y;
    const dz = x * y - beta * z;

    const nx = Math.max(-32, Math.min(32, x + dx * subDt));
    const ny = Math.max(-36, Math.min(36, y + dy * subDt));
    const nz = Math.max(1, Math.min(54, z + dz * subDt));

    // Normalized percentile of Lorenz trajectory (0..1)
    const lorenzPercentile = Math.max(
      0.08,
      Math.min(0.98, (nz / 48) * 0.55 + ((nx + 24) / 48) * 0.45)
    );

    // 2. Second-order Rotational Torsional Oscillator: I * theta'' + c * theta' + kappa * theta = tau_ext
    // Sub-stepped symplectic integration for stiff springs (large kappa / small I)
    const c = this.state.dampingCoeffC;
    const kappa = this.state.torsionSpringKappa;
    const I = this.state.momentOfInertiaI;
    const driveTorque =
      (fmRms * 2.2 + (lorenzPercentile - 0.5) * 0.55) *
      Math.sin(elapsed * 1.45);
    const SUBSTEPS = 4;
    const stepH = dt / SUBSTEPS;
    let theta = this.state.angularDisplacementTheta;
    let omega = this.state.angularVelocityOmega;

    for (let s = 0; s < SUBSTEPS; s++) {
      const alpha = (driveTorque - c * omega - kappa * theta) / I;
      omega += alpha * stepH;
      theta += omega * stepH;
    }
    theta = Math.max(-3.6, Math.min(3.6, theta));
    omega = Math.max(-24, Math.min(24, omega));

    // Tensile strength barrier governed by Lorenz chaos percentile & FM modulation
    const tensileBarrier = 0.68 + lorenzPercentile * 0.28;

    // Coiled N/S torsion strain climbs with mining throughput + FM RMS until hitting barrier
    const throughputNorm = Math.min(1.5, Math.log10(10 + hashRateHps) / 4.2);
    const windRate = 0.22 + throughputNorm * 0.26 + fmRms * 0.45;
    let compressionPhase = this.state.compressionPhase + windRate * dt;
    let decompressionPulse = Math.max(
      0,
      this.state.decompressionPulse - dt * (0.95 + Math.min(2.2, this.state.dampingRatioZeta * 0.85))
    );

    if (compressionPhase >= tensileBarrier) {
      // Un-release compound decompression burst outward through circumference rings & impart snap torque!
      compressionPhase = 0.08;
      decompressionPulse = 1.0;
      omega += (1.8 + lorenzPercentile * 1.4) / I;
    }

    const dynamicTorsion = Math.min(0.45, Math.abs(theta) * 0.28);
    const torsionStrain = Math.min(
      1.35,
      compressionPhase / Math.max(0.25, tensileBarrier) + dynamicTorsion * 0.25
    );

    // Dynamic batch multiplier scaling up/down exponentially around Lorenz percentile
    const lorenzBatchMultiplier = Number(
      Math.max(
        0.5,
        Math.min(4.8, (0.65 + lorenzPercentile * 1.65) * Math.pow(Math.max(1, expFactor), 0.22) * (1 + decompressionPulse * 0.85))
      ).toFixed(3)
    );

    // Synced equatorial beacon pulse emittance + FM frequency line unity
    const freqFactor = (fmCarrierMHz - 87.5) / (108.0 - 87.5);
    const beaconPulse = Math.max(
      0,
      Math.min(1, 0.5 + 0.5 * Math.sin(elapsed * (2.2 + freqFactor * 2.5)) + decompressionPulse * 0.35)
    );
    const vortexAngularVel = Math.max(
      0.25,
      1.1 + freqFactor * 1.8 + decompressionPulse * 2.4 + Math.min(2.0, throughputNorm) + omega * 0.35
    );

    this.state = {
      ...this.state,
      lorenzX: nx,
      lorenzY: ny,
      lorenzZ: nz,
      lorenzPercentile,
      lorenzBatchMultiplier,
      torsionStrain,
      tensileBarrier,
      compressionPhase,
      decompressionPulse,
      beaconPulse,
      vortexAngularVel,
      angularDisplacementTheta: theta,
      angularVelocityOmega: omega,
      fmCarrierMHz,
      fmBusHz,
      fmRms,
    };

    this.emit(false);
    return this.state;
  }

  public recordPatternCompression(patternPrefix: string, timeSavedMs: number): void {
    const nextPrefixes = this.state.knownPatternPrefixes.includes(patternPrefix)
      ? this.state.knownPatternPrefixes
      : [...this.state.knownPatternPrefixes.slice(-15), patternPrefix];

    this.state = {
      ...this.state,
      fastForwardHits: this.state.fastForwardHits + 1,
      totalTimeCompressedMs: this.state.totalTimeCompressedMs + Math.max(1, Math.round(timeSavedMs)),
      knownPatternPrefixes: nextPrefixes,
    };
    this.emit(true);
  }

  public triggerManualDecompressionRelease(): void {
    const impulseOmega =
      this.state.angularVelocityOmega + 3.2 / Math.max(0.1, this.state.momentOfInertiaI);
    this.state = {
      ...this.state,
      compressionPhase: 0.08,
      decompressionPulse: 1.0,
      torsionStrain: 0.12,
      angularDisplacementTheta: Math.max(-2.8, Math.min(2.8, this.state.angularDisplacementTheta + 0.55)),
      angularVelocityOmega: Math.max(-18, Math.min(18, impulseOmega)),
    };
    this.emit(true);
  }

  public buildHypertesseractSephirothPayload(encoderOrbId: number): HypertesseractSephirothLatticePayload {
    const hypercube4DVertices: Array<[number, number, number, number]> = [];
    for (let m = 0; m < 16; m++) {
      hypercube4DVertices.push([
        m & 1 ? 1 : -1,
        m & 2 ? 1 : -1,
        m & 4 ? 1 : -1,
        m & 8 ? 1 : -1,
      ]);
    }
    const cubedAxes: Array<[string, [number, number, number]]> = [
      ['+X', [2.4, 0, 0]],
      ['-X', [-2.4, 0, 0]],
      ['+Y', [0, 2.4, 0]],
      ['-Y', [0, -2.4, 0]],
      ['+Z', [0, 0, 2.4]],
      ['-Z', [0, 0, -2.4]],
    ];
    return {
      architecture: 'Hypertesseractal-Cubed-6-Orb-Sierpinski-Sephiroth-Lattice',
      hypercube4DVertices,
      cubed6OrbEncoders: cubedAxes.map(([axis, coords], idx) => ({
        axis,
        orbId: (encoderOrbId + idx * 42) % 256,
        coords,
      })),
      sephirothNodes: SEPHIROTH_NAMES.map((name, index) => ({
        name,
        index,
        coords: SEPHIROTH_COORDS[index],
      })),
      sierpinskiDepth: 4,
      beaconSyncedHz: this.state.fmBusHz,
      carrierMHz: this.state.fmCarrierMHz,
    };
  }

  public async loadEngramsFromDb(): Promise<MemoryEngramSummary[]> {
    try {
      const res = await fetch('/api/mining/engrams');
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.engrams)) {
          this.state = {
            ...this.state,
            engrams: data.engrams as MemoryEngramSummary[],
          };
          this.engramsLoaded = true;
          this.emit(true);
          return this.state.engrams;
        }
      }
    } catch {
      // keep local fallback
    }
    return this.state.engrams;
  }

  public async ensureEngramsLoaded(): Promise<void> {
    if (this.engramsLoaded) return;
    this.engramsLoaded = true;
    await this.loadEngramsFromDb();
  }

  public async encodeAndStoreEngram(params: {
    title: string;
    description: string;
    compressedPatternPrefix: string;
    hashRateHps: number;
    polynomialDegree: number;
    encoderOrbId: number;
  }): Promise<MemoryEngramSummary | null> {
    const latticePayload = this.buildHypertesseractSephirothPayload(params.encoderOrbId);
    const crystalHue =
      ((params.encoderOrbId / 256) * 0.6 + this.state.lorenzPercentile * 0.4) % 1;
    const seaFloorRadius = 3.8 + ((params.encoderOrbId * 17 + this.state.fastForwardHits) % 60) * 0.11;
    const seaFloorAngle = ((params.encoderOrbId * 137.508) % 360) * (Math.PI / 180);

    try {
      const res = await fetch('/api/mining/engrams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: params.title,
          description: params.description,
          crystalHue,
          seaFloorRadius,
          seaFloorAngle,
          compressedPatternPrefix: params.compressedPatternPrefix,
          hashRateHps: params.hashRateHps,
          polynomialDegree: params.polynomialDegree,
          lorenzPercentile: this.state.lorenzPercentile,
          torsionTensile: Number((this.state.torsionStrain * 10).toFixed(3)),
          timeCompressedMs: Math.max(12, Math.round(this.state.lorenzBatchMultiplier * 48)),
          encoderOrbId: params.encoderOrbId,
          latticePayload,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.engram) {
          const engram = data.engram as MemoryEngramSummary;
          this.state = {
            ...this.state,
            engrams: [...this.state.engrams.slice(-127), engram],
            selectedEngramId: engram.id,
          };
          this.emit(true);
          return engram;
        }
      }
    } catch {
      // ignore network failure cleanly
    }
    return null;
  }

  public async decodeEngramWithOrb(
    engramId: string | undefined,
    orbId: number
  ): Promise<DecodedEngramPayload | null> {
    try {
      const res = await fetch('/api/mining/engrams/decode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: engramId, orbId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.payload) {
          const decoded: DecodedEngramPayload = {
            id: String(data.id),
            decodedByOrbId: Number(data.decodedByOrbId ?? orbId),
            payload: data.payload as Record<string, unknown>,
            decodedAt: Date.now(),
          };
          this.state = {
            ...this.state,
            selectedEngramId: decoded.id,
            lastDecodedEngram: decoded,
          };
          this.emit(true);
          return decoded;
        }
      }
    } catch {
      // ignore decode error
    }
    return null;
  }
}

export const torsionLorenzEngine = new TorsionLorenzEngine();
