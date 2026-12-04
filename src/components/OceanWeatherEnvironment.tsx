import { Text } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import { WEATHER_PRESETS, weatherEnvironmentBus } from '../modules/WeatherEnvironmentBus';

function blendThreeColors(
  out: THREE.Color,
  cA: THREE.Color,
  wA: number,
  cB: THREE.Color,
  wB: number,
  cC: THREE.Color,
  wC: number
): void {
  out.setRGB(
    cA.r * wA + cB.r * wB + cC.r * wC,
    cA.g * wA + cB.g * wB + cC.g * wC,
    cA.b * wA + cB.b * wB + cC.b * wC
  );
}

const LUNAR_PHASE_VERT = `
  precision highp float;
  varying vec3 vNormalLocal;
  varying vec3 vPosLocal;
  void main() {
    vNormalLocal = normalize(normal);
    vPosLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LUNAR_PHASE_FRAG = `
  precision highp float;
  uniform float uPhaseAngle;
  uniform float uEclipseFactor;
  varying vec3 vNormalLocal;
  varying vec3 vPosLocal;

  float hash31(vec3 p) {
    p = fract(p * vec3(127.1, 311.7, 74.7));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 n = normalize(vNormalLocal);
    vec3 sunDir = normalize(vec3(sin(uPhaseAngle), 0.14, -cos(uPhaseAngle)));
    float lit = smoothstep(-0.08, 0.16, dot(n, sunDir));

    // Procedural lunar Maria crater albedo variation
    float crater = hash31(floor(vPosLocal * 14.0)) * 0.25 + 0.75;
    vec3 litCol = vec3(0.92, 0.95, 1.0) * crater;
    vec3 darkEarthshine = vec3(0.06, 0.11, 0.2) * crater;

    vec3 baseCol = mix(darkEarthshine, litCol, lit);

    // Smoothly cross-faded Solar Eclipse corona rim highlight when Moon occults the Sun
    float rim = pow(1.0 - abs(n.z), 2.4);
    vec3 eclipseCorona = vec3(1.0, 0.68, 0.22) * rim * uEclipseFactor * 1.85;

    gl_FragColor = vec4(baseCol + eclipseCorona, 1.0);
  }
