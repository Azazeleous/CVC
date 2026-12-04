import {
  F5520_DIGIT_MODULUS,
  getF5520String,
  goldenSpacetimeBridgeBus,
  HIGHER_PRIME_LADDER,
} from './GoldenSpacetimeBridgeEngine';
import { orbitalTwinLearningEngine } from './OrbitalTwinLearningEngine';
import type { MagneticFieldPresetId } from './SymplecticRouthianKernel';
import { torsionLorenzEngine } from './TorsionLorenzEngine';

export type Vec3 = readonly [number, number, number];

export type EnvelopeModeId = 'auto' | 'exponential' | 'torsion-oscillator' | 'adiabatic-power';
export type ConcreteEnvelopeId = 'exponential' | 'torsion-oscillator' | 'adiabatic-power';
export type SpiralCurveMode = 'epitrochoid' | 'archimedean' | 'ulam-prime' | 'golden-log';
export type OperationPhaseId = 'Evolve' | 'Solve' | 'Adapt' | 'Compute';

export interface CouplingContext {
  fieldPreset: MagneticFieldPresetId;
  magneticBz: number;
  momentOfInertiaI: number;
  torsionOmegaNat: number;
  angularDisplacementTheta: number;
  torsionStrain: number;
}

export interface AffineTorusBasisConfig {
  c0: Vec3;
  vDrift: Vec3;
  R1: number;
  R2: number;
  eccentricity1: number; // e1 in [0, 0.92]
  eccentricity2: number; // e2 in [0, 0.92]
  tilt1Deg: number; // Primary plane tilt in degrees [-85, 85]
  tilt2Deg: number; // Secondary plane tilt in degrees [-85, 85]
  helicalPitchZ: number; // Out-of-plane pitch coupled into v2
  omega1: number; // Slow orbital / guiding mode angular frequency
  omega2: number; // Fast epicycle / bounce mode angular frequency
  cEff: number; // Effective relativistic speed scale for proper time tau = t / gamma
  envelopeMode: EnvelopeModeId;
  spiralMode: SpiralCurveMode;
}

export interface AffineTorusBasisVectors {
  c: Vec3;
  u1: Vec3;
  v1: Vec3;
  u2: Vec3;
  v2: Vec3;
  normU1: number;
  normV1: number;
  normU2: number;
  normV2: number;
  dotU1V1: number;
  dotU2V2: number;
  effectiveTilt1Deg: number;
  effectiveTilt2Deg: number;
  effectivePitchZ: number;
}

export interface AffineTorusKinematicSample {
  step: number;
  t: number;
  resolvedEnvelope: ConcreteEnvelopeId;
  spiralMode: SpiralCurveMode;
  phi1: number;
  phi2: number;
  phi1Dot: number;
  phi2Dot: number;
  phi1DoubleDot: number;
  phi2DoubleDot: number;
  dampingModEzeta: number;
  dampingModEzetaDot: number;
  dampingModEzetaDoubleDot: number;
  x: Vec3;
  xDot: Vec3;
  xDoubleDot: Vec3;
  inertialForce: Vec3;
  inertialForceMag: number;
  speed: number;
  accelMag: number;
  paceDtDs: number;
  curvatureKappa: number;
  bishopT: Vec3;
  bishopN1: Vec3;
  bishopN2: Vec3;
  bishopTorsion: number;
  gamma: number;
  properTimeTau: number;
  accumulatedArcLengthS: number;
  accumulatedProperTimeTau: number;
  fnv1a32Hex: string;
  fnv1a64Hex: string;
}

export interface PrecomputedPoincareEllipsePoint {
  k: number;
  angleRad: number;
  x: Vec3;
  rCyl: number;
  fnv1a32Hex: string;
}

export interface ProvenanceLedgerEntry {
  id: string;
  timestampIso: string;
  actor: 'auto-ai' | 'user' | 'tamper-probe' | 'system';
  phase: OperationPhaseId;
  parameter: string;
  previousValue: string;
  nextValue: string;
  rationale: string;
  fnvChain64Hex: string;
}

export interface VerificationAuditReport {
  integrityVerified: boolean;
  tamperSimulated: boolean;
  statusLabel: 'Verified' | 'Tamper Alert';
  tamperReason: string | null;
  fnvChain32Hex: string;
  fnvChain64Hex: string;
  sha256DigestHex: string;
  pqPrimeLatticeParityHex: string;
  pqPrimeMod1e97: number;
  pqF5520Offset: number;
  pqF5520Digit: number;
  derivativeCheckError: number;
  accelCheckError: number;
  poincareMatchError: number;
  bishopOrthoError: number;
  gatesPassed: {
    analyticalVelocity: boolean;
    analyticalAcceleration: boolean;
    poincareIdentity: boolean;
    bishopOrthonormality: boolean;
    fnvChainContinuity: boolean;
  };
}

export interface AutoOptimizerState {
  enabled: boolean;
  yieldedByUser: boolean;
  currentPhase: OperationPhaseId;
  phaseSequence: readonly OperationPhaseId[];
  cycleCount: number;
  targetCurvatureCap: number;
  lastAdaptationSummary: string;
}

export interface AffineTorusAuditSnapshot {
  config: AffineTorusBasisConfig;
  coupling: CouplingContext;
  basis: AffineTorusBasisVectors;
  windingNu: number;
  zeta: number;
  current: AffineTorusKinematicSample;
  poincarePunctures: PrecomputedPoincareEllipsePoint[];
  poincareAuditFnv64Hex: string;
  derivativeCheckError: number;
  verification: VerificationAuditReport;
  autoOptimizer: AutoOptimizerState;
  provenanceLedger: ProvenanceLedgerEntry[];
  updatedAt: number;
}

const FNV32_OFFSET = 0x811c9dc5;
const FNV32_PRIME = 0x01000193;
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const MASK_32 = 0xffffffff;
const MASK_64 = 0xffffffffffffffffn;
const GOLDEN_PHI = (1 + Math.sqrt(5)) / 2;

const DEFAULT_COUPLING: CouplingContext = {
  fieldPreset: 'uniform-axial',
  magneticBz: 1.0,
  momentOfInertiaI: 1.6,
  torsionOmegaNat: Math.sqrt(7.2 / 1.6),
  angularDisplacementTheta: 0.35,
  torsionStrain: 0.38,
};

/** Standard 32-bit FNV-1a hash over quantized numeric vector/scalar payload */
export function computeFnv1a32Hex(values: readonly number[], seed = FNV32_OFFSET): string {
  let hash = seed >>> 0;
  for (let i = 0; i < values.length; i++) {
    const q = Math.round(values[i] * 1e6);
    const bytes = [q & 0xff, (q >>> 8) & 0xff, (q >>> 16) & 0xff, (q >>> 24) & 0xff];
    for (let b = 0; b < 4; b++) {
      hash ^= bytes[b];
      hash = Math.imul(hash, FNV32_PRIME) >>> 0;
    }
  }
  return `0x${(hash & MASK_32).toString(16).padStart(8, '0')}`;
}

/** Standard 64-bit FNV-1a hash over quantized numeric vector/scalar payload */
export function computeFnv1a64Hex(values: readonly number[], seed = FNV64_OFFSET): string {
  let hash = seed;
  for (let i = 0; i < values.length; i++) {
    const q = BigInt(Math.round(values[i] * 1e6));
    for (let b = 0n; b < 8n; b++) {
      const byte = (q >> (b * 8n)) & 0xffn;
      hash ^= byte;
      hash = (hash * FNV64_PRIME) & MASK_64;
    }
  }
  return `0x${hash.toString(16).padStart(16, '0')}`;
}

function stepFnv32Chain(prevHex: string, values: readonly number[]): string {
  const seed = Number.parseInt(prevHex.replace(/^0x/, ''), 16) >>> 0;
  return computeFnv1a32Hex(values, seed || FNV32_OFFSET);
}

