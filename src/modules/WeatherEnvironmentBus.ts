export type WeatherPresetId =
  | 'night_ocean_storms'
  | 'oceans_bright_rain'
  | 'solar_eclipse_at_sea';

export interface WeatherPresetDescriptor {
  id: WeatherPresetId;
  label: string;
  subtitle: string;
  fogHex: string;
  fogDensity: number;
  skyTintHex: string;
  oceanDeepHex: string;
  oceanCrestHex: string;
  ambientLightHex: string;
  ambientIntensity: number;
  keyLightHex: string;
  keyLightIntensity: number;
  waveHeight: number;
  iceFreezeFactor: number; // 0 = liquid ocean waves, 1 = frozen crystalline ice lakes
  precipitationMode: 'storm_spray' | 'tracing_rain' | 'eclipse_snow';
  defaultClockHour: number;
}

export const WEATHER_PRESETS: Record<WeatherPresetId, WeatherPresetDescriptor> = {
  night_ocean_storms: {
    id: 'night_ocean_storms',
    label: 'Night Ocean Storms',
    subtitle: 'Abyssal swells, lunar phase orbital & nocturnal squall lightning',
    fogHex: '#030916',
    fogDensity: 0.017,
    skyTintHex: '#041226',
    oceanDeepHex: '#020b18',
    oceanCrestHex: '#0ea5e9',
    ambientLightHex: '#1e3a5f',
    ambientIntensity: 0.42,
    keyLightHex: '#38bdf8',
    keyLightIntensity: 2.0,
    waveHeight: 0.78,
    iceFreezeFactor: 0.0,
    precipitationMode: 'storm_spray',
    defaultClockHour: 23.25, // 23:15 Nighttime
  },
  oceans_bright_rain: {
    id: 'oceans_bright_rain',
    label: 'Oceans Bright Rain',
    subtitle: 'Daylight turquoise sea with rain vectors dynamically tracing moving items',
    fogHex: '#0a2b3f',
    fogDensity: 0.012,
    skyTintHex: '#0b3c58',
    oceanDeepHex: '#063449',
    oceanCrestHex: '#38bdf8',
    ambientLightHex: '#7dd3fc',
    ambientIntensity: 0.72,
    keyLightHex: '#bae6fd',
    keyLightIntensity: 2.65,
    waveHeight: 0.42,
    iceFreezeFactor: 0.0,
    precipitationMode: 'tracing_rain',
    defaultClockHour: 14.5, // 14:30 Bright Daytime
  },
  solar_eclipse_at_sea: {
    id: 'solar_eclipse_at_sea',
    label: 'Solar Eclipse at Sea',
    subtitle: 'Daytime corona eclipse, arctic fog & snow falling on frozen ice lakes',
    fogHex: '#15253b',
    fogDensity: 0.023,
    skyTintHex: '#17233a',
    oceanDeepHex: '#1b3a54',
    oceanCrestHex: '#bae6fd',
    ambientLightHex: '#93c5fd',
    ambientIntensity: 0.52,
    keyLightHex: '#f59e0b',
    keyLightIntensity: 2.35,
    waveHeight: 0.08,
    iceFreezeFactor: 1.0,
    precipitationMode: 'eclipse_snow',
    defaultClockHour: 12.0, // 12:00 High-Noon Solar Eclipse Totality
  },
};

const PRESET_ORDER: WeatherPresetId[] = [
  'night_ocean_storms',
  'oceans_bright_rain',
  'solar_eclipse_at_sea',
];

const MOON_PHASE_NAMES = [
  'New Moon',
  'Waxing Crescent',
  'First Quarter',
  'Waxing Gibbous',
  'Full Moon',
  'Waning Gibbous',
  'Third Quarter',
  'Waning Crescent',
] as const;

export interface WeatherEnvironmentState {
  presetId: WeatherPresetId;
  previousPresetId: WeatherPresetId;
  preset: WeatherPresetDescriptor;
  statusLocked: boolean;
  /** Smoothly cross-faded normalized weights (each 0..1, sum = 1) */
  stormWeight: number;
  rainWeight: number;
  eclipseWeight: number;
  /** 0..1 progress of active cross-fade transition toward presetId */
  transitionProgress: number;
  isTransitioning: boolean;
  clockHours: number; // 0..24 smoothly interpolated
  formattedClock: string;
  isDaytime: boolean;
  sunOrbitAngle: number;
  moonOrbitAngle: number;
  moonPhaseAngle: number; // 0..2PI (0 = New, PI = Full)
  moonPhaseName: string;
  moonIlluminationPct: number;
  lightningFlash: number; // 0..1 transient flash scaled by stormWeight
  fmSignalHealthPct: number; // 0..100 live 280-bead FM signal health
}

