import { Text } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { terminalVisualBus, type SentimentVisualState } from '../modules/TerminalVisualBus';
import { WEATHER_PRESETS, weatherEnvironmentBus } from '../modules/WeatherEnvironmentBus';
import { spatialProjectionBus } from '../modules/SpatialProjectionBus';

const SENTIMENT_BG_VERT = `
  precision highp float;
  varying vec3 vWorldDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SENTIMENT_BG_FRAG = `
  precision highp float;
  uniform float uTime;
  uniform float uValence;
  uniform float uArousal;
  uniform float uTurbulence;
  uniform float uAudioRms;
  uniform float uHasMedia;
  uniform float uMediaBlend;
  uniform sampler2D uMediaMap;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uAccentColor;

  varying vec3 vWorldDir;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      val += amp * noise2(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float theta = atan(dir.z, dir.x);
    float phi = asin(clamp(dir.y, -1.0, 1.0));

    vec2 uvFlow = vec2(theta * 1.2 + uTime * 0.14, phi * 2.1 - uTime * 0.09);
    float q = fbm(uvFlow * (1.4 + uTurbulence * 2.0));
    float r = fbm(uvFlow * 2.2 + vec2(q * 2.4, -uTime * 0.12));

    float wave = sin(phi * (3.5 + uArousal * 4.5) + r * 4.0 + uTime * (0.4 + uArousal));
    float band = smoothstep(-0.35, 0.85, wave * 0.5 + r * 0.55);

    vec3 baseCol = mix(uSecondaryColor, uPrimaryColor, clamp(r * 0.9 + 0.15, 0.0, 1.0));
    float rim = pow(1.0 - abs(dir.y), 2.2);
    vec3 accent = uAccentColor * (0.16 + band * (0.18 + uArousal * 0.25 + uAudioRms * 0.55)) * rim;

    vec3 proceduralCol = (baseCol * 0.52) + accent;

    if (uHasMedia > 0.5) {
      vec2 eqUv = vec2(theta / 6.2831853 + 0.5, phi / 3.14159265 + 0.5);
      // Subtle slow azimuth drift + FFT warp for living 360 hologram atmosphere
      eqUv.x = fract(eqUv.x + uTime * 0.004);
      vec3 mediaCol = texture2D(uMediaMap, eqUv).rgb;
      mediaCol *= 0.72 + uAudioRms * 0.35;
      proceduralCol = mix(proceduralCol, mediaCol + accent * 0.35, clamp(uMediaBlend, 0.1, 1.0));
    }

    gl_FragColor = vec4(proceduralCol, 1.0);
  }