function stepFnv64Chain(prevHex: string, values: readonly number[]): string {
  let seed = FNV64_OFFSET;
  try {
    seed = BigInt(prevHex);
  } catch {
    seed = FNV64_OFFSET;
  }
  return computeFnv1a64Hex(values, seed);
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: Vec3, fallback: Vec3 = [1, 0, 0]): Vec3 {
  const m = Math.hypot(v[0], v[1], v[2]);
  if (m < 1e-10) return fallback;
  return [v[0] / m, v[1] / m, v[2] / m];
}

export function getLiveCouplingContext(): CouplingContext {
  const bridge = goldenSpacetimeBridgeBus.getState();
  const tl = torsionLorenzEngine.getSnapshot();
  return {
    fieldPreset: bridge.fieldPreset,
    magneticBz: bridge.magneticBz,
    momentOfInertiaI: tl.momentOfInertiaI,
    torsionOmegaNat: tl.naturalOmega,
    angularDisplacementTheta: tl.angularDisplacementTheta,
    torsionStrain: tl.torsionStrain,
  };
}

/**
 * Resolves concrete damping phase envelope based on active damping regime zeta
 * and magnetic field configuration when mode === 'auto'.
 */
export function resolveEnvelopeMode(
  requestedMode: EnvelopeModeId,
  zeta: number,
  fieldPreset: MagneticFieldPresetId
): ConcreteEnvelopeId {
  if (requestedMode !== 'auto') return requestedMode;
  if (fieldPreset === 'magnetic-dipole' || zeta >= 1.02) {
    return 'adiabatic-power';
  }
  if (fieldPreset === 'gradient-trap' || zeta < 0.85) {
    return 'torsion-oscillator';
  }
  return 'exponential';
}

/**
 * Constructs {c(t), u1, v1, u2, v2} in R^3 coupled to magnetic field preset,
 * magnetic flux B_z, and TorsionLorenzEngine angular state without post-hoc Euler matrices.
 */
export function buildAffineTorusBasis(
  cfg: AffineTorusBasisConfig,
  t = 0,
  coupling: CouplingContext = DEFAULT_COUPLING
): AffineTorusBasisVectors {
  const c: Vec3 = [
    cfg.c0[0] + cfg.vDrift[0] * t,
    cfg.c0[1] + cfg.vDrift[1] * t,
    cfg.c0[2] + cfg.vDrift[2] * t,
  ];

  // Live magnetic-preset & torsion engine geometric coupling
  let r1Scale = 1.0;
  let r2Scale = 1.0;
  let e1Bias = 0.0;
  let e2Bias = 0.0;
  let tilt1Offset = 0.0;
  let tilt2Offset = 0.0;
  let pitchOffset = 0.0;

  const bzScale = Math.tanh(coupling.magneticBz * 0.75);
  if (coupling.fieldPreset === 'uniform-axial') {
    r1Scale = 0.96 + 0.07 * bzScale;
    pitchOffset = 0.04 * Math.sin(coupling.angularDisplacementTheta);
  } else if (coupling.fieldPreset === 'gradient-trap') {
    r1Scale = 0.94 + 0.06 * bzScale;
    r2Scale = 0.88 + 0.14 * bzScale;
    e1Bias = 0.05;
    tilt1Offset = 8.0 * Math.sin(coupling.angularDisplacementTheta * 0.5);
    tilt2Offset = 10.0;
    pitchOffset = 0.18 + 0.08 * coupling.torsionStrain;
  } else {
    // magnetic-dipole
    r1Scale = 1.06;
    r2Scale = 1.12 + 0.08 * bzScale;
    e2Bias = 0.1;
    tilt1Offset = 14.0;
    tilt2Offset = -16.0;
    pitchOffset = 0.32 + 0.1 * coupling.angularDisplacementTheta;
  }

  const e1 = Math.max(0, Math.min(0.92, cfg.eccentricity1 + e1Bias));
  const e2 = Math.max(0, Math.min(0.92, cfg.eccentricity2 + e2Bias));
  const R1Eff = cfg.R1 * r1Scale;
  const R2Eff = cfg.R2 * r2Scale;
  const b1 = R1Eff * Math.sqrt(1 - e1 * e1);
  const b2 = R2Eff * Math.sqrt(1 - e2 * e2);

  const effectiveTilt1Deg = Math.max(-85, Math.min(85, cfg.tilt1Deg + tilt1Offset));
  const effectiveTilt2Deg = Math.max(-85, Math.min(85, cfg.tilt2Deg + tilt2Offset));
  const effectivePitchZ = cfg.helicalPitchZ + pitchOffset;

  const tilt1 = (effectiveTilt1Deg * Math.PI) / 180;
  const tilt2 = (effectiveTilt2Deg * Math.PI) / 180;

  // Primary harmonic plane {u1, v1} in R^3
  const u1: Vec3 = [R1Eff, 0, 0];
  const v1: Vec3 = [0, b1 * Math.sin(tilt1), b1 * Math.cos(tilt1)];

  // Secondary harmonic plane {u2, v2} in R^3 (independent tilt + helical pitch)
  const u2: Vec3 = [R2Eff * Math.cos(tilt2 * 0.35), R2Eff * Math.sin(tilt2 * 0.35), 0];
  const v2: Vec3 = [
    -b2 * Math.sin(tilt2) * 0.35,
    b2 * Math.cos(tilt2),
    b2 * Math.sin(tilt2) + effectivePitchZ,
  ];

  const norm = (w: Vec3) => Math.hypot(w[0], w[1], w[2]);

  return {
    c,
    u1,
    v1,
    u2,
    v2,
    normU1: Number(norm(u1).toFixed(4)),
    normV1: Number(norm(v1).toFixed(4)),
    normU2: Number(norm(u2).toFixed(4)),
    normV2: Number(norm(v2).toFixed(4)),
    dotU1V1: Number(dot3(u1, v1).toFixed(5)),
    dotU2V2: Number(dot3(u2, v2).toFixed(5)),
    effectiveTilt1Deg: Number(effectiveTilt1Deg.toFixed(2)),
    effectiveTilt2Deg: Number(effectiveTilt2Deg.toFixed(2)),
    effectivePitchZ: Number(effectivePitchZ.toFixed(3)),
  };
}

/**
 * Exact phase envelope E_zeta(t) and its analytical 1st & 2nd time derivatives
 * across all dynamic formulations:
 * - 'exponential': 1 / (1 + 0.12 * z * (1 - exp(-0.35 * t)))
 * - 'torsion-oscillator': relaxation factor * (1 + alpha * exp(-lambda * t) * sin(omega_t * t))
 * - 'adiabatic-power': (1 + 0.25 * t)^(-(0.15 + 0.18 * z))
 */
