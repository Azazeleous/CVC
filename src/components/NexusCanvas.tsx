import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { FlyControls } from './FlyControls';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HashNumeralParticles } from './HashNumeralParticles';
import { SlinkyTorsionTube } from './SlinkyTorsionTube';
import { BeadedBraidedInfinityChain } from './BeadedBraidedInfinityChain';
import { TorsionTensorFieldPlot } from './TorsionTensorFieldPlot';
import { SphereglobusTelecomCore } from './SphereglobusTelecomCore';
import { D3CollisionHeatmapMesh } from './D3CollisionHeatmapMesh';
import { StratosphereSatcomDebrisSystem } from './StratosphereSatcomDebrisSystem';
import { OtaecosonarAnalyzer } from './OtaecosonarAnalyzer';
import { SentimentBackgroundRenderer } from './SentimentBackgroundRenderer';
import { QuantumHashMonitor } from './QuantumHashMonitor';
import { SpaceSeaFloorEngrams } from './SpaceSeaFloorEngrams';
import {
  QuadrantSunMoonOrbital,
  SurroundingOceanWeatherEnvironment,
} from './OceanWeatherEnvironment';
import { PearlOasisOriginCore } from './PearlOasisOriginCore';
import { GoldenSpacetimeBridge } from './GoldenSpacetimeBridge';
import { SpatialTotientAtlas3D } from './SpatialTotientAtlas3D';
import { AffineTorusWebGLProjection } from './AffineTorusWebGLProjection';
import { SpatialRenderObjectArray } from './SpatialRenderObjectArray';
import { quantumHashMonitorBus } from '../modules/QuantumHashMonitorBus';
import { sphericalLatticeStreamBus } from '../modules/SphericalLatticeStreamBus';
import { spatialProjectionBus, type CameraViewMode } from '../modules/SpatialProjectionBus';
import { terminalVisualBus } from '../modules/TerminalVisualBus';
import {
  WEATHER_PRESETS,
  weatherEnvironmentBus,
  type WeatherEnvironmentState,
  type WeatherPresetId,
} from '../modules/WeatherEnvironmentBus';
import { useMiningEngine } from '../hooks/useMiningEngine';
import { useModularPacking } from '../hooks/useModularPacking';

const HUE_COUNT = 360;
const DEPTH_LAYERS = 14;
const NODES_PER_SPIRAL = HUE_COUNT * DEPTH_LAYERS; // 5,040 per coaxial spiral
const WAVE_SEGMENTS = 512;

const OBLONG_MAJOR_RADIUS = 6.15;
const OBLONG_MINOR_RADIUS = 4.75;
const OBLONG_TILT_RAD = (22 * Math.PI) / 180;
const OBLONG_ORBIT_SPEED = 0.36;

type QuadrantMotionMode = 'frozen' | 'oblong-primary' | 'oblong-mirrored';

function SceneEnvironmentSetup() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return null;
}

function SpatialProjectionCameraRig() {
  const { camera } = useThree();
  const animRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    lookAt: THREE.Vector3;
    remainingSec: number;
  }>({
    active: false,
    targetPos: new THREE.Vector3(0, 1.2, 12.8),
    lookAt: new THREE.Vector3(0, 0.2, 0),
    remainingSec: 0,
  });

  useEffect(() => {
    let lastNonce = spatialProjectionBus.getState().cameraRequestNonce;
    return spatialProjectionBus.subscribe(() => {
      const s = spatialProjectionBus.getState();
      if (s.cameraRequestNonce === lastNonce) return;
      lastNonce = s.cameraRequestNonce;

      if (s.focusPosition) {
        const fx = s.focusPosition[0];
        const fy = s.focusPosition[1];
        const fz = s.focusPosition[2];
        animRef.current.targetPos.set(fx * 0.32, fy * 0.35 + 0.5, fz * 0.32);
        animRef.current.lookAt.set(fx, fy, fz);
      } else if (s.cameraViewMode === 'first-person-gimbal') {
        animRef.current.targetPos.set(0, 0.45, 0.35);
        animRef.current.lookAt.set(0, 0.45, -8);
      } else if (s.cameraViewMode === 'third-person-gimbal') {
        animRef.current.targetPos.set(0, 3.6, 15.2);
        animRef.current.lookAt.set(0, 0.4, 0);
      } else {
        animRef.current.targetPos.set(0, 1.2, 12.8);
        animRef.current.lookAt.set(0, 0.2, 0);
      }
      animRef.current.active = true;
      animRef.current.remainingSec = 1.1;
    });
  }, []);

  useFrame((_, delta) => {
    const anim = animRef.current;
    if (!anim.active) return;
    const dt = Math.min(0.08, delta);
    const alpha = 1 - Math.exp(-5.0 * dt);
    camera.position.lerp(anim.targetPos, alpha);
    camera.lookAt(anim.lookAt);
    anim.remainingSec -= dt;
    if (anim.remainingSec <= 0 || camera.position.distanceTo(anim.targetPos) < 0.04) {
      anim.active = false;
    }
  });

  return null;
}