`;

const OCEAN_VERT = `
  precision highp float;
  uniform float uTime;
  uniform float uWaveHeight;
  uniform float uIceFreeze;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vElevation;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float radial = length(pos.xz);

    // Multi-directional Gerstner-style ocean swell smoothly attenuated when freezing into ice lakes
    float swell1 = sin(pos.x * 0.48 + uTime * 1.7) * cos(pos.z * 0.42 + uTime * 1.3);
    float swell2 = sin((pos.x * 0.7 - pos.z * 0.65) + uTime * 2.4) * 0.55;
    float chop = sin(radial * 1.35 - uTime * 2.9) * 0.28;
    float waveAmp = uWaveHeight * (1.0 - uIceFreeze * 0.88);
    float elev = (swell1 + swell2 + chop) * waveAmp;

    pos.y += elev;
    vElevation = elev;
    vWorldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const OCEAN_FRAG = `
  precision highp float;
  uniform float uTime;
  uniform float uIceFreeze;
  uniform float uRainActive;
  uniform float uLightning;
  uniform vec3 uDeepColor;
  uniform vec3 uCrestColor;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vElevation;

  void main() {
    float radial = length(vWorldPos.xz);
    float crestFactor = smoothstep(-0.35, 0.55, vElevation);
    vec3 waterCol = mix(uDeepColor, uCrestColor, crestFactor);

    // Raindrop splash concentric ripples smoothly cross-faded by uRainActive
    float rippleGrid = sin(vWorldPos.x * 4.5 + uTime * 7.0) * cos(vWorldPos.z * 4.5 - uTime * 6.5);
    float rainShimmer = smoothstep(0.65, 0.98, rippleGrid) * uRainActive * 0.42;

    // Frozen Ice Lakes crystalline veins smoothly cross-faded by uIceFreeze
    float frostCell = abs(sin(vWorldPos.x * 1.25 + cos(vWorldPos.z * 1.15) * 1.4));
    float iceCrack = (1.0 - smoothstep(0.0, 0.11, frostCell)) * uIceFreeze;
    vec3 iceLakeSurface = mix(
      vec3(0.14, 0.29, 0.45),
      vec3(0.76, 0.91, 1.0),
      0.35 + crestFactor * 0.45 + iceCrack * 0.5
    );

    vec3 col = mix(waterCol + vec3(rainShimmer), iceLakeSurface, uIceFreeze);
    col += vec3(0.75, 0.88, 1.0) * uLightning * 0.55;

    // Smooth radial fade at inner oasis boundary and outer horizon
    float innerFade = smoothstep(8.8, 11.4, radial);
    float outerFade = 1.0 - smoothstep(34.0, 44.0, radial);
    float alpha = clamp(innerFade * outerFade * 0.86, 0.0, 0.9);
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

const ECLIPTIC_SEGMENTS = 96;
const RAIN_STREAK_COUNT = 320;
const SNOW_FLAKE_COUNT = 360;
const OASIS_ATOLL_SEGMENTS = 16;

export interface QuadrantSunMoonOrbitalProps {
  quadrantId: 'A' | 'B' | 'C' | 'D';
  phaseOffset?: number;
}

export function QuadrantSunMoonOrbital({
  quadrantId,
  phaseOffset = 0,
}: QuadrantSunMoonOrbitalProps) {
  const sunGroupRef = useRef<THREE.Group>(null);
  const moonGroupRef = useRef<THREE.Group>(null);
  const coronaRingRef = useRef<THREE.Mesh>(null);
  const clockHandRef = useRef<THREE.Line>(null);

  const {
    eclipticObj,
    eclipticGeo,
    eclipticMat,
    sunCoreGeo,
    sunCoreMat,
    sunCoronaGeo,
    sunCoronaMat,
    moonGeo,
    moonMat,
    moonRingGeo,
    moonRingMat,
    clockHandGeo,
    clockHandMat,
    clockHandObj,
    sunWarmCol,
    sunEclipseCol,
    eclipticStormCol,
    eclipticRainCol,
    eclipticEclipseCol,
  } = useMemo(() => {
    const orbitR = 5.45;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < ECLIPTIC_SEGMENTS; i++) {
      const a = (i / ECLIPTIC_SEGMENTS) * Math.PI * 2;
      pts.push(
        new THREE.Vector3(
          Math.cos(a) * orbitR,
          Math.sin(a) * orbitR * 0.34,
          Math.sin(a) * orbitR * 0.94
        )
      );
    }
    const eGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const eMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
    });

    const scGeo = new THREE.SphereGeometry(0.32, 20, 20);
    const scMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      toneMapped: false,
    });

    const scrGeo = new THREE.RingGeometry(0.36, 0.58, 32);
    const scrMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const mGeo = new THREE.SphereGeometry(0.27, 20, 20);
    const mMat = new THREE.ShaderMaterial({
      vertexShader: LUNAR_PHASE_VERT,
      fragmentShader: LUNAR_PHASE_FRAG,
      uniforms: {
        uPhaseAngle: { value: Math.PI * 0.75 },
        uEclipseFactor: { value: 0 },
      },
    });

    const mrGeo = new THREE.RingGeometry(0.32, 0.37, 28);
    mrGeo.rotateX(Math.PI / 2);
    const mrMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const chGeo = new THREE.BufferGeometry();
    chGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const chMat = new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
    });

    return {
      eclipticGeo: eGeo,
      eclipticMat: eMat,
      eclipticObj: new THREE.LineLoop(eGeo, eMat),
      sunCoreGeo: scGeo,
      sunCoreMat: scMat,
      sunCoronaGeo: scrGeo,
      sunCoronaMat: scrMat,
      moonGeo: mGeo,
      moonMat: mMat,
      moonRingGeo: mrGeo,
      moonRingMat: mrMat,
      clockHandGeo: chGeo,
      clockHandMat: chMat,
      clockHandObj: new THREE.Line(chGeo, chMat),
      sunWarmCol: new THREE.Color('#f59e0b'),
      sunEclipseCol: new THREE.Color('#fef08a'),
      eclipticStormCol: new THREE.Color('#38bdf8'),
      eclipticRainCol: new THREE.Color('#67e8f9'),
      eclipticEclipseCol: new THREE.Color('#fbbf24'),
    };
  }, []);

  useEffect(() => {
    return () => {
      eclipticGeo.dispose();
      eclipticMat.dispose();
      sunCoreGeo.dispose();
      sunCoreMat.dispose();
      sunCoronaGeo.dispose();
      sunCoronaMat.dispose();
      moonGeo.dispose();
      moonMat.dispose();
      moonRingGeo.dispose();
      moonRingMat.dispose();
      clockHandGeo.dispose();
      clockHandMat.dispose();
    };
  }, [
    eclipticGeo,
    eclipticMat,
    sunCoreGeo,
    sunCoreMat,
    sunCoronaGeo,
    sunCoronaMat,
    moonGeo,
    moonMat,
    moonRingGeo,
    moonRingMat,
    clockHandGeo,
    clockHandMat,
  ]);

  useFrame((state) => {
    const wState = weatherEnvironmentBus.getState();
    const { stormWeight, rainWeight, eclipseWeight } = wState;
    const elapsed = state.clock.getElapsedTime();
    const orbitR = 5.45;

    const sunAngle = wState.sunOrbitAngle + phaseOffset;
    const sx = Math.cos(sunAngle) * orbitR;
    const sy = Math.sin(sunAngle) * orbitR * 0.34;
    const sz = Math.sin(sunAngle) * orbitR * 0.94;

    if (sunGroupRef.current) {
      sunGroupRef.current.position.set(sx, sy, sz);
      const sunPulse = 1 + 0.08 * Math.sin(elapsed * 3.2 + phaseOffset);
      sunGroupRef.current.scale.setScalar(sunPulse * (1 + 0.18 * eclipseWeight));
    }

    if (coronaRingRef.current) {
      coronaRingRef.current.rotation.z = elapsed * 0.8;
      sunCoronaMat.opacity = 0.62 + 0.34 * eclipseWeight + 0.08 * rainWeight;
      sunCoronaMat.color.copy(sunWarmCol).lerp(sunEclipseCol, eclipseWeight);
    }

    // Smoothly cross-fade ecliptic orbit line color across weather regimes
    blendThreeColors(
      eclipticMat.color,
      eclipticStormCol,
      stormWeight,
      eclipticRainCol,
      rainWeight,
      eclipticEclipseCol,
      eclipseWeight
    );
    eclipticMat.opacity = 0.28 + 0.14 * rainWeight + 0.12 * eclipseWeight;

    // Update solar day/nighttime clock meridian hand from origin to orbiting Sun
    const chAttr = clockHandGeo.getAttribute('position') as THREE.BufferAttribute;
    const chArr = chAttr.array as Float32Array;
    chArr[0] = 0;
    chArr[1] = 0;
    chArr[2] = 0;
    chArr[3] = sx;
    chArr[4] = sy;
    chArr[5] = sz;
    chAttr.needsUpdate = true;

    // Moon smoothly glides along damped orbital angle and pulls slightly inward for eclipse conjunction
    const moonAngle = wState.moonOrbitAngle + phaseOffset;
    const moonR = orbitR * (1 - 0.04 * eclipseWeight);
    const mx = Math.cos(moonAngle) * moonR;
    const my = Math.sin(moonAngle) * moonR * 0.34;
    const mz = Math.sin(moonAngle) * moonR * 0.94;

    if (moonGroupRef.current) {
      moonGroupRef.current.position.set(mx, my, mz);
      moonGroupRef.current.rotation.y = -moonAngle;
    }

    moonMat.uniforms.uPhaseAngle.value = wState.moonPhaseAngle + phaseOffset * 0.25;
    moonMat.uniforms.uEclipseFactor.value = eclipseWeight;
    moonRingMat.opacity = 0.42 + 0.28 * stormWeight + 0.15 * eclipseWeight;
  });

  return (
    <group>
      {/* Quadrant Identifier Header */}
      <Text
        position={[0, 5.25, 0]}
        fontSize={0.42}
        color="#67e8f9"
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.024}
        outlineColor="#020617"
      >
        {`QUADRANT ${quadrantId}`}
      </Text>

      {/* Ecliptic Day/Night Clock Track & Solar Meridian Hand */}
      <primitive object={eclipticObj} />
      <primitive object={clockHandObj} ref={clockHandRef} />

      {/* Orbiting Sun with Day & Nighttime Clock */}
      <group ref={sunGroupRef}>
        <mesh geometry={sunCoreGeo} material={sunCoreMat} />
        <mesh ref={coronaRingRef} geometry={sunCoronaGeo} material={sunCoronaMat} />
      </group>

      {/* Orbiting Moon with Real Lunar Phase Terminator Shader */}
      <group ref={moonGroupRef}>
        <mesh geometry={moonGeo} material={moonMat} />
        <mesh geometry={moonRingGeo} material={moonRingMat} />
      </group>
    </group>
  );
}

export function SurroundingOceanWeatherEnvironment() {
  const { engine } = useP2PAudioFM();
  const rainLinesRef = useRef<THREE.LineSegments>(null);
  const snowMeshRef = useRef<THREE.InstancedMesh>(null);
  const oasisGroupRef = useRef<THREE.Group>(null);
  const iceFogVeilRef = useRef<THREE.Mesh>(null);
  const ambientLightRef = useRef<THREE.AmbientLight>(null);
  const keyLightRef = useRef<THREE.PointLight>(null);
  const rimLightRef = useRef<THREE.PointLight>(null);

  const {
    oceanGeo,
    oceanMat,
    atollRockGeo,
    atollRockMat,
    atollBeaconGeo,
    atollBeaconMat,
    iceFogGeo,
    iceFogMat,
    rainGeo,
    rainMat,
    rainObj,
    rainDrops,
    snowGeo,
    snowMat,
    snowFlakes,
    dummy,
    stormRainCol,
    brightRainCol,
    blendedRainCol,
    presetColors,
  } = useMemo(() => {
    // Far-reaches ocean ring surrounding the non-graphable perimeter (r = 9.0 to 44.0)
    const oGeo = new THREE.RingGeometry(9.0, 44.0, 96, 32);
    oGeo.rotateX(-Math.PI / 2);

    const oMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uWaveHeight: { value: 0.78 },
        uIceFreeze: { value: 0.0 },
        uRainActive: { value: 0.0 },
        uLightning: { value: 0.0 },
        uDeepColor: { value: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.oceanDeepHex) },
        uCrestColor: { value: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.oceanCrestHex) },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Multi-part Oasis Island perimeter sanctuary atoll rocks & signal cairns
    const arGeo = new THREE.DodecahedronGeometry(0.68, 0);
    const arMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.82,
      metalness: 0.22,
      flatShading: true,
    });
    const abGeo = new THREE.OctahedronGeometry(0.24, 0);
    const abMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.7,
    });

    // Daytime Solar Eclipse Ice-Lake Fog Veil
    const ifGeo = new THREE.RingGeometry(8.5, 42.0, 64, 4);
    ifGeo.rotateX(-Math.PI / 2);
    const ifMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Dynamic Rain Streaks (320 vectors smoothly cross-fading between Storm Squalls and Bright Rain Tracing)
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(RAIN_STREAK_COUNT * 2 * 3), 3)
    );
    rGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(RAIN_STREAK_COUNT * 2 * 3), 3)
    );
    const rMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });

    const drops = Array.from({ length: RAIN_STREAK_COUNT }, (_, i) => ({
      x: ((i * 37) % 100 - 50) * 0.42,
      y: ((i * 19) % 100) * 0.16 - 5.5,
      z: ((i * 53) % 100 - 50) * 0.42,
      speed: 7.5 + (i % 7) * 1.1,
      targetBeadIdx: i % 280,
    }));

    // Falling Snow Crystals onto Frozen Ice Lakes during Solar Eclipse at Sea
    const sGeo = new THREE.OctahedronGeometry(0.075, 0);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.0,
      toneMapped: false,
    });

    const flakes = Array.from({ length: SNOW_FLAKE_COUNT }, (_, i) => ({
      x: ((i * 41) % 100 - 50) * 0.56,
      y: ((i * 29) % 100) * 0.18 - 6.2,
      z: ((i * 61) % 100 - 50) * 0.56,
      fallSpeed: 1.15 + (i % 9) * 0.16,
      swayPhase: i * 0.45,
      scale: 0.55 + (i % 5) * 0.15,
    }));

    return {
      oceanGeo: oGeo,
      oceanMat: oMat,
      atollRockGeo: arGeo,
      atollRockMat: arMat,
      atollBeaconGeo: abGeo,
      atollBeaconMat: abMat,
      iceFogGeo: ifGeo,
      iceFogMat: ifMat,
      rainGeo: rGeo,
      rainMat: rMat,
      rainObj: new THREE.LineSegments(rGeo, rMat),
      rainDrops: drops,
      snowGeo: sGeo,
      snowMat: sMat,
      snowFlakes: flakes,
      dummy: new THREE.Object3D(),
      stormRainCol: new THREE.Color(),
      brightRainCol: new THREE.Color(),
      blendedRainCol: new THREE.Color(),
      presetColors: {
        stormDeep: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.oceanDeepHex),
        rainDeep: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.oceanDeepHex),
        eclipseDeep: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.oceanDeepHex),
        stormCrest: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.oceanCrestHex),
        rainCrest: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.oceanCrestHex),
        eclipseCrest: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.oceanCrestHex),
        stormAmb: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.ambientLightHex),
        rainAmb: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.ambientLightHex),
        eclipseAmb: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.ambientLightHex),
        stormKey: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.keyLightHex),
        rainKey: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.keyLightHex),
        eclipseKey: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.keyLightHex),
        veilStorm: new THREE.Color('#0284c7'),
        veilRain: new THREE.Color('#38bdf8'),
        veilEclipse: new THREE.Color('#bae6fd'),
        beaconStorm: new THREE.Color('#0284c7'),
        beaconRain: new THREE.Color('#22d3ee'),
        beaconEclipse: new THREE.Color('#f59e0b'),
        rimStorm: new THREE.Color('#f59e0b'),
        rimRain: new THREE.Color('#38bdf8'),
        rimEclipse: new THREE.Color('#fb923c'),
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      oceanGeo.dispose();
      oceanMat.dispose();
      atollRockGeo.dispose();
      atollRockMat.dispose();
      atollBeaconGeo.dispose();
      atollBeaconMat.dispose();
      iceFogGeo.dispose();
      iceFogMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
    };
  }, [
    oceanGeo,
    oceanMat,
    atollRockGeo,
    atollRockMat,
    atollBeaconGeo,
    atollBeaconMat,
    iceFogGeo,
    iceFogMat,
    rainGeo,
    rainMat,
    snowGeo,
    snowMat,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, Math.max(0.002, delta));
    const elapsed = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const rawSignalAmp = fm.active
      ? Math.min(1, fm.rms * 2.35 + fm.carrierDeviation * 0.65 + (fm.transmitting ? 0.22 : 0.08))
      : 0.28 + 0.1 * Math.sin(elapsed * 2.4);

    const wState = weatherEnvironmentBus.stepEnvironment(dt, elapsed, rawSignalAmp);
    const { stormWeight, rainWeight, eclipseWeight, lightningFlash } = wState;

    // 1. Cross-fade Far-Reaches Ocean / Frozen Ice Lakes Shader Uniforms via continuous weights
    oceanMat.uniforms.uTime.value = elapsed;
    oceanMat.uniforms.uWaveHeight.value =
      WEATHER_PRESETS.night_ocean_storms.waveHeight * stormWeight +
      WEATHER_PRESETS.oceans_bright_rain.waveHeight * rainWeight +
      WEATHER_PRESETS.solar_eclipse_at_sea.waveHeight * eclipseWeight;
    oceanMat.uniforms.uIceFreeze.value = eclipseWeight;
    oceanMat.uniforms.uRainActive.value = rainWeight;
    oceanMat.uniforms.uLightning.value = lightningFlash;

    blendThreeColors(
      oceanMat.uniforms.uDeepColor.value as THREE.Color,
      presetColors.stormDeep,
      stormWeight,
      presetColors.rainDeep,
      rainWeight,
      presetColors.eclipseDeep,
      eclipseWeight
    );

    blendThreeColors(
      oceanMat.uniforms.uCrestColor.value as THREE.Color,
      presetColors.stormCrest,
      stormWeight,
      presetColors.rainCrest,
      rainWeight,
      presetColors.eclipseCrest,
      eclipseWeight
    );

    // 2. Smoothly cross-fade environmental scene lighting & oasis atoll beacon mood
    if (ambientLightRef.current) {
      blendThreeColors(
        ambientLightRef.current.color,
        presetColors.stormAmb,
        stormWeight,
        presetColors.rainAmb,
        rainWeight,
        presetColors.eclipseAmb,
        eclipseWeight
      );
      ambientLightRef.current.intensity =
        WEATHER_PRESETS.night_ocean_storms.ambientIntensity * stormWeight +
        WEATHER_PRESETS.oceans_bright_rain.ambientIntensity * rainWeight +
        WEATHER_PRESETS.solar_eclipse_at_sea.ambientIntensity * eclipseWeight +
        lightningFlash * 0.45;
    }

    if (keyLightRef.current) {
      blendThreeColors(
        keyLightRef.current.color,
        presetColors.stormKey,
        stormWeight,
        presetColors.rainKey,
        rainWeight,
        presetColors.eclipseKey,
        eclipseWeight
      );
      keyLightRef.current.intensity =
        WEATHER_PRESETS.night_ocean_storms.keyLightIntensity * stormWeight +
        WEATHER_PRESETS.oceans_bright_rain.keyLightIntensity * rainWeight +
        WEATHER_PRESETS.solar_eclipse_at_sea.keyLightIntensity * eclipseWeight +
        lightningFlash * 1.35;
    }

    if (rimLightRef.current) {
      blendThreeColors(
        rimLightRef.current.color,
        presetColors.rimStorm,
        stormWeight,
        presetColors.rimRain,
        rainWeight,
        presetColors.rimEclipse,
        eclipseWeight
      );
      rimLightRef.current.intensity = 1.65 + 0.55 * eclipseWeight + 0.25 * rainWeight;
    }

    blendThreeColors(
      atollBeaconMat.emissive,
      presetColors.beaconStorm,
      stormWeight,
      presetColors.beaconRain,
      rainWeight,
      presetColors.beaconEclipse,
      eclipseWeight
    );
    atollBeaconMat.emissiveIntensity = 0.8 + 0.55 * eclipseWeight + lightningFlash * 0.6;

    // 3. Cross-fade Ice-Lake Fog Veil smoothly between presets
    if (iceFogVeilRef.current) {
      blendThreeColors(
        iceFogMat.color,
        presetColors.veilStorm,
        stormWeight,
        presetColors.veilRain,
        rainWeight,
        presetColors.veilEclipse,
        eclipseWeight
      );
      iceFogMat.opacity = 0.04 * stormWeight + 0.08 * rainWeight + 0.26 * eclipseWeight;
      iceFogVeilRef.current.rotation.z = elapsed * 0.03;
    }

    // 4. Smooth Cross-Fade for Dynamic Rain Vectors (Storm Squalls <-> Tracing Bright Rain <-> Fade Out for Eclipse)
    const rainVisibility = stormWeight + rainWeight;
    const rainActive = rainVisibility > 0.008;
    if (rainLinesRef.current) {
      rainLinesRef.current.visible = rainActive;
    }

    if (rainActive) {
      rainMat.opacity = rainVisibility * 0.74;
      const tracingBlend = rainWeight / Math.max(0.001, rainVisibility);
      const rPosAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
      const rColAttr = rainGeo.getAttribute('color') as THREE.BufferAttribute;
      const rPos = rPosAttr.array as Float32Array;
      const rCol = rColAttr.array as Float32Array;
      const liveBeads = nexusNodeTunnelBus.getLiveBeadPositions();

      for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
        const drop = rainDrops[i];
        drop.y -= drop.speed * dt;
        if (drop.y < -6.4) {
          drop.y = 8.5 + (i % 5) * 0.6;
        }

        // Storm squall wind vector
        const stormDx = Math.sin(elapsed * 0.9 + i * 0.03) * 0.42;
        const stormDy = -1.05;
        const stormDz = Math.cos(elapsed * 0.7) * 0.35;

        // Oceans Bright Rain moving-item tracing vector
        const bIdx = drop.targetBeadIdx;
        const tx = liveBeads[bIdx * 3] || 0;
        const ty = liveBeads[bIdx * 3 + 1] || 0;
        const tz = liveBeads[bIdx * 3 + 2] || 0;
        const vx = tx - drop.x;
        const vy = ty - drop.y;
        const vz = tz - drop.z;
        const len = Math.max(0.001, Math.sqrt(vx * vx + vy * vy + vz * vz));
        const traceDx = (vx / len) * 0.68;
        const traceDy = Math.min(-0.45, (vy / len) * 0.65 - 0.55);
        const traceDz = (vz / len) * 0.68;

        // Continuous vector interpolation prevents snapping when switching Storm <-> Bright Rain
        const dx = stormDx + (traceDx - stormDx) * tracingBlend;
        const dy = stormDy + (traceDy - stormDy) * tracingBlend;
        const dz = stormDz + (traceDz - stormDz) * tracingBlend;

        const streakLen = (0.72 + 0.23 * tracingBlend) * (0.4 + 0.6 * rainVisibility);
        const vBase = i * 2;
        rPos[vBase * 3] = drop.x;
        rPos[vBase * 3 + 1] = drop.y;
        rPos[vBase * 3 + 2] = drop.z;

        rPos[(vBase + 1) * 3] = drop.x + dx * streakLen;
        rPos[(vBase + 1) * 3 + 1] = drop.y + dy * streakLen;
        rPos[(vBase + 1) * 3 + 2] = drop.z + dz * streakLen;

        stormRainCol.setHSL(0.58, 0.85, 0.48 + lightningFlash * 0.4);
        brightRainCol.setHSL(0.52 + (i % 12) * 0.012, 1.0, 0.72);
        blendedRainCol.copy(stormRainCol).lerp(brightRainCol, tracingBlend);

        rCol[vBase * 3] = blendedRainCol.r * 0.35;
        rCol[vBase * 3 + 1] = blendedRainCol.g * 0.35;
        rCol[vBase * 3 + 2] = blendedRainCol.b * 0.35;

        rCol[(vBase + 1) * 3] = blendedRainCol.r;
        rCol[(vBase + 1) * 3 + 1] = blendedRainCol.g;
        rCol[(vBase + 1) * 3 + 2] = blendedRainCol.b;
      }

      rPosAttr.needsUpdate = true;
      rColAttr.needsUpdate = true;
    }

    // 5. Smooth Cross-Fade for Snow Falling on Frozen Ice Lakes during Solar Eclipse at Sea
    const sMesh = snowMeshRef.current;
    if (sMesh) {
      const snowVisible = eclipseWeight > 0.008;
      sMesh.visible = snowVisible;
      snowMat.opacity = eclipseWeight * 0.88;
      if (snowVisible) {
        const flakeSizeRamp = 0.25 + 0.75 * eclipseWeight;
        for (let i = 0; i < SNOW_FLAKE_COUNT; i++) {
          const fl = snowFlakes[i];
          fl.y -= fl.fallSpeed * dt;
          if (fl.y < -6.45) {
            fl.y = 8.4;
          }
          const swayX = fl.x + Math.sin(elapsed * 1.1 + fl.swayPhase) * 0.65;
          const swayZ = fl.z + Math.cos(elapsed * 0.9 + fl.swayPhase) * 0.65;

          dummy.position.set(swayX, fl.y, swayZ);
          dummy.rotation.set(elapsed * 0.8 + i, elapsed * 0.6, i);
          dummy.scale.setScalar(fl.scale * flakeSizeRamp);
          dummy.updateMatrix();
          sMesh.setMatrixAt(i, dummy.matrix);
        }
        sMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* Smoothly Cross-Faded Environmental Lighting Rig */}
      <ambientLight ref={ambientLightRef} intensity={0.42} color="#1e3a5f" />
      <pointLight ref={keyLightRef} position={[0, 6, 4]} intensity={2.0} color="#38bdf8" distance={30} />
      <pointLight ref={rimLightRef} position={[0, -5.2, -3]} intensity={1.7} color="#f59e0b" distance={26} />

      {/* Far-Reaches Surrounding Ocean / Frozen Ice Lakes Mesh (y = -6.55) */}
      <mesh position={[0, -6.55, 0]} geometry={oceanGeo} material={oceanMat} />

      {/* Daytime Ice-Lake Fog Horizon Veil smoothly cross-fading with Solar Eclipse at Sea */}
      <mesh
        ref={iceFogVeilRef}
        position={[0, -5.85, 0]}
        geometry={iceFogGeo}
        material={iceFogMat}
      />

      {/* Central Island / Oasis Atoll Sanctuary Perimeter (Composite Multi-Part Group at r = 9.4) */}
      <group ref={oasisGroupRef} position={[0, -6.48, 0]}>
        {Array.from({ length: OASIS_ATOLL_SEGMENTS }).map((_, idx) => {
          const ang = (idx / OASIS_ATOLL_SEGMENTS) * Math.PI * 2;
          const rAtoll = 9.35 + (idx % 2) * 0.45;
          const ax = Math.cos(ang) * rAtoll;
          const az = Math.sin(ang) * rAtoll;
          return (
            <group key={idx} position={[ax, 0, az]} rotation={[0, -ang, 0]}>
              <mesh
                geometry={atollRockGeo}
                material={atollRockMat}
                scale={[1.45, 0.52 + (idx % 3) * 0.18, 0.95]}
              />
              {idx % 2 === 0 && (
                <mesh
                  position={[0, 0.55, 0]}
                  geometry={atollBeaconGeo}
                  material={atollBeaconMat}
                />
              )}
            </group>
          );
        })}
      </group>

      {/* Dynamic Rain Vectors smoothly cross-fading between Storm Squalls and Bright Rain Tracing */}
      <primitive object={rainObj} ref={rainLinesRef} />

      {/* Daytime Solar Eclipse Snow Falling onto Frozen Ice Lakes with smooth opacity/scale fade */}
      <instancedMesh
        ref={snowMeshRef}
        args={[snowGeo, snowMat, SNOW_FLAKE_COUNT]}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}
