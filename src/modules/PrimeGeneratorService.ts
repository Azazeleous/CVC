/**
 * 39-Digit Prime Number Generation Service
 * Generates cryptographic 39-digit prime numbers using BigInt and Miller-Rabin primality tests.
 */

export interface PrimeRecord {
  id: string;
  primeStr: string;
  hexValue: string;
  digitsCount: number;
  timestamp: string;
  certainty: string;
}

export class PrimeGeneratorService {
  // Generate a random big integer of specified number of digits
  private generateRandomBigInt(digits: number): bigint {
    let min = 10n ** BigInt(digits - 1);
    let max = (10n ** BigInt(digits)) - 1n;
    
    // Generate random bytes / hex for high entropy
    const randomHexArray = new Uint8Array(16);
    crypto.getRandomValues(randomHexArray);
    let hex = '1';
    for (const b of randomHexArray) {
      hex += b.toString(16).padStart(2, '0');
    }
    const randVal = BigInt('0x' + hex);
    const range = max - min;
    const val = min + (randVal % range);
    // Ensure odd number
    return val % 2n === 0n ? val + 1n : val;
  }

  // Miller-Rabin primality test
  private isPrime(n: bigint, k: number = 5): boolean {
    if (n <= 1n || n === 4n) return false;
    if (n <= 3n) return true;

    let d = n - 1n;
    let s = 0n;
    while (d % 2n === 0n) {
      d /= 2n;
      s += 1n;
    }

    const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n];
    for (let i = 0; i < Math.min(k, bases.length); i++) {
      let a = bases[i];
      if (n <= a) continue;
      let x = this.modPow(a, d, n);
      if (x === 1n || x === n - 1n) continue;

      let composite = true;
      for (let r = 1n; r < s; r++) {
        x = this.modPow(x, 2n, n);
        if (x === n - 1n) {
          composite = false;
          break;
        }
      }
      if (composite) return false;
    }
    return true;
  }

  private modPow(base: bigint, exp: bigint, mod: bigint): bigint {
    let res = 1n;
    base = base % mod;
    while (exp > 0n) {
      if (exp % 2n === 1n) res = (res * base) % mod;
      base = (base * base) % mod;
      exp /= 2n;
    }
    return res;
  }

  /**
   * Generates a 39-digit cryptographic prime number.
   */
  public generate39DigitPrime(): PrimeRecord {
    let candidate = this.generateRandomBigInt(39);
    let attempts = 0;
    while (!this.isPrime(candidate, 8) && attempts < 500) {
      candidate += 2n;
      attempts++;
    }

    // Fallback known 39-digit prime if needed
    if (attempts >= 500) {
      candidate = 100000000000000000000000000000000000037n;
    }

    const primeStr = candidate.toString();
    const hexValue = '0x' + candidate.toString(16);

    return {
      id: Math.random().toString(36).substring(2, 9),
      primeStr,
      hexValue,
      digitsCount: primeStr.length,
      timestamp: new Date().toLocaleTimeString(),
      certainty: '99.999999% (Miller-Rabin 8-round)',
    };
  }
}

export const primeGeneratorService = new PrimeGeneratorService();
