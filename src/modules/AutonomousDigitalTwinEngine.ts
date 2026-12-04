/**
 * Autonomous Digital Twin Self-Model Engine (TypeScript Port)
 * - Euler's Totient phi(N), Spectral Center Median m_c = phi(P)/2 & Prime Coupling Weights
 * - Half-Chirp Mirrored & Hermitian Conjugate-Symmetry Exact Prime-Length 1D/2D FFT
 * - Golden-Angle Libra Balance Scale for Non-Destructive Orphan Re-Anchoring
 * - Adaptive Metropolis-Hastings MCMC Structural Calibration with Warm-Start Priors
 * - FFT-Accelerated t-FDP (Student's t-Distribution Force-Directed Placement)
 * - Merkle Asset Tree & Reactive State Translator
 */

import { createHash } from 'crypto';

// ============================================================================
// 1. EULER'S TOTIENT, SPECTRAL CENTER MEDIAN & PRIME WEIGHT CALCULATOR
// ============================================================================
export class TotientMedianSpectralWeighter {
  public static isPrime(n: number): boolean {
    if (n < 2) return false;
    if (n === 2 || n === 3) return true;
    if (n % 2 === 0 || n % 3 === 0) return false;
    const limit = Math.floor(Math.sqrt(n));
    for (let i = 5; i <= limit; i += 6) {
      if (n % i === 0 || n % (i + 2) === 0) return false;
    }
    return true;
  }

  public static nextPrime(minValue: number): number {
    let candidate = Math.max(2, minValue);
    if (candidate > 2 && candidate % 2 === 0) candidate += 1;
    while (!TotientMedianSpectralWeighter.isPrime(candidate)) {
      candidate += candidate > 2 ? 2 : 1;
    }
    return candidate;
  }

  public static eulerTotient(n: number): number {
    if (n <= 0) throw new Error('Totient requires positive integer n.');
    let result = n;
    let temp = n;
    let p = 2;
    while (p * p <= temp) {
      if (temp % p === 0) {
        while (temp % p === 0) temp = Math.floor(temp / p);
        result -= Math.floor(result / p);
      }
      p += p === 2 ? 1 : 2;
    }
    if (temp > 1) {
      result -= Math.floor(result / temp);
    }
    return result;
  }

  public static primeTotientMedian(p: number): [number, number] {
    const primeP = TotientMedianSpectralWeighter.isPrime(p) ? p : TotientMedianSpectralWeighter.nextPrime(p);
    const phiP = primeP - 1;
    const centerMedian = Math.floor(phiP / 2);
    return [phiP, centerMedian];
  }

  public static computeTotientPrimeWeight(
    lowPrime: number,
    targetPrime: number,
    highPrimeModulus = 104729,
    baseStiffness = 1.0
  ): number {
    const pHigh = TotientMedianSpectralWeighter.isPrime(highPrimeModulus)
      ? highPrimeModulus
      : TotientMedianSpectralWeighter.nextPrime(highPrimeModulus);

    const phiLow = Math.max(1, lowPrime - 1);
    const phiTgt = Math.max(1, targetPrime - 1);
    const phiHigh = pHigh - 1;

    const phiComposite = phiLow * phiHigh;
    const totientMedian = Math.max(1, Math.floor(phiComposite / 2));

    const prod = lowPrime * targetPrime;
    const geomMean = Math.sqrt(prod);
    const harmonicFactor = (2.0 * prod) / ((lowPrime + targetPrime) * geomMean);

    const residue = (prod * phiTgt) % phiComposite;
    const medianCentrality = 1.0 - Math.abs(residue - totientMedian) / parseFloat(String(totientMedian));

    const weight = baseStiffness * (0.65 + 0.40 * harmonicFactor + 0.25 * medianCentrality);
    return Number(weight.toFixed(6));
  }
}

// ============================================================================
// 2. TOTIENT-MEDIAN HALF-CHIRP & CONJUGATE-SYMMETRY EXACT PRIME FFT
// ============================================================================
export interface ComplexNumber {
  re: number;
  im: number;
}

export class TotientConjugatePrimeFFT {
  public N: number;
  public phiN: number;
  public centerMedian: number;
  public halfSpectrumLen: number;
  public M: number;
  private chirpNeg: ComplexNumber[];
  private chirpPos: ComplexNumber[];
  private fftB: ComplexNumber[];

