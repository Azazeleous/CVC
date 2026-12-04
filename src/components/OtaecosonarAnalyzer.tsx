import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { INFINITY_BEAD_COUNT, nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import { SPHERE_RADIUS } from '../modules/QuantumDecryptionSyncEngine';

const SONAR_SEGMENTS = 128;
const PULSE_RING_COUNT = 3;
const PULSE_SEGMENTS = 96;
const ECHO_PIN_COUNT = 35;

export function OtaecosonarAnalyzer() {
  const { engine, otaecoSonarEnabled } = useP2PAudioFM();
  const groupRef = useRef<THREE.Group>(null);
  const echoPinsRef = useRef<THREE.InstancedMesh>(null);
  const sonarWaveRef = useRef<THREE.Line>(null);
  const pulseRing0Ref = useRef<THREE.Line>(null);
  const pulseRing1Ref = useRef<THREE.Line>(null);
  const pulseRing2Ref = useRef<THREE.Line>(null);

  const smoothEnergyRef = useRef(0);
  const smoothWedgeRef = useRef(0);
  const hasPrevRef = useRef(false);

  const {
    waveGeo,
    waveMat,
    waveObj,
    pulseGeos,
    pulseMats,
    pulseObjs,
    pinGeo,
    pinMat,
    prevBeadPos,
    sectorEnergy,
    pinAmps,
    dummy,
    tmpColor,
  } = useMemo(() => {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((SONAR_SEGMENTS + 1) * 3), 3)
    );
    wGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array((SONAR_SEGMENTS + 1) * 3), 3)
    );
    const wMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const wObj = new THREE.Line(wGeo, wMat);

    const pGeos: THREE.BufferGeometry[] = [];
    const pMats: THREE.LineBasicMaterial[] = [];
    const pObjs: THREE.Line[] = [];

    for (let r = 0; r < PULSE_RING_COUNT; r++) {
      const pg = new THREE.BufferGeometry();
      const arr = new Float32Array((PULSE_SEGMENTS + 1) * 3);
      for (let i = 0; i <= PULSE_SEGMENTS; i++) {
        const a = (i / PULSE_SEGMENTS) * Math.PI * 2;
        arr[i * 3] = Math.cos(a);
        arr[i * 3 + 1] = 0;
        arr[i * 3 + 2] = Math.sin(a);
      }
      pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pm = new THREE.LineBasicMaterial({
        color: r === 1 ? 0xef4444 : 0x22d3ee,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      pGeos.push(pg);
      pMats.push(pm);
      pObjs.push(new THREE.Line(pg, pm));
    }

    const pnGeo = new THREE.OctahedronGeometry(0.085, 0);
    const pnMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    });

    return {
      waveGeo: wGeo,
      waveMat: wMat,
      waveObj: wObj,
      pulseGeos: pGeos,
      pulseMats: pMats,
      pulseObjs: pObjs,
      pinGeo: pnGeo,
      pinMat: pnMat,
      prevBeadPos: new Float32Array(INFINITY_BEAD_COUNT * 3),
      sectorEnergy: new Float32Array(SONAR_SEGMENTS),
      pinAmps: new Float32Array(ECHO_PIN_COUNT),
      dummy: new THREE.Object3D(),
      tmpColor: new THREE.Color(),
    };
  }, []);

  useEffect(() => {
    return () => {
      waveGeo.dispose();
      waveMat.dispose();
      for (let i = 0; i < pulseGeos.length; i++) {
        pulseGeos[i].dispose();
        pulseMats[i].dispose();
      }
      pinGeo.dispose();
      pinMat.dispose();
    };
  }, [waveGeo, waveMat, pulseGeos, pulseMats, pinGeo, pinMat]);

  useFrame((state, delta) => {
    const dt = Math.max(0.004, Math.min(0.1, delta));
    const time = state.clock.getElapsedTime();
    const beadPos = nexusNodeTunnelBus.getLiveBeadPositions();
    const orbs = nexusNodeTunnelBus.getOrbs();
    const fm = engine.sampleRealtimeMetrics();
    const innerTargetR = SPHERE_RADIUS * 0.88;

    sectorEnergy.fill(0);
    let totalVel = 0;
    let peakDisplace = 0;
    let meshCollisionAccum = 0;
    let wedgeAccum = 0;
    let weightedPanX = 0;
    let weightSum = 0;

    if (!hasPrevRef.current) {
      prevBeadPos.set(beadPos);
      hasPrevRef.current = true;
    }

    for (let i = 0; i < INFINITY_BEAD_COUNT; i++) {
      const i3 = i * 3;
      const bx = beadPos[i3];
      const by = beadPos[i3 + 1];
      const bz = beadPos[i3 + 2];

      const dx = bx - prevBeadPos[i3];
      const dy = by - prevBeadPos[i3 + 1];
      const dz = bz - prevBeadPos[i3 + 2];
      prevBeadPos[i3] = bx;
      prevBeadPos[i3 + 1] = by;
      prevBeadPos[i3 + 2] = bz;

      const vel = Math.sqrt(dx * dx + dy * dy + dz * dz) / dt;
      totalVel += vel;
      if (vel > peakDisplace) peakDisplace = vel;

      const rMag = Math.sqrt(bx * bx + by * by + bz * bz);
      const meshProximity = Math.max(0, 1 - Math.abs(rMag - innerTargetR) * 0.85);
      const gateWeight = i < orbs.length && orbs[i].gateOpen ? 1.0 : 0.35;
      const interaction = meshProximity * gateWeight * (0.4 + Math.min(1.2, vel * 0.16));

      meshCollisionAccum += interaction;
      if (i >= 210 && i < 245) {
        wedgeAccum += interaction;
      }

      const angle = Math.atan2(bz, bx);
      const normA = (angle + Math.PI) / (Math.PI * 2);
      const sectorIdx = Math.min(
        SONAR_SEGMENTS - 1,
        Math.max(0, Math.floor(normA * SONAR_SEGMENTS))
      );
      sectorEnergy[sectorIdx] += interaction;

      weightedPanX += (bx / SPHERE_RADIUS) * interaction;
      weightSum += interaction;
    }

    const meanVelocityNorm = Math.min(1.4, totalVel / (INFINITY_BEAD_COUNT * 2.8));
    const meshCollisionEnergy = Math.min(1, meshCollisionAccum / (INFINITY_BEAD_COUNT * 0.38));
    const wedgeResonance = Math.min(1, wedgeAccum / 14.0);
    const azimuthPan = weightSum > 0.001 ? weightedPanX / weightSum : 0;

    smoothEnergyRef.current = THREE.MathUtils.damp(
      smoothEnergyRef.current,
      meshCollisionEnergy,
      7.5,
      dt
    );
    smoothWedgeRef.current = THREE.MathUtils.damp(
      smoothWedgeRef.current,
      wedgeResonance,
      7.5,
      dt
    );

    engine.updateOtaecoSonarInteraction({
      meanVelocity: meanVelocityNorm,
      peakDisplace,
      meshCollisionEnergy: smoothEnergyRef.current,
      wedgeResonance: smoothWedgeRef.current,
      azimuthPan,
    });

    if (groupRef.current) {
      groupRef.current.visible = otaecoSonarEnabled;
    }
    if (!otaecoSonarEnabled) return;

    // Update 128-point Equatorial Otaecosonar Standing-Wave Loop
    if (sonarWaveRef.current) {
      const posAttr = waveGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = waveGeo.getAttribute('color') as THREE.BufferAttribute;
      const pArr = posAttr.array as Float32Array;
      const cArr = colAttr.array as Float32Array;
      const baseR = SPHERE_RADIUS * 1.07;

      for (let s = 0; s <= SONAR_SEGMENTS; s++) {
        const idx = s % SONAR_SEGMENTS;
        const angle = (idx / SONAR_SEGMENTS) * Math.PI * 2;
        const specVal = fm.spectrum[idx % fm.spectrum.length] / 255;
        const beadMod = Math.min(1.2, sectorEnergy[idx] * 0.28);
        const carrierRipple =
          Math.sin(angle * 12 + time * 5.2) * (0.08 + smoothEnergyRef.current * 0.28);

        const r = baseR + beadMod * 0.55 + specVal * 0.65 + carrierRipple;
        const y =
          Math.sin(angle * 6 - time * 2.4) * (0.12 + smoothWedgeRef.current * 0.38) +
          (fm.waveform[idx % fm.waveform.length] || 0) * 0.45;

        pArr[s * 3] = Math.cos(angle) * r;
        pArr[s * 3 + 1] = y;
        pArr[s * 3 + 2] = Math.sin(angle) * r;

        const heat = Math.min(1, beadMod * 0.7 + specVal * 0.4 + smoothWedgeRef.current * 0.35);
        tmpColor.setHSL(0.52 - heat * 0.48, 1.0, 0.54 + heat * 0.14);
        cArr[s * 3] = tmpColor.r;
        cArr[s * 3 + 1] = tmpColor.g;
        cArr[s * 3 + 2] = tmpColor.b;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    // Update 3 Concentric 963 Hz Acoustic Sonar Pulse Wavefronts
    const ringRefs = [pulseRing0Ref.current, pulseRing1Ref.current, pulseRing2Ref.current];
    for (let r = 0; r < PULSE_RING_COUNT; r++) {
      const ring = ringRefs[r];
      if (!ring) continue;
      const phase = (time * (0.45 + smoothEnergyRef.current * 0.45) + r / PULSE_RING_COUNT) % 1;
      const radiusScale = SPHERE_RADIUS * (0.35 + phase * 0.92);
      ring.scale.setScalar(radiusScale);
      ring.rotation.y = time * (r % 2 === 0 ? 0.28 : -0.22);
      ring.rotation.z = Math.sin(time * 0.6 + r) * 0.14;
      pulseMats[r].opacity = (1 - phase) * (0.28 + smoothEnergyRef.current * 0.55);
    }

    // Update 35 Instanced Bead-Mesh Contact Echo Pins (280 beads sampled every 8th bead)
    const pinsMesh = echoPinsRef.current;
    if (pinsMesh) {
      for (let p = 0; p < ECHO_PIN_COUNT; p++) {
        const beadIdx = (p * 8) % INFINITY_BEAD_COUNT;
        const b3 = beadIdx * 3;
        const bx = beadPos[b3];
        const by = beadPos[b3 + 1];
        const bz = beadPos[b3 + 2];

        const specBin = fm.spectrum[(p * 4) % fm.spectrum.length] / 255;
        const targetAmp = 0.65 + specBin * 1.45 + smoothEnergyRef.current * 0.85;
        pinAmps[p] = THREE.MathUtils.damp(pinAmps[p] || 0.7, targetAmp, 10, dt);

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(time * 1.5 + p, time * 1.1, 0);
        dummy.scale.setScalar(pinAmps[p]);
        dummy.updateMatrix();
        pinsMesh.setMatrixAt(p, dummy.matrix);

        const isWedgeZone = beadIdx >= 210 && beadIdx < 245;
        tmpColor.setHex(isWedgeZone ? 0xef4444 : 0x22d3ee);
        pinsMesh.setColorAt(p, tmpColor);
      }
      pinsMesh.instanceMatrix.needsUpdate = true;
      if (pinsMesh.instanceColor) pinsMesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef}>
      <primitive object={waveObj} ref={sonarWaveRef} />
      <primitive object={pulseObjs[0]} ref={pulseRing0Ref} />
      <primitive object={pulseObjs[1]} ref={pulseRing1Ref} />
      <primitive object={pulseObjs[2]} ref={pulseRing2Ref} />
      <instancedMesh
        ref={echoPinsRef}
        args={[pinGeo, pinMat, ECHO_PIN_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}
