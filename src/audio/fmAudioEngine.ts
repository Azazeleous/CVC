// Real-time Web Audio FM Transmitter, Quadrature Demodulator & Sink Router

export type TxSourceType = 'synth' | 'mic';

export interface AudioSinkDevice {
  deviceId: string;
  label: string;
}

export interface FmRealtimeMetrics {
  active: boolean;
  transmitting: boolean;
  frequencyMHz: number;
  rms: number;
  bass: number;
  mid: number;
  high: number;
  carrierDeviation: number;
  spectrum: Uint8Array;
  waveform: Float32Array;
}

export interface OtaecoSonarSnapshot {
  enabled: boolean;
  mappedCarrierMHz: number;
  baseFrequencyMHz: number;
  oscillationDeviationMHz: number;
  busModHz: number;
  meanVelocity: number;
  meshCollisionEnergy: number;
  wedgeResonance: number;
}

const FM_WORKLET_CODE = `
class FmDiscrimProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'deviationHz', defaultValue: 3200, minValue: 100, maxValue: 8000 },
      { name: 'carrierHz', defaultValue: 10500, minValue: 2000, maxValue: 18000 },
      { name: 'detuneRatio', defaultValue: 0, minValue: 0, maxValue: 1 }
    ];
  }

  constructor() {
    super();
    this.modPhase = 0;
    this.demodPrevI = 1;
    this.demodPrevQ = 0;
    this.loPhase = 0;
    this.lpI = 0;
    this.lpQ = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outCh = output[0];
    const inCh = input && input.length > 0 ? input[0] : null;
    const devArr = parameters.deviationHz;
    const fcArr = parameters.carrierHz;
    const detuneArr = parameters.detuneRatio;

    const twoPi = Math.PI * 2;

    for (let i = 0; i < outCh.length; i++) {
      const m = inCh ? inCh[i] : 0;
      const dev = devArr.length > 1 ? devArr[i] : devArr[0];
      const fc = fcArr.length > 1 ? fcArr[i] : fcArr[0];
      const detune = detuneArr.length > 1 ? detuneArr[i] : detuneArr[0];

      // FM Modulate onto IF carrier
      const instFreq = fc + dev * Math.max(-1, Math.min(1, m));
      this.modPhase += (twoPi * instFreq) / sampleRate;
      if (this.modPhase > twoPi) this.modPhase -= twoPi;

      const rf = Math.cos(this.modPhase);

      // Quadrature FM Demodulation with detuned local oscillator
      const loFreq = fc + detune * 1800;
      this.loPhase += (twoPi * loFreq) / sampleRate;
      if (this.loPhase > twoPi) this.loPhase -= twoPi;

      const mixI = rf * Math.cos(this.loPhase);
      const mixQ = -rf * Math.sin(this.loPhase);

      // Single-pole baseband I/Q lowpass
      const alpha = 0.35;
      this.lpI += alpha * (mixI - this.lpI);
      this.lpQ += alpha * (mixQ - this.lpQ);

      // Phase-difference FM discriminator: arg(z[n] * conj(z[n-1]))
      const cross = this.lpQ * this.demodPrevI - this.lpI * this.demodPrevQ;
      const dot = this.lpI * this.demodPrevI + this.lpQ * this.demodPrevQ;
      const dPhi = Math.atan2(cross, dot + 1e-9);

      this.demodPrevI = this.lpI;
      this.demodPrevQ = this.lpQ;

      const normScale = sampleRate / (twoPi * Math.max(200, dev));
      const demod = Math.max(-1, Math.min(1, dPhi * normScale));

      // Blend clean baseband + discriminated FM texture proportional to signal lock
      outCh[i] = demod * 0.45 + m * 0.55;
    }

    return true;
  }
}
registerProcessor('fm-discrim-processor', FmDiscrimProcessor);
`;

export const SOUND_BANK_963HZ: readonly number[] = [
  174, 210.42, 285, 396, 417, 432, 528, 594, 639, 741, 812.5, 852, 918, 963,
];