  constructor(gridPrime: number) {
    this.N = TotientMedianSpectralWeighter.isPrime(gridPrime)
      ? gridPrime
      : TotientMedianSpectralWeighter.nextPrime(gridPrime);
    [this.phiN, this.centerMedian] = TotientMedianSpectralWeighter.primeTotientMedian(this.N);
    this.halfSpectrumLen = this.centerMedian + 1;

    let mBitLen = 1;
    const targetM = 2 * this.N - 1;
    while (mBitLen < targetM) mBitLen <<= 1;
    this.M = mBitLen;

    const twoN = 2 * this.N;
    this.chirpNeg = Array.from({ length: this.N }, () => ({ re: 0, im: 0 }));
    this.chirpNeg[0] = { re: 1.0, im: 0.0 };

    for (let n = 1; n <= this.centerMedian; n++) {
      const angle = -Math.PI * ((n * n) % twoN) / this.N;
      const wn: ComplexNumber = { re: Math.cos(angle), im: Math.sin(angle) };
      this.chirpNeg[n] = wn;
      this.chirpNeg[this.N - n] = { re: -wn.re, im: -wn.im };
    }

    this.chirpPos = this.chirpNeg.map((c) => ({ re: c.re, im: -c.im }));

    const b: ComplexNumber[] = Array.from({ length: this.M }, () => ({ re: 0, im: 0 }));
    b[0] = this.chirpPos[0];
    for (let n = 1; n < this.N; n++) {
      b[n] = this.chirpPos[n];
      b[this.M - n] = this.chirpPos[n];
    }
    this.fftB = this.radix2Fft(b, false);
  }

  private radix2Fft(data: ComplexNumber[], invert = false): ComplexNumber[] {
    const n = data.length;
    const a = data.map((c) => ({ ...c }));

    let j = 0;
    for (let i = 1; i < n; i++) {
      let bit = n >> 1;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        const tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
      }
    }

    let length = 2;
    const angleSign = invert ? 1.0 : -1.0;
    while (length <= n) {
      const half = length >> 1;
      const wLenAngle = angleSign * 2.0 * Math.PI / length;
      const wLen: ComplexNumber = { re: Math.cos(wLenAngle), im: Math.sin(wLenAngle) };

      for (let i = 0; i < n; i += length) {
        let w: ComplexNumber = { re: 1.0, im: 0.0 };
        for (let k = 0; k < half; k++) {
          const u = a[i + k];
          const vTerm = a[i + k + half];
          const v: ComplexNumber = {
            re: vTerm.re * w.re - vTerm.im * w.im,
            im: vTerm.re * w.im + vTerm.im * w.re,
          };
          a[i + k] = { re: u.re + v.re, im: u.im + v.im };
          a[i + k + half] = { re: u.re - v.re, im: u.im - v.im };

          const nextWRe = w.re * wLen.re - w.im * wLen.im;
          const nextWIm = w.re * wLen.im + w.im * wLen.re;
          w = { re: nextWRe, im: nextWIm };
        }
      }
      length <<= 1;
    }

