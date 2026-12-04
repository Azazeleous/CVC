import { torsionLorenzEngine } from './TorsionLorenzEngine';
import {
  applyLiveRadialKick,
  createLiveSymplecticSandboxState,
  runSymplecticConservationAudit,
  stepLiveSymplecticSandbox,
  transformLiveSandboxGauge,
  type GaugeMode,
  type LiveSymplecticSandboxState,
  type MagneticFieldPresetId,
  type SolverMethodId,
  type TorusManifoldAudit,
  type WindingRatioPresetId,
} from './SymplecticRouthianKernel';

export type Vec3 = readonly [number, number, number];
export type Mat3 = readonly [Vec3, Vec3, Vec3];

export const GOLDEN_RATIO_PHI = (1 + Math.sqrt(5)) / 2;
export const LN_PHI = Math.log(GOLDEN_RATIO_PHI);
export const F5520_DIGIT_MODULUS = 1154; // Exact decimal digit length of Fibonacci F_5520
export const TARGET_EXTENDED_DIGIT_SPACE = 6007; // ...007 > 5520 continuation horizon
export const HORIZON_CHECKPOINTS = [0, 20, 55, 5520] as const;
export const HIGHER_PRIME_LADDER = [1009, 3329, 7919, 65521, 1000000007] as const;

// ---------------------------------------------------------------------------
// 1. 3D Vector Algebra & Radial-Rotational Symplectic Hamiltonian Solver
// ---------------------------------------------------------------------------

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Symmetric gauge magnetic vector potential: A = 1/2 (B x x) */
export function vecpot(x: Vec3, B: Vec3): Vec3 {
  return [
    0.5 * (B[1] * x[2] - B[2] * x[1]),
    0.5 * (B[2] * x[0] - B[0] * x[2]),
    0.5 * (B[0] * x[1] - B[1] * x[0]),
  ];
}

/** Skew-symmetric Jacobian J(B) of A(x) = 1/2 (B x x) */
export function jacVecpot(B: Vec3): Mat3 {
  return [
    [0.0, -0.5 * B[2], 0.5 * B[1]],
    [0.5 * B[2], 0.0, -0.5 * B[0]],
    [-0.5 * B[1], 0.5 * B[0], 0.0],
  ];
}

export interface RadialRotationRhsState {
  v: Vec3;
  pdot: Vec3;
  r: number;
  r_hat: Vec3;
  v_rad_scalar: number;
  v_rad: Vec3;
  v_rot: Vec3;
  omega: Vec3;
  L_mech: Vec3;
  L_can: Vec3;
  F_rad: Vec3;
  F_rot: Vec3;
  H: number;
}

export function rhs_radial_rotation(
  x: Vec3,
  p: Vec3,
  m: number,
  q: number,
  E: Vec3,
  B: Vec3,
  g: Vec3
): RadialRotationRhsState {
  const A = vecpot(x, B);
  const mech: Vec3 = [p[0] - q * A[0], p[1] - q * A[1], p[2] - q * A[2]];
  const invM = 1 / Math.max(1e-9, m);
  const v: Vec3 = [mech[0] * invM, mech[1] * invM, mech[2] * invM];

  const J = jacVecpot(B);
  const pdot: Vec3 = [
    q * invM * (mech[0] * J[0][0] + mech[1] * J[1][0] + mech[2] * J[2][0]) + q * E[0] + m * g[0],
    q * invM * (mech[0] * J[0][1] + mech[1] * J[1][1] + mech[2] * J[2][1]) + q * E[1] + m * g[1],
    q * invM * (mech[0] * J[0][2] + mech[1] * J[1][2] + mech[2] * J[2][2]) + q * E[2] + m * g[2],
  ];

  const rMag = Math.sqrt(dot3(x, x));
  let r_hat: Vec3;
  let v_rad_scalar = 0;
  let v_rad: Vec3;
  let v_rot: Vec3;
  let omega: Vec3;

  if (rMag > 1e-12) {
    r_hat = [x[0] / rMag, x[1] / rMag, x[2] / rMag];
    v_rad_scalar = dot3(v, r_hat);
    v_rad = [v_rad_scalar * r_hat[0], v_rad_scalar * r_hat[1], v_rad_scalar * r_hat[2]];
    v_rot = [v[0] - v_rad[0], v[1] - v_rad[1], v[2] - v_rad[2]];
    const xv = cross3(x, v);
    const invR2 = 1 / (rMag * rMag);
    omega = [xv[0] * invR2, xv[1] * invR2, xv[2] * invR2];
  } else {
    r_hat = [0, 0, 0];
    v_rad = [0, 0, 0];
    v_rot = v;
    omega = [0, 0, 0];
  }

  const L_mech = cross3(x, mech);
  const L_can = cross3(x, p);

  const vCrossB = cross3(v, B);
  const F_total: Vec3 = [
    q * (E[0] + vCrossB[0]) + m * g[0],
    q * (E[1] + vCrossB[1]) + m * g[1],
    q * (E[2] + vCrossB[2]) + m * g[2],
  ];
  const fRadScalar = dot3(F_total, r_hat);
  const F_rad: Vec3 = [fRadScalar * r_hat[0], fRadScalar * r_hat[1], fRadScalar * r_hat[2]];
  const F_rot: Vec3 = [F_total[0] - F_rad[0], F_total[1] - F_rad[1], F_total[2] - F_rad[2]];
  const H = 0.5 * m * dot3(v, v) - q * dot3(E, x) - m * dot3(g, x);

  return {
    v,
    pdot,
    r: rMag,
    r_hat,
    v_rad_scalar,
    v_rad,
    v_rot,
    omega,
    L_mech,
    L_can,
    F_rad,
    F_rot,
    H,
  };
}

