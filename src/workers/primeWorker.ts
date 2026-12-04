// src/workers/primeWorker.ts
// Implementing Miller-Rabin primality test for 39-digit prime generation

function power(base: bigint, exp: bigint, mod: bigint): bigint {
  let res = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp % 2n === 1n) res = (res * base) % mod;
    base = (base * base) % mod;
    exp /= 2n;
  }
  return res;
}

function millerRabinTest(n: bigint, k: number): boolean {
  if (n === 2n || n === 3n) return true;
  if (n % 2n === 0n || n < 2n) return false;

  let d = n - 1n;
  let s = 0n;
  while (d % 2n === 0n) {
    d /= 2n;
    s++;
  }

  for (let i = 0; i < k; i++) {
    const a = 2n + BigInt(Math.floor(Math.random() * Number(n - 4n)));
    let x = power(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let r = 1n; r < s; r++) {
      x = power(x, 2n, n);
      if (x === n - 1n) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

function generate39DigitPrime(): bigint {
  while (true) {
    // Generate a 130-bit number (approx 39 digits)
    let p = 0n;
    for (let i = 0; i < 130; i++) {
        p = (p << 1n) | BigInt(Math.random() > 0.5 ? 1 : 0);
    }
    if (p % 2n === 0n) p++;
    if (millerRabinTest(p, 40)) return p;
  }
}

const ctx: Worker = self as any;

ctx.onmessage = async (event) => {
  if (event.data.type === 'GENERATE_PRIME') {
    const p = generate39DigitPrime();
    ctx.postMessage({ type: 'PRIME_GENERATED', payload: p.toString() });
  }
};