    if (invert) {
      const invN = 1.0 / n;
      for (let i = 0; i < n; i++) {
        a[i] = { re: a[i].re * invN, im: a[i].im * invN };
      }
    }
    return a;
  }

  public fft1d(x: ComplexNumber[]): ComplexNumber[] {
    if (x.length !== this.N) throw new Error(`Expected input length ${this.N}, got ${x.length}`);

    const a: ComplexNumber[] = Array.from({ length: this.M }, () => ({ re: 0, im: 0 }));
    for (let n = 0; n < this.N; n++) {
      const xn = x[n];
      const ch = this.chirpNeg[n];
      a[n] = {
        re: xn.re * ch.re - xn.im * ch.im,
        im: xn.re * ch.im + xn.im * ch.re,
      };
    }

    const fftA = this.radix2Fft(a, false);
    const c: ComplexNumber[] = Array.from({ length: this.M }, (_, i) => ({
      re: fftA[i].re * this.fftB[i].re - fftA[i].im * this.fftB[i].im,
      im: fftA[i].re * this.fftB[i].im + fftA[i].im * this.fftB[i].re,
    }));
    const conv = this.radix2Fft(c, true);

    return Array.from({ length: this.N }, (_, k) => {
      const cv = conv[k];
      const ch = this.chirpNeg[k];
      return {
        re: cv.re * ch.re - cv.im * ch.im,
        im: cv.re * ch.im + cv.im * ch.re,
      };
    });
  }

  public rfft1d(xReal: number[]): ComplexNumber[] {
    const complexIn = xReal.map((v) => ({ re: v, im: 0.0 }));
    const fullSpec = this.fft1d(complexIn);
    const halfSpec: ComplexNumber[] = [{ re: fullSpec[0].re, im: 0.0 }];
    for (let i = 1; i < this.halfSpectrumLen; i++) {
      halfSpec.push(fullSpec[i]);
    }
    return halfSpec;
  }

  public irfft1d(halfSpec: ComplexNumber[]): number[] {
    if (halfSpec.length !== this.halfSpectrumLen) {
      throw new Error(`Expected half-spec length ${this.halfSpectrumLen}, got ${halfSpec.length}`);
    }

    const fullSpec: ComplexNumber[] = Array.from({ length: this.N }, () => ({ re: 0, im: 0 }));
    fullSpec[0] = { re: halfSpec[0].re, im: 0.0 };
    for (let k = 1; k < this.halfSpectrumLen; k++) {
      const val = halfSpec[k];
      fullSpec[k] = val;
      fullSpec[this.N - k] = { re: val.re, im: -val.im };
    }

    const conjIn = fullSpec.map((c) => ({ re: c.re, im: -c.im }));
    const transformed = this.fft1d(conjIn);
    const invN = 1.0 / this.N;
    return Array.from({ length: this.N }, (_, n) => transformed[n].re * invN);
  }

  public rfft2d(realGrid: number[][]): ComplexNumber[][] {
    const rowHalf = realGrid.map((row) => this.rfft1d(row));
    const freqHalf: ComplexNumber[][] = Array.from({ length: this.N }, () =>
      Array.from({ length: this.halfSpectrumLen }, () => ({ re: 0, im: 0 }))
    );

    for (let c = 0; c < this.halfSpectrumLen; c++) {
      const col: ComplexNumber[] = Array.from({ length: this.N }, (_, r) => rowHalf[r][c]);
      const colFft = this.fft1d(col);
      for (let r = 0; r < this.N; r++) {
        freqHalf[r][c] = colFft[r];
      }
    }
    return freqHalf;
  }

  public irfft2d(freqHalf: ComplexNumber[][]): number[][] {
    const invCols: ComplexNumber[][] = Array.from({ length: this.N }, () =>
      Array.from({ length: this.halfSpectrumLen }, () => ({ re: 0, im: 0 }))
    );

    for (let c = 0; c < this.halfSpectrumLen; c++) {
      const col: ComplexNumber[] = Array.from({ length: this.N }, (_, r) => freqHalf[r][c]);
      const colIfft = this.fft1d(col.map((v) => ({ re: v.re, im: -v.im }))).map((v) => ({
        re: v.re / this.N,
        im: -v.im / this.N,
      }));
      for (let r = 0; r < this.N; r++) {
        invCols[r][c] = colIfft[r];
      }
    }

    return Array.from({ length: this.N }, (_, r) => this.irfft1d(invCols[r]));
  }
}

// ============================================================================
// 3. GOLDEN-ANGLE LIBRA BALANCE SCALE & MERKLE ASSET TREE
// ============================================================================
export interface TwinNode {
  nodeId: string;
  label: string;
  layer: number;
  nodeType: string;
  parentId?: string | null;
  primeId: number;
  stiffnessPrior: number;
  stiffnessEst: number;
  uncertainty: number;
  healthIndex: number;
  isReanchoredOrphan: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  merkleHash: string;
}

export interface TwinEdge {
  source: string;
  target: string;
  relation: string;
  weight: number;
  primeProduct: number;
}

export class GoldenAngleLibraBalancer {
  public static GOLDEN_ANGLE = Math.PI * (3.0 - Math.sqrt(5.0));

  public static goldenCoordinates(ordinalIndex: number, layer: number, baseRadius = 48.0): [number, number] {
    const theta = ordinalIndex * GoldenAngleLibraBalancer.GOLDEN_ANGLE;
    const radius = layer * baseRadius;
    return [radius * Math.cos(theta), radius * Math.sin(theta)];
  }

  public static computeLeafHash(node: TwinNode): string {
    const payload = `${node.nodeId}|${node.layer}|${node.nodeType}|${node.parentId || ''}|${node.primeId}|${node.stiffnessEst.toFixed(6)}|${node.uncertainty.toFixed(6)}|${node.healthIndex.toFixed(6)}`;
    return createHash('sha256').update(payload).digest('hex');
  }