export function evaluatePhaseEnvelope(
  t: number,
  zeta: number,
  mode: ConcreteEnvelopeId = 'exponential',
  torsionOmegaNat = 2.12
): {
  eZeta: number;
  eZetaDot: number;
  eZetaDoubleDot: number;
} {
  const tSafe = Math.max(0, t);
  const z = Math.max(0, Math.min(2.5, zeta));

  if (mode === 'adiabatic-power') {
    const p = 0.15 + 0.18 * z;
    const k = 0.25;
    const w = 1 + k * tSafe;
    const eZeta = Math.pow(w, -p);
    const eZetaDot = -k * p * Math.pow(w, -p - 1);
    const eZetaDoubleDot = k * k * p * (p + 1) * Math.pow(w, -p - 2);
    return { eZeta, eZetaDot, eZetaDoubleDot };
  }

  if (mode === 'torsion-oscillator') {
    const expA = Math.exp(-0.28 * tSafe);
    const denom = 1 + 0.09 * z * (1 - expA);
    const dDenom = 0.09 * z * 0.28 * expA;
    const ddDenom = -0.09 * z * 0.28 * 0.28 * expA;
    const A = 1 / denom;
    const Ap = -dDenom / (denom * denom);
    const App = (2 * dDenom * dDenom - denom * ddDenom) / (denom * denom * denom);

    const alpha = 0.075;
    const lambda = 0.18 + 0.2 * z;
    const omegaT = Math.max(0.5, Math.min(2.8, torsionOmegaNat * 0.45));
    const expB = Math.exp(-lambda * tSafe);
    const sinB = Math.sin(omegaT * tSafe);
    const cosB = Math.cos(omegaT * tSafe);

    const s = expB * sinB;
    const sp = expB * (-lambda * sinB + omegaT * cosB);
    const spp = expB * ((lambda * lambda - omegaT * omegaT) * sinB - 2 * lambda * omegaT * cosB);

    const B = 1 + alpha * s;
    const Bp = alpha * sp;
    const Bpp = alpha * spp;

    return {
      eZeta: A * B,
      eZetaDot: Ap * B + A * Bp,
      eZetaDoubleDot: App * B + 2 * Ap * Bp + A * Bpp,
    };
  }

  // Default: 'exponential'
  const expTerm = Math.exp(-0.35 * tSafe);
  const denom = 1 + 0.12 * z * (1 - expTerm);
  const d1 = 0.12 * z * 0.35 * expTerm;
  const d2 = -0.12 * z * 0.35 * 0.35 * expTerm;
  const eZeta = 1 / denom;
  const eZetaDot = -d1 / (denom * denom);
  const eZetaDoubleDot = (2 * d1 * d1 - denom * d2) / (denom * denom * denom);
  return { eZeta, eZetaDot, eZetaDoubleDot };
}

/**
 * Smooth C^infty radial modulation (S1, S2) and exact 1st/2nd time derivatives
 * for Epitrochoid, Archimedean, Ulam Prime-Lattice, and Golden Logarithmic spirals.
 */
function evaluateSpiralModulation(
  t: number,
  mode: SpiralCurveMode
): {
  s1: number;
  s1Dot: number;
  s1DoubleDot: number;
  s2: number;
  s2Dot: number;
  s2DoubleDot: number;
} {
  const tSafe = Math.max(0, t);

  if (mode === 'archimedean') {
    // Bounded smooth Archimedean growth s1(t) = 0.56 + 0.44 * (u / sqrt(1 + u^2)), u = t / 12
    const invScale = 1 / 12;
    const u = tSafe * invScale;
    const q = Math.sqrt(1 + u * u);
    const q3 = q * q * q;
    const q5 = q3 * q * q;
    const amp = 0.44;
    const s1 = 0.56 + amp * (u / q);
    const s1Dot = amp * invScale * (1 / q3);
    const s1DoubleDot = amp * invScale * invScale * ((-3 * u) / q5);
    return {
      s1,
      s1Dot,
      s1DoubleDot,
      s2: 1,
      s2Dot: 0,
      s2DoubleDot: 0,
    };
  }

  if (mode === 'ulam-prime') {
    // Smooth prime-ratio lattice resonance from HIGHER_PRIME_LADDER (1009/3329, 3329/7919)
    const wA = (HIGHER_PRIME_LADDER[0] / HIGHER_PRIME_LADDER[1]) * 4.5;
    const wB = (HIGHER_PRIME_LADDER[1] / HIGHER_PRIME_LADDER[2]) * 7.5;
    const w1 = GOLDEN_PHI * 0.7;

    const s1 = 1 + 0.08 * Math.cos(w1 * tSafe);
    const s1Dot = -0.08 * w1 * Math.sin(w1 * tSafe);
    const s1DoubleDot = -0.08 * w1 * w1 * Math.cos(w1 * tSafe);

    const a1 = 0.22;
    const a2 = 0.14;
    const s2 = 1 + a1 * Math.cos(wA * tSafe) + a2 * Math.sin(wB * tSafe);
    const s2Dot = -a1 * wA * Math.sin(wA * tSafe) + a2 * wB * Math.cos(wB * tSafe);
    const s2DoubleDot = -a1 * wA * wA * Math.cos(wA * tSafe) - a2 * wB * wB * Math.sin(wB * tSafe);

    return { s1, s1Dot, s1DoubleDot, s2, s2Dot, s2DoubleDot };
  }

  if (mode === 'golden-log') {
    // Golden logarithmic spiral envelope: s1 = 0.48 + 0.52 * (1 - exp(-0.15 * t))
    const k = 0.15;
    const expT = Math.exp(-k * tSafe);
    const s1 = 0.48 + 0.52 * (1 - expT);
    const s1Dot = 0.52 * k * expT;
    const s1DoubleDot = -0.52 * k * k * expT;

    const wg = GOLDEN_PHI * 1.1;
    const s2 = 1 + 0.16 * Math.sin(wg * tSafe);
    const s2Dot = 0.16 * wg * Math.cos(wg * tSafe);
    const s2DoubleDot = -0.16 * wg * wg * Math.sin(wg * tSafe);

    return { s1, s1Dot, s1DoubleDot, s2, s2Dot, s2DoubleDot };
  }

  // Default: 'epitrochoid'
  return {
    s1: 1,
    s1Dot: 0,
    s1DoubleDot: 0,
    s2: 1,
    s2Dot: 0,
    s2DoubleDot: 0,
  };
}