export class FmAudioEngine {
  private ctx: AudioContext | null = null;
  private workletLoaded = false;

  // TX Nodes
  private txPreEmphasis: BiquadFilterNode | null = null;
  private txCompressor: DynamicsCompressorNode | null = null;
  private txGain: GainNode | null = null;
  private txWorklet: AudioWorkletNode | null = null;
  private txStreamDest: MediaStreamAudioDestinationNode | null = null;
  private txLoopbackGain: GainNode | null = null;

  // Synth TX Bank (Nexus mining-driven harmonic oscillator + 963 Hz Solfeggio Bus)
  private synthOscA: OscillatorNode | null = null;
  private synthOscB: OscillatorNode | null = null;
  private synthOsc963: OscillatorNode | null = null;
  private synthModOsc: OscillatorNode | null = null;
  private synthModGain: GainNode | null = null;
  private synthFilter: BiquadFilterNode | null = null;
  private synthOutGain: GainNode | null = null;

  // Mic TX Source
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;

  // RX Sink & RF Noise Floor
  private rxMixBus: GainNode | null = null;
  private rxDeEmphasis: BiquadFilterNode | null = null;
  private masterSinkGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;

  // Sink routing for browsers without AudioContext.setSinkId
  private sinkAudioEl: HTMLAudioElement | null = null;
  private sinkMediaDest: MediaStreamAudioDestinationNode | null = null;
  private usingElementSink = false;

  // Remote peer audio buses
  private remotePeers = new Map<
    string,
    {
      stream: MediaStream;
      audioEl: HTMLAudioElement;
      source: MediaStreamAudioSourceNode;
      bandpass: BiquadFilterNode;
      gain: GainNode;
      txFreqMHz: number;
      isTx: boolean;
    }
  >();

  // Otaecosonar 963 Hz Bead-Mesh Acoustic Render Bus
  private sonarOsc963: OscillatorNode | null = null;
  private sonarHarmonicOsc: OscillatorNode | null = null;
  private sonarSubModOsc: OscillatorNode | null = null;
  private sonarSubModGain: GainNode | null = null;
  private sonarBandpass: BiquadFilterNode | null = null;
  private sonarBusGain: GainNode | null = null;
  private sonarPanner: StereoPannerNode | null = null;
  private otaecoSonarEnabled = true;

  // State & buffers
  private baseFrequencyMHz = 97.1;
  private frequencyMHz = 97.1;
  private fineTuneKhz = 0;
  private activeBusHz = 963;
  private transmitting = false;
  private txSource: TxSourceType = 'synth';
  private loopback = false;
  private sinkVolume = 0.85;
  private selectedSinkId = 'default';

  private spectrumBuf = new Uint8Array(256);
  private waveformBuf = new Float32Array(512);
  private lastCarrierDeviation = 0;
  private lastSonarSnapshot: OtaecoSonarSnapshot = {
    enabled: true,
    mappedCarrierMHz: 97.1,
    baseFrequencyMHz: 97.1,
    oscillationDeviationMHz: 0,
    busModHz: 963,
    meanVelocity: 0,
    meshCollisionEnergy: 0,
    wedgeResonance: 0,
  };