  public static evaluateLibraEquilibrium(nodes: Record<string, TwinNode>): {
    imbalanceRatio: number;
    balanceScore: number;
    centerOfMass: [number, number];
  } {
    let totalMass = 0.0;
    let momentX = 0.0;
    let momentY = 0.0;
    let radialSum = 0.0;

    for (const node of Object.values(nodes)) {
      const mass = Math.max(0.05, node.stiffnessEst * node.healthIndex) * (1.0 + 0.15 * Math.log(Math.max(2, node.primeId)));
      const r = Math.hypot(node.x, node.y);
      totalMass += mass;
      momentX += mass * node.x;
      momentY += mass * node.y;
      radialSum += mass * Math.max(1.0, r);
    }

    if (totalMass <= 1e-9) {
      return { imbalanceRatio: 0.0, balanceScore: 1.0, centerOfMass: [0.0, 0.0] };
    }

    const comX = momentX / totalMass;
    const comY = momentY / totalMass;
    const imbalanceRatio = Math.min(1.0, Math.hypot(momentX, momentY) / Math.max(1.0, radialSum));
    const balanceScore = Number((1.0 - imbalanceRatio).toFixed(6));

    return {
      imbalanceRatio: Number(imbalanceRatio.toFixed(6)),
      balanceScore,
      centerOfMass: [Number(comX.toFixed(3)), Number(comY.toFixed(3))],
    };
  }

  public static judgeOrphanRetention(
    orphan: TwinNode,
    remainingNodes: Record<string, TwinNode>,
    hasActiveTelemetry: boolean,
    imbalanceThreshold = 0.42
  ): [boolean, string | null, [number, number]] {
    const isViable =
      hasActiveTelemetry ||
      (['column', 'beam', 'joint', 'damper', 'actuator', 'sensor'].includes(orphan.nodeType) &&
        orphan.healthIndex > 0.15);
    if (!isViable || Object.keys(remainingNodes).length === 0) {
      return [false, null, [orphan.x, orphan.y]];
    }

    const eq = GoldenAngleLibraBalancer.evaluateLibraEquilibrium(remainingNodes);
    const [comX, comY] = eq.centerOfMass;

    let candidates = Object.values(remainingNodes).filter(
      (n) => n.layer < orphan.layer && ['product', 'agent', 'story', 'foundation'].includes(n.nodeType)
    );
    if (candidates.length === 0) candidates = Object.values(remainingNodes);

    const bestParent = candidates.reduce((best, curr) => {
      const bestCost = Math.abs(best.layer - (orphan.layer - 1)) * 50.0 + (best.x * comX + best.y * comY);
      const currCost = Math.abs(curr.layer - (orphan.layer - 1)) * 50.0 + (curr.x * comX + curr.y * comY);
      return currCost < bestCost ? curr : best;
    });

    const counterAngle =
      eq.imbalanceRatio > imbalanceThreshold
        ? Math.atan2(-comY, -comX)
        : orphan.primeId * GoldenAngleLibraBalancer.GOLDEN_ANGLE;
    const radius = orphan.layer * 48.0;
    return [true, bestParent.nodeId, [radius * Math.cos(counterAngle), radius * Math.sin(counterAngle)]];
  }
}

export class MerkleAssetTree {
  public nodes: Record<string, TwinNode> = {};
  public childrenMap: Record<string, string[]> = {};
  public merkleRoot = '';

  public upsertNode(node: TwinNode): void {
    if (!this.nodes[node.nodeId] && node.x === 0.0 && node.y === 0.0) {
      const [gx, gy] = GoldenAngleLibraBalancer.goldenCoordinates(Object.keys(this.nodes).length, node.layer);
      node.x = gx;
      node.y = gy;
    }
    node.merkleHash = GoldenAngleLibraBalancer.computeLeafHash(node);
    this.nodes[node.nodeId] = node;
    this.rebuildHierarchy();
  }

  public rebuildHierarchy(): void {
    this.childrenMap = {};
    for (const [nid, node] of Object.entries(this.nodes)) {
      const parentKey = node.parentId || 'ROOT';
      if (!this.childrenMap[parentKey]) this.childrenMap[parentKey] = [];
      this.childrenMap[parentKey].push(nid);
    }
    this.merkleRoot = this.computeMerkleRoot();
  }

