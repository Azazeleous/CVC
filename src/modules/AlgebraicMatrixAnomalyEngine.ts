/**
 * Abstract Algebra & Calculus Matrices Logistics Anomaly Detection Engine
 * - Finite Field GF(256) Galois arithmetic (x^8 + x^4 + x^3 + x^2 + 1, 0x11d)
 * - Lie Algebra so(6) skew-symmetric commutator [J_skew, H]
 * - Exact Jacobi eigen-decomposition of 6x6 Hessian/Covariance matrix
 * - Mahalanobis distance D_M(z) in 6D logistics state space
 * - Polynomial-Exponential trend fitting y(t) = exp(alpha * t) * sum(c_k * t^k)
 *   with analytical 1st/2nd derivatives and standardized residual anomaly scoring
 */

import { telecomLogisticsEngine } from './TelecomGlobalLogisticsEngine';
import { goldenSpacetimeBridgeBus } from './GoldenSpacetimeBridgeEngine';

export const LOGISTICS_DIMENSIONS = [
  'latencyMs',
  'fuelRateLph',
  'congestionIdx',
  'baroDeltaHpa',
  'co2FluxKg',
  'packetEntropy',
] as const;

export type LogisticsDimension = (typeof LOGISTICS_DIMENSIONS)[number];

export interface LogisticsStatePoint {
  id: string;
  step: number;
  t: number;
  ts: number;
  corridor: string;
  vector: [number, number, number, number, number, number];
  compositeScalar: number;
  fittedPolyExp: number;
  firstDeriv: number;
  secondDeriv: number;
  residualZ: number;
  mahalanobisD: number;
  pc1: number;
  pc2: number;
  pc3: number;
  galoisTagHex: string;
  severity: 'NOMINAL' | 'DRIFT_WARNING' | 'EXPONENTIAL_ANOMALY';
  dominantDim: LogisticsDimension;
}

export interface PolyExpTrendFit {
  degree: 2 | 3 | 4;
  alpha: number;
  coeffs: number[];
  rSquared: number;
  rmse: number;
  lyapunovExponent: number;
}

export interface EigenModeSummary {
  index: number;
  eigenvalue: number;
  explainedVariancePct: number;
  eigenvector: number[];
  dominantDim: LogisticsDimension;
}

export interface AlgebraicAnomalySnapshot {
  points: LogisticsStatePoint[];
  trendFit: PolyExpTrendFit;
  covarianceMatrix: number[][];
  jacobianMatrix: number[][];
  commutatorMatrix: number[][];
  commutatorFrobeniusNorm: number;
  spectralConditionNumber: number;
  matrixDeterminantApprox: number;
  matrixTrace: number;
  eigenModes: EigenModeSummary[];
  anomalyCount: number;
  warningCount: number;
  latestSeverity: 'NOMINAL' | 'DRIFT_WARNING' | 'EXPONENTIAL_ANOMALY';
  sensitivitySigma: number;
  polyDegree: 2 | 3 | 4;
  streaming: boolean;
  galoisParityHex: string;
}

// ============================================================================
// Finite Field GF(256) Arithmetic (Primitive polynomial 0x11d: x^8+x^4+x^3+x^2+1)
// ============================================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

export function gf256Mul(a: number, b: number): number {
  const ua = a & 0xff;
  const ub = b & 0xff;
  if (ua === 0 || ub === 0) return 0;
  return GF_EXP[GF_LOG[ua] + GF_LOG[ub]];
}

export function gf256Div(a: number, b: number): number {
  const ua = a & 0xff;
  const ub = b & 0xff;
  if (ub === 0) throw new Error('GF(256) division by zero');
  if (ua === 0) return 0;
  return GF_EXP[(GF_LOG[ua] + 255 - GF_LOG[ub]) % 255];
}