  public async initialize(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      // Load FM AudioWorklet if supported
      if (this.ctx.audioWorklet && !this.workletLoaded) {
        try {
          const blob = new Blob([FM_WORKLET_CODE], { type: 'application/javascript' });
          const url = URL.createObjectURL(blob);
          await this.ctx.audioWorklet.addModule(url);
          URL.revokeObjectURL(url);
          this.workletLoaded = true;
        } catch {
          this.workletLoaded = false;
        }
      }

      this.buildGraph();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  private buildGraph() {
    if (!this.ctx) return;
    const ctx = this.ctx;

    // Master RX / Sink Chain
    this.rxMixBus = ctx.createGain();
    this.rxMixBus.gain.value = 1.0;

    this.rxDeEmphasis = ctx.createBiquadFilter();
    this.rxDeEmphasis.type = 'lowpass';
    this.rxDeEmphasis.frequency.value = 4800;
    this.rxDeEmphasis.Q.value = 0.707;

    this.masterSinkGain = ctx.createGain();
    this.masterSinkGain.gain.value = this.sinkVolume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.72;
    this.spectrumBuf = new Uint8Array(this.analyser.frequencyBinCount);
    this.waveformBuf = new Float32Array(this.analyser.fftSize);

    this.rxMixBus.connect(this.rxDeEmphasis);
    this.rxDeEmphasis.connect(this.masterSinkGain);
    this.masterSinkGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // RF Static / Inter-station Noise Floor
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }
    this.noiseSource = ctx.createBufferSource();
    this.noiseSource.buffer = noiseBuffer;
    this.noiseSource.loop = true;

    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 1850;
    this.noiseFilter.Q.value = 0.65;

    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;

    this.noiseSource.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.rxMixBus);
    this.noiseSource.start();

    // TX Modulation Chain
    this.txPreEmphasis = ctx.createBiquadFilter();
    this.txPreEmphasis.type = 'highshelf';
    this.txPreEmphasis.frequency.value = 2122;
    this.txPreEmphasis.gain.value = 5.0;

    this.txCompressor = ctx.createDynamicsCompressor();
    this.txCompressor.threshold.value = -14;
    this.txCompressor.knee.value = 12;
    this.txCompressor.ratio.value = 8;
    this.txCompressor.attack.value = 0.003;
    this.txCompressor.release.value = 0.12;

    this.txGain = ctx.createGain();
    this.txGain.gain.value = this.transmitting ? 0.9 : 0.0;

    this.txStreamDest = ctx.createMediaStreamDestination();

    this.txLoopbackGain = ctx.createGain();
    this.txLoopbackGain.gain.value = this.loopback && this.transmitting ? 0.65 : 0.0;

    this.txPreEmphasis.connect(this.txCompressor);
    this.txCompressor.connect(this.txGain);

    if (this.workletLoaded) {
      try {
        this.txWorklet = new AudioWorkletNode(ctx, 'fm-discrim-processor');
        this.txGain.connect(this.txWorklet);
        this.txWorklet.connect(this.txStreamDest);
        this.txWorklet.connect(this.txLoopbackGain);
      } catch {
        this.txGain.connect(this.txStreamDest);
        this.txGain.connect(this.txLoopbackGain);
      }
    } else {
      this.txGain.connect(this.txStreamDest);
      this.txGain.connect(this.txLoopbackGain);
    }

    this.txLoopbackGain.connect(this.rxMixBus);

    // Nexus Quantum / Hash Synth Bank (TX Source A)
    this.synthOscA = ctx.createOscillator();
    this.synthOscA.type = 'sine';
    this.synthOscA.frequency.value = 220;

    this.synthOscB = ctx.createOscillator();
    this.synthOscB.type = 'triangle';
    this.synthOscB.frequency.value = 330;

    this.synthModOsc = ctx.createOscillator();
    this.synthModOsc.type = 'sine';
    this.synthModOsc.frequency.value = 55;

    this.synthModGain = ctx.createGain();
    this.synthModGain.gain.value = 85;

    this.synthFilter = ctx.createBiquadFilter();
    this.synthFilter.type = 'lowpass';
    this.synthFilter.frequency.value = 1800;
    this.synthFilter.Q.value = 3.2;

    this.synthOutGain = ctx.createGain();
    this.synthOutGain.gain.value = this.txSource === 'synth' ? 0.38 : 0.0;

    this.synthModOsc.connect(this.synthModGain);
    this.synthModGain.connect(this.synthOscA.frequency);
    this.synthModGain.connect(this.synthOscB.frequency);

    this.synthOscA.connect(this.synthFilter);
    this.synthOscB.connect(this.synthFilter);

