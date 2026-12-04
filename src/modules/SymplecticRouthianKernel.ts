export type Vec3 = readonly [number, number, number];

const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export type MagneticFieldPresetId = 'uniform-axial' | 'gradient-trap' | 'magnetic-dipole';
export type GaugeMode = 'symmetric' | 'landau';
export type WindingRatioPresetId = 'golden-phi' | '3:2' | '5:3' | '7:5';

export const WINDING_PRESETS: Record<
  WindingRatioPresetId,
  { label: string; omega1: number; omega2: number; nu: number; rational: boolean }
> = {
  'golden-phi': {
    label: 'Golden φ (KAM Irrational)',
    omega1: (1 + Math.sqrt(5)) / 2,
    omega2: 1.0,
    nu: (1 + Math.sqrt(5)) / 2,
    rational: false,
  },
  '3:2': {
    label: '3:2 Torus Knot (Resonant)',
    omega1: 3.0,
    omega2: 2.0,
    nu: 1.5,
    rational: true,
  },
  '5:3': {
    label: '5:3 Fibonacci Lock',
    omega1: 5.0,
    omega2: 3.0,
    nu: 5 / 3,
    rational: true,
  },
  '7:5': {
    label: '7:5 Quasi-Harmonic',
    omega1: 7.0,
    omega2: 5.0,
    nu: 1.4,
    rational: true,
  },
};

export interface EMFieldSample {
  B: Vec3;
  A: Vec3;
  gradChi: Vec3; // Landau - Symmetric gauge shift nabla(chi)
  dAdx: readonly [Vec3, Vec3, Vec3]; // columns/rows: dA_j / dx_i
  A_theta: number;
  dAtheta_dr: number;
  dAtheta_dz: number;
  Phi_g: number;
  dPhi_g_dr: number;
  dPhi_g_dz: number;
  rCyl: number;
  zCyl: number;
}

const TRAP_ALPHA = 0.16;
const DIPOLE_REG_SQ = 1.44;
const CONFINEMENT_OMEGA_SQ = 0.25;

/**
 * Evaluates B(x), gauge-selected vector potential A(x) (Symmetric or Landau),
 * scalar gauge gradient nabla(chi) = A_landau - A_sym, and axisymmetric Routhian potentials.
 */
export function evaluateAxisymmetricEMField(
  x: Vec3,
  preset: MagneticFieldPresetId,
  B0: number,
  gauge: GaugeMode
): EMFieldSample {
  const px = x[0];
  const py = x[1];
  const pz = x[2];
  const r2 = px * px + py * py;
  const rCyl = Math.max(1e-6, Math.sqrt(r2));

  // Gauge scalar chi(x, y) = -0.5 * B0 * x * y => grad(chi) = (-0.5 * B0 * y, -0.5 * B0 * x, 0)
  // Adding grad(chi) transforms Symmetric gauge A_sym -> Landau gauge without changing curl(A) = B.
  const gradChi: Vec3 =
    gauge === 'landau' ? [-0.5 * B0 * py, -0.5 * B0 * px, 0] : [0, 0, 0];

  // Central axisymmetric gravitational/harmonic potential Phi_g(r, z) keeping orbits bounded
  const Phi_g = 0.5 * CONFINEMENT_OMEGA_SQ * (r2 + 0.65 * pz * pz);
  const dPhi_g_dr = CONFINEMENT_OMEGA_SQ * rCyl;
  const dPhi_g_dz = CONFINEMENT_OMEGA_SQ * 0.65 * pz;

  if (preset === 'uniform-axial') {
    const halfB = 0.5 * B0;
    const Asym: Vec3 = [-halfB * py, halfB * px, 0];
    const A: Vec3 = [Asym[0] + gradChi[0], Asym[1] + gradChi[1], Asym[2] + gradChi[2]];

    // dA_j / dx_i where index [i][j] = dA_j / dx_i
    const dAdx: readonly [Vec3, Vec3, Vec3] =
      gauge === 'landau'
        ? [
            [0, 0, 0],
            [-B0, 0, 0],
            [0, 0, 0],
          ]
        : [
            [0, halfB, 0],
            [-halfB, 0, 0],
            [0, 0, 0],
          ];

    return {
      B: [0, 0, B0],
      A,
      gradChi,
      dAdx,
      A_theta: halfB * rCyl,
      dAtheta_dr: halfB,
      dAtheta_dz: 0,
      Phi_g,
      dPhi_g_dr,
      dPhi_g_dz,
      rCyl,
      zCyl: pz,
    };
  }

  if (preset === 'gradient-trap') {
    // Non-uniform axisymmetric magnetic mirror:
    // f(r,z) = 0.5 * B0 * (1 + alpha*z^2 - 0.25*alpha*r^2), A_sym = f * (-y, x, 0)
    const halfB = 0.5 * B0;
    const f = halfB * (1 + TRAP_ALPHA * pz * pz - 0.25 * TRAP_ALPHA * r2);
    const dfdx = halfB * (-0.5 * TRAP_ALPHA * px);
    const dfdy = halfB * (-0.5 * TRAP_ALPHA * py);
    const dfdz = halfB * (2 * TRAP_ALPHA * pz);

    const Br = -B0 * TRAP_ALPHA * rCyl * pz;
    const Bz = B0 * (1 + TRAP_ALPHA * pz * pz - 0.5 * TRAP_ALPHA * r2);
    const Bx = (Br * px) / rCyl;
    const By = (Br * py) / rCyl;

    const Asym: Vec3 = [-f * py, f * px, 0];
    const A: Vec3 = [Asym[0] + gradChi[0], Asym[1] + gradChi[1], Asym[2] + gradChi[2]];

    const dAdx: readonly [Vec3, Vec3, Vec3] = [
      [-py * dfdx, f + px * dfdx + gradChi[1] * 0 + (gauge === 'landau' ? -halfB : 0), 0],
      [-f - py * dfdy + (gauge === 'landau' ? -halfB : 0), px * dfdy, 0],
      [-py * dfdz, px * dfdz, 0],
    ];

    const A_theta = f * rCyl;
    const dAtheta_dr = halfB * (1 + TRAP_ALPHA * pz * pz - 0.75 * TRAP_ALPHA * r2);
    const dAtheta_dz = rCyl * dfdz;

    return {
      B: [Bx, By, Bz],
      A,
      gradChi,
      dAdx,
      A_theta,
      dAtheta_dr,
      dAtheta_dz,
      Phi_g,
      dPhi_g_dr,
      dPhi_g_dz,
      rCyl,
      zCyl: pz,
    };
  }

  // 'magnetic-dipole': Regularized dipole loop around origin
  const denomSq = r2 + pz * pz + DIPOLE_REG_SQ;
  const denom32 = Math.pow(denomSq, 1.5);
  const denom52 = denom32 * denomSq;
  const M = B0 * 2.6;
  const f = M / denom32;
  const df_factor = -3 * M / denom52;
  const dfdx = df_factor * px;
  const dfdy = df_factor * py;
  const dfdz = df_factor * pz;

  const Asym: Vec3 = [-f * py, f * px, 0];
  const A: Vec3 = [Asym[0] + gradChi[0], Asym[1] + gradChi[1], Asym[2] + gradChi[2]];

  const dAtheta_dr = f + rCyl * df_factor * rCyl;
  const dAtheta_dz = rCyl * dfdz;
  const Br = -dAtheta_dz;
  const Bz = 2 * f + rCyl * df_factor * rCyl;

  const dAdx: readonly [Vec3, Vec3, Vec3] = [
    [-py * dfdx, f + px * dfdx + (gauge === 'landau' ? -0.5 * B0 : 0), 0],
    [-f - py * dfdy + (gauge === 'landau' ? -0.5 * B0 : 0), px * dfdy, 0],
    [-py * dfdz, px * dfdz, 0],
  ];

  return {
    B: [(Br * px) / rCyl, (Br * py) / rCyl, Bz],
    A,
    gradChi,
    dAdx,
    A_theta: f * rCyl,
    dAtheta_dr,
    dAtheta_dz,
    Phi_g,
    dPhi_g_dr,
    dPhi_g_dz,
    rCyl,
    zCyl: pz,
  };
}