function MirroredOblongOrbitTracks() {
  const { primaryLine, mirroredLine, primaryGeo, mirroredGeo, primaryMat, mirroredMat } =
    useMemo(() => {
      const steps = 160;
      const sinT = Math.sin(OBLONG_TILT_RAD);
      const cosT = Math.cos(OBLONG_TILT_RAD);
      const ptsA: THREE.Vector3[] = [];
      const ptsB: THREE.Vector3[] = [];
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        ptsA.push(
          new THREE.Vector3(
            OBLONG_MAJOR_RADIUS * sinT * c,
            OBLONG_MAJOR_RADIUS * cosT * c,
            OBLONG_MINOR_RADIUS * s
          )
        );
        ptsB.push(
          new THREE.Vector3(
            -OBLONG_MAJOR_RADIUS * sinT * c,
            OBLONG_MAJOR_RADIUS * cosT * c,
            -OBLONG_MINOR_RADIUS * s
          )
        );
      }
      const gA = new THREE.BufferGeometry().setFromPoints(ptsA);
      const gB = new THREE.BufferGeometry().setFromPoints(ptsB);
      const mA = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
      });
      const mB = new THREE.LineBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
      });
      return {
        primaryGeo: gA,
        mirroredGeo: gB,
        primaryMat: mA,
        mirroredMat: mB,
        primaryLine: new THREE.Line(gA, mA),
        mirroredLine: new THREE.Line(gB, mB),
      };
    }, []);

  useEffect(() => {
    return () => {
      primaryGeo.dispose();
      mirroredGeo.dispose();
      primaryMat.dispose();
      mirroredMat.dispose();
    };
  }, [primaryGeo, mirroredGeo, primaryMat, mirroredMat]);

  return (
    <group name="mirrored-oblong-orbital-tracks">
      <primitive object={primaryLine} />
      <primitive object={mirroredLine} />
    </group>
  );
}

function OrbitingQuadrant({
  quadId,
  baseAngle,
  motionMode,
  frozenPosition,
  isPrimary,
  sierpinski4DEnabled,
}: {
  quadId: 'A' | 'B' | 'C' | 'D';
  baseAngle: number;
  motionMode: QuadrantMotionMode;
  frozenPosition?: readonly [number, number, number];
  isPrimary: boolean;
  sierpinski4DEnabled: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;

    if (motionMode === 'frozen') {
      if (frozenPosition) {
        groupRef.current.position.set(frozenPosition[0], frozenPosition[1], frozenPosition[2]);
      }
      return;
    }

    const t = state.clock.getElapsedTime() * OBLONG_ORBIT_SPEED + baseAngle;
    const sinTilt = Math.sin(OBLONG_TILT_RAD);
    const cosTilt = Math.cos(OBLONG_TILT_RAD);

    if (motionMode === 'oblong-primary') {
      // Oblong circular spherical path tilted +22° around the central globe structure
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = OBLONG_MAJOR_RADIUS * sinTilt * c;
      const y = OBLONG_MAJOR_RADIUS * cosTilt * c;
      const z = OBLONG_MINOR_RADIUS * s;
      groupRef.current.position.set(x, y, z);
      groupRef.current.rotation.y = t * 0.55;
      groupRef.current.rotation.z = sinTilt * 0.35;
    } else {
      // Exact spatial mirror (-22° tilt, counter-directional -t with pi/2 quadrature phase)
      // Guarantees minimum separation >= 7.47 units between B & C and >= 6.59 units from frozen A & D
      const tau = -t + Math.PI * 0.5;
      const c = Math.cos(tau);
      const s = Math.sin(tau);
      const x = -OBLONG_MAJOR_RADIUS * sinTilt * c;
      const y = OBLONG_MAJOR_RADIUS * cosTilt * c;
      const z = -OBLONG_MINOR_RADIUS * s;
      groupRef.current.position.set(x, y, z);
      groupRef.current.rotation.y = -t * 0.55;
      groupRef.current.rotation.z = -sinTilt * 0.35;
    }
  });

  return (
    <group
      ref={groupRef}
      position={frozenPosition ? [frozenPosition[0], frozenPosition[1], frozenPosition[2]] : [0, 0, 0]}
      scale={0.44}
    >
      <CoaxialFmSpiralField
        sierpinski4DEnabled={sierpinski4DEnabled}
        quadrantId={quadId}
        phaseOffset={baseAngle}
        isPrimaryQuadrant={isPrimary}
      />
    </group>
  );
}