export function gf256Pow(a: number, power: number): number {
  const ua = a & 0xff;
  if (power === 0) return 1;
  if (ua === 0) return 0;
  const p = ((power % 255) + 255) % 255;
  return GF_EXP[(GF_LOG[ua] * p) % 255];
}

export function gf256Inv(a: number): number {
  const ua = a & 0xff;
  if (ua === 0) throw new Error('GF(256) zero has no multiplicative inverse');
  return GF_EXP[255 - GF_LOG[ua]];
}

export function gf256PolyEval(poly: Uint8Array, x: number): number {
  let y = poly[0] ?? 0;
  for (let i = 1; i < poly.length; i++) {
    y = gf256Mul(y, x) ^ poly[i];
  }
  return y;
}

export function computeGaloisVectorChecksum(vec: readonly number[]): string {
  let acc0 = 0x5a;
  let acc1 = 0xa3;
  for (let i = 0; i < vec.length; i++) {
    const q = Math.abs(Math.round(vec[i] * 100)) & 0xff;
    acc0 = gf256Mul(acc0 ^ q, (i + 3) & 0xff) ^ 0x1d;
    acc1 = gf256Mul(acc1 ^ acc0, GF_EXP[(i * 7) % 255]);
  }
  return `${acc0.toString(16).padStart(2, '0')}${acc1.toString(16).padStart(2, '0')}`.toUpperCase();
}

// ============================================================================
// Linear Algebra & Calculus Matrix Helpers
// ============================================================================
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxAbs) {
        maxAbs = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = Math.abs(M[col][col]) < 1e-12 ? 1e-12 : M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= diag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Symmetric Jacobi Eigen-Decomposition for nxn symmetric real matrices.
 */
export function jacobiEigenSymmetric(matrix: number[][]): {
  eigenvalues: number[];
  eigenvectors: number[][];
} {
  const n = matrix.length;
  const A = matrix.map((row) => [...row]);
  const V: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 1 : 0))
  );

  for (let sweep = 0; sweep < 60; sweep++) {
    let p = 0;
    let q = 1;
    let maxOff = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(A[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-11) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;

    for (let r = 0; r < n; r++) {
      if (r === p || r === q) continue;
      const arp = A[r][p];
      const arq = A[r][q];
      A[r][p] = c * arp - s * arq;
      A[p][r] = A[r][p];
      A[r][q] = s * arp + c * arq;
      A[q][r] = A[r][q];
    }

    for (let r = 0; r < n; r++) {
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  const pairs = Array.from({ length: n }, (_, i) => ({
    val: A[i][i],
    vec: V.map((row) => row[i]),
  })).sort((a, b) => b.val - a.val);

  return {
    eigenvalues: pairs.map((p) => p.val),
    eigenvectors: pairs.map((p) => p.vec),
  };
}

function matMul(A: number[][], B: number[][]): number[][] {
  const rows = A.length;
  const cols = B[0].length;
  const inner = B.length;
  const out = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      for (let j = 0; j < cols; j++) {
        out[i][j] += aik * B[k][j];
      }
    }
  }
  return out;
}

function matSub(A: number[][], B: number[][]): number[][] {
  return A.map((row, i) => row.map((v, j) => v - B[i][j]));
}

function frobeniusNorm(A: number[][]): number {
  let sumSq = 0;
  for (let i = 0; i < A.length; i++) {
    for (let j = 0; j < A[i].length; j++) {
      sumSq += A[i][j] * A[i][j];
    }
  }
  return Math.sqrt(sumSq);
}

/**
 * Fits y(t) = exp(alpha * t) * sum_{k=0}^{degree} c_k * t^k
 * over normalized t in [0, 1] via alpha grid + exact Vandermonde least-squares + coordinate refinement.
 */