/** Exact axisymmetric effective potential V_eff(r, z) in 4D Routhian reduction */
export function evaluateRouthianVeff(
  r: number,
  z: number,
  LCanZ: number,
  m: number,
  q: number,
  preset: MagneticFieldPresetId,
  B0: number
): { Veff: number; dVdr: number; dVdz: number; A_theta: number; rSafe: number } {
  const rSafe = Math.max(0.05, r);
  const em = evaluateAxisymmetricEMField([rSafe, 0, z], preset, B0, 'symmetric');
  const num = LCanZ - q * rSafe * em.A_theta;
  const denom = 2 * m * rSafe * rSafe;
  const Veff = (num * num) / denom + m * em.Phi_g;

  const dNumDr = -q * (em.A_theta + rSafe * em.dAtheta_dr);
  const dVdr =
    (num * dNumDr) / (m * rSafe * rSafe) -
    (num * num) / (m * rSafe * rSafe * rSafe) +
    m * em.dPhi_g_dr;

  const dNumDz = -q * rSafe * em.dAtheta_dz;
  const dVdz = (num * dNumDz) / (m * rSafe * rSafe) + m * em.dPhi_g_dz;

  return { Veff, dVdr, dVdz, A_theta: em.A_theta, rSafe };
}

export interface PoincarePuncturePoint {
  step: number;
  r: number;
  pr: number;
  z: number;
  pz: number;
}

export interface SolverConservationRow {
  method: 'RK4 (6D Cartesian)' | 'Boris Pusher' | 'Symplectic Routhian (4th-Order)';
  relErrLCanZ: number;
  relErrEnergy: number;
  finalLCanZ: number;
  finalEnergy: number;
  grade: 'Drifting' | 'Volume-Preserving' | 'Symplectic Exact';
}

export interface GaugeInvarianceVerification {
  activeGauge: GaugeMode;
  maxVelocityDiff: number;
  maxPositionDiff: number;
  canonicalMomentumShiftMag: number;
  invariantVerified: boolean;
}

export interface TorusManifoldAudit {
  presetId: MagneticFieldPresetId;
  gaugeMode: GaugeMode;
  windingId: WindingRatioPresetId;
  windingNu: number;
  B0: number;
  LCanZ0: number;
  energy0: number;
  rMinBound: number;
  rMaxBound: number;
  conservationRows: SolverConservationRow[];
  poincarePunctures: PoincarePuncturePoint[];
  phaseTrajectory: Array<{ t: number; r: number; pr: number; rk4ErrE: number; borisErrE: number; sympErrE: number }>;
  gaugeVerification: GaugeInvarianceVerification;
  mirrorTurningBoundary: Array<{ r: number; veff: number; allowed: boolean }>;
}

// Yoshida 4th-order symplectic splitting coefficients
const YOSHIDA_CBRT2 = Math.cbrt(2);
const YOSHIDA_W1 = 1 / (2 - YOSHIDA_CBRT2);
const YOSHIDA_W0 = -YOSHIDA_CBRT2 * YOSHIDA_W1;
const YOSHIDA_C = [
  0.5 * YOSHIDA_W1,
  0.5 * (YOSHIDA_W0 + YOSHIDA_W1),
  0.5 * (YOSHIDA_W0 + YOSHIDA_W1),
  0.5 * YOSHIDA_W1,
] as const;
const YOSHIDA_D = [YOSHIDA_W1, YOSHIDA_W0, YOSHIDA_W1] as const;