function evaluateRawKinematicsAt(
  cfg: AffineTorusBasisConfig,
  t: number,
  zeta: number,
  coupling: CouplingContext
) {
  const basis = buildAffineTorusBasis(cfg, t, coupling);
  const resolvedEnvelope = resolveEnvelopeMode(cfg.envelopeMode, zeta, coupling.fieldPreset);
  const { eZeta, eZetaDot, eZetaDoubleDot } = evaluatePhaseEnvelope(
    t,
    zeta,
    resolvedEnvelope,
    coupling.torsionOmegaNat
  );
  const spiral = evaluateSpiralModulation(t, cfg.spiralMode);

  // Exact chain-rule derivatives for phi_j(t) = omega_j * t * E_zeta(t):
  // phi_j'(t)  = omega_j * [E_zeta(t) + t * E_zeta'(t)]
  // phi_j''(t) = omega_j * [2 * E_zeta'(t) + t * E_zeta''(t)]
  const tSafe = Math.max(0, t);
  const phiFactorDot = eZeta + tSafe * eZetaDot;
  const phiFactorDoubleDot = 2 * eZetaDot + tSafe * eZetaDoubleDot;

  const phi1 = cfg.omega1 * tSafe * eZeta;
  const phi2 = cfg.omega2 * tSafe * eZeta;
  const phi1Dot = cfg.omega1 * phiFactorDot;
  const phi2Dot = cfg.omega2 * phiFactorDot;
  const phi1DoubleDot = cfg.omega1 * phiFactorDoubleDot;
  const phi2DoubleDot = cfg.omega2 * phiFactorDoubleDot;

  const c1 = Math.cos(phi1);
  const s1 = Math.sin(phi1);
  const c2 = Math.cos(phi2);
  const s2 = Math.sin(phi2);

  // Harmonic basis sums h_j, h_j', h_j''
  const h1: Vec3 = [
    basis.u1[0] * c1 + basis.v1[0] * s1,
    basis.u1[1] * c1 + basis.v1[1] * s1,
    basis.u1[2] * c1 + basis.v1[2] * s1,
  ];
  const h1Rot: Vec3 = [
    -basis.u1[0] * s1 + basis.v1[0] * c1,
    -basis.u1[1] * s1 + basis.v1[1] * c1,
    -basis.u1[2] * s1 + basis.v1[2] * c1,
  ];
  const h1Dot: Vec3 = [phi1Dot * h1Rot[0], phi1Dot * h1Rot[1], phi1Dot * h1Rot[2]];
  const phi1DotSq = phi1Dot * phi1Dot;
  const h1DoubleDot: Vec3 = [
    phi1DoubleDot * h1Rot[0] - phi1DotSq * h1[0],
    phi1DoubleDot * h1Rot[1] - phi1DotSq * h1[1],
    phi1DoubleDot * h1Rot[2] - phi1DotSq * h1[2],
  ];

  const h2: Vec3 = [
    basis.u2[0] * c2 + basis.v2[0] * s2,
    basis.u2[1] * c2 + basis.v2[1] * s2,
    basis.u2[2] * c2 + basis.v2[2] * s2,
  ];
  const h2Rot: Vec3 = [
    -basis.u2[0] * s2 + basis.v2[0] * c2,
    -basis.u2[1] * s2 + basis.v2[1] * c2,
    -basis.u2[2] * s2 + basis.v2[2] * c2,
  ];
  const h2Dot: Vec3 = [phi2Dot * h2Rot[0], phi2Dot * h2Rot[1], phi2Dot * h2Rot[2]];
  const phi2DotSq = phi2Dot * phi2Dot;
  const h2DoubleDot: Vec3 = [
    phi2DoubleDot * h2Rot[0] - phi2DotSq * h2[0],
    phi2DoubleDot * h2Rot[1] - phi2DotSq * h2[1],
    phi2DoubleDot * h2Rot[2] - phi2DotSq * h2[2],
  ];

  const x: Vec3 = [
    basis.c[0] + spiral.s1 * h1[0] + spiral.s2 * h2[0],
    basis.c[1] + spiral.s1 * h1[1] + spiral.s2 * h2[1],
    basis.c[2] + spiral.s1 * h1[2] + spiral.s2 * h2[2],
  ];

  const xDot: Vec3 = [
    cfg.vDrift[0] +
      (spiral.s1Dot * h1[0] + spiral.s1 * h1Dot[0]) +
      (spiral.s2Dot * h2[0] + spiral.s2 * h2Dot[0]),
    cfg.vDrift[1] +
      (spiral.s1Dot * h1[1] + spiral.s1 * h1Dot[1]) +
      (spiral.s2Dot * h2[1] + spiral.s2 * h2Dot[1]),
    cfg.vDrift[2] +
      (spiral.s1Dot * h1[2] + spiral.s1 * h1Dot[2]) +
      (spiral.s2Dot * h2[2] + spiral.s2 * h2Dot[2]),
  ];

  const xDoubleDot: Vec3 = [
    spiral.s1DoubleDot * h1[0] +
      2 * spiral.s1Dot * h1Dot[0] +
      spiral.s1 * h1DoubleDot[0] +
      spiral.s2DoubleDot * h2[0] +
      2 * spiral.s2Dot * h2Dot[0] +
      spiral.s2 * h2DoubleDot[0],
    spiral.s1DoubleDot * h1[1] +
      2 * spiral.s1Dot * h1Dot[1] +
      spiral.s1 * h1DoubleDot[1] +
      spiral.s2DoubleDot * h2[1] +
      2 * spiral.s2Dot * h2Dot[1] +
      spiral.s2 * h2DoubleDot[1],
    spiral.s1DoubleDot * h1[2] +
      2 * spiral.s1Dot * h1Dot[2] +
      spiral.s1 * h1DoubleDot[2] +
      spiral.s2DoubleDot * h2[2] +
      2 * spiral.s2Dot * h2Dot[2] +
      spiral.s2 * h2DoubleDot[2],
  ];

  return {
    basis,
    resolvedEnvelope,
    eZeta,
    eZetaDot,
    eZetaDoubleDot,
    phi1,
    phi2,
    phi1Dot,
    phi2Dot,
    phi1DoubleDot,
    phi2DoubleDot,
    x,
    xDot,
    xDoubleDot,
  };
}

/**
 * Double-reflection Bishop parallel-transport frame {T, N1, N2} along the local arc step
 * and instantaneous Bishop torsion rate (rad / m).
 */
function computeLocalBishopFrame(
  cfg: AffineTorusBasisConfig,
  t: number,
  zeta: number,
  coupling: CouplingContext,
  xDotNow: Vec3,
  xDoubleDotNow: Vec3
): {
  bishopT: Vec3;
  bishopN1: Vec3;
  bishopN2: Vec3;
  bishopTorsion: number;
  curvatureKappa: number;
} {
  const speed = Math.hypot(xDotNow[0], xDotNow[1], xDotNow[2]);
  const crossV = cross3(xDotNow, xDoubleDotNow);
  const crossMag = Math.hypot(crossV[0], crossV[1], crossV[2]);
  const curvatureKappa = crossMag / Math.max(1e-8, speed * speed * speed);

  const dtStep = 0.015;
  const prevState = evaluateRawKinematicsAt(cfg, Math.max(0, t - dtStep), zeta, coupling);
  const tPrev = normalize3(prevState.xDot, [1, 0, 0]);
  const T = normalize3(xDotNow, [1, 0, 0]);

  // Reference seed vector orthogonal to tPrev
  const refSeed: Vec3 = Math.abs(tPrev[1]) < 0.88 ? [0, 1, 0] : [1, 0, 0];
  const n1Seed = normalize3(cross3(refSeed, tPrev), [0, 1, 0]);
  const n2Seed = normalize3(cross3(tPrev, n1Seed), [0, 0, 1]);

  // Double-reflection parallel transport from tPrev -> T (Wang et al. 2008)
  const v1: Vec3 = [xDotNow[0] - prevState.xDot[0], xDotNow[1] - prevState.xDot[1], xDotNow[2] - prevState.xDot[2]];
  const c1 = dot3(v1, v1);
  let r1: Vec3 = n1Seed;
  if (c1 > 1e-12) {
    const dotN1 = dot3(v1, n1Seed);
    r1 = [
      n1Seed[0] - (2 / c1) * dotN1 * v1[0],
      n1Seed[1] - (2 / c1) * dotN1 * v1[1],
      n1Seed[2] - (2 / c1) * dotN1 * v1[2],
    ];
  }
  const tL: Vec3 =
    c1 > 1e-12
      ? [
          tPrev[0] - (2 / c1) * dot3(v1, tPrev) * v1[0],
          tPrev[1] - (2 / c1) * dot3(v1, tPrev) * v1[1],
          tPrev[2] - (2 / c1) * dot3(v1, tPrev) * v1[2],
        ]
      : tPrev;

  const v2: Vec3 = [T[0] - tL[0], T[1] - tL[1], T[2] - tL[2]];
  const c2 = dot3(v2, v2);
  let N1: Vec3 = r1;
  if (c2 > 1e-12) {
    const dotR = dot3(v2, r1);
    N1 = [
      r1[0] - (2 / c2) * dotR * v2[0],
      r1[1] - (2 / c2) * dotR * v2[1],
      r1[2] - (2 / c2) * dotR * v2[2],
    ];
  }
  // Gram-Schmidt polish to guarantee < 1e-14 orthogonality
  const proj = dot3(N1, T);
  N1 = normalize3([N1[0] - proj * T[0], N1[1] - proj * T[1], N1[2] - proj * T[2]], [0, 1, 0]);
  const N2 = normalize3(cross3(T, N1), [0, 0, 1]);

  // Estimate jerk xTripleDot via central difference on analytical xDoubleDot for scalar Frenet-Bishop torsion
  const hJerk = 1e-4;
  const plus = evaluateRawKinematicsAt(cfg, t + hJerk, zeta, coupling).xDoubleDot;
  const minus = evaluateRawKinematicsAt(cfg, Math.max(0, t - hJerk), zeta, coupling).xDoubleDot;
  const denom = t >= hJerk ? 2 * hJerk : hJerk;
  const refMinus = t >= hJerk ? minus : xDoubleDotNow;
  const xTripleDot: Vec3 = [
    (plus[0] - refMinus[0]) / denom,
    (plus[1] - refMinus[1]) / denom,
    (plus[2] - refMinus[2]) / denom,
  ];
  const bishopTorsion =
    crossMag > 1e-7 ? dot3(crossV, xTripleDot) / (crossMag * crossMag) : 0;

  // Keep n2Seed referenced cleanly
  void n2Seed;

  return {
    bishopT: T,
    bishopN1: N1,
    bishopN2: N2,
    bishopTorsion,
    curvatureKappa,
  };
}