export function fitPolynomialExponentialTrend(
  tNorm: number[],
  y: number[],
  degree: 2 | 3 | 4
): PolyExpTrendFit {
  const n = Math.min(tNorm.length, y.length);
  const cols = degree + 1;

  const solveForAlpha = (alpha: number) => {
    const X: number[][] = [];
    for (let i = 0; i < n; i++) {
      const expTerm = Math.exp(alpha * tNorm[i]);
      const row: number[] = [];
      let powT = 1;
      for (let k = 0; k < cols; k++) {
        row.push(expTerm * powT);
        powT *= tNorm[i];
      }
      X.push(row);
    }

    const XtX = Array.from({ length: cols }, () => Array(cols).fill(0));
    const Xty = Array(cols).fill(0);
    for (let i = 0; i < n; i++) {
      for (let r = 0; r < cols; r++) {
        Xty[r] += X[i][r] * y[i];
        for (let c = 0; c < cols; c++) {
          XtX[r][c] += X[i][r] * X[i][c];
        }
      }
    }
    for (let r = 0; r < cols; r++) {
      XtX[r][r] += 1e-6; // Tikhonov ridge regularization
    }
    const coeffs = solveLinearSystem(XtX, Xty);

    let sse = 0;
    for (let i = 0; i < n; i++) {
      let pred = 0;
      for (let k = 0; k < cols; k++) {
        pred += coeffs[k] * X[i][k];
      }
      const err = y[i] - pred;
      sse += err * err;
    }
    return { coeffs, sse };
  };

  let bestAlpha = 0;
  let best = solveForAlpha(0);
  for (let a = -0.6; a <= 0.85; a += 0.05) {
    const cand = solveForAlpha(a);
    if (cand.sse < best.sse) {
      best = cand;
      bestAlpha = a;
    }
  }
  // Fine local search around bestAlpha
  for (let step = 0.025; step >= 0.002; step *= 0.5) {
    const left = solveForAlpha(bestAlpha - step);
    const right = solveForAlpha(bestAlpha + step);
    if (left.sse < best.sse) {
      best = left;
      bestAlpha -= step;
    } else if (right.sse < best.sse) {
      best = right;
      bestAlpha += step;
    }
  }

  const meanY = y.reduce((acc, v) => acc + v, 0) / Math.max(1, n);
  const sst = Math.max(1e-9, y.reduce((acc, v) => acc + (v - meanY) * (v - meanY), 0));
  const rSquared = Math.max(0, Math.min(1, 1 - best.sse / sst));
  const rmse = Math.sqrt(best.sse / Math.max(1, n));

  return {
    degree,
    alpha: Number(bestAlpha.toFixed(5)),
    coeffs: best.coeffs.map((c) => Number(c.toFixed(5))),
    rSquared: Number(rSquared.toFixed(5)),
    rmse: Number(rmse.toFixed(5)),
    lyapunovExponent: Number((bestAlpha * 0.42 + (rmse / Math.max(1, Math.abs(meanY))) * 0.15).toFixed(4)),
  };
}

export function evaluatePolyExp(t: number, fit: PolyExpTrendFit): {
  value: number;
  d1: number;
  d2: number;
} {
  const e = Math.exp(fit.alpha * t);
  let p = 0;
  let dp = 0;
  let ddp = 0;
  let powT = 1;
  for (let k = 0; k < fit.coeffs.length; k++) {
    const c = fit.coeffs[k];
    p += c * powT;
    if (k >= 1) dp += k * c * Math.pow(t, k - 1);
    if (k >= 2) ddp += k * (k - 1) * c * Math.pow(t, k - 2);
    powT *= t;
  }
  const value = e * p;
  const d1 = e * (fit.alpha * p + dp);
  const d2 = e * (fit.alpha * fit.alpha * p + 2 * fit.alpha * dp + ddp);
  return { value, d1, d2 };
}

// ============================================================================
// Engine State & Real-Time Stream
// ============================================================================
const CORRIDORS = [
  'SFO-TYO Pacific',
  'RTM-SIN Suez',
  'FRA-ORD Transatlantic',
  'PVG-LAX Polar',
  'DXB-LHR Corridor',
];

