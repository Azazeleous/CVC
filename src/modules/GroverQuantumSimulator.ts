/**
 * Grover's Quantum Search Algorithm Simulator Engine
 * Computes quantum state amplitudes, oracle phase inversion, and diffusion inversion about the mean.
 */

export interface GroverState {
  qubits: number;
  searchSpaceSize: number;
  targetState: number;
  iteration: number;
  optimalIterations: number;
  amplitudes: { stateStr: string; probability: number; amplitude: number }[];
  successProbability: number;
}

export class GroverQuantumSimulator {
  private qubits: number = 3; // default 3 qubits -> 8 states
  private targetState: number = 5; // e.g., |101>
  private iteration: number = 0;
  private amplitudes: number[] = [];

  constructor(qubits: number = 3, targetState: number = 5) {
    this.qubits = Math.max(2, Math.min(4, qubits));
    this.targetState = Math.min(targetState, (1 << this.qubits) - 1);
    this.reset();
  }

  public setQubits(q: number) {
    this.qubits = Math.max(2, Math.min(4, q));
    this.targetState = Math.min(this.targetState, (1 << this.qubits) - 1);
    this.reset();
  }

  public setTargetState(target: number) {
    const N = 1 << this.qubits;
    this.targetState = Math.max(0, Math.min(N - 1, target));
    this.reset();
  }

  public reset() {
    this.iteration = 0;
    const N = 1 << this.qubits;
    const initialAmp = 1.0 / Math.sqrt(N);
    this.amplitudes = new Array(N).fill(initialAmp);
  }

  public stepIteration(): GroverState {
    const N = 1 << this.qubits;
    this.iteration++;

    // 1. Oracle: Phase inversion of target state
    this.amplitudes[this.targetState] *= -1;

    // 2. Diffusion operator: Inversion about the mean
    const mean = this.amplitudes.reduce((acc, val) => acc + val, 0) / N;
    for (let i = 0; i < N; i++) {
      this.amplitudes[i] = 2 * mean - this.amplitudes[i];
    }

    return this.getState();
  }

  public getState(): GroverState {
    const N = 1 << this.qubits;
    const optimalIterations = Math.round((Math.PI / 4) * Math.sqrt(N));
    
    const formattedAmps = this.amplitudes.map((amp, idx) => {
      const stateStr = idx.toString(2).padStart(this.qubits, '0');
      const prob = amp * amp;
      return {
        stateStr: `|${stateStr}⟩`,
        probability: Math.round(prob * 1000) / 10, // percentage
        amplitude: Math.round(amp * 1000) / 1000,
      };
    });

    const targetProb = formattedAmps[this.targetState].probability;

    return {
      qubits: this.qubits,
      searchSpaceSize: N,
      targetState: this.targetState,
      iteration: this.iteration,
      optimalIterations,
      amplitudes: formattedAmps,
      successProbability: targetProb,
    };
  }
}

export const groverSimulator = new GroverQuantumSimulator();