  public computeMerkleRoot(): string {
    const nodeIds = Object.keys(this.nodes).sort();
    if (nodeIds.length === 0) return createHash('sha256').update('EMPTY_TWIN').digest('hex');

    let layerHashes = nodeIds.map((nid) => {
      const h = GoldenAngleLibraBalancer.computeLeafHash(this.nodes[nid]);
      this.nodes[nid].merkleHash = h;
      return h;
    });

    while (layerHashes.length > 1) {
      if (layerHashes.length % 2 === 1) layerHashes.push(layerHashes[layerHashes.length - 1]);
      const nextLayer: string[] = [];
      for (let i = 0; i < layerHashes.length; i += 2) {
        const combined = layerHashes[i] + layerHashes[i + 1];
        nextLayer.push(createHash('sha256').update(combined).digest('hex'));
      }
      layerHashes = nextLayer;
    }
    return layerHashes[0];
  }

  public exportNestedTree(parentId?: string | null): any[] {
    const branch: any[] = [];
    const parentKey = parentId || 'ROOT';
    const childIds = this.childrenMap[parentKey] || [];
    for (const nid of childIds) {
      const node = this.nodes[nid];
      branch.push({
        id: node.nodeId,
        label: node.label,
        layer: node.layer,
        type: node.nodeType,
        primeId: node.primeId,
        stiffnessEst: Number(node.stiffnessEst.toFixed(4)),
        healthIndex: Number(node.healthIndex.toFixed(4)),
        reanchoredOrphan: node.isReanchoredOrphan,
        merkleHash: node.merkleHash.substring(0, 12),
        children: this.exportNestedTree(nid),
      });
    }
    return branch;
  }
}

// ============================================================================
// 4. BAYESIAN STRUCTURAL CALIBRATOR & PRIME-FFT t-FDP LAYOUT ENGINE
// ============================================================================
export class BayesianStructuralCalibrator {
  private sigmaObs: number;
  private initialStep: number;

  constructor(sigmaObs = 0.03, initialStep = 0.032) {
    this.sigmaObs = sigmaObs;
    this.initialStep = initialStep;
  }

  public forwardModel(stiffness: number, baseFreq = 12.0): number {
    const kSafe = Math.max(1e-4, stiffness);
    return baseFreq * Math.sqrt(kSafe);
  }

  private logPosterior(theta: number, observations: number[], muPrior: number, sigmaPrior: number, baseFreq: number): number {
    if (theta <= 0.05) return -Infinity;
    const pred = this.forwardModel(theta, baseFreq);
    const invVarObs = 1.0 / (this.sigmaObs * this.sigmaObs);
    let logLik = 0;
    for (const y of observations) {
      logLik += -0.5 * invVarObs * Math.pow(y - pred, 2);
    }
    const logPrior = -0.5 * Math.pow((theta - muPrior) / sigmaPrior, 2);
    return logLik + logPrior;
  }

  public calibrateParameter(
    node: TwinNode,
    observations: number[],
    baseFreq = 12.0,
    nSamples = 200,
    burnIn = 50
  ): [number, number, number, number] {
    let currentTheta = node.stiffnessEst;
    const muPrior = node.stiffnessPrior;
    const sigmaPrior = Math.max(0.05, node.uncertainty);
    let stepSize = this.initialStep;

    let currentLp = this.logPosterior(currentTheta, observations, muPrior, sigmaPrior, baseFreq);
    const acceptedSamples: number[] = [];
    let acceptedCount = 0;
    const totalSteps = nSamples + burnIn;

    for (let step = 0; step < totalSteps; step++) {
      const u1 = Math.max(1e-12, Math.random());
      const u2 = Math.random();
      const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
      const candidate = currentTheta + z0 * stepSize;

      const candidateLp = this.logPosterior(candidate, observations, muPrior, sigmaPrior, baseFreq);
      const logAlpha = candidateLp - currentLp;

      if (Math.log(Math.max(1e-12, Math.random())) < logAlpha) {
        currentTheta = candidate;
        currentLp = candidateLp;
        acceptedCount++;
        if (step < burnIn) stepSize = Math.min(0.15, stepSize * 1.04);
      } else if (step < burnIn) {
        stepSize = Math.max(0.005, stepSize * 0.97);
      }

      if (step >= burnIn) acceptedSamples.push(currentTheta);
    }

    const mean = acceptedSamples.reduce((a, b) => a + b, 0) / Math.max(1, acceptedSamples.length);
    const variance = acceptedSamples.reduce((acc, s) => acc + Math.pow(s - mean, 2), 0) / Math.max(1, acceptedSamples.length);
    const std = Math.sqrt(Math.max(1e-6, variance));
    const health = Math.min(1.0, Math.max(0.0, mean / Math.max(1e-4, node.stiffnessPrior)));
    const accRate = acceptedCount / totalSteps;

    return [Number(mean.toFixed(4)), Number(std.toFixed(4)), Number(health.toFixed(4)), Number(accRate.toFixed(3))];
  }
}