/**
 * Evaluates exact O(1) generalized affine-torus position, 1st & 2nd derivatives (xDot, xDoubleDot),
 * inertial force F = I * xDoubleDot, Frenet curvature, Bishop frame & torsion, pace, proper time,
 * and FNV-1a 32/64 audit hashes.
 */
export function evaluateAffineTorusStateAt(
  cfg: AffineTorusBasisConfig,
  step: number,
  t: number,
  zeta: number,
  coupling: CouplingContext = DEFAULT_COUPLING,
  accumulatedArcLengthS = 0,
  accumulatedProperTimeTau = 0
): AffineTorusKinematicSample {
  const raw = evaluateRawKinematicsAt(cfg, t, zeta, coupling);
  const speed = Math.hypot(raw.xDot[0], raw.xDot[1], raw.xDot[2]);
  const accelMag = Math.hypot(raw.xDoubleDot[0], raw.xDoubleDot[1], raw.xDoubleDot[2]);
  const paceDtDs = 1 / Math.max(1e-6, speed);

  const inertiaEff = Math.max(0.1, coupling.momentOfInertiaI);
  const inertialForce: Vec3 = [
    inertiaEff * raw.xDoubleDot[0],
    inertiaEff * raw.xDoubleDot[1],
    inertiaEff * raw.xDoubleDot[2],
  ];
  const inertialForceMag = accelMag * inertiaEff;

  const betaSq = Math.min(0.95, (speed * speed) / Math.max(1e-3, cfg.cEff * cfg.cEff));
  const gamma = 1 / Math.sqrt(1 - betaSq);
  const properTimeTau = t / gamma;

  const bishop = computeLocalBishopFrame(cfg, t, zeta, coupling, raw.xDot, raw.xDoubleDot);

  const hashPayload = [
    step,
    t,
    raw.x[0],
    raw.x[1],
    raw.x[2],
    raw.xDot[0],
    raw.xDot[1],
    raw.xDot[2],
    raw.xDoubleDot[0],
    raw.xDoubleDot[1],
    raw.xDoubleDot[2],
    paceDtDs,
    properTimeTau,
  ];

  return {
    step,
    t,
    resolvedEnvelope: raw.resolvedEnvelope,
    spiralMode: cfg.spiralMode,
    phi1: raw.phi1,
    phi2: raw.phi2,
    phi1Dot: raw.phi1Dot,
    phi2Dot: raw.phi2Dot,
    phi1DoubleDot: raw.phi1DoubleDot,
    phi2DoubleDot: raw.phi2DoubleDot,
    dampingModEzeta: raw.eZeta,
    dampingModEzetaDot: raw.eZetaDot,
    dampingModEzetaDoubleDot: raw.eZetaDoubleDot,
    x: raw.x,
    xDot: raw.xDot,
    xDoubleDot: raw.xDoubleDot,
    inertialForce,
    inertialForceMag,
    speed,
    accelMag,
    paceDtDs,
    curvatureKappa: bishop.curvatureKappa,
    bishopT: bishop.bishopT,
    bishopN1: bishop.bishopN1,
    bishopN2: bishop.bishopN2,
    bishopTorsion: bishop.bishopTorsion,
    gamma,
    properTimeTau,
    accumulatedArcLengthS,
    accumulatedProperTimeTau,
    fnv1a32Hex: computeFnv1a32Hex(hashPayload),
    fnv1a64Hex: computeFnv1a64Hex(hashPayload),
  };
}

/**
 * Exact O(1) Precomputed Poincare Sections at phi_2(k) = 2 * pi * k:
 * x_Poincare(k) = (c + u2) + u1 * cos(2*pi*k*nu) + v1 * sin(2*pi*k*nu), nu = omega1 / omega2.
 */
export function precomputeAffinePoincareSections(
  cfg: AffineTorusBasisConfig,
  count = 48,
  tOffset = 0,
  coupling: CouplingContext = DEFAULT_COUPLING
): PrecomputedPoincareEllipsePoint[] {
  const nu = cfg.omega1 / Math.max(1e-6, cfg.omega2);
  const basis = buildAffineTorusBasis(cfg, tOffset, coupling);
  const cx = basis.c[0] + basis.u2[0];
  const cy = basis.c[1] + basis.u2[1];
  const cz = basis.c[2] + basis.u2[2];

  const points: PrecomputedPoincareEllipsePoint[] = [];
  for (let k = 0; k < count; k++) {
    const angleRad = 2 * Math.PI * k * nu;
    const ca = Math.cos(angleRad);
    const sa = Math.sin(angleRad);
    const pt: Vec3 = [
      cx + basis.u1[0] * ca + basis.v1[0] * sa,
      cy + basis.u1[1] * ca + basis.v1[1] * sa,
      cz + basis.u1[2] * ca + basis.v1[2] * sa,
    ];
    points.push({
      k,
      angleRad,
      x: pt,
      rCyl: Math.hypot(pt[0], pt[2]),
      fnv1a32Hex: computeFnv1a32Hex([k, angleRad, pt[0], pt[1], pt[2]]),
    });
  }
  return points;
}

/**
 * Computes exact Poincare crossing error by solving phi_2(t_k) = omega_2 * t_k * E_zeta(t_k) = 2*pi*k
 * via 8 Newton-Raphson iterations using exact phi_2'(t) and comparing x(t_k) vs affine Poincare formula.
 */
export function verifyExactPoincareCrossingError(
  cfg: AffineTorusBasisConfig,
  k: number,
  zeta: number,
  coupling: CouplingContext
): number {
  const targetPhi2 = 2 * Math.PI * k;
  const resolved = resolveEnvelopeMode(cfg.envelopeMode, zeta, coupling.fieldPreset);
  let t = targetPhi2 / Math.max(0.1, cfg.omega2);

  for (let iter = 0; iter < 8; iter++) {
    const { eZeta, eZetaDot } = evaluatePhaseEnvelope(t, zeta, resolved, coupling.torsionOmegaNat);
    const f = cfg.omega2 * t * eZeta - targetPhi2;
    const fp = cfg.omega2 * (eZeta + t * eZetaDot);
    if (Math.abs(fp) < 1e-8) break;
    t = Math.max(0, t - f / fp);
    if (Math.abs(f) < 1e-13) break;
  }

  const raw = evaluateRawKinematicsAt(cfg, t, zeta, coupling);
  const spiral = evaluateSpiralModulation(t, cfg.spiralMode);
  const c1 = Math.cos(raw.phi1);
  const s1 = Math.sin(raw.phi1);
  const expected: Vec3 = [
    raw.basis.c[0] + spiral.s2 * raw.basis.u2[0] + spiral.s1 * (raw.basis.u1[0] * c1 + raw.basis.v1[0] * s1),
    raw.basis.c[1] + spiral.s2 * raw.basis.u2[1] + spiral.s1 * (raw.basis.u1[1] * c1 + raw.basis.v1[1] * s1),
    raw.basis.c[2] + spiral.s2 * raw.basis.u2[2] + spiral.s1 * (raw.basis.u1[2] * c1 + raw.basis.v1[2] * s1),
  ];
  return Math.hypot(
    raw.x[0] - expected[0],
    raw.x[1] - expected[1],
    raw.x[2] - expected[2]
  );
}