function formatHourClock(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function dampAngleShortest(current: number, target: number, lambda: number, dt: number): number {
  const twoPi = Math.PI * 2;
  let diff = ((target - current + Math.PI) % twoPi) - Math.PI;
  if (diff < -Math.PI) diff += twoPi;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function dampClockHours(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + 12) % 24) - 12;
  if (diff < -12) diff += 24;
  return ((current + diff * (1 - Math.exp(-lambda * dt))) % 24 + 24) % 24;
}

class WeatherEnvironmentBus {
  private listeners = new Set<() => void>();
  private lastEmitMs = 0;
  private lastUiKey = '';
  private emitQueued = false;

  // Locked in by default to Night Ocean Storms
  private state: WeatherEnvironmentState = {
    presetId: 'night_ocean_storms',
    previousPresetId: 'night_ocean_storms',
    preset: WEATHER_PRESETS.night_ocean_storms,
    statusLocked: true,
    stormWeight: 1,
    rainWeight: 0,
    eclipseWeight: 0,
    transitionProgress: 1,
    isTransitioning: false,
    clockHours: WEATHER_PRESETS.night_ocean_storms.defaultClockHour,
    formattedClock: formatHourClock(WEATHER_PRESETS.night_ocean_storms.defaultClockHour),
    isDaytime: false,
    sunOrbitAngle: ((WEATHER_PRESETS.night_ocean_storms.defaultClockHour - 6.0) / 24.0) * Math.PI * 2,
    moonOrbitAngle:
      ((WEATHER_PRESETS.night_ocean_storms.defaultClockHour - 6.0) / 24.0) * Math.PI * 2 + Math.PI,
    moonPhaseAngle: Math.PI * 0.78,
    moonPhaseName: 'Waxing Gibbous',
    moonIlluminationPct: 88,
    lightningFlash: 0,
    fmSignalHealthPct: 84,
  };

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) {
      cb();
    }
  }

  private emit(force = false): void {
    const s = this.state;
    const uiKey = `${s.presetId}|${s.formattedClock}|${s.isDaytime}|${s.moonPhaseName}|${s.moonIlluminationPct}|${s.fmSignalHealthPct}|${s.isTransitioning}|${Math.round(s.transitionProgress * 100)}`;
    const now = performance.now();

    if (!force) {
      if (uiKey === this.lastUiKey || now - this.lastEmitMs < 140 || this.emitQueued) return;
      this.lastUiKey = uiKey;
      this.lastEmitMs = now;
      this.emitQueued = true;
      queueMicrotask(() => {
        this.emitQueued = false;
        this.notifyListeners();
      });
      return;
    }

    this.lastUiKey = uiKey;
    this.lastEmitMs = now;
    this.notifyListeners();
  }

  public getState(): WeatherEnvironmentState {
    return this.state;
  }

  public setPreset(presetId: WeatherPresetId, lockStatus = true): void {
    const preset = WEATHER_PRESETS[presetId] || WEATHER_PRESETS.night_ocean_storms;
    if (preset.id === this.state.presetId) {
      this.state = { ...this.state, statusLocked: lockStatus };
      this.emit(true);
      return;
    }

    // Preserve current continuous weights & orbital positions so stepEnvironment cross-fades smoothly
    this.state = {
      ...this.state,
      previousPresetId: this.state.presetId,
      presetId: preset.id,
      preset,
      statusLocked: lockStatus,
      isTransitioning: true,
    };
    this.emit(true);
  }

  public cyclePresetOnDoubleClick(): WeatherPresetId {
    const idx = PRESET_ORDER.indexOf(this.state.presetId);
    const nextId = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
    this.setPreset(nextId, true);
    return nextId;
  }

  public stepEnvironment(dtRaw: number, elapsed: number, fmAmplitude: number): WeatherEnvironmentState {
    const dt = Math.min(0.05, Math.max(0.002, dtRaw));
    const { presetId, preset } = this.state;

    // 1. Exponentially cross-fade preset blend weights (~2.2s smooth settle, zero pops)
    const crossFadeLambda = 1.85;
    const targetStorm = presetId === 'night_ocean_storms' ? 1 : 0;
    const targetRain = presetId === 'oceans_bright_rain' ? 1 : 0;
    const targetEclipse = presetId === 'solar_eclipse_at_sea' ? 1 : 0;

    let stormWeight = dampValue(this.state.stormWeight, targetStorm, crossFadeLambda, dt);
    let rainWeight = dampValue(this.state.rainWeight, targetRain, crossFadeLambda, dt);
    let eclipseWeight = dampValue(this.state.eclipseWeight, targetEclipse, crossFadeLambda, dt);

    // Snap tiny tail epsilons cleanly once < 0.002 so inactive systems can sleep cleanly
    if (Math.abs(stormWeight - targetStorm) < 0.002) stormWeight = targetStorm;
    if (Math.abs(rainWeight - targetRain) < 0.002) rainWeight = targetRain;
    if (Math.abs(eclipseWeight - targetEclipse) < 0.002) eclipseWeight = targetEclipse;

    const weightSum = Math.max(0.0001, stormWeight + rainWeight + eclipseWeight);
    stormWeight /= weightSum;
    rainWeight /= weightSum;
    eclipseWeight /= weightSum;

    const activeWeight =
      presetId === 'night_ocean_storms'
        ? stormWeight
        : presetId === 'oceans_bright_rain'
          ? rainWeight
          : eclipseWeight;
    const isTransitioning = activeWeight < 0.992;

    // 2. Compute smooth target clock hours for current preset regime & glide clock seamlessly
    let targetClock: number;
    if (presetId === 'solar_eclipse_at_sea') {
      targetClock = 12.0 + Math.sin(elapsed * 0.15) * 0.35;
    } else if (presetId === 'night_ocean_storms') {
      targetClock = (22.0 + ((elapsed * 0.08) % 5.5)) % 24;
    } else {
      targetClock = 9.5 + ((elapsed * 0.14) % 7.5);
    }

    const nextClock = dampClockHours(this.state.clockHours, targetClock, 2.2, dt);
    const isDaytime = nextClock >= 6.0 && nextClock <= 18.5;

    // 3. Smoothly glide Sun & Moon orbital positions & lunar phase angle (no jumping during eclipse transition)
    const targetSunAngle = ((nextClock - 6.0) / 24.0) * Math.PI * 2;
    const sunOrbitAngle = dampAngleShortest(this.state.sunOrbitAngle, targetSunAngle, 2.6, dt);

    const freeMoonAngle = sunOrbitAngle + Math.PI + Math.sin(elapsed * 0.22) * 0.45;
    const eclipseMoonAngle = sunOrbitAngle + Math.sin(elapsed * 0.4) * 0.03;
    const targetMoonAngle =
      presetId === 'solar_eclipse_at_sea' ? eclipseMoonAngle : freeMoonAngle;
    const moonOrbitAngle = dampAngleShortest(this.state.moonOrbitAngle, targetMoonAngle, 2.1, dt);

    const freePhaseAngle = (elapsed * 0.18) % (Math.PI * 2);
    const targetMoonPhase = presetId === 'solar_eclipse_at_sea' ? 0.08 : freePhaseAngle;
    const moonPhaseAngle =
      ((dampAngleShortest(this.state.moonPhaseAngle, targetMoonPhase, 2.1, dt) % (Math.PI * 2)) +
        Math.PI * 2) %
      (Math.PI * 2);

    const phaseIdx = Math.floor(((moonPhaseAngle / (Math.PI * 2)) * 8 + 0.5) % 8);
    const moonPhaseName = MOON_PHASE_NAMES[phaseIdx] || 'Waxing Gibbous';
    const moonIlluminationPct = Math.round((0.5 - 0.5 * Math.cos(moonPhaseAngle)) * 100);

    // 4. Storm lightning flashes weighted smoothly by stormWeight so flashes fade out gracefully
    let lightningFlash = Math.max(0, this.state.lightningFlash - dt * 3.4);
    if (
      stormWeight > 0.18 &&
      Math.sin(elapsed * 3.7) > 0.965 &&
      Math.cos(elapsed * 11.3) > 0.72
    ) {
      lightningFlash = Math.max(lightningFlash, 0.95 * stormWeight);
    }
    lightningFlash *= Math.min(1, stormWeight * 1.4);

    const fmSignalHealthPct = Math.round(Math.min(100, Math.max(18, fmAmplitude * 100)));

    this.state = {
      ...this.state,
      preset,
      stormWeight,
      rainWeight,
      eclipseWeight,
      transitionProgress: activeWeight,
      isTransitioning,
      clockHours: nextClock,
      formattedClock: formatHourClock(nextClock),
      isDaytime,
      sunOrbitAngle,
      moonOrbitAngle,
      moonPhaseAngle,
      moonPhaseName,
      moonIlluminationPct,
      lightningFlash,
      fmSignalHealthPct,
    };

    this.emit(false);
    return this.state;
  }
}

export const weatherEnvironmentBus = new WeatherEnvironmentBus();