export class PrimeFFTTFDPLayoutEngine {
  private pGrid: number;
  private fftSolver: TotientConjugatePrimeFFT;
  private domainHalfWidth: number;
  private cellSize: number;
  private nu: number;
  private repulsionStrength: number;
  private attractionStrength: number;
  private idealEdgeLength: number;
  private damping: number;
  private kernelFxHalf: ComplexNumber[][];
  private kernelFyHalf: ComplexNumber[][];

  constructor(
    gridPrime = 31,
    domainHalfWidth = 320.0,
    nu = 1.0,
    repulsionStrength = 2200.0,
    attractionStrength = 0.048,
    idealEdgeLength = 78.0,
    damping = 0.80
  ) {
    this.pGrid = TotientMedianSpectralWeighter.nextPrime(gridPrime);
    this.fftSolver = new TotientConjugatePrimeFFT(this.pGrid);
    this.domainHalfWidth = domainHalfWidth;
    this.cellSize = (2.0 * domainHalfWidth) / this.pGrid;
    this.nu = nu;
    this.repulsionStrength = repulsionStrength;
    this.attractionStrength = attractionStrength;
    this.idealEdgeLength = idealEdgeLength;
    this.damping = damping;

    [this.kernelFxHalf, this.kernelFyHalf] = this.buildTForceKernels();
  }

  private buildTForceKernels(): [ComplexNumber[][], ComplexNumber[][]] {
    const kxGrid: number[][] = Array.from({ length: this.pGrid }, () => Array(this.pGrid).fill(0));
    const kyGrid: number[][] = Array.from({ length: this.pGrid }, () => Array(this.pGrid).fill(0));
    const halfP = this.fftSolver.centerMedian;
    const exponent = (this.nu + 1.0) / 2.0;

    for (let iy = 0; iy < this.pGrid; iy++) {
      const dyIdx = iy <= halfP ? iy : iy - this.pGrid;
      const dy = dyIdx * this.cellSize;
      for (let ix = 0; ix < this.pGrid; ix++) {
        const dxIdx = ix <= halfP ? ix : ix - this.pGrid;
        const dx = dxIdx * this.cellSize;

        const distSq = dx * dx + dy * dy;
        if (distSq >= 1e-12) {
          const dist = Math.sqrt(distSq);
          const tKernel = Math.pow(1.0 + distSq / (this.nu * Math.pow(this.idealEdgeLength, 2)), -exponent);
          const fMag = this.repulsionStrength * (dist / this.idealEdgeLength) * tKernel;
          kxGrid[iy][ix] = fMag * (dx / dist);
          kyGrid[iy][ix] = fMag * (dy / dist);
        }
      }
    }

    return [this.fftSolver.rfft2d(kxGrid), this.fftSolver.rfft2d(kyGrid)];
  }