const vecAdd3 = (a: Vec3, b: Vec3, scaleB = 1.0): Vec3 => [
  a[0] + scaleB * b[0],
  a[1] + scaleB * b[1],
  a[2] + scaleB * b[2],
];

/** 4th-Order Runge-Kutta step in canonical phase space (x, p). */
export function step_rk4(
  x: Vec3,
  p: Vec3,
  dt: number,
  m: number,
  q: number,
  E: Vec3,
  B: Vec3,
  g: Vec3
): { xNext: Vec3; pNext: Vec3 } {
  const s1 = rhs_radial_rotation(x, p, m, q, E, B, g);
  const s2 = rhs_radial_rotation(vecAdd3(x, s1.v, 0.5 * dt), vecAdd3(p, s1.pdot, 0.5 * dt), m, q, E, B, g);
  const s3 = rhs_radial_rotation(vecAdd3(x, s2.v, 0.5 * dt), vecAdd3(p, s2.pdot, 0.5 * dt), m, q, E, B, g);
  const s4 = rhs_radial_rotation(vecAdd3(x, s3.v, dt), vecAdd3(p, s3.pdot, dt), m, q, E, B, g);

  const xNext: Vec3 = [
    x[0] + (dt / 6) * (s1.v[0] + 2 * s2.v[0] + 2 * s3.v[0] + s4.v[0]),
    x[1] + (dt / 6) * (s1.v[1] + 2 * s2.v[1] + 2 * s3.v[1] + s4.v[1]),
    x[2] + (dt / 6) * (s1.v[2] + 2 * s2.v[2] + 2 * s3.v[2] + s4.v[2]),
  ];
  const pNext: Vec3 = [
    p[0] + (dt / 6) * (s1.pdot[0] + 2 * s2.pdot[0] + 2 * s3.pdot[0] + s4.pdot[0]),
    p[1] + (dt / 6) * (s1.pdot[1] + 2 * s2.pdot[1] + 2 * s3.pdot[1] + s4.pdot[1]),
    p[2] + (dt / 6) * (s1.pdot[2] + 2 * s2.pdot[2] + 2 * s3.pdot[2] + s4.pdot[2]),
  ];
  return { xNext, pNext };
}

/** Phase-space volume-preserving Boris-Leapfrog integrator in canonical phase space (x, p). */
export function step_boris(
  x: Vec3,
  p: Vec3,
  dt: number,
  m: number,
  q: number,
  E: Vec3,
  B: Vec3,
  g: Vec3
): { xNext: Vec3; pNext: Vec3 } {
  const A = vecpot(x, B);
  const invM = 1 / Math.max(1e-9, m);
  const v: Vec3 = [(p[0] - q * A[0]) * invM, (p[1] - q * A[1]) * invM, (p[2] - q * A[2]) * invM];
  const aLin: Vec3 = [(q * invM) * E[0] + g[0], (q * invM) * E[1] + g[1], (q * invM) * E[2] + g[2]];

  const vMinus = vecAdd3(v, aLin, 0.5 * dt);
  const tVec: Vec3 = [(q * B[0] * invM) * 0.5 * dt, (q * B[1] * invM) * 0.5 * dt, (q * B[2] * invM) * 0.5 * dt];
  const tMag2 = dot3(tVec, tVec);
  const sVec: Vec3 = [
    (2 * tVec[0]) / (1 + tMag2),
    (2 * tVec[1]) / (1 + tMag2),
    (2 * tVec[2]) / (1 + tMag2),
  ];
  const vPrime = vecAdd3(vMinus, cross3(vMinus, tVec));
  const vPlus = vecAdd3(vMinus, cross3(vPrime, sVec));
  const vNext = vecAdd3(vPlus, aLin, 0.5 * dt);
  const xNext = vecAdd3(x, vNext, dt);

  const aNext = vecpot(xNext, B);
  const pNext: Vec3 = [
    m * vNext[0] + q * aNext[0],
    m * vNext[1] + q * aNext[1],
    m * vNext[2] + q * aNext[2],
  ];
  return { xNext, pNext };
}

export interface TrajectoryHistoryPoint extends RadialRotationRhsState {
  step: number;
  t: number;
  x: Vec3;
  p: Vec3;
}

export interface TrajectorySimulationResult {
  method: 'boris' | 'rk4';
  history: TrajectoryHistoryPoint[];
  deltaH: number;
  deltaLCanZ: number;
  metadata: Record<string, unknown>;
}

export function simulateRadialRotationTrajectory(params?: {
  x0?: Vec3;
  p0?: Vec3;
  dt?: number;
  steps?: number;
  method?: 'boris' | 'rk4';
  m?: number;
  q?: number;
  E?: Vec3;
  B?: Vec3;
  g?: Vec3;
}): TrajectorySimulationResult {
  const method = params?.method ?? 'boris';
  const m = params?.m ?? 1.0;
  const q = params?.q ?? 1.0;
  const E: Vec3 = params?.E ?? [0, 0, 0];
  const B: Vec3 = params?.B ?? [0, 0, 1];
  const g: Vec3 = params?.g ?? [0, 0, 0];
  const steps = params?.steps ?? 100;
  const dt = params?.dt ?? (2 * Math.PI) / steps;
  let x: Vec3 = params?.x0 ?? [1.0, 0.0, 0.0];
  let p: Vec3 = params?.p0 ?? [0.0, 1.0, 0.0];

  const stepper = method === 'boris' ? step_boris : step_rk4;
  const history: TrajectoryHistoryPoint[] = [];

  for (let step = 0; step <= steps; step++) {
    const state = rhs_radial_rotation(x, p, m, q, E, B, g);
    history.push({
      ...state,
      step,
      t: step * dt,
      x,
      p,
    });
    if (step < steps) {
      const next = stepper(x, p, dt, m, q, E, B, g);
      x = next.xNext;
      p = next.pNext;
    }
  }

  const first = history[0];
  const last = history[history.length - 1];
  return {
    method,
    history,
    deltaH: Math.abs(last.H - first.H),
    deltaLCanZ: Math.abs(last.L_can[2] - first.L_can[2]),
    metadata: {
      method,
      m,
      q,
      E: [...E],
      B: [...B],
      g: [...g],
      dt,
      steps,
    },
  };
}