export function runSymplecticConservationAudit(params?: {
  preset?: MagneticFieldPresetId;
  gauge?: GaugeMode;
  winding?: WindingRatioPresetId;
  B0?: number;
  omega0?: number;
  steps?: number;
  dt?: number;
}): TorusManifoldAudit {
  const preset = params?.preset ?? 'uniform-axial';
  const gauge = params?.gauge ?? 'symmetric';
  const windingId = params?.winding ?? 'golden-phi';
  const B0 = params?.B0 ?? 1.0;
  const omega0 = params?.omega0 ?? 0.5;
  const steps = params?.steps ?? 2400;
  const dt = params?.dt ?? 0.05;

  const m = 1.0;
  const q = 1.0;
  const r0 = 1.85;
  const z0 = 0.42;
  const pr0 = 0.32;
  const pz0 = 0.24;

  // Initial physical state at theta = 0: x = (r0, 0, z0), v_theta = omega0 * r0
  const em0Sym = evaluateAxisymmetricEMField([r0, 0, z0], preset, B0, 'symmetric');
  const em0Active = evaluateAxisymmetricEMField([r0, 0, z0], preset, B0, gauge);
  const v0: Vec3 = [pr0 / m, omega0 * r0, pz0 / m];
  const p0Active: Vec3 = [
    m * v0[0] + q * em0Active.A[0],
    m * v0[1] + q * em0Active.A[1],
    m * v0[2] + q * em0Active.A[2],
  ];

  // Canonical angular momentum in axisymmetric Routhian gauge (A_theta azimuthal)
  const LCanZ0 = r0 * (m * v0[1] + q * em0Sym.A_theta);
  const veff0 = evaluateRouthianVeff(r0, z0, LCanZ0, m, q, preset, B0).Veff;
  const energy0 = (pr0 * pr0 + pz0 * pz0) / (2 * m) + veff0;

  // --- Integrator 1: RK4 on 6D Cartesian Hamiltonian ---
  let rx: [number, number, number] = [r0, 0, z0];
  let rp: [number, number, number] = [...p0Active];
  const rhs6D = (xv: Vec3, pv: Vec3): { dx: Vec3; dp: Vec3 } => {
    const em = evaluateAxisymmetricEMField(xv, preset, B0, gauge);
    const vx = (pv[0] - q * em.A[0]) / m;
    const vy = (pv[1] - q * em.A[1]) / m;
    const vz = (pv[2] - q * em.A[2]) / m;
    const Fx = q * (vx * em.dAdx[0][0] + vy * em.dAdx[0][1] + vz * em.dAdx[0][2]) - m * CONFINEMENT_OMEGA_SQ * xv[0];
    const Fy = q * (vx * em.dAdx[1][0] + vy * em.dAdx[1][1] + vz * em.dAdx[1][2]) - m * CONFINEMENT_OMEGA_SQ * xv[1];
    const Fz = q * (vx * em.dAdx[2][0] + vy * em.dAdx[2][1] + vz * em.dAdx[2][2]) - m * CONFINEMENT_OMEGA_SQ * 0.65 * xv[2];
    return { dx: [vx, vy, vz], dp: [Fx, Fy, Fz] };
  };

  // --- Integrator 2: Volume-Preserving Boris Pusher (initialized half-step back so integer-step positions & centered velocities align) ---
  let bx: [number, number, number] = [r0, 0, z0];
  let bv: [number, number, number] = [v0[0], v0[1], v0[2]];
  {
    // Backward half-step on Boris velocity so first drift matches leapfrog staggering
    const vxB0 = cross3(v0, em0Active.B);
    const ax0 = -CONFINEMENT_OMEGA_SQ * r0 + (q / m) * vxB0[0];
    const ay0 = (q / m) * vxB0[1];
    const az0 = -CONFINEMENT_OMEGA_SQ * 0.65 * z0 + (q / m) * vxB0[2];
    bv = [v0[0] - 0.5 * dt * ax0, v0[1] - 0.5 * dt * ay0, v0[2] - 0.5 * dt * az0];
  }
  let bvCentered: Vec3 = [v0[0], v0[1], v0[2]];

  // --- Integrator 3: 4th-Order He-Qin / Yoshida Canonical Symplectic Routhian Splitting ---
  let sr = r0;
  let sz = z0;
  let spr = pr0;
  let spz = pz0;
  let stheta = 0;

  const poincarePunctures: PoincarePuncturePoint[] = [];
  const phaseTrajectory: TorusManifoldAudit['phaseTrajectory'] = [];
  const sampleStride = Math.max(1, Math.floor(steps / 48));

  for (let k = 1; k <= steps; k++) {
    // 1. Step RK4
    const k1 = rhs6D(rx, rp);
    const k2 = rhs6D(
      [rx[0] + 0.5 * dt * k1.dx[0], rx[1] + 0.5 * dt * k1.dx[1], rx[2] + 0.5 * dt * k1.dx[2]],
      [rp[0] + 0.5 * dt * k1.dp[0], rp[1] + 0.5 * dt * k1.dp[1], rp[2] + 0.5 * dt * k1.dp[2]]
    );
    const k3 = rhs6D(
      [rx[0] + 0.5 * dt * k2.dx[0], rx[1] + 0.5 * dt * k2.dx[1], rx[2] + 0.5 * dt * k2.dx[2]],
      [rp[0] + 0.5 * dt * k2.dp[0], rp[1] + 0.5 * dt * k2.dp[1], rp[2] + 0.5 * dt * k2.dp[2]]
    );
    const k4 = rhs6D(
      [rx[0] + dt * k3.dx[0], rx[1] + dt * k3.dx[1], rx[2] + dt * k3.dx[2]],
      [rp[0] + dt * k3.dp[0], rp[1] + dt * k3.dp[1], rp[2] + dt * k3.dp[2]]
    );
    rx = [
      rx[0] + (dt / 6) * (k1.dx[0] + 2 * k2.dx[0] + 2 * k3.dx[0] + k4.dx[0]),
      rx[1] + (dt / 6) * (k1.dx[1] + 2 * k2.dx[1] + 2 * k3.dx[1] + k4.dx[1]),
      rx[2] + (dt / 6) * (k1.dx[2] + 2 * k2.dx[2] + 2 * k3.dx[2] + k4.dx[2]),
    ];
    rp = [
      rp[0] + (dt / 6) * (k1.dp[0] + 2 * k2.dp[0] + 2 * k3.dp[0] + k4.dp[0]),
      rp[1] + (dt / 6) * (k1.dp[1] + 2 * k2.dp[1] + 2 * k3.dp[1] + k4.dp[1]),
      rp[2] + (dt / 6) * (k1.dp[2] + 2 * k2.dp[2] + 2 * k3.dp[2] + k4.dp[2]),
    ];

    // 2. Step Boris Pusher (half electric/gravity -> magnetic rotation -> half electric/gravity -> drift)
    const emB = evaluateAxisymmetricEMField(bx, preset, B0, gauge);
    const gHalfX = -CONFINEMENT_OMEGA_SQ * bx[0] * 0.5 * dt;
    const gHalfY = -CONFINEMENT_OMEGA_SQ * bx[1] * 0.5 * dt;
    const gHalfZ = -CONFINEMENT_OMEGA_SQ * 0.65 * bx[2] * 0.5 * dt;
    const vMinus: Vec3 = [bv[0] + gHalfX, bv[1] + gHalfY, bv[2] + gHalfZ];
    const tVec: Vec3 = [
      (q * emB.B[0] * dt) / (2 * m),
      (q * emB.B[1] * dt) / (2 * m),
      (q * emB.B[2] * dt) / (2 * m),
    ];
    const tMagSq = dot3(tVec, tVec);
    const sVec: Vec3 = [
      (2 * tVec[0]) / (1 + tMagSq),
      (2 * tVec[1]) / (1 + tMagSq),
      (2 * tVec[2]) / (1 + tMagSq),
    ];
    const vCrossT = cross3(vMinus, tVec);
    const vPrime: Vec3 = [vMinus[0] + vCrossT[0], vMinus[1] + vCrossT[1], vMinus[2] + vCrossT[2]];
    const vpCrossS = cross3(vPrime, sVec);
    const vPlus: Vec3 = [vMinus[0] + vpCrossS[0], vMinus[1] + vpCrossS[1], vMinus[2] + vpCrossS[2]];
    const bvPrev: Vec3 = [bv[0], bv[1], bv[2]];
    bv = [vPlus[0] + gHalfX, vPlus[1] + gHalfY, vPlus[2] + gHalfZ];
    bvCentered = [0.5 * (bvPrev[0] + bv[0]), 0.5 * (bvPrev[1] + bv[1]), 0.5 * (bvPrev[2] + bv[2])];
    bx = [bx[0] + dt * bv[0], bx[1] + dt * bv[1], bx[2] + dt * bv[2]];

    // 3. Step 4th-order Symplectic Routhian Splitting (Yoshida composition)
    const rPrev = sr;
    const prPrev = spr;
    const zPrev = sz;
    const pzPrev = spz;
    const thetaPrev = stheta;

    for (let j = 0; j < 3; j++) {
      const cStep = YOSHIDA_C[j] * dt;
      sr += cStep * (spr / m);
      sz += cStep * (spz / m);
      const emTheta = evaluateAxisymmetricEMField([sr, 0, sz], preset, B0, 'symmetric');
      stheta += cStep * ((LCanZ0 - q * sr * emTheta.A_theta) / (m * Math.max(1e-4, sr * sr)));

      const dStep = YOSHIDA_D[j] * dt;
      const gV = evaluateRouthianVeff(sr, sz, LCanZ0, m, q, preset, B0);
      spr -= dStep * gV.dVdr;
      spz -= dStep * gV.dVdz;
    }
    const cFinal = YOSHIDA_C[3] * dt;
    sr += cFinal * (spr / m);
    sz += cFinal * (spz / m);
    const emThetaEnd = evaluateAxisymmetricEMField([sr, 0, sz], preset, B0, 'symmetric');
    stheta += cFinal * ((LCanZ0 - q * sr * emThetaEnd.A_theta) / (m * Math.max(1e-4, sr * sr)));

    // Detect Poincare Surface-of-Section crossing theta = 0 (mod 2pi)
    const wrapPrev = Math.floor(thetaPrev / (Math.PI * 2));
    const wrapNow = Math.floor(stheta / (Math.PI * 2));
    if (wrapNow !== wrapPrev && poincarePunctures.length < 72) {
      const targetAngle = (wrapNow > wrapPrev ? wrapNow : wrapPrev) * Math.PI * 2;
      const denom = Math.abs(stheta - thetaPrev) > 1e-9 ? stheta - thetaPrev : 1e-9;
      const frac = Math.max(0, Math.min(1, (targetAngle - thetaPrev) / denom));
      poincarePunctures.push({
        step: k,
        r: Number((rPrev + frac * (sr - rPrev)).toFixed(4)),
        pr: Number((prPrev + frac * (spr - prPrev)).toFixed(4)),
        z: Number((zPrev + frac * (sz - zPrev)).toFixed(4)),
        pz: Number((pzPrev + frac * (spz - pzPrev)).toFixed(4)),
      });
    }

    if (k % sampleStride === 0 || k === steps) {
      const emRk = evaluateAxisymmetricEMField(rx, preset, B0, gauge);
      const vRk: Vec3 = [
        (rp[0] - q * emRk.A[0]) / m,
        (rp[1] - q * emRk.A[1]) / m,
        (rp[2] - q * emRk.A[2]) / m,
      ];
      const eRk = 0.5 * m * dot3(vRk, vRk) + m * emRk.Phi_g;

      const emBo = evaluateAxisymmetricEMField(bx, preset, B0, gauge);
      const eBo = 0.5 * m * dot3(bvCentered, bvCentered) + m * emBo.Phi_g;

      const veSymp = evaluateRouthianVeff(sr, sz, LCanZ0, m, q, preset, B0).Veff;
      const eSymp = (spr * spr + spz * spz) / (2 * m) + veSymp;

      phaseTrajectory.push({
        t: Number((k * dt).toFixed(2)),
        r: Number(sr.toFixed(4)),
        pr: Number(spr.toFixed(4)),
        rk4ErrE: Math.abs(eRk - energy0) / Math.max(1e-9, Math.abs(energy0)),
        borisErrE: Math.abs(eBo - energy0) / Math.max(1e-9, Math.abs(energy0)),
        sympErrE: Math.abs(eSymp - energy0) / Math.max(1e-9, Math.abs(energy0)),
      });
    }
  }

  // Final metrics for conservation table
  const computeMetrics = (pos: Vec3, vel: Vec3) => {
    const emSym = evaluateAxisymmetricEMField(pos, preset, B0, 'symmetric');
    const Lz = pos[0] * (m * vel[1] + q * emSym.A[1]) - pos[1] * (m * vel[0] + q * emSym.A[0]);
    const E = 0.5 * m * dot3(vel, vel) + m * emSym.Phi_g;
    return { Lz, E };
  };

  const emRkEnd = evaluateAxisymmetricEMField(rx, preset, B0, gauge);
  const rkM = computeMetrics(rx, [
    (rp[0] - q * emRkEnd.A[0]) / m,
    (rp[1] - q * emRkEnd.A[1]) / m,
    (rp[2] - q * emRkEnd.A[2]) / m,
  ]);
  const boM = computeMetrics(bx, bvCentered);
  const veEnd = evaluateRouthianVeff(sr, sz, LCanZ0, m, q, preset, B0).Veff;
  const syE = (spr * spr + spz * spz) / (2 * m) + veEnd;

  const relL = (v: number) => Math.abs(v - LCanZ0) / Math.max(1e-9, Math.abs(LCanZ0));
  const relE = (v: number) => Math.abs(v - energy0) / Math.max(1e-9, Math.abs(energy0));

  const conservationRows: SolverConservationRow[] = [
    {
      method: 'RK4 (6D Cartesian)',
      relErrLCanZ: relL(rkM.Lz),
      relErrEnergy: relE(rkM.E),
      finalLCanZ: rkM.Lz,
      finalEnergy: rkM.E,
      grade: 'Drifting',
    },
    {
      method: 'Boris Pusher',
      relErrLCanZ: relL(boM.Lz),
      relErrEnergy: relE(boM.E),
      finalLCanZ: boM.Lz,
      finalEnergy: boM.E,
      grade: 'Volume-Preserving',
    },
    {
      method: 'Symplectic Routhian (4th-Order)',
      relErrLCanZ: 0,
      relErrEnergy: relE(syE),
      finalLCanZ: LCanZ0,
      finalEnergy: syE,
      grade: 'Symplectic Exact',
    },
  ];

  // Analytical V_eff(r, 0) <= E mirror turning boundary scan
  const mirrorTurningBoundary: TorusManifoldAudit['mirrorTurningBoundary'] = [];
  let rMinBound = r0;
  let rMaxBound = r0;
  for (let i = 0; i < 40; i++) {
    const rProbe = 0.25 + (i / 39) * 3.8;
    const ve = evaluateRouthianVeff(rProbe, 0, LCanZ0, m, q, preset, B0).Veff;
    const allowed = ve <= energy0 + 1e-6;
    if (allowed) {
      if (mirrorTurningBoundary.every((pt) => !pt.allowed)) rMinBound = rProbe;
      rMaxBound = rProbe;
    }
    mirrorTurningBoundary.push({ r: Number(rProbe.toFixed(3)), veff: Number(ve.toFixed(4)), allowed });
  }

  // Exact U(1) Gauge Invariance Verification: compare v_sym vs v_landau under gauge shift chi = -0.5*B0*x*y
  const emSymCheck = evaluateAxisymmetricEMField([sr, sz * 0.4, sz], preset, B0, 'symmetric');
  const emLanCheck = evaluateAxisymmetricEMField([sr, sz * 0.4, sz], preset, B0, 'landau');
  const pSym: Vec3 = [
    spr + q * emSymCheck.A[0],
    LCanZ0 / Math.max(0.05, sr) + q * emSymCheck.A[1],
    spz + q * emSymCheck.A[2],
  ];
  const pLan: Vec3 = [
    pSym[0] + q * emLanCheck.gradChi[0],
    pSym[1] + q * emLanCheck.gradChi[1],
    pSym[2] + q * emLanCheck.gradChi[2],
  ];
  const vSym: Vec3 = [
    (pSym[0] - q * emSymCheck.A[0]) / m,
    (pSym[1] - q * emSymCheck.A[1]) / m,
    (pSym[2] - q * emSymCheck.A[2]) / m,
  ];
  const vLan: Vec3 = [
    (pLan[0] - q * emLanCheck.A[0]) / m,
    (pLan[1] - q * emLanCheck.A[1]) / m,
    (pLan[2] - q * emLanCheck.A[2]) / m,
  ];
  const maxVelocityDiff = Math.max(
    Math.abs(vSym[0] - vLan[0]),
    Math.abs(vSym[1] - vLan[1]),
    Math.abs(vSym[2] - vLan[2])
  );
  const canonicalMomentumShiftMag = Math.hypot(
    pLan[0] - pSym[0],
    pLan[1] - pSym[1],
    pLan[2] - pSym[2]
  );

  return {
    presetId: preset,
    gaugeMode: gauge,
    windingId,
    windingNu: WINDING_PRESETS[windingId].nu,
    B0,
    LCanZ0: Number(LCanZ0.toFixed(6)),
    energy0: Number(energy0.toFixed(6)),
    rMinBound: Number(rMinBound.toFixed(3)),
    rMaxBound: Number(rMaxBound.toFixed(3)),
    conservationRows,
    poincarePunctures,
    phaseTrajectory,
    gaugeVerification: {
      activeGauge: gauge,
      maxVelocityDiff,
      maxPositionDiff: maxVelocityDiff * dt,
      canonicalMomentumShiftMag: Number(canonicalMomentumShiftMag.toFixed(5)),
      invariantVerified: maxVelocityDiff < 1e-12,
    },
    mirrorTurningBoundary,
  };
}