function CoaxialFmSpiralField({
  sierpinski4DEnabled,
  quadrantId,
  phaseOffset,
  isPrimaryQuadrant,
}: {
  sierpinski4DEnabled: boolean;
  quadrantId: 'A' | 'B' | 'C' | 'D';
  phaseOffset: number;
  isPrimaryQuadrant: boolean;
}) {
  const dataPoints = useMiningEngine('97152');
  const { engine } = useP2PAudioFM();

  const forwardMeshRef = useRef<THREE.InstancedMesh>(null);
  const inverseMeshRef = useRef<THREE.InstancedMesh>(null);
  const waveLineRef = useRef<THREE.Line>(null);

  const latestMiningRef = useRef({ id: 0, hash: '000000000000' });

  useEffect(() => {
    if (dataPoints.length > 0) {
      const latest = dataPoints[dataPoints.length - 1];
      latestMiningRef.current = {
        id: typeof latest?.id === 'number' ? latest.id : latestMiningRef.current.id + 1,
        hash: typeof latest?.hash === 'string' ? latest.hash : '97152a3b4c5d',
      };
      if (isPrimaryQuadrant) {
        engine.updateMiningModulation(latestMiningRef.current.hash, latestMiningRef.current.id);
        sphericalLatticeStreamBus.updateHashStream(latestMiningRef.current.hash);
      }
    }
  }, [dataPoints, engine, isPrimaryQuadrant]);

  const { dummy, tmpColor, sphereGeo, forwardMat, inverseMat, waveGeo, waveMat } =
    useMemo(() => {
      const d = new THREE.Object3D();
      const c = new THREE.Color();
      const geo = new THREE.SphereGeometry(0.022, 6, 6);
      const fMat = new THREE.MeshBasicMaterial({ toneMapped: false });
      const iMat = new THREE.MeshBasicMaterial({ toneMapped: false });

      const wGeo = new THREE.BufferGeometry();
      const wPos = new Float32Array(WAVE_SEGMENTS * 3);
      wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
      const wColors = new Float32Array(WAVE_SEGMENTS * 3);
      for (let i = 0; i < WAVE_SEGMENTS; i++) {
        c.setHSL(i / WAVE_SEGMENTS, 1.0, 0.55);
        wColors[i * 3] = c.r;
        wColors[i * 3 + 1] = c.g;
        wColors[i * 3 + 2] = c.b;
      }
      wGeo.setAttribute('color', new THREE.BufferAttribute(wColors, 3));
      const wMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      });

      return {
        dummy: d,
        tmpColor: c,
        sphereGeo: geo,
        forwardMat: fMat,
        inverseMat: iMat,
        waveGeo: wGeo,
        waveMat: wMat,
      };
    }, []);

  useEffect(() => {
    return () => {
      sphereGeo.dispose();
      forwardMat.dispose();
      inverseMat.dispose();
      waveGeo.dispose();
      waveMat.dispose();
    };
  }, [sphereGeo, forwardMat, inverseMat, waveGeo, waveMat]);

  useFrame((state) => {
    const fMesh = forwardMeshRef.current;
    const iMesh = inverseMeshRef.current;
    if (!fMesh || !iMesh) return;

    const elapsed = state.clock.getElapsedTime();
    // 3 gradients per second (3 Hz stepped/continuous phase)
    const hueShift = (elapsed * 3) / HUE_COUNT;

    const fm = engine.sampleRealtimeMetrics();
    const freqNorm = (fm.frequencyMHz - 87.5) / (108.0 - 87.5); // 0..1 across FM band
    const carrierTwist = 0.8 + freqNorm * 2.4;
    const audioBoost = fm.active ? 1 + fm.rms * 2.2 : 1;
    const miningSeed = (latestMiningRef.current.id % 360) * 0.017453;

    let idx = 0;
    for (let layer = 0; layer < DEPTH_LAYERS; layer++) {
      const layerFrac = layer / DEPTH_LAYERS;
      const zBase = (layer - DEPTH_LAYERS * 0.5) * 0.42;

      for (let h = 0; h < HUE_COUNT; h++) {
        const angleBase = (h / HUE_COUNT) * Math.PI * 2;
        const specBin = fm.spectrum[(h + layer * 7) % fm.spectrum.length] / 255;
        const waveSample = fm.waveform[h % fm.waveform.length] || 0;

        // Forward coaxial spiral (increasing inclination & hue)
        const rForward =
          (1.25 + layerFrac * 2.2 + specBin * 0.95 * audioBoost) *
          (1 + 0.08 * Math.sin(angleBase * 3 + elapsed * 1.4));
        const thetaF =
          angleBase + elapsed * 0.35 + layerFrac * carrierTwist + miningSeed;
        const yF =
          Math.sin(thetaF * 2 + layerFrac * Math.PI) * (0.45 + fm.bass * 0.9) +
          waveSample * 0.65;

        dummy.position.set(
          Math.cos(thetaF) * rForward,
          yF,
          zBase + Math.sin(thetaF) * rForward * 0.35
        );
        const sF = 0.75 + specBin * 0.85 + fm.rms * 0.6;
        dummy.scale.setScalar(sF);
        dummy.updateMatrix();
        fMesh.setMatrixAt(idx, dummy.matrix);

        const hueF = (((h / HUE_COUNT + hueShift + layerFrac * 0.15) % 1) + 1) % 1;
        tmpColor.setHSL(hueF, 1.0, 0.48 + specBin * 0.25);
        fMesh.setColorAt(idx, tmpColor);

        // Inverse coaxial opposing mirror spiral (opposing direction, opposing inclination & hue)
        const rInverse =
          (0.95 + (1 - layerFrac) * 2.1 + specBin * 0.85 * audioBoost) *
          (1 + 0.08 * Math.cos(angleBase * 3 - elapsed * 1.4));
        const thetaI =
          -angleBase - elapsed * 0.35 - layerFrac * carrierTwist - miningSeed;
        const yI =
          -Math.sin(thetaI * 2 - layerFrac * Math.PI) * (0.45 + fm.high * 0.9) -
          waveSample * 0.65;

        dummy.position.set(
          Math.cos(thetaI) * rInverse,
          yI,
          -zBase + Math.sin(thetaI) * rInverse * 0.35
        );
        const sI = 0.75 + specBin * 0.85 + fm.mid * 0.6;
        dummy.scale.setScalar(sI);
        dummy.updateMatrix();
        iMesh.setMatrixAt(idx, dummy.matrix);

        const hueI = (((1 - h / HUE_COUNT - hueShift - layerFrac * 0.15) % 1) + 1) % 1;
        tmpColor.setHSL(hueI, 1.0, 0.48 + specBin * 0.25);
        iMesh.setColorAt(idx, tmpColor);

        idx++;
      }
    }

    fMesh.instanceMatrix.needsUpdate = true;
    if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
    iMesh.instanceMatrix.needsUpdate = true;
    if (iMesh.instanceColor) iMesh.instanceColor.needsUpdate = true;

    // Update 3D FM Carrier Waveform Ring in space
    if (waveLineRef.current) {
      const posAttr = waveGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = waveGeo.getAttribute('color') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const cArr = colAttr.array as Float32Array;
      const ringRadius = 3.85 + fm.carrierDeviation * 0.8;

      for (let i = 0; i < WAVE_SEGMENTS; i++) {
        const a = (i / WAVE_SEGMENTS) * Math.PI * 2;
        const w = fm.waveform[i % fm.waveform.length] || 0;
        const fmMod = fm.active
          ? w * 1.35
          : Math.sin(a * (6 + freqNorm * 14) + elapsed * 4) * 0.12;
        const r = ringRadius + fmMod;
        arr[i * 3] = Math.cos(a) * r;
        arr[i * 3 + 1] = Math.sin(a) * r;
        arr[i * 3 + 2] = Math.sin(a * 4 - elapsed * 2) * (0.2 + fm.rms * 1.4);

        const hueW = (((i / WAVE_SEGMENTS + hueShift) % 1) + 1) % 1;
        tmpColor.setHSL(hueW, 1.0, fm.transmitting ? 0.62 : 0.48);
        cArr[i * 3] = tmpColor.r;
        cArr[i * 3 + 1] = tmpColor.g;
        cArr[i * 3 + 2] = tmpColor.b;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }
  });

  const waveLineObj = useMemo(() => new THREE.Line(waveGeo, waveMat), [waveGeo, waveMat]);

  return (
    <group>
      <instancedMesh
        ref={forwardMeshRef}
        args={[sphereGeo, forwardMat, NODES_PER_SPIRAL]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={inverseMeshRef}
        args={[sphereGeo, inverseMat, NODES_PER_SPIRAL]}
        frustumCulled={false}
      />
      <primitive object={waveLineObj} ref={waveLineRef} />
      <HashNumeralParticles />
      <SlinkyTorsionTube />
      <BeadedBraidedInfinityChain
        sierpinski4DEnabled={sierpinski4DEnabled}
        isPrimaryQuadrant={isPrimaryQuadrant}
      />
      <QuantumHashMonitor isPrimaryQuadrant={isPrimaryQuadrant} />
      <TorsionTensorFieldPlot />
      <SphereglobusTelecomCore phaseOffset={phaseOffset} />
      <D3CollisionHeatmapMesh />
      <QuadrantSunMoonOrbital quadrantId={quadrantId} phaseOffset={phaseOffset} />
      <RippleRings />
    </group>
  );
}

const MAX_RIPPLES = 10;

interface ImperativeRipple {
  active: boolean;
  radius: number;
  opacity: number;
  isPrime: boolean;
}

function RippleRings() {
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const matRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const cursorRef = useRef(0);

  const { pool, ringGeos, primeColor, hashColor } = useMemo(() => {
    const items: ImperativeRipple[] = Array.from({ length: MAX_RIPPLES }, () => ({
      active: false,
      radius: 0.5,
      opacity: 0,
      isPrime: false,
    }));
    const geo = new THREE.RingGeometry(0.92, 1.0, 48);
    return {
      pool: items,
      ringGeos: geo,
      primeColor: new THREE.Color('#f59e0b'),
      hashColor: new THREE.Color('#00ffcc'),
    };
  }, []);

  useEffect(() => {
    const handleRipple = (e: Event) => {
      const customEvent = e as CustomEvent;
      const type = customEvent.detail?.type || 'hash';
      const idx = cursorRef.current % MAX_RIPPLES;
      cursorRef.current = (cursorRef.current + 1) % MAX_RIPPLES;
      const slot = pool[idx];
      slot.active = true;
      slot.radius = 0.5;
      slot.opacity = 1.0;
      slot.isPrime = type === 'prime';
    };

    window.addEventListener('nexus-ripple', handleRipple);
    return () => {
      window.removeEventListener('nexus-ripple', handleRipple);
      ringGeos.dispose();
    };
  }, [pool, ringGeos]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const slot = pool[i];
      const mesh = meshRefs.current[i];
      const mat = matRefs.current[i];
      if (!mesh || !mat) continue;

      if (!slot.active) {
        mesh.visible = false;
        continue;
      }

      slot.radius += dt * 3.5;
      slot.opacity -= dt * 0.6;
      if (slot.opacity <= 0) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      mesh.scale.setScalar(slot.radius);
      mat.opacity = slot.opacity;
      mat.color.copy(slot.isPrime ? primeColor : hashColor);
    }
  });

  return (
    <group>
      {pool.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          visible={false}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={ringGeos}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[i] = el;
            }}
            color="#00ffcc"
            transparent={true}
            opacity={0}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function WeatherPresetControl() {
  const [weatherState, setWeatherState] = useState<WeatherEnvironmentState>(() =>
    weatherEnvironmentBus.getState()
  );

  useEffect(() => {
    return weatherEnvironmentBus.subscribe(() => {
      setWeatherState(weatherEnvironmentBus.getState());
    });
  }, []);

  return (
    <div
      onDoubleClick={() => {
        weatherEnvironmentBus.cyclePresetOnDoubleClick();
      }}
      title="Double-click to cycle Weather Environment Preset (Night Ocean Storms · Oceans Bright Rain · Solar Eclipse at Sea)"
      className={`fixed top-4 right-14 z-30 flex flex-col gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-950/90 border text-slate-100 shadow-[0_12px_36px_rgba(0,0,0,0.75)] select-none max-w-xs transition-colors duration-500 ${
        weatherState.presetId === 'solar_eclipse_at_sea'
          ? 'border-amber-400/45'
          : weatherState.presetId === 'oceans_bright_rain'
            ? 'border-sky-400/45'
            : 'border-cyan-400/35'
      }`}
    >
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold text-cyan-200 whitespace-nowrap">
          {weatherState.preset.label}
        </span>
        <span className="text-[11px] font-mono text-amber-300 tabular-nums whitespace-nowrap">
          {weatherState.formattedClock} · {weatherState.isDaytime ? 'Day' : 'Night'}
        </span>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-300 font-mono tabular-nums whitespace-nowrap">
        <span>
          {weatherState.moonPhaseName} ({weatherState.moonIlluminationPct}%)
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="text-emerald-300">FM Pulse {weatherState.fmSignalHealthPct}%</span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="text-cyan-300">
          {weatherState.isTransitioning
            ? `Blend ${Math.round(weatherState.transitionProgress * 100)}%`
            : 'Quad A·B·C·D'}
        </span>
      </div>

      <div className="flex items-center gap-1 pt-0.5">
        {(Object.keys(WEATHER_PRESETS) as WeatherPresetId[]).map((pid) => {
          const p = WEATHER_PRESETS[pid];
          const active = weatherState.presetId === pid;
          return (
            <button
              key={pid}
              type="button"
              onClick={() => weatherEnvironmentBus.setPreset(pid, true)}
              className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer whitespace-nowrap transition-colors duration-500 ${
                active
                  ? pid === 'solar_eclipse_at_sea'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                    : pid === 'oceans_bright_rain'
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                      : 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white border border-white/10'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div
        aria-hidden="true"
        className={`w-full h-0.5 rounded-full bg-slate-800/90 overflow-hidden transition-opacity duration-500 ${
          weatherState.isTransitioning ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className={`h-full transition-[width,background-color] duration-150 ${
            weatherState.presetId === 'solar_eclipse_at_sea'
              ? 'bg-amber-400'
              : weatherState.presetId === 'oceans_bright_rain'
                ? 'bg-sky-400'
                : 'bg-cyan-400'
          }`}
          style={{ width: `${Math.round(weatherState.transitionProgress * 100)}%` }}
        />
      </div>
    </div>
  );
}

function SpatialViewportControls({
  sierpinski4DEnabled,
  onToggleSierpinski,
  onOpenSeedStudio,
}: {
  sierpinski4DEnabled: boolean;
  onToggleSierpinski: () => void;
  onOpenSeedStudio?: () => void;
}) {
  const {
    otaecoSonarEnabled,
    toggleOtaecoSonar,
    mappedCarrierMHz,
    soundBankHz,
  } = useP2PAudioFM();
  const {
    midPanelStates,
    touchMidPanel,
    setMidPanelHeld,
  } = useModularPacking();
  const spatialState = midPanelStates['center-spatial-hud'];
  const [qhmEnabled, setQhmEnabled] = useState(() => quantumHashMonitorBus.isMonitorEnabled());
  const [qhmExpScale, setQhmExpScale] = useState(
    () => quantumHashMonitorBus.getState().dbMetrics.exponentialFactor
  );
  const [latticeSnap, setLatticeSnap] = useState(() => sphericalLatticeStreamBus.getSnapshot());
  const [projSnap, setProjSnap] = useState(() => spatialProjectionBus.getState());

  useEffect(() => {
    void quantumHashMonitorBus.ensureStarted();
    const unsubQhm = quantumHashMonitorBus.subscribe(() => {
      const s = quantumHashMonitorBus.getState();
      setQhmEnabled(s.monitorEnabled);
      setQhmExpScale(s.dbMetrics.exponentialFactor);
    });
    const unsubLattice = sphericalLatticeStreamBus.subscribe(() => {
      setLatticeSnap(sphericalLatticeStreamBus.getSnapshot());
    });
    const unsubProj = spatialProjectionBus.subscribe(() => {
      setProjSnap(spatialProjectionBus.getState());
    });
    return () => {
      unsubQhm();
      unsubLattice();
      unsubProj();
    };
  }, []);

  const cycleCameraView = () => {
    const order: CameraViewMode[] = ['default-stage', 'first-person-gimbal', 'third-person-gimbal'];
    const next = order[(order.indexOf(projSnap.cameraViewMode) + 1) % order.length];
    spatialProjectionBus.setCameraViewMode(next);
  };

  return (
    <div
      onMouseEnter={() => setMidPanelHeld('center-spatial-hud', true)}
      onMouseLeave={() => setMidPanelHeld('center-spatial-hud', false)}
      onPointerDown={() => touchMidPanel('center-spatial-hud')}
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-2 transition-all duration-700 ${
        spatialState === 'visible'
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 -translate-y-2 pointer-events-none'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          onToggleSierpinski();
        }}
        aria-pressed={sierpinski4DEnabled}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors bg-black/75 cursor-pointer ${
          sierpinski4DEnabled
            ? 'border-red-400/60 text-red-200 shadow-[0_0_20px_rgba(239,68,68,0.28)]'
            : 'border-white/15 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200'
        }`}
      >
        <span>{sierpinski4DEnabled ? '4D Sierpinski Shader On' : 'Enable 4D Sierpinski Shader'}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          void toggleOtaecoSonar();
        }}
        aria-pressed={otaecoSonarEnabled}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors bg-black/75 cursor-pointer tabular-nums ${
          otaecoSonarEnabled
            ? 'border-cyan-400/60 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.24)]'
            : 'border-white/15 text-slate-300 hover:border-cyan-400/50 hover:text-white'
        }`}
      >
        <span>{otaecoSonarEnabled ? 'Otaecosonar 963Hz On' : 'Enable Otaecosonar 963Hz'}</span>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <span className="font-mono text-amber-300">
          {mappedCarrierMHz.toFixed(2)} MHz / {soundBankHz.toFixed(0)} Hz
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          quantumHashMonitorBus.toggleMonitorEnabled();
        }}
        aria-pressed={qhmEnabled}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors bg-black/75 cursor-pointer tabular-nums ${
          qhmEnabled
            ? 'border-emerald-400/60 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.22)]'
            : 'border-white/15 text-slate-300 hover:border-emerald-400/50 hover:text-white'
        }`}
      >
        <span>{qhmEnabled ? 'Quantum Hash Monitor On' : 'Enable Quantum Hash Monitor'}</span>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <span className="font-mono text-emerald-300">{qhmExpScale.toFixed(2)}x DB</span>
      </button>

      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          const rndHex = Array.from({ length: 16 }, () =>
            Math.floor(Math.random() * 256)
              .toString(16)
              .padStart(2, '0')
          )
            .join('')
            .toUpperCase();
          sphericalLatticeStreamBus.triggerCryptoPulse(
            latticeSnap.packetSequence % 2 === 0 ? 'key' : 'packet',
            rndHex,
            `Interactive ${latticeSnap.packetSequence % 2 === 0 ? 'Key' : 'Packet'} #${latticeSnap.packetSequence + 1}`
          );
        }}
        title="Process cryptographic key/packet to trigger spherical square/triangle lattice transition & pulse"
        className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border border-cyan-400/45 text-cyan-100 hover:border-amber-400/60 hover:text-amber-100 transition-colors bg-black/75 cursor-pointer tabular-nums"
      >
        <span>Lattice Pulse</span>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <span className="font-mono text-cyan-300">■ {latticeSnap.squareCellCount}</span>
        <span className="font-mono text-violet-300">▲ {latticeSnap.triangleCellCount}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          spatialProjectionBus.toggleHideCentralGeometry();
        }}
        aria-pressed={projSnap.hideCentralGeometry}
        title="Hide central meshes while computations continue in the background to turn the entire viewport into a 360° projection skybox"
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors bg-black/75 cursor-pointer ${
          projSnap.hideCentralGeometry
            ? 'border-amber-400/60 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.25)]'
            : 'border-white/15 text-slate-200 hover:border-cyan-400/50 hover:text-white'
        }`}
      >
        <span>{projSnap.hideCentralGeometry ? 'Show Core Geometry' : 'Hide Core (360° Skybox)'}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          touchMidPanel('center-spatial-hud');
          cycleCameraView();
        }}
        title="Switch Omni-Gimbal perspective between Default Stage, First-Person POV, and Third-Person Stage"
        className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border border-white/15 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors bg-black/75 cursor-pointer"
      >
        <span>
          {projSnap.cameraViewMode === 'first-person-gimbal'
            ? 'POV: 1st-Person Gimbal'
            : projSnap.cameraViewMode === 'third-person-gimbal'
              ? 'POV: 3rd-Person Stage'
              : 'POV: Default Stage'}
        </span>
      </button>

      {onOpenSeedStudio && (
        <button
          type="button"
          onClick={() => {
            touchMidPanel('center-spatial-hud');
            onOpenSeedStudio();
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border border-cyan-400/55 text-cyan-200 hover:bg-cyan-500/20 transition-colors bg-black/80 cursor-pointer tabular-nums"
        >
          <span>AI Seed Studio</span>
          {projSnap.renderObjects.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono text-amber-300">{projSnap.renderObjects.length} Nodes</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

export function NexusCanvas({ onOpenSeedStudio }: { onOpenSeedStudio?: () => void }) {
  const { activateAudio } = useP2PAudioFM();
  const [sierpinski4DEnabled, setSierpinski4DEnabled] = useState(false);
  const [hideCentralGeometry, setHideCentralGeometry] = useState(
    () => spatialProjectionBus.getState().hideCentralGeometry
  );

  useEffect(() => {
    terminalVisualBus.registerSystemHooks({
      setSierpinskiEnabled: setSierpinski4DEnabled,
    });
    return spatialProjectionBus.subscribe(() => {
      setHideCentralGeometry(spatialProjectionBus.getState().hideCentralGeometry);
    });
  }, []);

  return (
    <div className="relative w-full h-full">
      <Canvas
        camera={{ position: [0, 1.2, 12.8], fov: 58 }}
        onPointerDown={() => {
          void activateAudio();
        }}
        onCreated={({ scene, gl }) => {
          scene.background = new THREE.Color('#000000');
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
          });
        }}
      >
        <SceneEnvironmentSetup />
        <SpatialProjectionCameraRig />
        <FlyControls />

        {/* Unconditional 360° Skybox Dome, Spatial RenderObject Array & Acoustic FFT */}
        <OtaecosonarAnalyzer />
        <SentimentBackgroundRenderer />
        <SpatialRenderObjectArray />

        {/* Central Volumetric Scene (non-destructive `hidden` toggle masks visual meshes while physics & mining continue computing) */}
        <group name="central-environment-core" visible={!hideCentralGeometry}>
          <SpaceSeaFloorEngrams />
          <SurroundingOceanWeatherEnvironment />
          <StratosphereSatcomDebrisSystem />

          {/* Center Origin [0,0,0]: The Pearl of The Oasis anchored to the Sierpinski origin core in ZWJ same-width space */}
          <PearlOasisOriginCore sierpinski4DEnabled={sierpinski4DEnabled} />

          {/* Spherical-Curvature 3D Radial-Rotational Hamiltonian Spiral & F_5520 Log-Pile Bridge */}
          <GoldenSpacetimeBridge />

          {/* In-Scene D3 Prism Totient Plots, Searchable Inner-Sphere Lat/Lon Index & Base-Floor Fractal Torus Atomic Sundial */}
          <SpatialTotientAtlas3D />

          {/* Generalized 3D Affine-Torus Epitrochoid Basis Vector Projection & Exact Poincare Ellipse */}
          <AffineTorusWebGLProjection />

          {/* Mirrored Oblong Circular Spherical Trajectory Guides around the Globe Structure */}
          <MirroredOblongOrbitTracks />

          {/* Paired Inverse Twins: A<->D (D frozen) & B<->C (B frozen); A & C traverse mirrored oblong spherical paths */}
          <OrbitingQuadrant
            quadId="A"
            baseAngle={0}
            motionMode="oblong-primary"
            isPrimary={true}
            sierpinski4DEnabled={sierpinski4DEnabled}
          />
          <OrbitingQuadrant
            quadId="B"
            baseAngle={0}
            motionMode="frozen"
            frozenPosition={[-5.6, 0, 0]}
            isPrimary={false}
            sierpinski4DEnabled={sierpinski4DEnabled}
          />
          <OrbitingQuadrant
            quadId="C"
            baseAngle={0}
            motionMode="oblong-mirrored"
            isPrimary={false}
            sierpinski4DEnabled={sierpinski4DEnabled}
          />
          <OrbitingQuadrant
            quadId="D"
            baseAngle={Math.PI}
            motionMode="frozen"
            frozenPosition={[5.6, 0, 0]}
            isPrimary={false}
            sierpinski4DEnabled={sierpinski4DEnabled}
          />
        </group>
      </Canvas>

      {/* Top-Right Double-Click Weather Environment Preset Control (Locked by default to Night Ocean Storms) */}
      <WeatherPresetControl />

      {/* Top Spatial Viewport Controls: fades cleanly after dwell idle into Side Pocket Door */}
      <SpatialViewportControls
        sierpinski4DEnabled={sierpinski4DEnabled}
        onToggleSierpinski={() => setSierpinski4DEnabled((prev) => !prev)}
        onOpenSeedStudio={onOpenSeedStudio}
      />
    </div>
  );
}