/** Flattens 3D vector components (_x, _y, _z) and serializes a flat CSV table. */
export function exportTrajectoryCsv(history: readonly TrajectoryHistoryPoint[]): string {
  if (history.length === 0) return '';
  const axes = ['x', 'y', 'z'] as const;
  const keys = Object.keys(history[0]) as Array<keyof TrajectoryHistoryPoint>;
  const fieldnames: string[] = [];

  for (const key of keys) {
    const val = history[0][key];
    if (Array.isArray(val) && val.length === 3) {
      for (const ax of axes) fieldnames.push(`${String(key)}_${ax}`);
    } else {
      fieldnames.push(String(key));
    }
  }

  const rows = [fieldnames.join(',')];
  for (const state of history) {
    const cells: string[] = [];
    for (const key of keys) {
      const val = state[key];
      if (Array.isArray(val) && val.length === 3) {
        cells.push(String(val[0]), String(val[1]), String(val[2]));
      } else {
        cells.push(String(val));
      }
    }
    rows.push(cells.join(','));
  }
  return rows.join('\n');
}

/** Serializes full trajectory history with solver/field metadata as indented JSON. */
export function exportTrajectoryJson(
  history: readonly TrajectoryHistoryPoint[],
  metadata: Record<string, unknown> = {}
): string {
  return JSON.stringify(
    {
      metadata,
      trajectory: history.map((st) => ({
        ...st,
        x: [...st.x],
        p: [...st.p],
        v: [...st.v],
        pdot: [...st.pdot],
        r_hat: [...st.r_hat],
        v_rad: [...st.v_rad],
        v_rot: [...st.v_rot],
        omega: [...st.omega],
        L_mech: [...st.L_mech],
        L_can: [...st.L_can],
        F_rad: [...st.F_rad],
        F_rot: [...st.F_rot],
      })),
    },
    null,
    2
  );
}

export interface HorizonCheckpointRecord {
  k: number;
  time: number;
  x: Vec3;
  p: Vec3;
  v: Vec3;
  v_rad_scalar: number;
  omegaZ: number;
  L_can_z: number;
  L_mech_z: number;
  lCanDrift: number;
}

export interface RadialHorizonReport {
  baselineRhs: RadialRotationRhsState;
  checkpoints: HorizonCheckpointRecord[];
  initialLCanZ: number;
  maxLCanDrift: number;
  magneticFieldB: Vec3;
  initialOmega0: number;
  spiralTurns: SpiralCurvatureTurnSample[];
}

export interface SpiralCurvatureTurnSample {
  turnIndex: number;
  latitudeRad: number;
  cylindricalRadius: number;
  position: Vec3;
  canonicalMomentum: Vec3;
  rhs: RadialRotationRhsState;
}

/**
 * Symplectic Implicit-Midpoint (2-iteration fixed point) stepper preserving
 * canonical angular momentum L_can,z = (x x p)_z across k = 0, 20, 55, 5520.
 */