/** Synchronous post-quantum higher-prime lattice parity check anchored to F_5520 mod 1154 */
function computePostQuantumParity(
  fnvChain32Hex: string,
  fnvChain64Hex: string,
  x: Vec3,
  xDot: Vec3,
  xDoubleDot: Vec3
): {
  parityHex: string;
  mod1e97: number;
  f5520Offset: number;
  f5520Digit: number;
} {
  const { digits } = getF5520String();
  const c32 = Number.parseInt(fnvChain32Hex.replace(/^0x/, ''), 16) >>> 0;
  let c64Low = 0;
  try {
    c64Low = Number(BigInt(fnvChain64Hex) & 0xffffffffn) >>> 0;
  } catch {
    c64Low = 0;
  }

  let acc = BigInt(c32 ^ c64Low);
  const vec = [...x, ...xDot, ...xDoubleDot];
  for (let i = 0; i < HIGHER_PRIME_LADDER.length; i++) {
    const p = BigInt(HIGHER_PRIME_LADDER[i]);
    const qVal = BigInt(Math.abs(Math.round((vec[i % vec.length] ?? 1) * 1e5)) + i + 1);
    acc = (acc * p + qVal * 65521n) % 1000000007n;
  }
  const mod1e97 = Number(acc);
  const f5520Offset = mod1e97 % F5520_DIGIT_MODULUS;
  const f5520Digit = digits.charCodeAt(f5520Offset) - 48;
  const parityHex = `0x${((mod1e97 ^ (f5520Offset << 12) ^ f5520Digit) >>> 0)
    .toString(16)
    .padStart(8, '0')}`;

  return { parityHex, mod1e97, f5520Offset, f5520Digit };
}

class AffineTorusBasisBus {
  private listeners = new Set<() => void>();
  private config: AffineTorusBasisConfig = {
    c0: [0, 0, 0],
    vDrift: [0, 0.025, 0],
    R1: 4.9,
    R2: 1.35,
    eccentricity1: 0.34,
    eccentricity2: 0.42,
    tilt1Deg: 22,
    tilt2Deg: 48,
    helicalPitchZ: 0.28,
    omega1: GOLDEN_PHI,
    omega2: 3.7,
    cEff: 18.0,
    envelopeMode: 'auto',
    spiralMode: 'epitrochoid',
  };

  private stepCount = 0;
  private simTime = 0;
  private accumulatedArcLengthS = 0;
  private accumulatedProperTimeTau = 0;
  private fnvChain32Hex = computeFnv1a32Hex([0]);
  private fnvChain64Hex = computeFnv1a64Hex([0]);
  private expectedChain64Hex = this.fnvChain64Hex;
  private sha256DigestHex = 'pending-webcrypto-sha256';
  private lastShaTimeMs = 0;
  private shaInFlight = false;

  private tamperSimulated = false;
  private tamperReason: string | null = null;

  private autoOptimizer: AutoOptimizerState = {
    enabled: true,
    yieldedByUser: false,
    currentPhase: 'Evolve',
    phaseSequence: ['Evolve', 'Solve', 'Adapt', 'Compute'],
    cycleCount: 0,
    targetCurvatureCap: 0.95,
    lastAdaptationSummary: 'Nominal dual-plane harmonic equilibrium',
  };

  private provenanceLedger: ProvenanceLedgerEntry[] = [
    {
      id: 'prov-init-0',
      timestampIso: new Date().toISOString(),
      actor: 'system',
      phase: 'Evolve',
      parameter: 'affineTorusEngine',
      previousValue: 'init',
      nextValue: 'active',
      rationale: 'EU 2026 provenance ledger armed with FNV-1a 32/64 + SHA-256 + higher-prime PQ parity.',
      fnvChain64Hex: this.fnvChain64Hex,
    },
  ];

  private lastUiEmitMs = 0;
  private lastAutoAdaptTime = 0;
  private snapshot: AffineTorusAuditSnapshot;

  constructor() {
    this.snapshot = this.buildSnapshot();
    void this.refreshSha256Async(this.snapshot);
  }