    this.synthOsc963 = ctx.createOscillator();
    this.synthOsc963.type = 'sine';
    this.synthOsc963.frequency.value = this.activeBusHz;
    const bus963Gain = ctx.createGain();
    bus963Gain.gain.value = 0.16;
    this.synthOsc963.connect(bus963Gain);
    bus963Gain.connect(this.synthFilter);

    this.synthFilter.connect(this.synthOutGain);
    this.synthOutGain.connect(this.txPreEmphasis);

    this.synthOscA.start();
    this.synthOscB.start();
    this.synthOsc963.start();
    this.synthModOsc.start();

    // Otaecosonar 963 Hz Bead-Mesh Resonance Bus -> rxMixBus (audible + analyser visibility)
    this.sonarOsc963 = ctx.createOscillator();
    this.sonarOsc963.type = 'sine';
    this.sonarOsc963.frequency.value = this.activeBusHz;

    this.sonarHarmonicOsc = ctx.createOscillator();
    this.sonarHarmonicOsc.type = 'triangle';
    this.sonarHarmonicOsc.frequency.value = this.activeBusHz * 0.5;

    this.sonarSubModOsc = ctx.createOscillator();
    this.sonarSubModOsc.type = 'sine';
    this.sonarSubModOsc.frequency.value = 14;

    this.sonarSubModGain = ctx.createGain();
    this.sonarSubModGain.gain.value = 42;

    this.sonarBandpass = ctx.createBiquadFilter();
    this.sonarBandpass.type = 'bandpass';
    this.sonarBandpass.frequency.value = 963;
    this.sonarBandpass.Q.value = 2.4;

    this.sonarBusGain = ctx.createGain();
    this.sonarBusGain.gain.value = this.otaecoSonarEnabled ? 0.14 : 0.0;

    this.sonarPanner = ctx.createStereoPanner();
    this.sonarPanner.pan.value = 0;

    this.sonarSubModOsc.connect(this.sonarSubModGain);
    this.sonarSubModGain.connect(this.sonarOsc963.frequency);
    this.sonarSubModGain.connect(this.sonarHarmonicOsc.frequency);

    this.sonarOsc963.connect(this.sonarBandpass);
    this.sonarHarmonicOsc.connect(this.sonarBandpass);
    this.sonarBandpass.connect(this.sonarBusGain);
    this.sonarBusGain.connect(this.sonarPanner);
    this.sonarPanner.connect(this.rxMixBus);