  public step(nodes: Record<string, TwinNode>, edges: TwinEdge[], dt = 0.14): number {
    const density: number[][] = Array.from({ length: this.pGrid }, () => Array(this.pGrid).fill(0));
    const nodeCoords: Record<string, [number, number, number, number, number, number]> = {};

    for (const [nid, node] of Object.entries(nodes)) {
      const u = ((node.x + this.domainHalfWidth) / this.cellSize) % this.pGrid;
      const v = ((node.y + this.domainHalfWidth) / this.cellSize) % this.pGrid;

      const ix0 = Math.floor(u) % this.pGrid;
      const iy0 = Math.floor(v) % this.pGrid;
      const ix1 = (ix0 + 1) % this.pGrid;
      const iy1 = (iy0 + 1) % this.pGrid;

      const tx = u - Math.floor(u);
      const ty = v - Math.floor(v);
      const charge = 1.0 + 0.08 * Math.log(Math.max(2, node.primeId));

      density[iy0][ix0] += (1.0 - tx) * (1.0 - ty) * charge;
      density[iy0][ix1] += tx * (1.0 - ty) * charge;
      density[iy1][ix0] += (1.0 - tx) * ty * charge;
      density[iy1][ix1] += tx * ty * charge;

      nodeCoords[nid] = [ix0, iy0, ix1, iy1, tx, ty];
    }

    const rhoHalf = this.fftSolver.rfft2d(density);

    const fxHat = rhoHalf.map((row, r) =>
      row.map((val, c) => ({
        re: val.re * this.kernelFxHalf[r][c].re - val.im * this.kernelFxHalf[r][c].im,
        im: val.re * this.kernelFxHalf[r][c].im + val.im * this.kernelFxHalf[r][c].re,
      }))
    );
    const fyHat = rhoHalf.map((row, r) =>
      row.map((val, c) => ({
        re: val.re * this.kernelFyHalf[r][c].re - val.im * this.kernelFyHalf[r][c].im,
        im: val.re * this.kernelFyHalf[r][c].im + val.im * this.kernelFyHalf[r][c].re,
      }))
    );

    const fxGrid = this.fftSolver.irfft2d(fxHat);
    const fyGrid = this.fftSolver.irfft2d(fyHat);

    const forces: Record<string, [number, number]> = {};
    for (const [nid, [ix0, iy0, ix1, iy1, tx, ty]] of Object.entries(nodeCoords)) {
      const w00 = (1.0 - tx) * (1.0 - ty);
      const w10 = tx * (1.0 - ty);
      const w01 = (1.0 - tx) * ty;
      const w11 = tx * ty;

      const fx = w00 * fxGrid[iy0][ix0] + w10 * fxGrid[iy0][ix1] + w01 * fxGrid[iy1][ix0] + w11 * fxGrid[iy1][ix1];
      const fy = w00 * fyGrid[iy0][ix0] + w10 * fyGrid[iy0][ix1] + w01 * fyGrid[iy1][ix0] + w11 * fyGrid[iy1][ix1];
      forces[nid] = [fx, fy];
    }

    for (const edge of edges) {
      if (!nodes[edge.source] || !nodes[edge.target]) continue;
      const ns = nodes[edge.source];
      const nt = nodes[edge.target];

      const dx = nt.x - ns.x;
      const dy = nt.y - ns.y;
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);

      const degradationStretch = 1.0 + 0.70 * (1.0 - Math.min(ns.healthIndex, nt.healthIndex));
      const targetLen = this.idealEdgeLength * degradationStretch;
      const displacement = dist - targetLen;

      const fAttr = this.attractionStrength * edge.weight * displacement;
      const fx = fAttr * (dx / dist);
      const fy = fAttr * (dy / dist);

      if (forces[edge.source]) {
        forces[edge.source][0] += fx;
        forces[edge.source][1] += fy;
      }
      if (forces[edge.target]) {
        forces[edge.target][0] -= fx;
        forces[edge.target][1] -= fy;
      }
    }

    for (const [nid, node] of Object.entries(nodes)) {
      const r = Math.sqrt(node.x * node.x + node.y * node.y + 1e-6);
      if (!forces[nid]) forces[nid] = [0, 0];

      if (node.layer === 0) {
        forces[nid][0] -= 1.40 * node.x;
        forces[nid][1] -= 1.40 * node.y;
      } else if (node.layer === 1) {
        const err = r - 68.0;
        forces[nid][0] -= 0.42 * err * (node.x / r);
        forces[nid][1] -= 0.42 * err * (node.y / r);
      } else if (node.layer === 2) {
        const err = r - 135.0;
        forces[nid][0] -= 0.14 * err * (node.x / r);
        forces[nid][1] -= 0.14 * err * (node.y / r);
      } else {
        forces[nid][0] -= 0.05 * node.x;
        forces[nid][1] -= 0.05 * node.y;
      }
    }

    let totalKe = 0.0;
    for (const [nid, node] of Object.entries(nodes)) {
      const f = forces[nid] || [0, 0];
      node.vx = (node.vx + f[0] * dt) * this.damping;
      node.vy = (node.vy + f[1] * dt) * this.damping;
      node.x += node.vx * dt;
      node.y += node.vy * dt;
      totalKe += 0.5 * (node.vx * node.vx + node.vy * node.vy);
    }

    return totalKe;
  }
}

// ============================================================================
// 5. AUTONOMOUS DIGITAL TWIN CLASS
// ============================================================================
export class AutonomousDigitalTwin {
  public twinName: string;
  public themeMode: string;
  public highPrimeModulus: number;
  public tree: MerkleAssetTree;
  public calibrator: BayesianStructuralCalibrator;
  public layoutEngine: PrimeFFTTFDPLayoutEngine;
  public edges: TwinEdge[] = [];
  public epoch = 0;
  private nextPrimeCursor = 2;
  public storyBaseFrequencies: Record<string, number> = {
    story_1: 6.40,
    story_2: 12.00,
    story_3: 18.50,
  };