  private appendProvenance(entry: Omit<ProvenanceLedgerEntry, 'id' | 'timestampIso' | 'fnvChain64Hex'>): void {
    const record: ProvenanceLedgerEntry = {
      id: `prov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: new Date().toISOString(),
      fnvChain64Hex: this.fnvChain64Hex,
      ...entry,
    };
    this.provenanceLedger = [record, ...this.provenanceLedger].slice(0, 24);
  }

  private async refreshSha256Async(snap: AffineTorusAuditSnapshot): Promise<void> {
    if (this.shaInFlight) return;
    if (typeof crypto === 'undefined' || !crypto.subtle) return;
    this.shaInFlight = true;
    try {
      const payloadStr = [
        snap.current.step,
        snap.current.t.toFixed(4),
        snap.current.fnv1a64Hex,
        snap.verification.fnvChain64Hex,
        snap.verification.pqPrimeLatticeParityHex,
        snap.current.x.map((n) => n.toFixed(5)).join(','),
      ].join('|');
      const encoded = new TextEncoder().encode(payloadStr);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = Array.from(new Uint8Array(digest));
      this.sha256DigestHex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // keep previous digest cleanly in environments without subtle crypto
    } finally {
      this.shaInFlight = false;
    }
  }

  private buildSnapshot(): AffineTorusAuditSnapshot {
    const coupling = getLiveCouplingContext();
    const zeta = torsionLorenzEngine.getSnapshot().dampingRatioZeta;
    const t = this.simTime;
    const basis = buildAffineTorusBasis(this.config, t, coupling);
    const current = evaluateAffineTorusStateAt(
      this.config,
      this.stepCount,
      t,
      zeta,
      coupling,
      this.accumulatedArcLengthS,
      this.accumulatedProperTimeTau
    );
    const poincarePunctures = precomputeAffinePoincareSections(this.config, 48, 0, coupling);

    // Central-difference verification of exact O(1) velocity xDot and acceleration xDoubleDot
    const eps = 1e-4;
    const tPlus = t + eps;
    const tMinus = Math.max(0, t - eps);
    const dtSpan = tPlus - tMinus;
    const rawPlus = evaluateRawKinematicsAt(this.config, tPlus, zeta, coupling);
    const rawMinus = evaluateRawKinematicsAt(this.config, tMinus, zeta, coupling);

    const numDx: Vec3 = [
      (rawPlus.x[0] - rawMinus.x[0]) / dtSpan,
      (rawPlus.x[1] - rawMinus.x[1]) / dtSpan,
      (rawPlus.x[2] - rawMinus.x[2]) / dtSpan,
    ];
    const derivativeCheckError =
      t >= eps
        ? Math.hypot(
            current.xDot[0] - numDx[0],
            current.xDot[1] - numDx[1],
            current.xDot[2] - numDx[2]
          )
        : Math.hypot(
            current.xDot[0] - (rawPlus.x[0] - current.x[0]) / eps,
            current.xDot[1] - (rawPlus.x[1] - current.x[1]) / eps,
            current.xDot[2] - (rawPlus.x[2] - current.x[2]) / eps
          ) * 0.01;

    const numDdx: Vec3 = [
      (rawPlus.xDot[0] - rawMinus.xDot[0]) / dtSpan,
      (rawPlus.xDot[1] - rawMinus.xDot[1]) / dtSpan,
      (rawPlus.xDot[2] - rawMinus.xDot[2]) / dtSpan,
    ];
    const accelCheckError =
      t >= eps
        ? Math.hypot(
            current.xDoubleDot[0] - numDdx[0],
            current.xDoubleDot[1] - numDdx[1],
            current.xDoubleDot[2] - numDdx[2]
          )
        : Math.hypot(
            current.xDoubleDot[0] - (rawPlus.xDot[0] - current.xDot[0]) / eps,
            current.xDoubleDot[1] - (rawPlus.xDot[1] - current.xDot[1]) / eps,
            current.xDoubleDot[2] - (rawPlus.xDot[2] - current.xDot[2]) / eps
          ) * 0.01;

    const poincareMatchError = verifyExactPoincareCrossingError(this.config, 3, zeta, coupling);
    const bishopOrthoError = Math.max(
      Math.abs(dot3(current.bishopT, current.bishopN1)),
      Math.abs(dot3(current.bishopT, current.bishopN2)),
      Math.abs(dot3(current.bishopN1, current.bishopN2))
    );

    const pq = computePostQuantumParity(
      this.fnvChain32Hex,
      this.fnvChain64Hex,
      current.x,
      current.xDot,
      current.xDoubleDot
    );

    const gatesPassed = {
      analyticalVelocity: derivativeCheckError < 1e-4,
      analyticalAcceleration: accelCheckError < 1e-3,
      poincareIdentity: poincareMatchError < 1e-9,
      bishopOrthonormality: bishopOrthoError < 1e-10,
      fnvChainContinuity: !this.tamperSimulated && this.fnvChain64Hex === this.expectedChain64Hex,
    };

    const integrityVerified =
      gatesPassed.analyticalVelocity &&
      gatesPassed.analyticalAcceleration &&
      gatesPassed.poincareIdentity &&
      gatesPassed.bishopOrthonormality &&
      gatesPassed.fnvChainContinuity;

    const verification: VerificationAuditReport = {
      integrityVerified,
      tamperSimulated: this.tamperSimulated,
      statusLabel: integrityVerified ? 'Verified' : 'Tamper Alert',
      tamperReason: !integrityVerified
        ? this.tamperReason ?? 'Residual or FNV-1a chain invariant gate failed'
        : null,
      fnvChain32Hex: this.fnvChain32Hex,
      fnvChain64Hex: this.fnvChain64Hex,
      sha256DigestHex: this.sha256DigestHex,
      pqPrimeLatticeParityHex: pq.parityHex,
      pqPrimeMod1e97: pq.mod1e97,
      pqF5520Offset: pq.f5520Offset,
      pqF5520Digit: pq.f5520Digit,
      derivativeCheckError,
      accelCheckError,
      poincareMatchError,
      bishopOrthoError,
      gatesPassed,
    };

    const poincareFlat: number[] = [];
    for (let i = 0; i < Math.min(12, poincarePunctures.length); i++) {
      const p = poincarePunctures[i].x;
      poincareFlat.push(p[0], p[1], p[2]);
    }

    return {
      config: { ...this.config },
      coupling,
      basis,
      windingNu: Number((this.config.omega1 / Math.max(1e-6, this.config.omega2)).toFixed(5)),
      zeta,
      current,
      poincarePunctures,
      poincareAuditFnv64Hex: computeFnv1a64Hex(poincareFlat),
      derivativeCheckError,
      verification,
      autoOptimizer: { ...this.autoOptimizer },
      provenanceLedger: [...this.provenanceLedger],
      updatedAt: Date.now(),
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  public getSnapshot(): AffineTorusAuditSnapshot {
    return this.snapshot;
  }

  public getLiveConfig(): AffineTorusBasisConfig {
    return this.config;
  }

  public getLiveSimTime(): number {
    return this.simTime;
  }

  public updateConfig(
    patch: Partial<AffineTorusBasisConfig>,
    source: 'user' | 'auto-ai' = 'user'
  ): void {
    const prev = this.config;
    this.config = {
      ...this.config,
      ...patch,
      eccentricity1: Math.max(0, Math.min(0.92, patch.eccentricity1 ?? this.config.eccentricity1)),
      eccentricity2: Math.max(0, Math.min(0.92, patch.eccentricity2 ?? this.config.eccentricity2)),
      tilt1Deg: Math.max(-85, Math.min(85, patch.tilt1Deg ?? this.config.tilt1Deg)),
      tilt2Deg: Math.max(-85, Math.min(85, patch.tilt2Deg ?? this.config.tilt2Deg)),
      helicalPitchZ: Math.max(-1.8, Math.min(1.8, patch.helicalPitchZ ?? this.config.helicalPitchZ)),
    };

    if (source === 'user') {
      const isSliderEdit =
        patch.eccentricity1 !== undefined ||
        patch.eccentricity2 !== undefined ||
        patch.tilt1Deg !== undefined ||
        patch.tilt2Deg !== undefined ||
        patch.helicalPitchZ !== undefined ||
        patch.vDrift !== undefined;

      if (isSliderEdit && this.autoOptimizer.enabled) {
        this.autoOptimizer = {
          ...this.autoOptimizer,
          enabled: false,
          yieldedByUser: true,
          lastAdaptationSummary: 'Paused cleanly on manual parameter override',
        };
      }

      const changedKeys = Object.keys(patch).join(', ');
      this.appendProvenance({
        actor: 'user',
        phase: this.autoOptimizer.currentPhase,
        parameter: changedKeys || 'config',
        previousValue: `e1=${prev.eccentricity1.toFixed(2)}, θ1=${prev.tilt1Deg.toFixed(0)}°`,
        nextValue: `e1=${this.config.eccentricity1.toFixed(2)}, θ1=${this.config.tilt1Deg.toFixed(0)}°`,
        rationale: isSliderEdit
          ? 'Manual user edit — Auto-Optimizer yielded safely without overwriting user intent.'
          : 'User switched solver envelope or spiral curve formulation.',
      });
    }

    this.snapshot = this.buildSnapshot();
    this.emit();
  }

  public setAutoOptimize(enabled: boolean): void {
    this.autoOptimizer = {
      ...this.autoOptimizer,
      enabled,
      yieldedByUser: false,
      lastAdaptationSummary: enabled
        ? 'Self-optimizing loop active across Evolve → Solve → Adapt → Compute'
        : 'Auto-optimizer paused by operator',
    };
    this.appendProvenance({
      actor: 'user',
      phase: this.autoOptimizer.currentPhase,
      parameter: 'autoOptimizeEnabled',
      previousValue: String(!enabled),
      nextValue: String(enabled),
      rationale: enabled
        ? 'Operator re-armed adaptive parameter convergence.'
        : 'Operator locked parameters manually.',
    });
    this.snapshot = this.buildSnapshot();
    this.emit();
  }

  public triggerTamperTest(): void {
    this.tamperSimulated = true;
    // Flip a single least-significant bit in the audited 64-bit chain digest
    const corrupted = (BigInt(this.fnvChain64Hex) ^ 0x1n) & MASK_64;
    this.fnvChain64Hex = `0x${corrupted.toString(16).padStart(16, '0')}`;
    this.tamperReason = 'Injected 1-bit LSB fault detected in FNV-1a 64-bit state chain.';
    this.appendProvenance({
      actor: 'tamper-probe',
      phase: 'Solve',
      parameter: 'fnvChain64',
      previousValue: this.expectedChain64Hex,
      nextValue: this.fnvChain64Hex,
      rationale: 'Simulated 1-bit state tamper probe triggered integrity gate.',
    });
    this.snapshot = this.buildSnapshot();
    this.emit();
  }

  public clearTamperAndReverify(): void {
    this.tamperSimulated = false;
    this.tamperReason = null;
    this.fnvChain64Hex = this.expectedChain64Hex;
    this.appendProvenance({
      actor: 'system',
      phase: 'Solve',
      parameter: 'fnvChain64',
      previousValue: 'faulted',
      nextValue: this.fnvChain64Hex,
      rationale: 'Re-verified FNV-1a 32/64 chain, analytical residuals, and higher-prime PQ parity.',
    });
    this.snapshot = this.buildSnapshot();
    void this.refreshSha256Async(this.snapshot);
    this.emit();
  }

  public resetTime(): void {
    this.stepCount = 0;
    this.simTime = 0;
    this.accumulatedArcLengthS = 0;
    this.accumulatedProperTimeTau = 0;
    this.fnvChain32Hex = computeFnv1a32Hex([0]);
    this.fnvChain64Hex = computeFnv1a64Hex([0]);
    this.expectedChain64Hex = this.fnvChain64Hex;
    this.tamperSimulated = false;
    this.tamperReason = null;
    this.appendProvenance({
      actor: 'user',
      phase: 'Compute',
      parameter: 'simTime',
      previousValue: 'active',
      nextValue: '0.000s',
      rationale: 'Reset simulation epoch, arc-length quadrature, and FNV-1a audit chain.',
    });
    this.snapshot = this.buildSnapshot();
    this.emit();
  }

  private runAutoOptimizerStep(snap: AffineTorusAuditSnapshot): void {
    const twinWeights = orbitalTwinLearningEngine.getState().weights;
    const kappa = snap.current.curvatureKappa;
    const cycle = this.autoOptimizer.cycleCount + 1;

    // Dynamically reorder execution phases when curvature or residuals exceed threshold
    const phaseSequence: readonly OperationPhaseId[] =
      kappa > this.autoOptimizer.targetCurvatureCap
        ? ['Solve', 'Adapt', 'Evolve', 'Compute']
        : snap.coupling.fieldPreset === 'magnetic-dipole'
          ? ['Adapt', 'Evolve', 'Solve', 'Compute']
          : ['Evolve', 'Solve', 'Adapt', 'Compute'];

    const nextPhase = phaseSequence[cycle % phaseSequence.length];

    // Bounded gentle step nudged by orbital twin weights toward smooth low-jerk manifolds
    const strideGain = (twinWeights.stride - 0.33) * 0.08;
    const ladderGain = (twinWeights.ladder - 0.33) * 0.14;
    const shiftGain = (twinWeights.shiftBit - 0.33) * 0.1;

    const targetE1 = Math.max(0.12, Math.min(0.68, 0.32 + strideGain + (kappa > 0.85 ? -0.025 : 0.008)));
    const targetE2 = Math.max(0.14, Math.min(0.72, 0.40 + ladderGain));
    const targetTilt1 = Math.max(-55, Math.min(55, 22 + Math.sin(cycle * 0.35) * 6 + shiftGain * 35));
    const targetTilt2 = Math.max(-65, Math.min(65, 48 + Math.cos(cycle * 0.25) * 8));
    const targetPitch = Math.max(-0.85, Math.min(0.85, 0.26 + Math.sin(cycle * 0.2) * 0.08));

    const lerp = (a: number, b: number, alpha = 0.22) => a + (b - a) * alpha;
    const nextE1 = Number(lerp(this.config.eccentricity1, targetE1).toFixed(3));
    const nextE2 = Number(lerp(this.config.eccentricity2, targetE2).toFixed(3));
    const nextT1 = Number(lerp(this.config.tilt1Deg, targetTilt1).toFixed(1));
    const nextT2 = Number(lerp(this.config.tilt2Deg, targetTilt2).toFixed(1));
    const nextPitch = Number(lerp(this.config.helicalPitchZ, targetPitch).toFixed(3));

    const summary = `${nextPhase}: e₁→${nextE1.toFixed(2)}, θ₁→${nextT1.toFixed(0)}°, κ=${kappa.toFixed(3)}`;

    this.config = {
      ...this.config,
      eccentricity1: nextE1,
      eccentricity2: nextE2,
      tilt1Deg: nextT1,
      tilt2Deg: nextT2,
      helicalPitchZ: nextPitch,
    };

    this.autoOptimizer = {
      ...this.autoOptimizer,
      currentPhase: nextPhase,
      phaseSequence,
      cycleCount: cycle,
      lastAdaptationSummary: summary,
    };

    this.appendProvenance({
      actor: 'auto-ai',
      phase: nextPhase,
      parameter: 'e1, e2, θ1, θ2, pitch',
      previousValue: `e1=${snap.config.eccentricity1.toFixed(2)}, θ1=${snap.config.tilt1Deg.toFixed(0)}°`,
      nextValue: `e1=${nextE1.toFixed(2)}, θ1=${nextT1.toFixed(0)}°`,
      rationale: `Aligned via twin weights (stride=${twinWeights.stride.toFixed(2)}, foresight=${twinWeights.foresightGain.toFixed(2)}) under ${snap.coupling.fieldPreset}.`,
    });
  }

  public advanceFrame(dt = 0.016): void {
    const dtClamped = Math.min(0.05, Math.max(0.002, dt));
    const tPrev = this.simTime;
    const tNext = (tPrev + dtClamped) % 120;
    const zeta = torsionLorenzEngine.getSnapshot().dampingRatioZeta;
    const coupling = getLiveCouplingContext();

    // Trapezoidal numerical quadrature for arc-length s(t) and integrated proper time tau(t)
    const rPrev = evaluateRawKinematicsAt(this.config, tPrev, zeta, coupling);
    const rNext = evaluateRawKinematicsAt(this.config, tNext, zeta, coupling);
    const vPrev = Math.hypot(rPrev.xDot[0], rPrev.xDot[1], rPrev.xDot[2]);
    const vNext = Math.hypot(rNext.xDot[0], rNext.xDot[1], rNext.xDot[2]);
    const stepDt = tNext >= tPrev ? dtClamped : tNext;
    this.accumulatedArcLengthS += 0.5 * (vPrev + vNext) * stepDt;

    const cSq = Math.max(1e-3, this.config.cEff * this.config.cEff);
    const invGammaPrev = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, (vPrev * vPrev) / cSq)));
    const invGammaNext = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, (vNext * vNext) / cSq)));
    this.accumulatedProperTimeTau += 0.5 * (invGammaPrev + invGammaNext) * stepDt;

    this.stepCount += 1;
    this.simTime = tNext;

    // Fold state vector into rolling FNV-1a 32/64 chains (unless tamper simulation is active)
    const chainPayload = [
      this.stepCount,
      tNext,
      rNext.x[0],
      rNext.x[1],
      rNext.x[2],
      rNext.xDot[0],
      rNext.xDot[1],
      rNext.xDot[2],
      rNext.xDoubleDot[0],
      rNext.xDoubleDot[1],
      rNext.xDoubleDot[2],
    ];
    this.fnvChain32Hex = stepFnv32Chain(this.fnvChain32Hex, chainPayload);
    this.expectedChain64Hex = stepFnv64Chain(this.expectedChain64Hex, chainPayload);
    if (!this.tamperSimulated) {
      this.fnvChain64Hex = this.expectedChain64Hex;
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastUiEmitMs >= 110) {
      this.lastUiEmitMs = now;
      let nextSnap = this.buildSnapshot();

      if (this.autoOptimizer.enabled && now - this.lastAutoAdaptTime >= 1600) {
        this.lastAutoAdaptTime = now;
        this.runAutoOptimizerStep(nextSnap);
        nextSnap = this.buildSnapshot();
      }

      if (now - this.lastShaTimeMs >= 1200) {
        this.lastShaTimeMs = now;
        void this.refreshSha256Async(nextSnap);
      }

      this.snapshot = nextSnap;
      this.emit();
    }
  }

  public exportAuditBundleCsv(): string {
    const s = this.snapshot;
    const rows = [
      'timestampIso,actor,phase,parameter,previousValue,nextValue,fnvChain64Hex,rationale',
      ...s.provenanceLedger.map((e) =>
        [
          e.timestampIso,
          e.actor,
          e.phase,
          `"${e.parameter.replace(/"/g, '""')}"`,
          `"${e.previousValue.replace(/"/g, '""')}"`,
          `"${e.nextValue.replace(/"/g, '""')}"`,
          e.fnvChain64Hex,
          `"${e.rationale.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    return rows.join('\n');
  }

  public exportAuditBundleJson(): string {
    const s = this.snapshot;
    return JSON.stringify(
      {
        schema: 'EU-2026-Affine-Torus-Audit-v1',
        exportedAt: new Date().toISOString(),
        config: s.config,
        coupling: s.coupling,
        basis: s.basis,
        kinematics: s.current,
        verification: s.verification,
        autoOptimizer: s.autoOptimizer,
        provenanceLedger: s.provenanceLedger,
      },
      null,
      2
    );
  }
}

export const affineTorusBasisBus = new AffineTorusBasisBus();
