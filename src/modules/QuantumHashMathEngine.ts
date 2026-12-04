/**
 * QuantumHashMathEngine
 * - High-Integer BigInt Mathematica Modular Polynomial Kernel over 39-Digit Primes
 * - Enhanced Numerical Calculus Engine (1st/2nd Derivatives, Curvature κ, Simpson Integral)
 * - Bosonic String Theory / Calabi-Yau 10D -> 3D Mode Harmonics
 * - Zero-eval Recursive-Descent Mathematical AST Compiler for Dynamic Code Structuring
 */

import { audit_coprime_totient_digit_rollover } from './GoldenSpacetimeBridgeEngine';

export type MathAstNode =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'unary'; op: '-'; arg: MathAstNode }
  | { kind: 'bin'; op: '+' | '-' | '*' | '/' | '^'; left: MathAstNode; right: MathAstNode }
  | { kind: 'call'; fn: string; arg: MathAstNode };

export interface CompiledMathAst {
  ok: boolean;
  expression: string;
  ast: MathAstNode | null;
  error?: string;
  nodeCount: number;
  depth: number;
  prefixForm: string;
  operators: string[];
}

export interface DynamicMathPreset {
  id: string;
  name: string;
  expression: string;
  stringDimension: number;
  calculusOrder: number;
}

export const DYNAMIC_MATH_PRESETS: DynamicMathPreset[] = [
  {
    id: 'calabi-yau-chebyshev',
    name: 'Calabi-Yau Chebyshev Prime Wave',
    expression: 'sin(t * p * pi) * exp(-abs(t) * 0.45) + cos(t * k) * log(1 + exp) * 0.35',
    stringDimension: 10,
    calculusOrder: 2,
  },
  {
    id: 'taylor-exp-surge',
    name: 'Exponential Taylor Surge',
    expression: 'tanh(t * k * 0.5) * (1 + 0.35 * sin(t * 7)) + 0.22 * cos(t * h * pi)',
    stringDimension: 11,
    calculusOrder: 3,
  },
  {
    id: 'bosonic-string-soliton',
    name: 'Bosonic 26D String Soliton',
    expression: '(sin(t * 6 + h * pi) / (1 + t * t)) * log(2 + exp) + 0.25 * sin(t * p * 3)',
    stringDimension: 26,
    calculusOrder: 2,
  },
  {
    id: 'mathematica-prime-zeta',
    name: 'Riemann-Prime Interference',
    expression: 'cos(t * p * 12) * cos(t * k * 2) + 0.4 * sin(t * h * 8) / sqrt(1 + t * t)',
    stringDimension: 10,
    calculusOrder: 4,
  },
];

interface Token {
  type: 'num' | 'id' | 'op' | 'lparen' | 'rparen';
  value: string;
}

const SUPPORTED_FNS = new Set([
  'sin',
  'cos',
  'tan',
  'tanh',
  'abs',
  'sqrt',
  'exp',
  'log',
]);