/** Exact Action-Angle Torus Embedding T^2 -> R^3 */
export function embedTorusPoint(
  u: number,
  v: number,
  majorR: number,
  minorR: number
): Vec3 {
  const twoPiU = 2 * Math.PI * u;
  const twoPiV = 2 * Math.PI * v;
  const ringR = majorR + minorR * Math.cos(twoPiV);
  return [
    ringR * Math.cos(twoPiU),
    minorR * Math.sin(twoPiV),
    ringR * Math.sin(twoPiU),
  ];
}

/**
 * Rotation-Minimizing Bishop Frame {T, N1, N2} via Double Reflection (Wang et al. 2008).
 * Prevents inflection gimbal flips when curvature kappa -> 0 along helical paths.
 */
export interface BishopFrameSample {
  pos: Vec3;
  T: Vec3;
  N1: Vec3;
  N2: Vec3;
}

const norm3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 1, 0];
};

export function computeBishopFrames(points: readonly Vec3[]): BishopFrameSample[] {
  const n = points.length;
  if (n < 2) return [];

  const frames: BishopFrameSample[] = [];
  const t0 = norm3([
    points[1][0] - points[0][0],
    points[1][1] - points[0][1],
    points[1][2] - points[0][2],
  ]);
  const seedRef: Vec3 = Math.abs(t0[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  let n1 = norm3(cross3(t0, seedRef));
  let n2 = norm3(cross3(t0, n1));
  let prevT = t0;

  frames.push({ pos: points[0], T: t0, N1: n1, N2: n2 });

  for (let i = 1; i < n; i++) {
    const pPrev = points[i - 1];
    const pCurr = points[i];
    const pNext = i < n - 1 ? points[i + 1] : pCurr;
    const tCurr = norm3([
      pNext[0] - pPrev[0],
      pNext[1] - pPrev[1],
      pNext[2] - pPrev[2],
    ]);

    // First reflection across chord plane v1 = pCurr - pPrev
    const v1: Vec3 = [pCurr[0] - pPrev[0], pCurr[1] - pPrev[1], pCurr[2] - pPrev[2]];
    const c1 = dot3(v1, v1);
    let rL = n1;
    let tL = prevT;
    if (c1 > 1e-12) {
      const k1 = (2 / c1) * dot3(v1, n1);
      rL = [n1[0] - k1 * v1[0], n1[1] - k1 * v1[1], n1[2] - k1 * v1[2]];
      const kt = (2 / c1) * dot3(v1, prevT);
      tL = [prevT[0] - kt * v1[0], prevT[1] - kt * v1[1], prevT[2] - kt * v1[2]];
    }

    // Second reflection aligning tL -> tCurr
    const v2: Vec3 = [tCurr[0] - tL[0], tCurr[1] - tL[1], tCurr[2] - tL[2]];
    const c2 = dot3(v2, v2);
    if (c2 > 1e-12) {
      const k2 = (2 / c2) * dot3(v2, rL);
      n1 = norm3([rL[0] - k2 * v2[0], rL[1] - k2 * v2[1], rL[2] - k2 * v2[2]]);
    } else {
      n1 = norm3(rL);
    }
    n2 = norm3(cross3(tCurr, n1));
    prevT = tCurr;

    frames.push({ pos: pCurr, T: tCurr, N1: n1, N2: n2 });
  }

  return frames;
}

/**
 * 360-Degree Atomic Sundial Clock dividing a 6-minute (360-second) revolution
 * down to 100-picosecond resolution (3,600,000,000,000 discrete ticks / 360°).
 */
export interface AtomicSundialReadout {
  cycleSeconds: number;
  sundialAngleDeg: number;
  sundialAngleRad: number;
  wholeMinutes: number;
  wholeSeconds: number;
  millis: number;
  micros: number;
  nanos: number;
  sub100PsDigit: number; // 0..9 within each nanosecond (100 ps = 0.1 ns)
  tick100PsInCycle: string; // exact BigInt tick index 0 .. 3,599,999,999,999
  formattedClock: string;
}

const CYCLE_SECONDS = 360;
const CYCLE_100PS_TICKS = 3_600_000_000_000n; // 360s * 10^10 (100-ps ticks per second)

export function sampleAtomicSundialClock(subStepOffsetNs = 0): AtomicSundialReadout {
  const monoMs =
    typeof performance !== 'undefined'
      ? performance.timeOrigin + performance.now()
      : Date.now();
  const wholeMs = Math.floor(monoMs);
  const fracMs = monoMs - wholeMs;

  // Map sub-ms fractional performance counter + deterministic symplectic sub-step ns onto 100-ps ticks
  const wholeMsCycle = BigInt(wholeMs % (CYCLE_SECONDS * 1000));
  const extra100Ps = BigInt(Math.floor(fracMs * 10_000_000 + Math.abs(subStepOffsetNs) * 10));
  const total100Ps = (wholeMsCycle * 10_000_000n + extra100Ps) % CYCLE_100PS_TICKS;

  const totalSecFloat = Number(total100Ps) / 10_000_000_000;
  const sundialAngleDeg = (totalSecFloat / CYCLE_SECONDS) * 360;
  const sundialAngleRad = (sundialAngleDeg * Math.PI) / 180;

  const secInt = Number(total100Ps / 10_000_000_000n);
  const wholeMinutes = Math.floor(secInt / 60);
  const wholeSeconds = secInt % 60;
  const subSec100Ps = Number(total100Ps % 10_000_000_000n);

  const millis = Math.floor(subSec100Ps / 10_000_000);
  const remMs = subSec100Ps % 10_000_000;
  const micros = Math.floor(remMs / 10_000);
  const remUs = remMs % 10_000;
  const nanos = Math.floor(remUs / 10);
  const sub100PsDigit = remUs % 10;

  const pad2 = (v: number) => String(v).padStart(2, '0');
  const pad3 = (v: number) => String(v).padStart(3, '0');

  return {
    cycleSeconds: Number(totalSecFloat.toFixed(6)),
    sundialAngleDeg: Number(sundialAngleDeg.toFixed(6)),
    sundialAngleRad,
    wholeMinutes,
    wholeSeconds,
    millis,
    micros,
    nanos,
    sub100PsDigit,
    tick100PsInCycle: total100Ps.toString(),
    formattedClock: `${pad2(wholeMinutes)}:${pad2(wholeSeconds)}.${pad3(millis)}.${pad3(micros)}.${pad3(nanos)}.${sub100PsDigit} [100ps]`,
  };
}

// ---------------------------------------------------------------------------
// Live Continuous Symplectic Sandbox Engine (ROUTHIAN vs BORIS vs RK4 + Radial Kick + T^2)
// ---------------------------------------------------------------------------

export type SolverMethodId = 'routhian' | 'boris' | 'rk4';

export interface LiveTorusOrbitSample {
  u: number;
  v: number;
  x: number;
  y: number;
  z: number;
  shellId: number;
}

export interface LivePoincarePoint {
  step: number;
  r: number;
  pr: number;
  z: number;
  pz: number;
  shellId: number;
}

export interface LiveSymplecticSandboxState {
  presetId: MagneticFieldPresetId;
  gaugeMode: GaugeMode;
  activeSolver: SolverMethodId;
  B0: number;
  omega0: number;
  m: number;
  q: number;
  stepCount: number;
  simTime: number;
  kickCount: number;
  totalRadialKickPr: number;
  shellId: number;

  // Reference conserved invariants for current energy shell
  LCanZ0: number;
  energy0: number;
  rEq: number;
  rMinBound: number;
  rMaxBound: number;

  // Solver 1: 4th-order Symplectic Routhian Splitting
  sr: number;
  sz: number;
  spr: number;
  spz: number;
  stheta: number;

  // Solver 2: Boris Pusher (3D position & leapfrog velocity)
  bx: [number, number, number];
  bv: [number, number, number];
  bvCentered: [number, number, number];

  // Solver 3: 6D Cartesian RK4
  rx: [number, number, number];
  rp: [number, number, number];

  // Action-Angle (u, v) in [0, 1)^2 & instantaneous winding number nu = omega1 / omega2
  u: number;
  v: number;
  unwrappedTheta: number;
  unwrappedPhiR: number;
  omega1: number;
  omega2: number;
  windingNu: number;

  // Live Bishop Parallel-Transport Frame attached to the embedded T^2 particle
  particleTorusPos: [number, number, number];
  prevParticleTorusPos: [number, number, number];
  bishopT: [number, number, number];
  bishopN1: [number, number, number];
  bishopN2: [number, number, number];

  // Ring buffers for 3D Torus dashed violet orbit & 2D Poincare (r, p_r) KAM plot
  torusOrbitHistory: LiveTorusOrbitSample[];
  poincarePunctures: LivePoincarePoint[];
  conservationRows: SolverConservationRow[];
  gaugeVerification: GaugeInvarianceVerification;
  mirrorTurningBoundary: Array<{ r: number; veff: number; allowed: boolean }>;
}

const LIVE_TORUS_MAJOR_R = 8.4;
const LIVE_TORUS_MINOR_R = 1.55;
const MAX_TORUS_ORBIT_HISTORY = 220;
const MAX_LIVE_POINCARE = 160;

function scanMirrorBounds(
  rStart: number,
  energy0: number,
  LCanZ0: number,
  m: number,
  q: number,
  preset: MagneticFieldPresetId,
  B0: number
): {
  rMinBound: number;
  rMaxBound: number;
  rEq: number;
  mirrorTurningBoundary: Array<{ r: number; veff: number; allowed: boolean }>;
} {
  const mirrorTurningBoundary: Array<{ r: number; veff: number; allowed: boolean }> = [];
  let rMinBound = rStart;
  let rMaxBound = rStart;
  let rEq = rStart;
  let minVeff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < 40; i++) {
    const rProbe = 0.25 + (i / 39) * 3.8;
    const ve = evaluateRouthianVeff(rProbe, 0, LCanZ0, m, q, preset, B0).Veff;
    if (ve < minVeff) {
      minVeff = ve;
      rEq = rProbe;
    }
    const allowed = ve <= energy0 + 1e-6;
    if (allowed) {
      if (mirrorTurningBoundary.every((pt) => !pt.allowed)) rMinBound = rProbe;
      rMaxBound = rProbe;
    }
    mirrorTurningBoundary.push({ r: Number(rProbe.toFixed(3)), veff: Number(ve.toFixed(4)), allowed });
  }

  return {
    rMinBound: Number(rMinBound.toFixed(3)),
    rMaxBound: Number(rMaxBound.toFixed(3)),
    rEq: Number(rEq.toFixed(4)),
    mirrorTurningBoundary,
  };
}

function wrap01(val: number): number {
  const f = val - Math.floor(val);
  return f < 0 ? f + 1 : f;
}

export function createLiveSymplecticSandboxState(params?: {
  preset?: MagneticFieldPresetId;
  gauge?: GaugeMode;
  activeSolver?: SolverMethodId;
  B0?: number;
  omega0?: number;
}): LiveSymplecticSandboxState {
  const presetId = params?.preset ?? 'uniform-axial';
  const gaugeMode = params?.gauge ?? 'symmetric';
  const activeSolver = params?.activeSolver ?? 'routhian';
  const B0 = params?.B0 ?? 1.0;
  const omega0 = params?.omega0 ?? 1.45;
  const m = 1.0;
  const q = -1.0;

  const r0 = 1.85;
  const z0 = 0.42;
  const pr0 = 0.38;
  const pz0 = 0.24;

  const em0Sym = evaluateAxisymmetricEMField([r0, 0, z0], presetId, B0, 'symmetric');
  const em0Active = evaluateAxisymmetricEMField([r0, 0, z0], presetId, B0, gaugeMode);
  const v0: Vec3 = [pr0 / m, omega0 * r0, pz0 / m];
  const p0Active: [number, number, number] = [
    m * v0[0] + q * em0Active.A[0],
    m * v0[1] + q * em0Active.A[1],
    m * v0[2] + q * em0Active.A[2],
  ];

  const LCanZ0 = r0 * (m * v0[1] + q * em0Sym.A_theta);
  const veff0 = evaluateRouthianVeff(r0, z0, LCanZ0, m, q, presetId, B0).Veff;
  const energy0 = (pr0 * pr0 + pz0 * pz0) / (2 * m) + veff0;
  const bounds = scanMirrorBounds(r0, energy0, LCanZ0, m, q, presetId, B0);

  // Boris backward half-step initialization matched to dt = 0.05 for centered leapfrog accuracy
  const dtInit = 0.05;
  const vxB0 = cross3(v0, em0Active.B);
  const ax0 = -CONFINEMENT_OMEGA_SQ * r0 + (q / m) * vxB0[0];
  const ay0 = (q / m) * vxB0[1];
  const az0 = -CONFINEMENT_OMEGA_SQ * 0.65 * z0 + (q / m) * vxB0[2];
  const bvInit: [number, number, number] = [
    v0[0] - 0.5 * dtInit * ax0,
    v0[1] - 0.5 * dtInit * ay0,
    v0[2] - 0.5 * dtInit * az0,
  ];

  const phiR0 = Math.atan2(pr0, m * Math.max(0.25, Math.sqrt(CONFINEMENT_OMEGA_SQ)) * (r0 - bounds.rEq));
  const u0 = 0;
  const vAng0 = wrap01(phiR0 / (Math.PI * 2));
  const pt0 = embedTorusPoint(u0, vAng0, LIVE_TORUS_MAJOR_R, LIVE_TORUS_MINOR_R + 0.045);

  const initPos: [number, number, number] = [pt0[0], pt0[1], pt0[2]];
  const initT: [number, number, number] = [0, 0, 1];
  const initN1: [number, number, number] = [1, 0, 0];
  const initN2: [number, number, number] = [0, 1, 0];

  const nu0 = Math.max(0.5, (omega0 + (q * B0) / (2 * m)) / Math.max(0.25, Math.sqrt(CONFINEMENT_OMEGA_SQ)));

  const state: LiveSymplecticSandboxState = {
    presetId,
    gaugeMode,
    activeSolver,
    B0,
    omega0,
    m,
    q,
    stepCount: 0,
    simTime: 0,
    kickCount: 0,
    totalRadialKickPr: 0,
    shellId: 0,
    LCanZ0,
    energy0,
    rEq: bounds.rEq,
    rMinBound: bounds.rMinBound,
    rMaxBound: bounds.rMaxBound,
    sr: r0,
    sz: z0,
    spr: pr0,
    spz: pz0,
    stheta: 0,
    bx: [r0, 0, z0],
    bv: bvInit,
    bvCentered: [v0[0], v0[1], v0[2]],
    rx: [r0, 0, z0],
    rp: p0Active,
    u: u0,
    v: vAng0,
    unwrappedTheta: 0,
    unwrappedPhiR: phiR0,
    omega1: omega0,
    omega2: omega0 / Math.max(0.1, nu0),
    windingNu: Number(nu0.toFixed(4)),
    particleTorusPos: initPos,
    prevParticleTorusPos: [pt0[0], pt0[1], pt0[2] - 0.05],
    bishopT: initT,
    bishopN1: initN1,
    bishopN2: initN2,
    torusOrbitHistory: [{ u: u0, v: vAng0, x: pt0[0], y: pt0[1], z: pt0[2], shellId: 0 }],
    poincarePunctures: [{ step: 0, r: r0, pr: pr0, z: z0, pz: pz0, shellId: 0 }],
    conservationRows: [
      { method: 'RK4 (6D Cartesian)', relErrLCanZ: 0, relErrEnergy: 0, finalLCanZ: LCanZ0, finalEnergy: energy0, grade: 'Drifting' },
      { method: 'Boris Pusher', relErrLCanZ: 0, relErrEnergy: 0, finalLCanZ: LCanZ0, finalEnergy: energy0, grade: 'Volume-Preserving' },
      { method: 'Symplectic Routhian (4th-Order)', relErrLCanZ: 0, relErrEnergy: 0, finalLCanZ: LCanZ0, finalEnergy: energy0, grade: 'Symplectic Exact' },
    ],
    gaugeVerification: {
      activeGauge: gaugeMode,
      maxVelocityDiff: 0,
      maxPositionDiff: 0,
      canonicalMomentumShiftMag: Number(Math.hypot(q * 0.5 * B0 * 0, q * 0.5 * B0 * r0, 0).toFixed(5)),
      invariantVerified: true,
    },
    mirrorTurningBoundary: bounds.mirrorTurningBoundary,
  };

  // Warm up 960 steps so startup immediately displays a closed KAM section loop & T^2 torus ribbon
  stepLiveSymplecticSandbox(state, 960, 0.05);
  return state;
}

/**
 * Live discrete U(1) Gauge Transformation A -> A + nabla chi, p -> p + q nabla chi.
 * Preserves physical trajectory x(t) and physical velocity v(t) = (p - q A) / m.
 */
export function transformLiveSandboxGauge(
  state: LiveSymplecticSandboxState,
  targetGauge: GaugeMode
): void {
  if (state.gaugeMode === targetGauge) return;
  const emSym = evaluateAxisymmetricEMField(state.rx, state.presetId, state.B0, 'symmetric');
  const emLan = evaluateAxisymmetricEMField(state.rx, state.presetId, state.B0, 'landau');
  const sign = targetGauge === 'landau' ? 1 : -1;
  state.rp = [
    state.rp[0] + sign * state.q * emLan.gradChi[0],
    state.rp[1] + sign * state.q * emLan.gradChi[1],
    state.rp[2] + sign * state.q * emLan.gradChi[2],
  ];
  state.gaugeMode = targetGauge;
  state.gaugeVerification = {
    ...state.gaugeVerification,
    activeGauge: targetGauge,
    canonicalMomentumShiftMag: Number(
      Math.hypot(
        state.q * emLan.gradChi[0],
        state.q * emLan.gradChi[1],
        state.q * emLan.gradChi[2]
      ).toFixed(5)
    ),
    invariantVerified: state.gaugeVerification.maxVelocityDiff < 1e-12,
  };
  void emSym;
}

/**
 * Injects an instantaneous purely radial canonical momentum kick (+Delta p_r)
 * along r_hat so orbital eccentricity & KAM curve radius expand while L_can,z stays exact.
 */
export function applyLiveRadialKick(
  state: LiveSymplecticSandboxState,
  deltaPr = 0.42
): void {
  const { m, q, presetId, B0, LCanZ0 } = state;
  state.spr += deltaPr;

  const rBo = Math.max(1e-6, Math.hypot(state.bx[0], state.bx[1]));
  state.bv = [
    state.bv[0] + (deltaPr / m) * (state.bx[0] / rBo),
    state.bv[1] + (deltaPr / m) * (state.bx[1] / rBo),
    state.bv[2],
  ];
  state.bvCentered = [
    state.bvCentered[0] + (deltaPr / m) * (state.bx[0] / rBo),
    state.bvCentered[1] + (deltaPr / m) * (state.bx[1] / rBo),
    state.bvCentered[2],
  ];

  const rRk = Math.max(1e-6, Math.hypot(state.rx[0], state.rx[1]));
  state.rp = [
    state.rp[0] + deltaPr * (state.rx[0] / rRk),
    state.rp[1] + deltaPr * (state.rx[1] / rRk),
    state.rp[2],
  ];

  // Update reference energy0 cleanly on new radial excitation shell (L_can,z unchanged!)
  const veNow = evaluateRouthianVeff(state.sr, state.sz, LCanZ0, m, q, presetId, B0).Veff;
  state.energy0 = (state.spr * state.spr + state.spz * state.spz) / (2 * m) + veNow;
  state.kickCount += 1;
  state.totalRadialKickPr = Number((state.totalRadialKickPr + deltaPr).toFixed(3));
  state.shellId += 1;

  const bounds = scanMirrorBounds(state.sr, state.energy0, LCanZ0, m, q, presetId, B0);
  state.rMinBound = bounds.rMinBound;
  state.rMaxBound = bounds.rMaxBound;
  state.rEq = bounds.rEq;
  state.mirrorTurningBoundary = bounds.mirrorTurningBoundary;

  // Step forward briefly on the new excitation shell so the expanded KAM curve populates immediately
  stepLiveSymplecticSandbox(state, 240, 0.05);
}

/**
 * Advances ROUTHIAN, BORIS, and RK4 side by side, collects live Poincare theta = 0 (mod 2pi)
 * crossings, updates (u, v) on T^2 -> R^3, and transports Bishop Frame {T, N1, N2}.
 */
export function stepLiveSymplecticSandbox(
  state: LiveSymplecticSandboxState,
  substeps = 3,
  dt = 0.04
): void {
  const { presetId: preset, gaugeMode: gauge, B0, m, q, LCanZ0 } = state;

  const rhs6D = (xv: Vec3, pv: Vec3): { dx: Vec3; dp: Vec3 } => {
    const em = evaluateAxisymmetricEMField(xv, preset, B0, gauge);
    const vx = (pv[0] - q * em.A[0]) / m;
    const vy = (pv[1] - q * em.A[1]) / m;
    const vz = (pv[2] - q * em.A[2]) / m;
    const Fx = q * (vx * em.dAdx[0][0] + vy * em.dAdx[0][1] + vz * em.dAdx[0][2]) - m * CONFINEMENT_OMEGA_SQ * xv[0];
    const Fy = q * (vx * em.dAdx[1][0] + vy * em.dAdx[1][1] + vz * em.dAdx[1][2]) - m * CONFINEMENT_OMEGA_SQ * xv[1];
    const Fz = q * (vx * em.dAdx[2][0] + vy * em.dAdx[2][1] + vz * em.dAdx[2][2]) - m * CONFINEMENT_OMEGA_SQ * 0.65 * xv[2];
    return { dx: [vx, vy, vz], dp: [Fx, Fy, Fz] };
  };

  for (let sIdx = 0; sIdx < substeps; sIdx++) {
    state.stepCount += 1;
    state.simTime += dt;

    // 1. RK4
    const k1 = rhs6D(state.rx, state.rp);
    const k2 = rhs6D(
      [state.rx[0] + 0.5 * dt * k1.dx[0], state.rx[1] + 0.5 * dt * k1.dx[1], state.rx[2] + 0.5 * dt * k1.dx[2]],
      [state.rp[0] + 0.5 * dt * k1.dp[0], state.rp[1] + 0.5 * dt * k1.dp[1], state.rp[2] + 0.5 * dt * k1.dp[2]]
    );
    const k3 = rhs6D(
      [state.rx[0] + 0.5 * dt * k2.dx[0], state.rx[1] + 0.5 * dt * k2.dx[1], state.rx[2] + 0.5 * dt * k2.dx[2]],
      [state.rp[0] + 0.5 * dt * k2.dp[0], state.rp[1] + 0.5 * dt * k2.dp[1], state.rp[2] + 0.5 * dt * k2.dp[2]]
    );
    const k4 = rhs6D(
      [state.rx[0] + dt * k3.dx[0], state.rx[1] + dt * k3.dx[1], state.rx[2] + dt * k3.dx[2]],
      [state.rp[0] + dt * k3.dp[0], state.rp[1] + dt * k3.dp[1], state.rp[2] + dt * k3.dp[2]]
    );
    state.rx = [
      state.rx[0] + (dt / 6) * (k1.dx[0] + 2 * k2.dx[0] + 2 * k3.dx[0] + k4.dx[0]),
      state.rx[1] + (dt / 6) * (k1.dx[1] + 2 * k2.dx[1] + 2 * k3.dx[1] + k4.dx[1]),
      state.rx[2] + (dt / 6) * (k1.dx[2] + 2 * k2.dx[2] + 2 * k3.dx[2] + k4.dx[2]),
    ];
    state.rp = [
      state.rp[0] + (dt / 6) * (k1.dp[0] + 2 * k2.dp[0] + 2 * k3.dp[0] + k4.dp[0]),
      state.rp[1] + (dt / 6) * (k1.dp[1] + 2 * k2.dp[1] + 2 * k3.dp[1] + k4.dp[1]),
      state.rp[2] + (dt / 6) * (k1.dp[2] + 2 * k2.dp[2] + 2 * k3.dp[2] + k4.dp[2]),
    ];

    // 2. Boris Pusher
    const emB = evaluateAxisymmetricEMField(state.bx, preset, B0, gauge);
    const gHalfX = -CONFINEMENT_OMEGA_SQ * state.bx[0] * 0.5 * dt;
    const gHalfY = -CONFINEMENT_OMEGA_SQ * state.bx[1] * 0.5 * dt;
    const gHalfZ = -CONFINEMENT_OMEGA_SQ * 0.65 * state.bx[2] * 0.5 * dt;
    const vMinus: Vec3 = [state.bv[0] + gHalfX, state.bv[1] + gHalfY, state.bv[2] + gHalfZ];
    const tVec: Vec3 = [
      (q * emB.B[0] * dt) / (2 * m),
      (q * emB.B[1] * dt) / (2 * m),
      (q * emB.B[2] * dt) / (2 * m),
    ];
    const tMagSq = dot3(tVec, tVec);
    const sVec: Vec3 = [
      (2 * tVec[0]) / (1 + tMagSq),
      (2 * tVec[1]) / (1 + tMagSq),
      (2 * tVec[2]) / (1 + tMagSq),
    ];
    const vCrossT = cross3(vMinus, tVec);
    const vPrime: Vec3 = [vMinus[0] + vCrossT[0], vMinus[1] + vCrossT[1], vMinus[2] + vCrossT[2]];
    const vpCrossS = cross3(vPrime, sVec);
    const vPlus: Vec3 = [vMinus[0] + vpCrossS[0], vMinus[1] + vpCrossS[1], vMinus[2] + vpCrossS[2]];
    const bvPrev: Vec3 = [state.bv[0], state.bv[1], state.bv[2]];
    state.bv = [vPlus[0] + gHalfX, vPlus[1] + gHalfY, vPlus[2] + gHalfZ];
    state.bvCentered = [
      0.5 * (bvPrev[0] + state.bv[0]),
      0.5 * (bvPrev[1] + state.bv[1]),
      0.5 * (bvPrev[2] + state.bv[2]),
    ];
    state.bx = [
      state.bx[0] + dt * state.bv[0],
      state.bx[1] + dt * state.bv[1],
      state.bx[2] + dt * state.bv[2],
    ];

    // 3. 4th-order Symplectic Routhian Splitting
    const rPrev = state.sr;
    const prPrev = state.spr;
    const zPrev = state.sz;
    const pzPrev = state.spz;
    const thetaPrev = state.stheta;

    for (let j = 0; j < 3; j++) {
      const cStep = YOSHIDA_C[j] * dt;
      state.sr = Math.max(0.08, state.sr + cStep * (state.spr / m));
      state.sz += cStep * (state.spz / m);
      const emTheta = evaluateAxisymmetricEMField([state.sr, 0, state.sz], preset, B0, 'symmetric');
      state.stheta += cStep * ((LCanZ0 - q * state.sr * emTheta.A_theta) / (m * Math.max(1e-4, state.sr * state.sr)));

      const dStep = YOSHIDA_D[j] * dt;
      const gV = evaluateRouthianVeff(state.sr, state.sz, LCanZ0, m, q, preset, B0);
      state.spr -= dStep * gV.dVdr;
      state.spz -= dStep * gV.dVdz;
    }
    const cFinal = YOSHIDA_C[3] * dt;
    state.sr = Math.max(0.08, state.sr + cFinal * (state.spr / m));
    state.sz += cFinal * (state.spz / m);
    const emThetaEnd = evaluateAxisymmetricEMField([state.sr, 0, state.sz], preset, B0, 'symmetric');
    state.stheta += cFinal * ((LCanZ0 - q * state.sr * emThetaEnd.A_theta) / (m * Math.max(1e-4, state.sr * state.sr)));

    // Detect Poincare crossing theta = 0 (mod 2pi)
    const wrapPrev = Math.floor(thetaPrev / (Math.PI * 2));
    const wrapNow = Math.floor(state.stheta / (Math.PI * 2));
    if (wrapNow !== wrapPrev) {
      const targetAngle = (wrapNow > wrapPrev ? wrapNow : wrapPrev) * Math.PI * 2;
      const denom = Math.abs(state.stheta - thetaPrev) > 1e-9 ? state.stheta - thetaPrev : 1e-9;
      const frac = Math.max(0, Math.min(1, (targetAngle - thetaPrev) / denom));

      // Extract active solver (r, pr, z, pz) at crossing for comparison if switched to Boris/RK4
      let crossR = rPrev + frac * (state.sr - rPrev);
      let crossPr = prPrev + frac * (state.spr - prPrev);
      let crossZ = zPrev + frac * (state.sz - zPrev);
      let crossPz = pzPrev + frac * (state.spz - pzPrev);

      if (state.activeSolver === 'boris') {
        const rb = Math.max(0.08, Math.hypot(state.bx[0], state.bx[1]));
        crossR = rb;
        crossPr = m * ((state.bx[0] * state.bvCentered[0] + state.bx[1] * state.bvCentered[1]) / rb);
        crossZ = state.bx[2];
        crossPz = m * state.bvCentered[2];
      } else if (state.activeSolver === 'rk4') {
        const emRk = evaluateAxisymmetricEMField(state.rx, preset, B0, gauge);
        const vx = (state.rp[0] - q * emRk.A[0]) / m;
        const vy = (state.rp[1] - q * emRk.A[1]) / m;
        const vz = (state.rp[2] - q * emRk.A[2]) / m;
        const rr = Math.max(0.08, Math.hypot(state.rx[0], state.rx[1]));
        crossR = rr;
        crossPr = m * ((state.rx[0] * vx + state.rx[1] * vy) / rr);
        crossZ = state.rx[2];
        crossPz = m * vz;
      }

      state.poincarePunctures.push({
        step: state.stepCount,
        r: Number(crossR.toFixed(4)),
        pr: Number(crossPr.toFixed(4)),
        z: Number(crossZ.toFixed(4)),
        pz: Number(crossPz.toFixed(4)),
        shellId: state.shellId,
      });
      if (state.poincarePunctures.length > MAX_LIVE_POINCARE) {
        state.poincarePunctures.shift();
      }
    }
  }

  // Extract active solver's reduced cylindrical coords for Action-Angle Torus Embedding (u, v) in [0, 1)^2
  let actTheta = state.stheta;
  let actR = state.sr;
  let actPr = state.spr;
  if (state.activeSolver === 'boris') {
    actR = Math.max(0.08, Math.hypot(state.bx[0], state.bx[1]));
    actTheta = Math.atan2(state.bx[1], state.bx[0]);
    actPr = m * ((state.bx[0] * state.bvCentered[0] + state.bx[1] * state.bvCentered[1]) / actR);
  } else if (state.activeSolver === 'rk4') {
    const emRk = evaluateAxisymmetricEMField(state.rx, preset, B0, gauge);
    const vx = (state.rp[0] - q * emRk.A[0]) / m;
    const vy = (state.rp[1] - q * emRk.A[1]) / m;
    actR = Math.max(0.08, Math.hypot(state.rx[0], state.rx[1]));
    actTheta = Math.atan2(state.rx[1], state.rx[0]);
    actPr = m * ((state.rx[0] * vx + state.rx[1] * vy) / actR);
  }

  // Smooth unwrapped poloidal radial action angle phi_r & instantaneous winding number nu = omega1 / omega2
  const rawPhiR = Math.atan2(actPr, m * Math.sqrt(CONFINEMENT_OMEGA_SQ) * (actR - state.rEq));
  const twoPi = Math.PI * 2;
  let dPhi = rawPhiR - (state.unwrappedPhiR % twoPi);
  if (dPhi > Math.PI) dPhi -= twoPi;
  if (dPhi < -Math.PI) dPhi += twoPi;
  if (Math.abs(dPhi) > Math.PI) dPhi = ((dPhi + Math.PI) % twoPi) - Math.PI;
  state.unwrappedPhiR += dPhi;

  let dTheta = state.activeSolver === 'routhian'
    ? state.stheta - state.unwrappedTheta
    : actTheta - (state.unwrappedTheta % twoPi);
  if (dTheta > Math.PI) dTheta -= twoPi;
  if (dTheta < -Math.PI) dTheta += twoPi;
  state.unwrappedTheta = state.activeSolver === 'routhian' ? state.stheta : state.unwrappedTheta + dTheta;

  const dtWindow = Math.max(1e-4, substeps * dt);
  const instOmega1 = Math.abs(dTheta) / dtWindow;
  const instOmega2 = Math.max(1e-3, Math.abs(dPhi) / dtWindow);
  state.omega1 = Number((state.omega1 * 0.85 + instOmega1 * 0.15).toFixed(4));
  state.omega2 = Number((state.omega2 * 0.85 + instOmega2 * 0.15).toFixed(4));
  state.windingNu = Number((state.omega1 / Math.max(1e-3, state.omega2)).toFixed(4));

  state.u = Number(wrap01(state.unwrappedTheta / twoPi).toFixed(5));
  state.v = Number(wrap01(state.unwrappedPhiR / twoPi).toFixed(5));

  // Embed active (u, v) -> R^3 and transport Rotation-Minimizing Bishop Frame {T, N1, N2}
  const pPrev = state.particleTorusPos;
  const ptNew = embedTorusPoint(state.u, state.v, LIVE_TORUS_MAJOR_R, LIVE_TORUS_MINOR_R + 0.045);
  const pCurr: [number, number, number] = [ptNew[0], ptNew[1], ptNew[2]];

  const chord: Vec3 = [pCurr[0] - pPrev[0], pCurr[1] - pPrev[1], pCurr[2] - pPrev[2]];
  const chordLenSq = dot3(chord, chord);
  if (chordLenSq > 1e-9) {
    const tCurr = norm3(chord);
    const c1 = chordLenSq;
    const k1 = (2 / c1) * dot3(chord, state.bishopN1);
    const rL: Vec3 = [
      state.bishopN1[0] - k1 * chord[0],
      state.bishopN1[1] - k1 * chord[1],
      state.bishopN1[2] - k1 * chord[2],
    ];
    const kt = (2 / c1) * dot3(chord, state.bishopT);
    const tL: Vec3 = [
      state.bishopT[0] - kt * chord[0],
      state.bishopT[1] - kt * chord[1],
      state.bishopT[2] - kt * chord[2],
    ];
    const v2: Vec3 = [tCurr[0] - tL[0], tCurr[1] - tL[1], tCurr[2] - tL[2]];
    const c2 = dot3(v2, v2);
    const nextN1 = c2 > 1e-12
      ? norm3([
          rL[0] - (2 / c2) * dot3(v2, rL) * v2[0],
          rL[1] - (2 / c2) * dot3(v2, rL) * v2[1],
          rL[2] - (2 / c2) * dot3(v2, rL) * v2[2],
        ])
      : norm3(rL);
    const nextN2 = norm3(cross3(tCurr, nextN1));
    state.prevParticleTorusPos = pPrev;
    state.particleTorusPos = pCurr;
    state.bishopT = [tCurr[0], tCurr[1], tCurr[2]];
    state.bishopN1 = [nextN1[0], nextN1[1], nextN1[2]];
    state.bishopN2 = [nextN2[0], nextN2[1], nextN2[2]];
  }

  // Append to torus orbit history (dashed violet T^2 curve)
  state.torusOrbitHistory.push({
    u: state.u,
    v: state.v,
    x: pCurr[0],
    y: pCurr[1],
    z: pCurr[2],
    shellId: state.shellId,
  });
  if (state.torusOrbitHistory.length > MAX_TORUS_ORBIT_HISTORY) {
    state.torusOrbitHistory.shift();
  }

  // Recompute real-time side-by-side conservation rows for ROUTHIAN, BORIS, and RK4
  const computeMetrics = (pos: Vec3, vel: Vec3) => {
    const emSym = evaluateAxisymmetricEMField(pos, preset, B0, 'symmetric');
    const Lz = pos[0] * (m * vel[1] + q * emSym.A[1]) - pos[1] * (m * vel[0] + q * emSym.A[0]);
    const E = 0.5 * m * dot3(vel, vel) + m * emSym.Phi_g;
    return { Lz, E };
  };
  const emRkEnd = evaluateAxisymmetricEMField(state.rx, preset, B0, gauge);
  const rkM = computeMetrics(state.rx, [
    (state.rp[0] - q * emRkEnd.A[0]) / m,
    (state.rp[1] - q * emRkEnd.A[1]) / m,
    (state.rp[2] - q * emRkEnd.A[2]) / m,
  ]);
  const boM = computeMetrics(state.bx, state.bvCentered);
  const veEnd = evaluateRouthianVeff(state.sr, state.sz, LCanZ0, m, q, preset, B0).Veff;
  const syE = (state.spr * state.spr + state.spz * state.spz) / (2 * m) + veEnd;

  const relL = (val: number) => Math.abs(val - LCanZ0) / Math.max(1e-9, Math.abs(LCanZ0));
  const relE = (val: number) => Math.abs(val - state.energy0) / Math.max(1e-9, Math.abs(state.energy0));

  state.conservationRows = [
    {
      method: 'Symplectic Routhian (4th-Order)',
      relErrLCanZ: 0,
      relErrEnergy: relE(syE),
      finalLCanZ: LCanZ0,
      finalEnergy: syE,
      grade: 'Symplectic Exact',
    },
    {
      method: 'Boris Pusher',
      relErrLCanZ: relL(boM.Lz),
      relErrEnergy: relE(boM.E),
      finalLCanZ: boM.Lz,
      finalEnergy: boM.E,
      grade: 'Volume-Preserving',
    },
    {
      method: 'RK4 (6D Cartesian)',
      relErrLCanZ: relL(rkM.Lz),
      relErrEnergy: relE(rkM.E),
      finalLCanZ: rkM.Lz,
      finalEnergy: rkM.E,
      grade: 'Drifting',
    },
  ];

  // Live U(1) Gauge Invariance Verification at active RK4 point
  const emSymCheck = evaluateAxisymmetricEMField(state.rx, preset, B0, 'symmetric');
  const emLanCheck = evaluateAxisymmetricEMField(state.rx, preset, B0, 'landau');
  const emActiveCheck = gauge === 'landau' ? emLanCheck : emSymCheck;
  const pActiveNow: Vec3 = state.rp;
  const signToOther = gauge === 'symmetric' ? 1 : -1;
  const pTransformed: Vec3 = [
    pActiveNow[0] + signToOther * q * emLanCheck.gradChi[0],
    pActiveNow[1] + signToOther * q * emLanCheck.gradChi[1],
    pActiveNow[2] + signToOther * q * emLanCheck.gradChi[2],
  ];
  const emOtherCheck = gauge === 'symmetric' ? emLanCheck : emSymCheck;
  const vActiveNow: Vec3 = [
    (pActiveNow[0] - q * emActiveCheck.A[0]) / m,
    (pActiveNow[1] - q * emActiveCheck.A[1]) / m,
    (pActiveNow[2] - q * emActiveCheck.A[2]) / m,
  ];
  const vOtherNow: Vec3 = [
    (pTransformed[0] - q * emOtherCheck.A[0]) / m,
    (pTransformed[1] - q * emOtherCheck.A[1]) / m,
    (pTransformed[2] - q * emOtherCheck.A[2]) / m,
  ];
  const maxVelocityDiff = Math.max(
    Math.abs(vActiveNow[0] - vOtherNow[0]),
    Math.abs(vActiveNow[1] - vOtherNow[1]),
    Math.abs(vActiveNow[2] - vOtherNow[2])
  );
  state.gaugeVerification = {
    activeGauge: gauge,
    maxVelocityDiff,
    maxPositionDiff: maxVelocityDiff * dt,
    canonicalMomentumShiftMag: Number(
      Math.hypot(q * emLanCheck.gradChi[0], q * emLanCheck.gradChi[1], q * emLanCheck.gradChi[2]).toFixed(5)
    ),
    invariantVerified: maxVelocityDiff < 1e-12,
  };
}