`;

export function SentimentBackgroundRenderer() {
  const { scene } = useThree();
  const { engine } = useP2PAudioFM();

  const [sentiment, setSentiment] = useState<SentimentVisualState>(() =>
    terminalVisualBus.getSentiment()
  );
  const [skyboxState, setSkyboxState] = useState(() => spatialProjectionBus.getState());

  const haloRef = useRef<THREE.Mesh>(null);
  const sentimentPhaseRef = useRef(0);
  const fogColorRef = useRef(new THREE.Color('#030916'));
  const activeTexRef = useRef<THREE.Texture | null>(null);

  useEffect(() => {
    const unsubTerm = terminalVisualBus.subscribe(() => {
      setSentiment(terminalVisualBus.getSentiment());
    });
    const unsubProj = spatialProjectionBus.subscribe(() => {
      setSkyboxState(spatialProjectionBus.getState());
    });
    return () => {
      unsubTerm();
      unsubProj();
    };
  }, []);

  const {
    domeGeo,
    domeMat,
    haloGeo,
    haloMat,
    dummyTex,
    targetPrimary,
    targetSecondary,
    targetAccent,
    targetFog,
    stormFogCol,
    rainFogCol,
    eclipseFogCol,
    stormSkyCol,
    rainSkyCol,
    eclipseSkyCol,
    weatherFogCol,
    weatherSkyCol,
    flashCol,
    eclipseCoronaCol,
  } = useMemo(() => {
    const dTex = new THREE.DataTexture(new Uint8Array([4, 14, 30, 255]), 1, 1, THREE.RGBAFormat);
    dTex.needsUpdate = true;

    const dGeo = new THREE.SphereGeometry(36, 64, 40);
    const dMat = new THREE.ShaderMaterial({
      vertexShader: SENTIMENT_BG_VERT,
      fragmentShader: SENTIMENT_BG_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uValence: { value: 0.35 },
        uArousal: { value: 0.32 },
        uTurbulence: { value: 0.35 },
        uAudioRms: { value: 0 },
        uHasMedia: { value: 0 },
        uMediaBlend: { value: 0.78 },
        uMediaMap: { value: dTex },
        uPrimaryColor: { value: new THREE.Color('#041e2e') },
        uSecondaryColor: { value: new THREE.Color('#081026') },
        uAccentColor: { value: new THREE.Color('#22d3ee') },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });

    const hGeo = new THREE.TorusGeometry(6.35, 0.022, 12, 128);
    const hMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    return {
      domeGeo: dGeo,
      domeMat: dMat,
      haloGeo: hGeo,
      haloMat: hMat,
      dummyTex: dTex,
      targetPrimary: new THREE.Color('#041e2e'),
      targetSecondary: new THREE.Color('#081026'),
      targetAccent: new THREE.Color('#22d3ee'),
      targetFog: new THREE.Color('#030916'),
      stormFogCol: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.fogHex),
      rainFogCol: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.fogHex),
      eclipseFogCol: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.fogHex),
      stormSkyCol: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.skyTintHex),
      rainSkyCol: new THREE.Color(WEATHER_PRESETS.oceans_bright_rain.skyTintHex),
      eclipseSkyCol: new THREE.Color(WEATHER_PRESETS.solar_eclipse_at_sea.skyTintHex),
      weatherFogCol: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.fogHex),
      weatherSkyCol: new THREE.Color(WEATHER_PRESETS.night_ocean_storms.skyTintHex),
      flashCol: new THREE.Color('#dbeafe'),
      eclipseCoronaCol: new THREE.Color('#f59e0b'),
    };
  }, []);

  // Swap dynamic 360 image or video texture cleanly onto the skybox dome
  useEffect(() => {
    let cancelled = false;
    if (activeTexRef.current) {
      activeTexRef.current.dispose();
      activeTexRef.current = null;
    }

    if (skyboxState.skyboxMode === 'image-360' && skyboxState.activeMediaUrl) {
      const loader = new THREE.TextureLoader();
      loader.load(
        skyboxState.activeMediaUrl,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          activeTexRef.current = tex;
          domeMat.uniforms.uMediaMap.value = tex;
          domeMat.uniforms.uHasMedia.value = 1;
        },
        undefined,
        () => {
          if (!cancelled) {
            domeMat.uniforms.uMediaMap.value = dummyTex;
            domeMat.uniforms.uHasMedia.value = 0;
          }
        }
      );
    } else if (skyboxState.skyboxMode === 'video-360' && skyboxState.activeVideoElement) {
      const vTex = new THREE.VideoTexture(skyboxState.activeVideoElement);
      vTex.colorSpace = THREE.SRGBColorSpace;
      vTex.wrapS = THREE.RepeatWrapping;
      vTex.wrapT = THREE.ClampToEdgeWrapping;
      activeTexRef.current = vTex;
      domeMat.uniforms.uMediaMap.value = vTex;
      domeMat.uniforms.uHasMedia.value = 1;
    } else {
      domeMat.uniforms.uMediaMap.value = dummyTex;
      domeMat.uniforms.uHasMedia.value = 0;
    }

    return () => {
      cancelled = true;
    };
  }, [
    skyboxState.skyboxMode,
    skyboxState.activeMediaUrl,
    skyboxState.activeVideoElement,
    domeMat,
    dummyTex,
  ]);

  useEffect(() => {
    scene.fog = new THREE.FogExp2('#030916', 0.017);
    return () => {
      scene.fog = null;
      if (activeTexRef.current) {
        activeTexRef.current.dispose();
        activeTexRef.current = null;
      }
      dummyTex.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    };
  }, [scene, domeGeo, domeMat, haloGeo, haloMat, dummyTex]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, Math.max(0.004, delta));
    const fm = engine.sampleRealtimeMetrics();
    const w = weatherEnvironmentBus.getState();

    domeMat.uniforms.uMediaBlend.value = skyboxState.skyboxBlend;

    // Weighted continuous environmental sky & fog colors across all 3 presets
    weatherSkyCol.setRGB(
      stormSkyCol.r * w.stormWeight + rainSkyCol.r * w.rainWeight + eclipseSkyCol.r * w.eclipseWeight,
      stormSkyCol.g * w.stormWeight + rainSkyCol.g * w.rainWeight + eclipseSkyCol.g * w.eclipseWeight,
      stormSkyCol.b * w.stormWeight + rainSkyCol.b * w.rainWeight + eclipseSkyCol.b * w.eclipseWeight
    );
    weatherFogCol.setRGB(
      stormFogCol.r * w.stormWeight + rainFogCol.r * w.rainWeight + eclipseFogCol.r * w.eclipseWeight,
      stormFogCol.g * w.stormWeight + rainFogCol.g * w.rainWeight + eclipseFogCol.g * w.eclipseWeight,
      stormFogCol.b * w.stormWeight + rainFogCol.b * w.rainWeight + eclipseFogCol.b * w.eclipseWeight
    );

    const weatherFogDensity =
      WEATHER_PRESETS.night_ocean_storms.fogDensity * w.stormWeight +
      WEATHER_PRESETS.oceans_bright_rain.fogDensity * w.rainWeight +
      WEATHER_PRESETS.solar_eclipse_at_sea.fogDensity * w.eclipseWeight;

    // Blend AI sentiment palette smoothly with continuous weather environment mood
    targetPrimary.set(sentiment.primaryHex).lerp(weatherSkyCol, 0.52);
    targetSecondary.set(sentiment.secondaryHex).lerp(weatherFogCol, 0.58);
    targetAccent.set(sentiment.accentHex).lerp(eclipseCoronaCol, w.eclipseWeight * 0.24);

    if (w.lightningFlash > 0.005) {
      targetPrimary.lerp(flashCol, w.lightningFlash * 0.28);
      targetSecondary.lerp(flashCol, w.lightningFlash * 0.16);
    }

    const lerpRate = 1 - Math.exp(-3.2 * dt);
    (domeMat.uniforms.uPrimaryColor.value as THREE.Color).lerp(targetPrimary, lerpRate);
    (domeMat.uniforms.uSecondaryColor.value as THREE.Color).lerp(targetSecondary, lerpRate);
    (domeMat.uniforms.uAccentColor.value as THREE.Color).lerp(targetAccent, lerpRate);

    const targetTurbulence = Math.min(
      1.25,
      sentiment.shaderTurbulence + w.stormWeight * 0.28 - w.eclipseWeight * 0.12
    );

    domeMat.uniforms.uValence.value = THREE.MathUtils.damp(
      domeMat.uniforms.uValence.value,
      sentiment.valence,
      4.5,
      dt
    );
    domeMat.uniforms.uArousal.value = THREE.MathUtils.damp(
      domeMat.uniforms.uArousal.value,
      sentiment.arousal,
      4.5,
      dt
    );
    domeMat.uniforms.uTurbulence.value = THREE.MathUtils.damp(
      domeMat.uniforms.uTurbulence.value,
      targetTurbulence,
      4.0,
      dt
    );
    domeMat.uniforms.uAudioRms.value = THREE.MathUtils.damp(
      domeMat.uniforms.uAudioRms.value,
      fm.rms,
      8.0,
      dt
    );

    sentimentPhaseRef.current += dt * sentiment.motionSpeed * (1 + fm.rms * 0.8);
    domeMat.uniforms.uTime.value = sentimentPhaseRef.current;

    // Unified single-owner scene exponential fog cross-fade (weather + sentiment)
    targetFog.copy(targetSecondary).multiplyScalar(0.38).lerp(weatherFogCol, 0.72);
    if (w.lightningFlash > 0.005) {
      targetFog.lerp(flashCol, w.lightningFlash * 0.14);
    }
    fogColorRef.current.lerp(targetFog, lerpRate);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(fogColorRef.current);
      // Lower fog when full 360 image/video skybox is active so horizon remains crisp
      const skyboxFogFactor = skyboxState.skyboxMode !== 'shader-ambient' ? 0.28 : 1.0;
      scene.fog.density = THREE.MathUtils.damp(
        scene.fog.density,
        (weatherFogDensity + (1 - sentiment.arousal) * 0.004) * skyboxFogFactor,
        3.2,
        dt
      );
    }

    if (haloRef.current) {
      haloRef.current.rotation.z = sentimentPhaseRef.current * 0.22;
      haloRef.current.rotation.x = Math.PI * 0.42 + Math.sin(sentimentPhaseRef.current * 0.35) * 0.14;
      haloMat.color.lerp(targetAccent, lerpRate);
      haloMat.opacity = THREE.MathUtils.damp(
        haloMat.opacity,
        0.2 + sentiment.arousal * 0.35 + fm.rms * 0.3,
        6.0,
        dt
      );
    }
  });

  const inCanvasQuote =
    sentiment.aiVoiceTranscription.length > 120
      ? `${sentiment.aiVoiceTranscription.slice(0, 117)}...`
      : sentiment.aiVoiceTranscription;

  return (
    <group>
      {/* Dynamic AI Sentiment & 360 Media Projection Skybox Sphere */}
      <mesh geometry={domeGeo} material={domeMat} renderOrder={-10} />

      {/* Equatorial Sentiment Movement Halo */}
      <mesh ref={haloRef} geometry={haloGeo} material={haloMat} />

      {/* Direct In-Canvas AI Voice Transcription Projection */}
      <Text
        position={[0, -4.95, -2.2]}
        maxWidth={11}
        fontSize={0.24}
        lineHeight={1.35}
        textAlign="center"
        anchorX="center"
        anchorY="middle"
        color={sentiment.accentHex}
        outlineWidth={0.014}
        outlineColor="#020408"
      >
        {`[${sentiment.emotion.toUpperCase()}] ${inCanvasQuote}`}
      </Text>
    </group>
  );
}