  constructor(twinName: string, fftGridPrime = 31, highPrimeModulus = 104729, themeMode = 'dark') {
    this.twinName = twinName;
    this.themeMode = themeMode;
    this.highPrimeModulus = TotientMedianSpectralWeighter.nextPrime(highPrimeModulus);
    this.tree = new MerkleAssetTree();
    this.calibrator = new BayesianStructuralCalibrator();
    this.layoutEngine = new PrimeFFTTFDPLayoutEngine(fftGridPrime);
  }

  private allocateNextPrime(): number {
    const p = TotientMedianSpectralWeighter.nextPrime(this.nextPrimeCursor);
    this.nextPrimeCursor = p + 1;
    return p;
  }

  public add_asset(node: TwinNode): void {
    if (node.primeId <= 2 && Object.keys(this.tree.nodes).length > 0) {
      node.primeId = this.allocateNextPrime();
    } else if (Object.keys(this.tree.nodes).length === 0) {
      node.primeId = this.allocateNextPrime();
    }
    this.tree.upsertNode(node);
  }

  public link_assets(source: string, target: string, relation: string, baseStiffness = 1.0): void {
    if (!this.tree.nodes[source] || !this.tree.nodes[target]) {
      throw new Error(`Both endpoints (${source}, ${target}) must exist before linking.`);
    }
    const pSrc = this.tree.nodes[source].primeId;
    const pTgt = this.tree.nodes[target].primeId;
    const totientWeight = TotientMedianSpectralWeighter.computeTotientPrimeWeight(
      pSrc,
      pTgt,
      this.highPrimeModulus,
      baseStiffness
    );
    this.edges.push({
      source,
      target,
      relation,
      weight: totientWeight,
      primeProduct: pSrc * pTgt,
    });
  }

  private resolveBaseFrequency(nodeId: string): number {
    let curr: string | null | undefined = nodeId;
    const visited = new Set<string>();
    while (curr && this.tree.nodes[curr] && !visited.has(curr)) {
      visited.add(curr);
      if (this.storyBaseFrequencies[curr]) return this.storyBaseFrequencies[curr];
      curr = this.tree.nodes[curr].parentId;
    }
    return 12.0;
  }

  public run_autonomous_interval(telemetryStream: Record<string, number[]>, layoutIterations = 20): any {
    const tStart = performance.now();
    this.epoch++;
    const alerts: any[] = [];
    const mcmcDiagnostics: Record<string, any> = {};

    const tBayesStart = performance.now();
    for (const [nodeId, readings] of Object.entries(telemetryStream)) {
      if (this.tree.nodes[nodeId] && readings && readings.length > 0) {
        const node = this.tree.nodes[nodeId];
        const f0 = this.resolveBaseFrequency(nodeId);
        const [kMean, kStd, health, accRate] = this.calibrator.calibrateParameter(node, readings, f0);
        node.stiffnessEst = kMean;
        node.uncertainty = kStd;
        node.healthIndex = health;
        mcmcDiagnostics[nodeId] = {
          acceptanceRate: accRate,
          reanchoredOrphan: node.isReanchoredOrphan,
        };

        if (health < 0.85) {
          alerts.push({
            nodeId: node.nodeId,
            label: node.label,
            primeId: node.primeId,
            severity: health < 0.68 ? 'CRITICAL' : 'WARNING',
            calibratedStiffness: kMean,
            uncertainty: kStd,
            healthIndex: health,
          });
        }
      }
    }
    const tBayesMs = performance.now() - tBayesStart;

    const libraMetrics = GoldenAngleLibraBalancer.evaluateLibraEquilibrium(this.tree.nodes);
    const newMerkleRoot = this.tree.computeMerkleRoot();

    const tFdpStart = performance.now();
    let kineticEnergy = 0.0;
    for (let i = 0; i < layoutIterations; i++) {
      kineticEnergy = this.layoutEngine.step(this.tree.nodes, this.edges);
    }
    const tFdpMs = performance.now() - tFdpStart;

    const totalMs = performance.now() - tStart;

    return {
      twinName: this.twinName,
      epoch: this.epoch,
      merkleRoot: newMerkleRoot,
      libraMetrics,
      alerts,
      timingProfile: {
        totalIntervalMs: Number(totalMs.toFixed(2)),
        bayesianMcmcMs: Number(tBayesMs.toFixed(2)),
        primeFftLayoutMs: Number(tFdpMs.toFixed(2)),
        mcmcDiagnostics,
      },
    };
  }
}