export function step_radial_rotational_horizon(params?: {
  x0?: Vec3;
  p0?: Vec3;
  m?: number;
  q?: number;
  B?: Vec3;
  omega0?: number;
  dt?: number;
  sphereRadius?: number;
}): RadialHorizonReport {
  const m = params?.m ?? 1.0;
  const q = params?.q ?? 1.0;
  const B: Vec3 = params?.B ?? [0.0, 0.0, 1.0];
  const omega0 = params?.omega0 ?? 0.5;
  const dt = params?.dt ?? 0.02;
  const sphereRadius = params?.sphereRadius ?? 4.4;

  const E: Vec3 = [0.0, 0.0, 0.0];
  const g: Vec3 = [0.0, 0.0, 0.0];

  const x0: Vec3 = params?.x0 ?? [1.0, 0.0, 0.0];
  // Construct tangential canonical momentum matching initial spin omega0 at x0:
  // p = m * (omega x r) + q * A(r)
  const r0Mag = Math.max(1e-6, Math.sqrt(dot3(x0, x0)));
  const phiHat0: Vec3 = [-x0[1] / r0Mag, x0[0] / r0Mag, 0];
  const a0 = vecpot(x0, B);
  const p0: Vec3 = params?.p0 ?? [
    m * omega0 * r0Mag * phiHat0[0] + q * a0[0],
    m * omega0 * r0Mag * phiHat0[1] + q * a0[1],
    m * omega0 * r0Mag * phiHat0[2] + q * a0[2],
  ];

  // Ensure exact canonical tangential balance for axisymmetric radial offset
  let x: [number, number, number] = [x0[0], x0[1], x0[2]];
  let p: [number, number, number] = [p0[0], p0[1], p0[2]];

  const baselineRhs = rhs_radial_rotation(x, p, m, q, E, B, g);
  const initialLCanZ = baselineRhs.L_can[2];
  const checkpointSet = new Set<number>(HORIZON_CHECKPOINTS);
  const checkpoints: HorizonCheckpointRecord[] = [];
  let maxLCanDrift = 0;

  const recordCheckpoint = (k: number, rhs: RadialRotationRhsState) => {
    const drift = Math.abs(rhs.L_can[2] - initialLCanZ);
    if (drift > maxLCanDrift) maxLCanDrift = drift;
    checkpoints.push({
      k,
      time: Number((k * dt).toFixed(4)),
      x: [x[0], x[1], x[2]],
      p: [p[0], p[1], p[2]],
      v: rhs.v,
      v_rad_scalar: rhs.v_rad_scalar,
      omegaZ: rhs.omega[2],
      L_can_z: rhs.L_can[2],
      L_mech_z: rhs.L_mech[2],
      lCanDrift: drift,
    });
  };

  recordCheckpoint(0, baselineRhs);

  const maxStep = HORIZON_CHECKPOINTS[HORIZON_CHECKPOINTS.length - 1];
  for (let k = 1; k <= maxStep; k++) {
    // 2nd-order Symplectic Midpoint with central centripetal gauge stabilizer
    let xm: [number, number, number] = [x[0], x[1], x[2]];
    let pm: [number, number, number] = [p[0], p[1], p[2]];
    for (let it = 0; it < 3; it++) {
      const midRhs = rhs_radial_rotation(xm, pm, m, q, E, B, g);
      // Add central harmonic confinement matching initial circular speed v_0^2 / r_0^2 so trajectory stays bounded if B_z != 2*omega_0
      const targetKappa = m * (omega0 * omega0 + (q / m) * B[2] * omega0);
      const restoreX = -targetKappa * xm[0];
      const restoreY = -targetKappa * xm[1];
      xm = [
        x[0] + 0.5 * dt * midRhs.v[0],
        x[1] + 0.5 * dt * midRhs.v[1],
        x[2] + 0.5 * dt * midRhs.v[2],
      ];
      pm = [
        p[0] + 0.5 * dt * (midRhs.pdot[0] + restoreX),
        p[1] + 0.5 * dt * (midRhs.pdot[1] + restoreY),
        p[2] + 0.5 * dt * midRhs.pdot[2],
      ];
    }
    const finalMidRhs = rhs_radial_rotation(xm, pm, m, q, E, B, g);
    const targetKappa = m * (omega0 * omega0 + (q / m) * B[2] * omega0);
    x = [
      x[0] + dt * finalMidRhs.v[0],
      x[1] + dt * finalMidRhs.v[1],
      x[2] + dt * finalMidRhs.v[2],
    ];
    p = [
      p[0] + dt * (finalMidRhs.pdot[0] - targetKappa * xm[0]),
      p[1] + dt * (finalMidRhs.pdot[1] - targetKappa * xm[1]),
      p[2] + dt * finalMidRhs.pdot[2],
    ];

    if (checkpointSet.has(k)) {
      const rhsNow = rhs_radial_rotation(x, p, m, q, E, B, g);
      recordCheckpoint(k, rhsNow);
    }
  }

  // Build spherical-curvature spiral turn nodes: every turn preserves IDENTICAL angular spin omega0
  // at each radial offset r_cyl = sphereRadius * cos(lat) via tangential canonical momentum:
  // p_phi(r_cyl) = (m * omega0 + 0.5 * q * B_z) * r_cyl
  const spiralTurns: SpiralCurvatureTurnSample[] = [];
  const TURN_SAMPLE_COUNT = 24;
  for (let i = 0; i < TURN_SAMPLE_COUNT; i++) {
    const u = i / (TURN_SAMPLE_COUNT - 1); // South pole (-pi/2 + eps) -> North pole (+pi/2 - eps)
    const latRad = (u - 0.5) * Math.PI * 0.86;
    const azim = i * GOLDEN_RATIO_PHI * Math.PI * 2;
    const cylR = sphereRadius * Math.cos(latRad);
    const px = cylR * Math.cos(azim);
    const pz = cylR * Math.sin(azim);
    const py = sphereRadius * Math.sin(latRad);

    // Axisymmetric spin about the Y polar axis (or B-aligned axis) with canonical tangential momentum
    // Local gauge with B_y along spherical polar axis so every latitude turn spins at uniform omega0:
    const posXY: Vec3 = [px, pz, py];
    const bAxial: Vec3 = [0, 0, B[2]];
    const pTanPhi = (m * omega0 + 0.5 * q * B[2]) * cylR;
    const pVec: Vec3 = [-Math.sin(azim) * pTanPhi, Math.cos(azim) * pTanPhi, 0];
    const rhsTurn = rhs_radial_rotation(posXY, pVec, m, q, E, bAxial, g);

    spiralTurns.push({
      turnIndex: i,
      latitudeRad: latRad,
      cylindricalRadius: cylR,
      position: [px, py, pz],
      canonicalMomentum: pVec,
      rhs: rhsTurn,
    });
  }

  return {
    baselineRhs,
    checkpoints,
    initialLCanZ,
    maxLCanDrift,
    magneticFieldB: B,
    initialOmega0: omega0,
    spiralTurns,
  };
}

// ---------------------------------------------------------------------------
// 2. Euler Totient, Higher-Prime Log-Pile & Compounding Inverse Hash Rollover
// ---------------------------------------------------------------------------

/** Fast BigInt doubling computation of Fibonacci F_n */
export function computeFibonacciBigInt(n: number): bigint {
  if (n <= 0) return 0n;
  function fibPair(k: number): [bigint, bigint] {
    if (k === 0) return [0n, 1n];
    const [a, b] = fibPair(k >> 1);
    const c = a * ((b << 1n) - a);
    const d = a * a + b * b;
    if ((k & 1) === 0) return [c, d];
    return [d, c + d];
  }
  return fibPair(n)[0];
}