    this.sonarOsc963.start();
    this.sonarHarmonicOsc.start();
    this.sonarSubModOsc.start();
  }

  public getTxMediaStream(): MediaStream | null {
    return this.txStreamDest?.stream ?? null;
  }

  public getTxAudioTrack(): MediaStreamTrack | null {
    const tracks = this.txStreamDest?.stream.getAudioTracks();
    return tracks && tracks.length > 0 ? tracks[0] : null;
  }

  public isInitialized(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public async setTransmitting(enabled: boolean): Promise<void> {
    this.transmitting = enabled;
    await this.initialize();
    if (!this.ctx || !this.txGain || !this.txLoopbackGain) return;

    if (enabled && this.txSource === 'mic') {
      await this.ensureMicConnected();
    }

    const now = this.ctx.currentTime;
    this.txGain.gain.setTargetAtTime(enabled ? 0.9 : 0.0, now, 0.03);
    this.txLoopbackGain.gain.setTargetAtTime(enabled && this.loopback ? 0.65 : 0.0, now, 0.03);
    this.updateRfNoiseFloor();
  }

  public async setTxSource(source: TxSourceType): Promise<void> {
    this.txSource = source;
    if (!this.ctx) return;

    if (source === 'mic') {
      await this.ensureMicConnected();
    }

    const now = this.ctx.currentTime;
    if (this.synthOutGain) {
      this.synthOutGain.gain.setTargetAtTime(source === 'synth' ? 0.38 : 0.0, now, 0.03);
    }
    if (this.micGain) {
      this.micGain.gain.setTargetAtTime(source === 'mic' ? 1.0 : 0.0, now, 0.03);
    }
  }

  private async ensureMicConnected(): Promise<void> {
    if (!this.ctx || !this.txPreEmphasis) return;
    if (this.micSource) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    this.micSource = this.ctx.createMediaStreamSource(stream);
    this.micGain = this.ctx.createGain();
    this.micGain.gain.value = this.txSource === 'mic' ? 1.0 : 0.0;
    this.micSource.connect(this.micGain);
    this.micGain.connect(this.txPreEmphasis);
  }

  public setLoopback(enabled: boolean): void {
    this.loopback = enabled;
    if (!this.ctx || !this.txLoopbackGain) return;
    this.txLoopbackGain.gain.setTargetAtTime(
      enabled && this.transmitting ? 0.65 : 0.0,
      this.ctx.currentTime,
      0.03
    );
  }

  public setFrequencyMHz(freq: number): void {
    const clamped = Math.round(Math.min(108.0, Math.max(87.5, freq)) * 10) / 10;
    this.baseFrequencyMHz = clamped;
    this.frequencyMHz = clamped;
    this.updateAllPeerChannelAttenuation();
    this.updateRfNoiseFloor();
  }

  public setOtaecoSonarEnabled(enabled: boolean): void {
    this.otaecoSonarEnabled = enabled;
    if (!enabled) {
      this.frequencyMHz = this.baseFrequencyMHz;
    }
    this.lastSonarSnapshot.enabled = enabled;
    if (this.ctx && this.sonarBusGain) {
      this.sonarBusGain.gain.setTargetAtTime(
        enabled ? 0.14 : 0.0,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public isOtaecoSonarEnabled(): boolean {
    return this.otaecoSonarEnabled;
  }

  public getOtaecoSonarSnapshot(): OtaecoSonarSnapshot {
    return this.lastSonarSnapshot;
  }

  public updateOtaecoSonarInteraction(params: {
    meanVelocity: number;
    peakDisplace: number;
    meshCollisionEnergy: number;
    wedgeResonance: number;
    azimuthPan: number;
  }): OtaecoSonarSnapshot {
    const vNorm = Math.max(0, Math.min(1.5, params.meanVelocity));
    const colEnergy = Math.max(0, Math.min(1, params.meshCollisionEnergy));
    const wedge = Math.max(0, Math.min(1, params.wedgeResonance));
    const pan = Math.max(-0.9, Math.min(0.9, params.azimuthPan));

    // Map 280-bead physical oscillations onto FM carrier deviation around tuned baseFrequencyMHz
    const rawDev = (vNorm * 1.45 - 0.55 + (wedge - 0.5) * 0.9) * (this.otaecoSonarEnabled ? 1 : 0);
    const clampedCarrier = Math.min(108.0, Math.max(87.5, this.baseFrequencyMHz + rawDev));
    const mappedCarrierMHz = Math.round(clampedCarrier * 1000) / 1000;

    if (this.otaecoSonarEnabled) {
      this.frequencyMHz = mappedCarrierMHz;
      this.updateAllPeerChannelAttenuation();
    }

    // 963 Hz bus carrier & harmonic modulation driven by bead-mesh collision interaction
    const busBaseHz = this.activeBusHz || 963;
    const busModHz = busBaseHz * (0.94 + colEnergy * 0.12 + wedge * 0.06);

    if (this.ctx && this.ctx.state === 'running' && this.sonarBusGain && this.sonarOsc963 && this.sonarHarmonicOsc && this.sonarSubModOsc && this.sonarSubModGain && this.sonarBandpass && this.sonarPanner) {
      const now = this.ctx.currentTime;
      const activeGain = this.otaecoSonarEnabled
        ? Math.min(0.28, 0.04 + colEnergy * 0.18 + vNorm * 0.06)
        : 0.0;
      this.sonarBusGain.gain.setTargetAtTime(activeGain, now, 0.045);
      this.sonarOsc963.frequency.setTargetAtTime(busModHz, now, 0.04);
      this.sonarHarmonicOsc.frequency.setTargetAtTime(
        Math.min(1926, busBaseHz * (0.5 + wedge * 0.5)),
        now,
        0.05
      );
      this.sonarSubModOsc.frequency.setTargetAtTime(6 + vNorm * 38, now, 0.05);
      this.sonarSubModGain.gain.setTargetAtTime(18 + colEnergy * 110, now, 0.05);
      this.sonarBandpass.frequency.setTargetAtTime(
        Math.max(320, Math.min(3400, busBaseHz * (0.65 + colEnergy * 0.85))),
        now,
        0.045
      );
      this.sonarBandpass.Q.setTargetAtTime(1.4 + wedge * 4.5, now, 0.05);
      this.sonarPanner.pan.setTargetAtTime(pan, now, 0.05);

      if (this.txWorklet) {
        const fcParam = this.txWorklet.parameters.get('carrierHz');
        const devParam = this.txWorklet.parameters.get('deviationHz');
        if (fcParam) {
          fcParam.setTargetAtTime(7500 + (mappedCarrierMHz - 87.5) * 380, now, 0.05);
        }
        if (devParam) {
          devParam.setTargetAtTime(1600 + colEnergy * 4200, now, 0.05);
        }
      }
    }

    this.lastSonarSnapshot = {
      enabled: this.otaecoSonarEnabled,
      mappedCarrierMHz: this.otaecoSonarEnabled ? mappedCarrierMHz : this.baseFrequencyMHz,
      baseFrequencyMHz: this.baseFrequencyMHz,
      oscillationDeviationMHz: Number((mappedCarrierMHz - this.baseFrequencyMHz).toFixed(3)),
      busModHz: Number(busModHz.toFixed(2)),
      meanVelocity: Number(vNorm.toFixed(4)),
      meshCollisionEnergy: Number(colEnergy.toFixed(4)),
      wedgeResonance: Number(wedge.toFixed(4)),
    };
    return this.lastSonarSnapshot;
  }

  public setFineTuneKhz(khz: number): void {
    this.fineTuneKhz = Math.max(-50, Math.min(50, khz));
    const busIdx = Math.min(
      SOUND_BANK_963HZ.length - 1,
      Math.max(0, Math.floor(((this.fineTuneKhz + 50) / 100) * SOUND_BANK_963HZ.length))
    );
    this.setSoundBankBusHz(SOUND_BANK_963HZ[busIdx]);
    this.updateAllPeerChannelAttenuation();
  }

  public setSoundBankBusHz(hz: number): void {
    this.activeBusHz = Math.max(174, Math.min(963, hz));
    if (this.ctx && this.synthOsc963) {
      this.synthOsc963.frequency.setTargetAtTime(this.activeBusHz, this.ctx.currentTime, 0.04);
    }
    if (this.ctx && this.sonarOsc963) {
      this.sonarOsc963.frequency.setTargetAtTime(this.activeBusHz, this.ctx.currentTime, 0.04);
    }
  }

  public getSoundBankBusHz(): number {
    return this.activeBusHz;
  }

  public getFineTuneKhz(): number {
    return this.fineTuneKhz;
  }

  public setSinkVolume(volume: number): void {
    this.sinkVolume = Math.max(0, Math.min(1.5, volume));
    if (this.ctx && this.masterSinkGain) {
      this.masterSinkGain.gain.setTargetAtTime(this.sinkVolume, this.ctx.currentTime, 0.02);
    }
  }

  // Sonify live mining hashes into the FM Synth carrier + 963 Hz sound bank bus
  public updateMiningModulation(hashHex: string, iteration: number): void {
    if (!this.ctx || !this.synthOscA || !this.synthOscB || !this.synthModOsc || !this.synthFilter) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const h0 = parseInt(hashHex.slice(0, 4) || '7f', 16);
    const h1 = parseInt(hashHex.slice(4, 8) || '3a', 16);
    const h2 = parseInt(hashHex.slice(8, 12) || '9c', 16);

    // Map through sound_bank.txt harmonic range up to 963 Hz
    const baseFreq = SOUND_BANK_963HZ[(h0 + iteration) % SOUND_BANK_963HZ.length];
    const ratio = ((h1 % 7) + 2) / 3;
    const modFreq = 24 + (h2 % 180) + this.fineTuneKhz * 0.5;

    this.synthOscA.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.synthOscB.frequency.setTargetAtTime(Math.min(963, baseFreq * ratio), now, 0.06);
    this.synthModOsc.frequency.setTargetAtTime(Math.max(12, modFreq), now, 0.08);
    this.synthFilter.frequency.setTargetAtTime(650 + (h0 % 2200), now, 0.08);
  }

  public attachRemotePeerStream(
    peerId: string,
    stream: MediaStream,
    txFreqMHz: number,
    isTx: boolean
  ): void {
    if (!this.ctx || !this.rxMixBus) return;

    this.detachRemotePeerStream(peerId);

    // Hidden muted <audio> keeps Chromium's WebRTC jitter buffer pumping into Web Audio
    const audioEl = document.createElement('audio');
    audioEl.srcObject = stream;
    audioEl.muted = true;
    audioEl.setAttribute('playsinline', '');
    audioEl.play().catch(() => {});

    const source = this.ctx.createMediaStreamSource(stream);
    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1800;
    bandpass.Q.value = 0.45;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    source.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.rxMixBus);

    this.remotePeers.set(peerId, {
      stream,
      audioEl,
      source,
      bandpass,
      gain,
      txFreqMHz,
      isTx,
    });

    this.updatePeerChannelAttenuation(peerId);
    this.updateRfNoiseFloor();
  }

  public updateRemotePeerState(peerId: string, txFreqMHz: number, isTx: boolean): void {
    const rec = this.remotePeers.get(peerId);
    if (!rec) return;
    rec.txFreqMHz = txFreqMHz;
    rec.isTx = isTx;
    this.updatePeerChannelAttenuation(peerId);
    this.updateRfNoiseFloor();
  }

  public detachRemotePeerStream(peerId: string): void {
    const rec = this.remotePeers.get(peerId);
    if (!rec) return;
    try {
      rec.source.disconnect();
      rec.bandpass.disconnect();
      rec.gain.disconnect();
      rec.audioEl.pause();
      rec.audioEl.srcObject = null;
    } catch {
      // ignore teardown errors
    }
    this.remotePeers.delete(peerId);
    this.updateRfNoiseFloor();
  }

  private updateAllPeerChannelAttenuation() {
    for (const peerId of this.remotePeers.keys()) {
      this.updatePeerChannelAttenuation(peerId);
    }
  }

  private updatePeerChannelAttenuation(peerId: string) {
    if (!this.ctx) return;
    const rec = this.remotePeers.get(peerId);
    if (!rec) return;

    const deltaMHz = Math.abs(rec.txFreqMHz - this.frequencyMHz);
    // FM capture curve: full signal within +/- 0.1 MHz, rolling off to squelch at 0.4 MHz
    let level = 0;
    if (rec.isTx && deltaMHz <= 0.35) {
      level = Math.max(0, 1 - Math.pow(deltaMHz / 0.35, 1.6));
    }

    const now = this.ctx.currentTime;
    rec.gain.gain.setTargetAtTime(level, now, 0.04);
    // Narrow bandpass slightly when off-center to simulate adjacent-channel selectivity
    const centerHz = 1800 + (rec.txFreqMHz - this.frequencyMHz) * 1400;
    rec.bandpass.frequency.setTargetAtTime(Math.max(400, Math.min(6000, centerHz)), now, 0.05);
    rec.bandpass.Q.setTargetAtTime(0.4 + deltaMHz * 5.0, now, 0.05);
  }

  private updateRfNoiseFloor() {
    if (!this.ctx || !this.noiseGain) return;
    // Generate realistic off-channel FM hiss if an active transmitter is within 0.1 - 0.5 MHz detune
    let noiseLevel = 0;
    for (const rec of this.remotePeers.values()) {
      if (!rec.isTx) continue;
      const d = Math.abs(rec.txFreqMHz - this.frequencyMHz);
      if (d > 0.05 && d <= 0.5) {
        const hiss = Math.sin((d / 0.5) * Math.PI) * 0.18;
        noiseLevel = Math.max(noiseLevel, hiss);
      }
    }

    // Subtle worklet detune parameter update
    if (this.txWorklet) {
      const param = this.txWorklet.parameters.get('detuneRatio');
      if (param) {
        param.setTargetAtTime(noiseLevel * 3, this.ctx.currentTime, 0.05);
      }
    }

    this.noiseGain.gain.setTargetAtTime(noiseLevel, this.ctx.currentTime, 0.05);
  }

  public async enumerateAudioSinks(): Promise<AudioSinkDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Audio Sink ${idx + 1}`,
      }));
  }

  public async setAudioSinkDevice(deviceId: string): Promise<void> {
    this.selectedSinkId = deviceId;
    await this.initialize();
    if (!this.ctx || !this.analyser) return;

    const ctxWithSink = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(deviceId === 'default' ? '' : deviceId);
        return;
      } catch {
        // Fall through to HTMLAudioElement sink routing
      }
    }

    // Fallback: route analyser -> MediaStreamAudioDestination -> <audio>.setSinkId
    if (!this.usingElementSink) {
      this.sinkMediaDest = this.ctx.createMediaStreamDestination();
      this.analyser.disconnect(this.ctx.destination);
      this.analyser.connect(this.sinkMediaDest);
      this.sinkAudioEl = document.createElement('audio');
      this.sinkAudioEl.srcObject = this.sinkMediaDest.stream;
      this.sinkAudioEl.autoplay = true;
      this.usingElementSink = true;
    }

    if (this.sinkAudioEl) {
      const elWithSink = this.sinkAudioEl as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      if (typeof elWithSink.setSinkId === 'function') {
        await elWithSink.setSinkId(deviceId);
      }
      await this.sinkAudioEl.play().catch(() => {});
    }
  }

  public getSelectedSinkId(): string {
    return this.selectedSinkId;
  }

  public sampleRealtimeMetrics(): FmRealtimeMetrics {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') {
      return {
        active: false,
        transmitting: this.transmitting,
        frequencyMHz: this.frequencyMHz,
        rms: 0,
        bass: 0,
        mid: 0,
        high: 0,
        carrierDeviation: 0,
        spectrum: this.spectrumBuf,
        waveform: this.waveformBuf,
      };
    }

    this.analyser.getByteFrequencyData(this.spectrumBuf);
    this.analyser.getFloatTimeDomainData(this.waveformBuf);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < this.waveformBuf.length; i++) {
      const s = this.waveformBuf[i];
      sumSq += s * s;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / this.waveformBuf.length);

    const len = this.spectrumBuf.length;
    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;
    const bassEnd = Math.max(1, Math.floor(len * 0.14));
    const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.5));

    for (let i = 0; i < len; i++) {
      const val = this.spectrumBuf[i] / 255;
      if (i < bassEnd) bassSum += val;
      else if (i < midEnd) midSum += val;
      else highSum += val;
    }

    const bass = bassSum / bassEnd;
    const mid = midSum / (midEnd - bassEnd);
    const high = highSum / Math.max(1, len - midEnd);
    this.lastCarrierDeviation = this.lastCarrierDeviation * 0.75 + peak * 0.25;

    return {
      active: true,
      transmitting: this.transmitting,
      frequencyMHz: this.frequencyMHz,
      rms,
      bass,
      mid,
      high,
      carrierDeviation: this.lastCarrierDeviation,
      spectrum: this.spectrumBuf,
      waveform: this.waveformBuf,
    };
  }

  public dispose(): void {
    for (const peerId of Array.from(this.remotePeers.keys())) {
      this.detachRemotePeerStream(peerId);
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.sinkAudioEl) {
      this.sinkAudioEl.pause();
      this.sinkAudioEl.srcObject = null;
      this.sinkAudioEl = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