class AlgebraicMatrixAnomalyEngine {
  private listeners = new Set<() => void>();
  private rawVectors: Array<{
    id: string;
    step: number;
    t: number;
    ts: number;
    corridor: string;
    vector: [number, number, number, number, number, number];
  }> = [];
  private polyDegree: 2 | 3 | 4 = 3;
  private sensitivitySigma = 2.35;
  private streaming = false;
  private timerId: number | null = null;
  private stepCounter = 0;
  private cachedSnapshot: AlgebraicAnomalySnapshot;

  constructor() {
    for (let i = 0; i < 36; i++) {
      this.pushSyntheticSample(i === 28 ? 2.4 : 0);
    }
    this.cachedSnapshot = this.recompute();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  public getSnapshot(): AlgebraicAnomalySnapshot {
    return this.cachedSnapshot;
  }

  public setPolyDegree(degree: 2 | 3 | 4): void {
    this.polyDegree = degree;
    this.cachedSnapshot = this.recompute();
    this.emit();
  }

  public setSensitivitySigma(sigma: number): void {
    this.sensitivitySigma = Math.max(1.2, Math.min(4.0, Number(sigma)));
    this.cachedSnapshot = this.recompute();
    this.emit();
  }

  public toggleStreaming(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.streaming;
    if (next === this.streaming) return;
    this.streaming = next;
    if (next && typeof window !== 'undefined') {
      this.timerId = window.setInterval(() => {
        this.stepStream(0);
      }, 1400);
    } else if (!next && this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.cachedSnapshot = this.recompute();
    this.emit();
  }

  public injectExponentialAnomaly(magnitude = 3.2): AlgebraicAnomalySnapshot {
    return this.stepStream(magnitude);
  }

  public stepStream(shockMagnitude = 0): AlgebraicAnomalySnapshot {
    this.pushSyntheticSample(shockMagnitude);
    if (this.rawVectors.length > 64) {
      this.rawVectors = this.rawVectors.slice(-64);
    }
    this.cachedSnapshot = this.recompute();
    this.emit();
    return this.cachedSnapshot;
  }

  private pushSyntheticSample(shockMagnitude: number): void {
    const step = ++this.stepCounter;
    const flights = telecomLogisticsEngine.getFlights();
    const bridge = goldenSpacetimeBridgeBus.getLiveSandbox();
    const flight = flights[step % flights.length];
    const phase = step * 0.24;

    const expShock = shockMagnitude > 0 ? Math.exp(0.35 * shockMagnitude) : 0;
    const latency = 18 + Math.sin(phase) * 4.2 + (bridge.windingNu - 1.2) * 3.5 + expShock * 9.5;
    const fuelRate = 410 + Math.cos(phase * 0.8) * 18 + (flight?.currentProgress ?? 0.5) * 45 + expShock * 38;
    const congestion = 1.15 + 0.22 * Math.sin(phase * 1.4) + (shockMagnitude > 0 ? shockMagnitude * 0.65 : 0);
    const baroDelta = ((flight?.barometricPressureHpa ?? 1013) - 1013) * 0.4 + Math.sin(phase * 0.5) * 1.8;
    const co2Flux = ((flight?.co2EmissionsKg ?? 12000) / 1000) * (1 + 0.04 * Math.cos(phase)) + expShock * 4.2;
    const entropy = 3.8 + 0.35 * Math.sin(phase * 1.7) + (shockMagnitude > 0 ? shockMagnitude * 0.7 : 0);

    this.rawVectors.push({
      id: `alg-${step}`,
      step,
      t: step * 0.25,
      ts: Date.now(),
      corridor: CORRIDORS[step % CORRIDORS.length],
      vector: [
        Number(latency.toFixed(3)),
        Number(fuelRate.toFixed(3)),
        Number(congestion.toFixed(3)),
        Number(baroDelta.toFixed(3)),
        Number(co2Flux.toFixed(3)),
        Number(entropy.toFixed(3)),
      ],
    });
  }

  private recompute(): AlgebraicAnomalySnapshot {
    const samples = this.rawVectors;
    const n = samples.length;
    const dim = 6;

    // 1. Compute mean & std per dimension
    const mean = Array(dim).fill(0);
    for (const s of samples) {
      for (let d = 0; d < dim; d++) mean[d] += s.vector[d];
    }
    for (let d = 0; d < dim; d++) mean[d] /= Math.max(1, n);

    const std = Array(dim).fill(0);
    for (const s of samples) {
      for (let d = 0; d < dim; d++) {
        const diff = s.vector[d] - mean[d];
        std[d] += diff * diff;
      }
    }
    for (let d = 0; d < dim; d++) {
      std[d] = Math.max(1e-4, Math.sqrt(std[d] / Math.max(1, n)));
    }

    // Standardized vectors z_i
    const Z = samples.map((s) => s.vector.map((v, d) => (v - mean[d]) / std[d]));

    // 2. 6x6 Covariance / Hessian Metric Tensor H
    const H = Array.from({ length: dim }, () => Array(dim).fill(0));
    for (let i = 0; i < n; i++) {
      for (let r = 0; r < dim; r++) {
        for (let c = 0; c < dim; c++) {
          H[r][c] += Z[i][r] * Z[i][c];
        }
      }
    }
    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        H[r][c] = Number((H[r][c] / Math.max(1, n) + (r === c ? 0.05 : 0)).toFixed(5));
      }
    }

    // 3. Empirical Jacobian / Skew-Symmetric Lie Coupling J in so(6)
    const J = Array.from({ length: dim }, () => Array(dim).fill(0));
    for (let i = 1; i < n; i++) {
      const dz = Z[i].map((v, d) => v - Z[i - 1][d]);
      for (let r = 0; r < dim; r++) {
        for (let c = 0; c < dim; c++) {
          J[r][c] += 0.5 * (dz[r] * Z[i - 1][c] - dz[c] * Z[i - 1][r]);
        }
      }
    }
    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        J[r][c] = Number((J[r][c] / Math.max(1, n - 1)).toFixed(5));
      }
    }

    // Commutator [J, H] = JH - HJ
    const comm = matSub(matMul(J, H), matMul(H, J)).map((row) =>
      row.map((v) => Number(v.toFixed(5)))
    );
    const commNorm = Number(frobeniusNorm(comm).toFixed(5));

    // 4. Jacobi Eigen-Decomposition of H
    const { eigenvalues, eigenvectors } = jacobiEigenSymmetric(H);
    const trace = eigenvalues.reduce((acc, v) => acc + Math.max(0, v), 0);
    const maxEig = Math.max(1e-6, eigenvalues[0] ?? 1);
    const minEig = Math.max(1e-4, eigenvalues[eigenvalues.length - 1] ?? 1e-4);
    const cond = Number((maxEig / minEig).toFixed(3));
    const detApprox = Number(
      eigenvalues.reduce((acc, v) => acc * Math.max(1e-4, v), 1).toExponential(3)
    );

    const eigenModes: EigenModeSummary[] = eigenvalues.map((val, idx) => {
      const vec = eigenvectors[idx];
      let bestDimIdx = 0;
      let bestAbs = 0;
      for (let d = 0; d < dim; d++) {
        if (Math.abs(vec[d]) > bestAbs) {
          bestAbs = Math.abs(vec[d]);
          bestDimIdx = d;
        }
      }
      return {
        index: idx + 1,
        eigenvalue: Number(val.toFixed(4)),
        explainedVariancePct: Number(((Math.max(0, val) / Math.max(1e-9, trace)) * 100).toFixed(1)),
        eigenvector: vec.map((v) => Number(v.toFixed(3))),
        dominantDim: LOGISTICS_DIMENSIONS[bestDimIdx],
      };
    });

    // 5. Composite Scalar Energy Index + Polynomial-Exponential Trend Fit
    const tNorm = samples.map((_, idx) => idx / Math.max(1, n - 1));
    const scalars = Z.map((z) => {
      // Weighted projection along top 2 eigenmodes + L2 amplitude
      const proj0 = z.reduce((acc, v, d) => acc + v * eigenvectors[0][d], 0);
      const l2 = Math.sqrt(z.reduce((acc, v) => acc + v * v, 0));
      return Number((0.55 * l2 + 0.45 * Math.abs(proj0)).toFixed(5));
    });

    const trendFit = fitPolynomialExponentialTrend(tNorm, scalars, this.polyDegree);
    const sigmaFloor = Math.max(0.18, trendFit.rmse);

    let anomalyCount = 0;
    let warningCount = 0;

    const points: LogisticsStatePoint[] = samples.map((s, idx) => {
      const z = Z[idx];
      const evalFit = evaluatePolyExp(tNorm[idx], trendFit);
      const residualZ = (scalars[idx] - evalFit.value) / sigmaFloor;

      // Exact Mahalanobis distance in eigenbasis
      let dMSq = 0;
      const pcs: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < dim; k++) {
        const proj = z.reduce((acc, val, d) => acc + val * eigenvectors[k][d], 0);
        if (k < 3) pcs[k] = Number(proj.toFixed(4));
        dMSq += (proj * proj) / Math.max(0.08, eigenvalues[k]);
      }
      const mahalanobisD = Number(Math.sqrt(dMSq).toFixed(3));

      let domIdx = 0;
      let domAbs = 0;
      for (let d = 0; d < dim; d++) {
        if (Math.abs(z[d]) > domAbs) {
          domAbs = Math.abs(z[d]);
          domIdx = d;
        }
      }

      const absRes = Math.abs(residualZ);
      let severity: LogisticsStatePoint['severity'] = 'NOMINAL';
      if (absRes >= this.sensitivitySigma || mahalanobisD >= this.sensitivitySigma * 1.45) {
        severity = 'EXPONENTIAL_ANOMALY';
        anomalyCount++;
      } else if (absRes >= this.sensitivitySigma * 0.68 || mahalanobisD >= this.sensitivitySigma * 1.05) {
        severity = 'DRIFT_WARNING';
        warningCount++;
      }

      return {
        id: s.id,
        step: s.step,
        t: Number(s.t.toFixed(2)),
        ts: s.ts,
        corridor: s.corridor,
        vector: s.vector,
        compositeScalar: scalars[idx],
        fittedPolyExp: Number(evalFit.value.toFixed(4)),
        firstDeriv: Number(evalFit.d1.toFixed(4)),
        secondDeriv: Number(evalFit.d2.toFixed(4)),
        residualZ: Number(residualZ.toFixed(3)),
        mahalanobisD,
        pc1: pcs[0],
        pc2: pcs[1],
        pc3: pcs[2],
        galoisTagHex: computeGaloisVectorChecksum(s.vector),
        severity,
        dominantDim: LOGISTICS_DIMENSIONS[domIdx],
      };
    });

    const latestSeverity = points[points.length - 1]?.severity ?? 'NOMINAL';
    const galoisParityHex = computeGaloisVectorChecksum(eigenvalues);

    return {
      points,
      trendFit,
      covarianceMatrix: H,
      jacobianMatrix: J,
      commutatorMatrix: comm,
      commutatorFrobeniusNorm: commNorm,
      spectralConditionNumber: cond,
      matrixDeterminantApprox: detApprox,
      matrixTrace: Number(trace.toFixed(4)),
      eigenModes,
      anomalyCount,
      warningCount,
      latestSeverity,
      sensitivitySigma: this.sensitivitySigma,
      polyDegree: this.polyDegree,
      streaming: this.streaming,
      galoisParityHex,
    };
  }
}

export const algebraicMatrixAnomalyEngine = new AlgebraicMatrixAnomalyEngine();