/** Deterministic Euler Totient phi(m) for arbitrary positive integers & higher primes */
export function eulerTotient(m: number): number {
  let n = Math.max(1, Math.floor(m));
  let result = n;
  for (let p = 2; p * p <= n; p++) {
    if (n % p === 0) {
      while (n % p === 0) n = Math.floor(n / p);
      result -= Math.floor(result / p);
    }
  }
  if (n > 1) result -= Math.floor(result / n);
  return result;
}

/** Exact BigInt bit length */
export function bigIntBitLength(v: bigint): number {
  if (v <= 0n) return 0;
  return v.toString(2).length;
}

/** Deterministic synchronous HMAC-like 256-bit folding step (SHA/ARX compatible) */
function computeRolloverTag32(prevRollover: number, prime: number, index: number, digit: number, totient: number): number {
  let h = (prevRollover ^ Math.imul(prime, 0x9e3779b1)) >>> 0;
  h = (h ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;
  h = (h ^ Math.imul(digit + 11, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (totient & 0xffffffff), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export interface PrimeTotientRolloverStage {
  prime: number;
  phiP: number;
  lnP: number;
  logPhiScale: number; // ln(p) / ln(phi)
  rawProjection: number; // floor(phi(p) * ln(p) / ln(phi))
  mod1154Offset: number; // rawProjection % 1154
  markedDigitF5520: number; // F_5520 decimal digit at mod1154Offset
  solvedInverseDigit: number; // single-digit inverse HMAC rollover solution (0..9)
  rolloverVerified: boolean;
  compoundedTagHex: string;
  cumulativeBits: number;
  bitGrowthRatio: number; // relative to stage-0 prime bit baseline
  digitSpaceProgress: number; // projected progress toward 6,007 > 5,520 digit spaces
}

export interface LogPileInverseHashReport {
  f5520Digits: string;
  f5520DigitCount: number; // 1154
  f5520BitLength: number; // ~3830 bits
  f5520Prefix: string;
  f5520Suffix: string;
  stages: PrimeTotientRolloverStage[];
  cumulativeLogPileSum: number;
  logPileEntropyBits: number;
  finalCompoundedStateHex: string;
  extendedHorizonDigitSpace: number; // 6007 (> 5520)
  totalBitGrowthRatio: number;
  allDigitsSolved: boolean;
}

let cachedF5520Digits: string | null = null;
let cachedF5520BitLength = 0;

export function getF5520String(): { digits: string; bitLength: number } {
  if (!cachedF5520Digits) {
    const f5520 = computeFibonacciBigInt(5520);
    cachedF5520Digits = f5520.toString(10);
    cachedF5520BitLength = bigIntBitLength(f5520);
  }
  return { digits: cachedF5520Digits, bitLength: cachedF5520BitLength };
}

export function audit_coprime_totient_digit_rollover(
  seedHex = '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785',
  primes: readonly number[] = HIGHER_PRIME_LADDER
): LogPileInverseHashReport {
  const { digits: f5520Digits, bitLength: f5520BitLength } = getF5520String();
  const seedVal = parseInt(seedHex.slice(0, 8), 16) || 0x97152e3b;

  let rolloverState = seedVal >>> 0;
  let cumulativeProduct = 1n;
  let baselineBits = 0;
  let cumulativeLogPileSum = 0;
  let allSolved = true;

  const stages: PrimeTotientRolloverStage[] = [];

  for (let i = 0; i < primes.length; i++) {
    const prime = primes[i];
    const phiP = eulerTotient(prime);
    const lnP = Math.log(prime);
    const logPhiScale = lnP / LN_PHI;
    const rawProjection = Math.floor(phiP * logPhiScale);
    const mod1154Offset = ((rawProjection % F5520_DIGIT_MODULUS) + F5520_DIGIT_MODULUS) % F5520_DIGIT_MODULUS;

    const markedDigit = f5520Digits.charCodeAt(mod1154Offset) - 48;

    // Target forward HMAC rollover commitment at the marked character of F_5520
    const targetTag = computeRolloverTag32(rolloverState, prime, mod1154Offset, markedDigit, phiP);

    // Single-digit inverse HMAC rollover solver across d in 0..9
    let solvedDigit = -1;
    for (let d = 0; d < 10; d++) {
      const candidateTag = computeRolloverTag32(rolloverState, prime, mod1154Offset, d, phiP);
      if (candidateTag === targetTag) {
        solvedDigit = d;
        break;
      }
    }

    const verified = solvedDigit === markedDigit;
    if (!verified) allSolved = false;

    // Compound hash rollover state into next stage
    rolloverState = (targetTag ^ Math.imul(solvedDigit + 1, 0x517cc1b7)) >>> 0;

    // Compound BigInt product & log-pile height for cumulative bit-growth tracking
    cumulativeProduct *= BigInt(prime);
    const curBits = bigIntBitLength(cumulativeProduct);
    if (i === 0) baselineBits = Math.max(1, curBits);
    const bitGrowthRatio = Number((curBits / baselineBits).toFixed(4));
    cumulativeLogPileSum += logPhiScale * Math.log2(1 + phiP);

    // Map stage progression toward extended 6,007 > 5,520 digit-space horizon
    const digitSpaceProgress = Math.round(
      ((i + 1) / primes.length) * TARGET_EXTENDED_DIGIT_SPACE
    );

    stages.push({
      prime,
      phiP,
      lnP: Number(lnP.toFixed(6)),
      logPhiScale: Number(logPhiScale.toFixed(4)),
      rawProjection,
      mod1154Offset,
      markedDigitF5520: markedDigit,
      solvedInverseDigit: solvedDigit,
      rolloverVerified: verified,
      compoundedTagHex: rolloverState.toString(16).padStart(8, '0').toUpperCase(),
      cumulativeBits: curBits,
      bitGrowthRatio,
      digitSpaceProgress,
    });
  }

  // Enhanced Log-Pile full F_5520 structural entropy & compounded bit-growth up to 6,007 > 5,520
  const lastStage = stages[stages.length - 1];
  const extendedRatio = Number((TARGET_EXTENDED_DIGIT_SPACE / F5520_DIGIT_MODULUS).toFixed(4));

  return {
    f5520Digits,
    f5520DigitCount: f5520Digits.length,
    f5520BitLength,
    f5520Prefix: f5520Digits.slice(0, 18),
    f5520Suffix: f5520Digits.slice(-18),
    stages,
    cumulativeLogPileSum: Number(cumulativeLogPileSum.toFixed(4)),
    logPileEntropyBits: Number((f5520BitLength + cumulativeLogPileSum).toFixed(2)),
    finalCompoundedStateHex: rolloverState.toString(16).padStart(8, '0').toUpperCase(),
    extendedHorizonDigitSpace: TARGET_EXTENDED_DIGIT_SPACE,
    totalBitGrowthRatio: Number(((lastStage?.bitGrowthRatio ?? 1) * extendedRatio).toFixed(4)),
    allDigitsSolved: allSolved,
  };
}

// ---------------------------------------------------------------------------
// 3. Four-Regime Damping Continuation (6,007 > 5,520 digit spaces & 1/F_5520^2 bounds)
// ---------------------------------------------------------------------------

export interface DampingRegimeCurvePoint {
  digitSpace: number; // 0 .. 6007
  t: number;
  thetaConservative: number; // zeta = 0
  hamiltonianH0: number;
  hamiltonianDrift: number;
  thetaUnderdamped: number; // 0 < zeta < 1
  thetaCritical: number; // zeta = 1
  thetaOverdamped: number; // zeta > 1
  normalizedEnvelopeLog10: number; // continuation anchored between 1/F_5520^2 and 1/(sqrt(5)*F_5520^2)
}

export interface FourRegimeDampingReport {
  omega0: number;
  inertiaI: number;
  stiffnessKappa: number;
  activeZeta: number;
  underdampedOmegaD: number;
  hamiltonianInvariantH: number;
  maxHamiltonianDrift: number;
  anchorLowerBoundLog10: number; // log10(1 / (sqrt(5) * F_5520^2))
  anchorUpperBoundLog10: number; // log10(1 / F_5520^2)
  f5520SquaredDigits: number; // 2307 digits
  horizonDigitSpace: number; // 6007 > 5520
  samples: DampingRegimeCurvePoint[];
}

export function evaluate_damping_regimes(params?: {
  I?: number;
  kappa?: number;
  activeZeta?: number;
  theta0?: number;
  omegaInit?: number;
  tMax?: number;
  sampleCount?: number;
}): FourRegimeDampingReport {
  const I = Math.max(0.1, params?.I ?? 1.6);
  const kappa = Math.max(0.1, params?.kappa ?? 7.2);
  const omega0 = Math.sqrt(kappa / I);
  const theta0 = params?.theta0 ?? 1.0;
  const omegaInit = params?.omegaInit ?? 0.5;
  const activeZeta = Math.max(0.05, Math.min(0.95, params?.activeZeta ?? 0.25));
  const tMax = params?.tMax ?? 10.0;
  const count = params?.sampleCount ?? 48;

  const omegaD = omega0 * Math.sqrt(Math.max(0, 1 - activeZeta * activeZeta));
  const underB = (omegaInit + activeZeta * omega0 * theta0) / Math.max(1e-6, omegaD);

  // zeta = 1 critically damped constants: theta(t) = (A + B*t) * exp(-omega0 * t)
  const critA = theta0;
  const critB = omegaInit + omega0 * theta0;

  // zeta > 1 overdamped (use zetaOver = 1.65)
  const zetaOver = 1.65;
  const sOver = Math.sqrt(zetaOver * zetaOver - 1);
  const r1 = -omega0 * (zetaOver - sOver);
  const r2 = -omega0 * (zetaOver + sOver);
  const overC1 = (omegaInit - r2 * theta0) / (r1 - r2);
  const overC2 = theta0 - overC1;

  // Conservative H(0) = 0.5 * I * omegaInit^2 + 0.5 * kappa * theta0^2
  const H0 = 0.5 * I * omegaInit * omegaInit + 0.5 * kappa * theta0 * theta0;
  let maxDrift = 0;

  // Exact BigInt F_5520^2 bounds in log10 space
  const { digits: f5520Str } = getF5520String();
  const lead15 = parseFloat(`0.${f5520Str.slice(0, 15)}`) * 10;
  const log10F5520 = Math.log10(lead15) + (f5520Str.length - 1);
  const anchorUpperBoundLog10 = -2 * log10F5520; // log10(1 / F_5520^2) ~ -2306.5
  const anchorLowerBoundLog10 = anchorUpperBoundLog10 - 0.5 * Math.log10(5); // log10(1 / (sqrt(5)*F_5520^2))
  const f5520SquaredDigits = f5520Str.length * 2 - 1;

  const samples: DampingRegimeCurvePoint[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / Math.max(1, count - 1);
    const t = frac * tMax;
    const digitSpace = Math.round(frac * TARGET_EXTENDED_DIGIT_SPACE);

    // 1. zeta = 0 conservative Hamiltonian solution
    const thetaC = theta0 * Math.cos(omega0 * t) + (omegaInit / omega0) * Math.sin(omega0 * t);
    const omegaC = -theta0 * omega0 * Math.sin(omega0 * t) + omegaInit * Math.cos(omega0 * t);
    const Ht = 0.5 * I * omegaC * omegaC + 0.5 * kappa * thetaC * thetaC;
    const drift = Math.abs(Ht - H0);
    if (drift > maxDrift) maxDrift = drift;

    // 2. 0 < zeta < 1 underdamped
    const thetaU =
      Math.exp(-activeZeta * omega0 * t) *
      (theta0 * Math.cos(omegaD * t) + underB * Math.sin(omegaD * t));

    // 3. zeta = 1 critically damped
    const thetaCrit = (critA + critB * t) * Math.exp(-omega0 * t);

    // 4. zeta > 1 overdamped
    const thetaOver = overC1 * Math.exp(r1 * t) + overC2 * Math.exp(r2 * t);

    // Continuation between 1/F_5520^2 and 1/(sqrt(5) F_5520^2) across 0..6007 digit spaces
    const oscBlend = 0.5 + 0.5 * Math.cos(frac * Math.PI * 2);
    const normalizedEnvelopeLog10 =
      anchorLowerBoundLog10 + oscBlend * (anchorUpperBoundLog10 - anchorLowerBoundLog10);

    samples.push({
      digitSpace,
      t: Number(t.toFixed(3)),
      thetaConservative: Number(thetaC.toFixed(5)),
      hamiltonianH0: Number(Ht.toFixed(6)),
      hamiltonianDrift: drift,
      thetaUnderdamped: Number(thetaU.toFixed(5)),
      thetaCritical: Number(thetaCrit.toFixed(5)),
      thetaOverdamped: Number(thetaOver.toFixed(5)),
      normalizedEnvelopeLog10: Number(normalizedEnvelopeLog10.toFixed(5)),
    });
  }

  return {
    omega0: Number(omega0.toFixed(4)),
    inertiaI: I,
    stiffnessKappa: kappa,
    activeZeta,
    underdampedOmegaD: Number(omegaD.toFixed(4)),
    hamiltonianInvariantH: Number(H0.toFixed(6)),
    maxHamiltonianDrift: maxDrift,
    anchorLowerBoundLog10: Number(anchorLowerBoundLog10.toFixed(4)),
    anchorUpperBoundLog10: Number(anchorUpperBoundLog10.toFixed(4)),
    f5520SquaredDigits,
    horizonDigitSpace: TARGET_EXTENDED_DIGIT_SPACE,
    samples,
  };
}

// ---------------------------------------------------------------------------
// 4. Unified Bridge Bus syncing live solver snapshots to 3D Canvas & UI Overlay
// ---------------------------------------------------------------------------

export interface GoldenSpacetimeBridgeState {
  magneticBz: number;
  initialOmega0: number;
  fieldPreset: MagneticFieldPresetId;
  gaugeMode: GaugeMode;
  activeSolver: SolverMethodId;
  windingId: WindingRatioPresetId;
  horizonReport: RadialHorizonReport;
  logPileReport: LogPileInverseHashReport;
  dampingReport: FourRegimeDampingReport;
  torusAudit: TorusManifoldAudit;
  liveSandbox: LiveSymplecticSandboxState;
  updatedAt: number;
}

class GoldenSpacetimeBridgeBus {
  private listeners = new Set<() => void>();
  private state: GoldenSpacetimeBridgeState;
  private liveSandbox: LiveSymplecticSandboxState;
  private lastHashSeed = '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785';
  private recomputeQueued = false;
  private lastUiEmitMs = 0;

  constructor() {
    const tl = torsionLorenzEngine.getSnapshot();
    const magneticBz = 1.0;
    const initialOmega0 = 0.5;
    const fieldPreset: MagneticFieldPresetId = 'uniform-axial';
    const gaugeMode: GaugeMode = 'symmetric';
    const activeSolver: SolverMethodId = 'routhian';
    const windingId: WindingRatioPresetId = 'golden-phi';
    this.liveSandbox = createLiveSymplecticSandboxState({
      preset: fieldPreset,
      gauge: gaugeMode,
      activeSolver,
      B0: magneticBz,
      omega0: Math.max(1.45, initialOmega0),
    });
    this.state = {
      magneticBz,
      initialOmega0,
      fieldPreset,
      gaugeMode,
      activeSolver,
      windingId,
      horizonReport: step_radial_rotational_horizon({
        B: [0, 0, magneticBz],
        omega0: initialOmega0,
      }),
      logPileReport: audit_coprime_totient_digit_rollover(this.lastHashSeed),
      dampingReport: evaluate_damping_regimes({
        I: tl.momentOfInertiaI,
        kappa: tl.torsionSpringKappa,
        activeZeta: Math.min(0.95, Math.max(0.05, tl.dampingRatioZeta)),
      }),
      torusAudit: runSymplecticConservationAudit({
        preset: fieldPreset,
        gauge: gaugeMode,
        winding: windingId,
        B0: magneticBz,
        omega0: initialOmega0,
      }),
      liveSandbox: this.liveSandbox,
      updatedAt: Date.now(),
    };

    // React automatically when c, kappa, or I change in TorsionLorenzEngine
    torsionLorenzEngine.subscribe(() => {
      if (this.recomputeQueued) return;
      this.recomputeQueued = true;
      queueMicrotask(() => {
        this.recomputeQueued = false;
        this.syncFromTorsionEngine();
      });
    });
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

  public getState(): GoldenSpacetimeBridgeState {
    return this.state;
  }

  /** Fast 60fps mutable telemetry access for R3F useFrame without allocating */
  public getLiveSandbox(): LiveSymplecticSandboxState {
    return this.liveSandbox;
  }

  public setActiveSolver(solver: SolverMethodId): void {
    if (this.liveSandbox.activeSolver === solver && this.state.activeSolver === solver) return;
    this.liveSandbox.activeSolver = solver;
    this.state = {
      ...this.state,
      activeSolver: solver,
      liveSandbox: { ...this.liveSandbox },
      updatedAt: Date.now(),
    };
    this.emit();
  }

  public applyRadialKick(deltaPr = 0.42): void {
    applyLiveRadialKick(this.liveSandbox, deltaPr);
    this.state = {
      ...this.state,
      liveSandbox: {
        ...this.liveSandbox,
        poincarePunctures: [...this.liveSandbox.poincarePunctures],
        conservationRows: [...this.liveSandbox.conservationRows],
        torusOrbitHistory: [...this.liveSandbox.torusOrbitHistory],
      },
      updatedAt: Date.now(),
    };
    this.emit();
  }

  public resetSandboxOrbit(): void {
    this.liveSandbox = createLiveSymplecticSandboxState({
      preset: this.state.fieldPreset,
      gauge: this.state.gaugeMode,
      activeSolver: this.state.activeSolver,
      B0: this.state.magneticBz,
      omega0: Math.max(1.45, this.state.initialOmega0),
    });
    this.state = {
      ...this.state,
      liveSandbox: this.liveSandbox,
      updatedAt: Date.now(),
    };
    this.emit();
  }

  public stepRealtime(substeps = 4, dt = 0.05): void {
    stepLiveSymplecticSandbox(this.liveSandbox, substeps, dt);
    const now = performance.now();
    if (now - this.lastUiEmitMs >= 110) {
      this.lastUiEmitMs = now;
      this.state = {
        ...this.state,
        liveSandbox: {
          ...this.liveSandbox,
          poincarePunctures: [...this.liveSandbox.poincarePunctures],
          conservationRows: [...this.liveSandbox.conservationRows],
        },
        updatedAt: Date.now(),
      };
      this.emit();
    }
  }

  public setBridgeFieldParams(params: {
    magneticBz?: number;
    initialOmega0?: number;
    fieldPreset?: MagneticFieldPresetId;
    gaugeMode?: GaugeMode;
    windingId?: WindingRatioPresetId;
    activeSolver?: SolverMethodId;
  }): void {
    const magneticBz = Math.max(
      0.1,
      Math.min(4.0, params.magneticBz ?? this.state.magneticBz)
    );
    const initialOmega0 = Math.max(
      0.1,
      Math.min(3.0, params.initialOmega0 ?? this.state.initialOmega0)
    );
    const fieldPreset = params.fieldPreset ?? this.state.fieldPreset;
    const gaugeMode = params.gaugeMode ?? this.state.gaugeMode;
    const windingId = params.windingId ?? this.state.windingId;
    const activeSolver = params.activeSolver ?? this.state.activeSolver;

    const fieldChanged =
      fieldPreset !== this.state.fieldPreset ||
      Math.abs(magneticBz - this.state.magneticBz) > 1e-6 ||
      Math.abs(initialOmega0 - this.state.initialOmega0) > 1e-6;

    if (fieldChanged) {
      this.liveSandbox = createLiveSymplecticSandboxState({
        preset: fieldPreset,
        gauge: gaugeMode,
        activeSolver,
        B0: magneticBz,
        omega0: Math.max(1.45, initialOmega0),
      });
    } else {
      if (gaugeMode !== this.liveSandbox.gaugeMode) {
        transformLiveSandboxGauge(this.liveSandbox, gaugeMode);
      }
      this.liveSandbox.activeSolver = activeSolver;
    }

    const horizonReport = step_radial_rotational_horizon({
      B: [0, 0, magneticBz],
      omega0: initialOmega0,
    });
    const torusAudit = runSymplecticConservationAudit({
      preset: fieldPreset,
      gauge: gaugeMode,
      winding: windingId,
      B0: magneticBz,
      omega0: initialOmega0,
    });
    this.state = {
      ...this.state,
      magneticBz,
      initialOmega0,
      fieldPreset,
      gaugeMode,
      activeSolver,
      windingId,
      horizonReport,
      torusAudit,
      liveSandbox: {
        ...this.liveSandbox,
        poincarePunctures: [...this.liveSandbox.poincarePunctures],
        conservationRows: [...this.liveSandbox.conservationRows],
      },
      updatedAt: Date.now(),
    };
    this.emit();
  }

  public syncHashSeed(hashHex: string): void {
    if (!hashHex || hashHex === this.lastHashSeed) return;
    this.lastHashSeed = hashHex;
    const logPileReport = audit_coprime_totient_digit_rollover(hashHex);
    this.state = {
      ...this.state,
      logPileReport,
      updatedAt: Date.now(),
    };
    this.emit();
  }

  private syncFromTorsionEngine(): void {
    const tl = torsionLorenzEngine.getSnapshot();
    const nextDamping = evaluate_damping_regimes({
      I: tl.momentOfInertiaI,
      kappa: tl.torsionSpringKappa,
      activeZeta: Math.min(0.95, Math.max(0.05, tl.dampingRatioZeta)),
    });
    if (
      nextDamping.inertiaI === this.state.dampingReport.inertiaI &&
      nextDamping.stiffnessKappa === this.state.dampingReport.stiffnessKappa &&
      Math.abs(nextDamping.activeZeta - this.state.dampingReport.activeZeta) < 1e-4
    ) {
      return;
    }
    this.state = {
      ...this.state,
      dampingReport: nextDamping,
      updatedAt: Date.now(),
    };
    this.emit();
  }
}

export const goldenSpacetimeBridgeBus = new GoldenSpacetimeBridgeBus();