function tokenizeMathExpr(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotSeen = false;
      while (i < input.length && ((input[i] >= '0' && input[i] <= '9') || input[i] === '.')) {
        if (input[i] === '.') {
          if (dotSeen) throw new Error('Malformed decimal literal');
          dotSeen = true;
        }
        numStr += input[i++];
      }
      tokens.push({ type: 'num', value: numStr });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let id = '';
      while (
        i < input.length &&
        ((input[i] >= 'a' && input[i] <= 'z') ||
          (input[i] >= 'A' && input[i] <= 'Z') ||
          (input[i] >= '0' && input[i] <= '9') ||
          input[i] === '_')
      ) {
        id += input[i++];
      }
      tokens.push({ type: 'id', value: id.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported symbol "${ch}"`);
  }
  return tokens;
}

function summarizeAst(node: MathAstNode): {
  nodeCount: number;
  depth: number;
  prefixForm: string;
  operators: Set<string>;
} {
  if (node.kind === 'num') {
    return {
      nodeCount: 1,
      depth: 1,
      prefixForm: Number.isInteger(node.value) ? String(node.value) : node.value.toFixed(2),
      operators: new Set(),
    };
  }
  if (node.kind === 'var') {
    return { nodeCount: 1, depth: 1, prefixForm: node.name, operators: new Set() };
  }
  if (node.kind === 'unary') {
    const sub = summarizeAst(node.arg);
    sub.operators.add('neg');
    return {
      nodeCount: 1 + sub.nodeCount,
      depth: 1 + sub.depth,
      prefixForm: `(- ${sub.prefixForm})`,
      operators: sub.operators,
    };
  }
  if (node.kind === 'call') {
    const sub = summarizeAst(node.arg);
    sub.operators.add(node.fn);
    return {
      nodeCount: 1 + sub.nodeCount,
      depth: 1 + sub.depth,
      prefixForm: `(${node.fn} ${sub.prefixForm})`,
      operators: sub.operators,
    };
  }
  const l = summarizeAst(node.left);
  const r = summarizeAst(node.right);
  const ops = new Set([...l.operators, ...r.operators, node.op]);
  return {
    nodeCount: 1 + l.nodeCount + r.nodeCount,
    depth: 1 + Math.max(l.depth, r.depth),
    prefixForm: `(${node.op} ${l.prefixForm} ${r.prefixForm})`,
    operators: ops,
  };
}

export function compileMathAst(expression: string): CompiledMathAst {
  const clean = expression.trim().slice(0, 180);
  if (!clean) {
    return {
      ok: false,
      expression: clean,
      ast: null,
      error: 'Empty expression',
      nodeCount: 0,
      depth: 0,
      prefixForm: '',
      operators: [],
    };
  }

  try {
    const tokens = tokenizeMathExpr(clean);
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseAddSub(): MathAstNode {
      let node = parseMulDiv();
      while (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
        const op = consume().value as '+' | '-';
        const right = parseMulDiv();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parseMulDiv(): MathAstNode {
      let node = parsePow();
      while (peek()?.type === 'op' && (peek()?.value === '*' || peek()?.value === '/')) {
        const op = consume().value as '*' | '/';
        const right = parsePow();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parsePow(): MathAstNode {
      const base = parseUnary();
      if (peek()?.type === 'op' && peek()?.value === '^') {
        consume();
        const exponent = parsePow();
        return { kind: 'bin', op: '^', left: base, right: exponent };
      }
      return base;
    }

    function parseUnary(): MathAstNode {
      if (peek()?.type === 'op' && peek()?.value === '-') {
        consume();
        return { kind: 'unary', op: '-', arg: parseUnary() };
      }
      if (peek()?.type === 'op' && peek()?.value === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): MathAstNode {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end of expression');
      if (tok.type === 'num') {
        consume();
        const val = parseFloat(tok.value);
        if (!Number.isFinite(val)) throw new Error(`Invalid number "${tok.value}"`);
        return { kind: 'num', value: val };
      }
      if (tok.type === 'id') {
        consume();
        if (peek()?.type === 'lparen') {
          if (!SUPPORTED_FNS.has(tok.value)) {
            throw new Error(`Unsupported function "${tok.value}"`);
          }
          consume();
          const arg = parseAddSub();
          if (peek()?.type !== 'rparen') throw new Error(`Missing ")" after ${tok.value}(...)`);
          consume();
          return { kind: 'call', fn: tok.value, arg };
        }
        return { kind: 'var', name: tok.value };
      }
      if (tok.type === 'lparen') {
        consume();
        const inner = parseAddSub();
        if (peek()?.type !== 'rparen') throw new Error('Unmatched "("');
        consume();
        return inner;
      }
      throw new Error(`Unexpected token "${tok.value}"`);
    }

    const ast = parseAddSub();
    if (pos < tokens.length) {
      throw new Error(`Unexpected trailing token "${tokens[pos].value}"`);
    }
    const summary = summarizeAst(ast);
    return {
      ok: true,
      expression: clean,
      ast,
      nodeCount: summary.nodeCount,
      depth: summary.depth,
      prefixForm: summary.prefixForm,
      operators: Array.from(summary.operators),
    };
  } catch (err) {
    return {
      ok: false,
      expression: clean,
      ast: null,
      error: err instanceof Error ? err.message : String(err),
      nodeCount: 0,
      depth: 0,
      prefixForm: '',
      operators: [],
    };
  }
}

export interface AstEvalVars {
  t: number;
  x: number;
  k: number;
  p: number;
  exp: number;
  h: number;
}

export function evaluateMathAst(node: MathAstNode, vars: AstEvalVars): number {
  let out = 0;
  switch (node.kind) {
    case 'num':
      out = node.value;
      break;
    case 'var':
      switch (node.name) {
        case 't':
          out = vars.t;
          break;
        case 'x':
          out = vars.x;
          break;
        case 'k':
          out = vars.k;
          break;
        case 'p':
          out = vars.p;
          break;
        case 'exp':
          out = vars.exp;
          break;
        case 'h':
          out = vars.h;
          break;
        case 'pi':
          out = Math.PI;
          break;
        case 'e':
          out = Math.E;
          break;
        default:
          out = 0;
          break;
      }
      break;
    case 'unary':
      out = -evaluateMathAst(node.arg, vars);
      break;
    case 'bin': {
      const l = evaluateMathAst(node.left, vars);
      const r = evaluateMathAst(node.right, vars);
      if (node.op === '+') out = l + r;
      else if (node.op === '-') out = l - r;
      else if (node.op === '*') out = l * r;
      else if (node.op === '/') out = Math.abs(r) < 1e-6 ? 0 : l / r;
      else out = Math.pow(l, Math.max(-8, Math.min(8, r)));
      break;
    }
    case 'call': {
      const v = evaluateMathAst(node.arg, vars);
      if (node.fn === 'sin') out = Math.sin(v);
      else if (node.fn === 'cos') out = Math.cos(v);
      else if (node.fn === 'tan') out = Math.tanh(v) * 1.4;
      else if (node.fn === 'tanh') out = Math.tanh(v);
      else if (node.fn === 'abs') out = Math.abs(v);
      else if (node.fn === 'sqrt') out = Math.sqrt(Math.max(0, v));
      else if (node.fn === 'exp') out = Math.exp(Math.max(-10, Math.min(6, v)));
      else if (node.fn === 'log') out = Math.log(Math.max(1e-4, v));
      break;
    }
  }
  if (!Number.isFinite(out)) return 0;
  return Math.max(-16, Math.min(16, out));
}

export function bigIntModPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod <= 1n) return 0n;
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp < 0n ? 0n : exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

export interface BigIntMathematicaEvaluation {
  prime39: string;
  degree: number;
  polynomialResidue: string;
  fermatGeneratorResidue: string;
  coefficientSliceHex: string[];
  primeDigitTriplets: number[];
  logPileEntropyBits: number;
  totientResidueMod1154: number;
}

/**
 * Evaluates a high-integer Horner polynomial P(x) mod P_39 in exact BigInt arithmetic
 * using coefficients carved from the active SHA-256 hash & exponential DB scaling.
 */
export function evaluateMathematicaPrimeKernel(
  prime39Str: string,
  hashHex: string,
  degree: number,
  expFactor: number,
  nonce: number
): BigIntMathematicaEvaluation {
  let primeBig = 100000000000000000000000000000000000037n;
  try {
    if (/^[1-9][0-9]{38}$/.test(prime39Str)) {
      primeBig = BigInt(prime39Str);
    }
  } catch {
    // fallback primeBig
  }

  const safeHash = /^[0-9a-f]{64}$/i.test(hashHex) ? hashHex.toLowerCase() : '0'.repeat(64);
  const clampedDegree = Math.max(2, Math.min(14, Math.floor(degree)));
  const coeffs: bigint[] = [];
  const sliceHex: string[] = [];

  for (let i = 0; i <= clampedDegree; i++) {
    const start = (i * 4) % 56;
    const hexPart = safeHash.slice(start, start + 8);
    sliceHex.push(hexPart);
    coeffs.push(BigInt('0x' + hexPart) + BigInt(Math.round(expFactor * (i + 1))));
  }

  const xBig = BigInt(Math.max(3, (nonce % 104729) + 17));
  let horner = 0n;
  for (let i = clampedDegree; i >= 0; i--) {
    horner = (horner * xBig + coeffs[i]) % primeBig;
  }

  const fermatGen = bigIntModPow(
    xBig + BigInt(Math.floor(expFactor * 13)),
    BigInt(Math.max(3, clampedDegree * 17)),
    primeBig
  );

  const triplets: number[] = [];
  const cleanP = primeBig.toString().padStart(39, '0');
  for (let i = 0; i < 39; i += 3) {
    triplets.push(parseInt(cleanP.slice(i, i + 3), 10) / 999);
  }

  const logPile = audit_coprime_totient_digit_rollover(safeHash);
  const tailStage = logPile.stages[logPile.stages.length - 1];

  return {
    prime39: cleanP,
    degree: clampedDegree,
    polynomialResidue: horner.toString(),
    fermatGeneratorResidue: fermatGen.toString(),
    coefficientSliceHex: sliceHex,
    primeDigitTriplets: triplets,
    logPileEntropyBits: logPile.logPileEntropyBits,
    totientResidueMod1154: tailStage ? tailStage.mod1154Offset : 0,
  };
}

export interface CalculusGraphSample {
  t: number;
  fx: number;
  dfx: number;
  d2fx: number;
  curvature: number;
  integral: number;
  stringWave: number;
}

export interface CalculusFieldReport {
  samples: CalculusGraphSample[];
  totalIntegral: number;
  peakCurvature: number;
  stringEnergy: number;
  spectralEntropy: number;
}

/**
 * Generates Calculus (f, f', f'', curvature κ, Simpson integral) + String Theory harmonic modes
 * evaluated deterministically from the compiled dynamic AST + 39-digit prime + DB exponential factor.
 */
export function computeCalculusAndStringField(
  ast: MathAstNode | null,
  prime39Str: string,
  hashHex: string,
  expFactor: number,
  polyDegree: number,
  stringDimension: number,
  sampleCount = 64
): CalculusFieldReport {
  const safeAst = ast ?? compileMathAst(DYNAMIC_MATH_PRESETS[0].expression).ast!;
  const cleanP = /^[1-9][0-9]{38}$/.test(prime39Str)
    ? prime39Str
    : '100000000000000000000000000000000000037';
  const safeHash = /^[0-9a-f]{64}$/i.test(hashHex) ? hashHex : '0'.repeat(64);

  const pNorm = parseInt(cleanP.slice(0, 6), 10) / 999999;
  const hNorm = parseInt(safeHash.slice(0, 6), 16) / 0xffffff;
  const dt = 2 / (sampleCount - 1);
  const eps = 0.015;

  const evalAt = (t: number): number =>
    evaluateMathAst(safeAst, {
      t,
      x: t,
      k: polyDegree,
      p: pNorm,
      exp: expFactor,
      h: hNorm,
    });

  const samples: CalculusGraphSample[] = [];
  let runningIntegral = 0;
  let peakCurvature = 0;
  let stringEnergy = 0;
  const modeCap = Math.max(3, Math.min(12, Math.floor(stringDimension / 2)));

  for (let i = 0; i < sampleCount; i++) {
    const t = -1 + i * dt;
    const fx = evalAt(t);
    const fPlus = evalAt(t + eps);
    const fMinus = evalAt(t - eps);
    const dfx = (fPlus - fMinus) / (2 * eps);
    const d2fx = (fPlus - 2 * fx + fMinus) / (eps * eps);
    const denom = Math.pow(1 + dfx * dfx, 1.5);
    const curvature = Math.min(8, Math.abs(d2fx) / (denom > 1e-4 ? denom : 1));

    if (i > 0) {
      const prev = samples[i - 1];
      const midF = evalAt(t - dt * 0.5);
      runningIntegral += (dt / 6) * (prev.fx + 4 * midF + fx);
    }

    // Closed string compactification mode sum weighted by 39-digit prime triplets + SHA-256 bytes
    let stringWave = 0;
    const sigma = ((t + 1) * 0.5) * Math.PI * 2;
    for (let m = 1; m <= modeCap; m++) {
      const pDigit = (cleanP.charCodeAt((m * 3) % 39) - 48) / 9;
      const hNib = parseInt(safeHash[(m * 5) % 64] || '8', 16) / 15;
      const amp = (0.65 / m) * (0.5 + pDigit * 0.7);
      const tau = hNib * Math.PI * 2 + Math.log2(1 + expFactor) * 0.8;
      stringWave += amp * Math.sin(m * sigma - tau) + (amp * 0.45) * Math.cos(m * sigma + tau);
    }

    if (curvature > peakCurvature) peakCurvature = curvature;
    stringEnergy += stringWave * stringWave * dt;

    samples.push({
      t,
      fx,
      dfx: Math.max(-12, Math.min(12, dfx)),
      d2fx: Math.max(-24, Math.min(24, d2fx)),
      curvature,
      integral: runningIntegral,
      stringWave,
    });
  }

  // Shannon-like spectral entropy over prime 39-digit distribution
  const counts = new Array(10).fill(0);
  for (let i = 0; i < 39; i++) {
    const d = cleanP.charCodeAt(i) - 48;
    if (d >= 0 && d < 10) counts[d]++;
  }
  let spectralEntropy = 0;
  for (let i = 0; i < 10; i++) {
    if (counts[i] > 0) {
      const prob = counts[i] / 39;
      spectralEntropy -= prob * Math.log2(prob);
    }
  }

  return {
    samples,
    totalIntegral: runningIntegral,
    peakCurvature,
    stringEnergy,
    spectralEntropy,
  };
}
