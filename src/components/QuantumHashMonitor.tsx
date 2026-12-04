import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { quantumHashMonitorBus } from '../modules/QuantumHashMonitorBus';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const PRIME_STREAMS = 10;
const PRIME_DIGITS = 39;
const STREAM_NODE_COUNT = PRIME_STREAMS * PRIME_DIGITS; // 390 flowing prime-correlation nodes
const MANIFOLD_SAMPLES = 64;
const STRING_SEGMENTS = 128;
const TREND_POINTS = 28;

export function QuantumHashMonitor({
  isPrimaryQuadrant = true,
}: {
  isPrimaryQuadrant?: boolean;
}) {
  const { engine } = useP2PAudioFM();

  const streamMeshRef = useRef<THREE.InstancedMesh>(null);
  const primeNodesMeshRef = useRef<THREE.InstancedMesh>(null);
  const enabledRef = useRef(quantumHashMonitorBus.isMonitorEnabled());

  useEffect(() => {
    void quantumHashMonitorBus.ensureStarted();
    const unsub = quantumHashMonitorBus.subscribe(() => {
      enabledRef.current = quantumHashMonitorBus.isMonitorEnabled();
    });
    return unsub;
  }, []);

  const {
    dummy,
    tmpColor,
    streamGeo,
    streamMat,
    primeNodeGeo,
    primeNodeMat,
    calculusLineObj,
    derivativeLineObj,
    stringLineObj,
    trendSpeedLineObj,
    trendPolyLineObj,
    calculusGeo,
    derivativeGeo,
    stringGeo,
    trendSpeedGeo,
    trendPolyGeo,
    calculusMat,
    derivativeMat,
    stringMat,
    trendSpeedMat,
    trendPolyMat,
  } = useMemo(() => {
    const d = new THREE.Object3D();
    const c = new THREE.Color();

    const sGeo = new THREE.OctahedronGeometry(0.044, 0);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    });

    const pGeo = new THREE.SphereGeometry(0.056, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });

    const buildLineGeo = (count: number) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      return geo;
    };

    const cGeo = buildLineGeo(MANIFOLD_SAMPLES);
    const dGeo = buildLineGeo(MANIFOLD_SAMPLES);
    const stGeo = buildLineGeo(STRING_SEGMENTS + 1);
    const tsGeo = buildLineGeo(TREND_POINTS);
    const tpGeo = buildLineGeo(TREND_POINTS);

    const cMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });
    const dMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      toneMapped: false,
    });
    const stMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });
    const tsMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      toneMapped: false,
    });
    const tpMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    });

    return {
      dummy: d,
      tmpColor: c,
      streamGeo: sGeo,
      streamMat: sMat,
      primeNodeGeo: pGeo,
      primeNodeMat: pMat,
      calculusGeo: cGeo,
      derivativeGeo: dGeo,
      stringGeo: stGeo,
      trendSpeedGeo: tsGeo,
      trendPolyGeo: tpGeo,
      calculusMat: cMat,
      derivativeMat: dMat,
      stringMat: stMat,
      trendSpeedMat: tsMat,
      trendPolyMat: tpMat,
      calculusLineObj: new THREE.Line(cGeo, cMat),
      derivativeLineObj: new THREE.Line(dGeo, dMat),
      stringLineObj: new THREE.Line(stGeo, stMat),
      trendSpeedLineObj: new THREE.Line(tsGeo, tsMat),
      trendPolyLineObj: new THREE.Line(tpGeo, tpMat),
    };
  }, []);

  useEffect(() => {
    return () => {
      streamGeo.dispose();
      streamMat.dispose();
      primeNodeGeo.dispose();
      primeNodeMat.dispose();
      calculusGeo.dispose();
      derivativeGeo.dispose();
      stringGeo.dispose();
      trendSpeedGeo.dispose();
      trendPolyGeo.dispose();
      calculusMat.dispose();
      derivativeMat.dispose();
      stringMat.dispose();
      trendSpeedMat.dispose();
      trendPolyMat.dispose();
    };
  }, [
    streamGeo,
    streamMat,
    primeNodeGeo,
    primeNodeMat,
    calculusGeo,
    derivativeGeo,
    stringGeo,
    trendSpeedGeo,
    trendPolyGeo,
    calculusMat,
    derivativeMat,
    stringMat,
    trendSpeedMat,
    trendPolyMat,
  ]);

  useFrame((state, delta) => {
    const visible = enabledRef.current;
    const sMesh = streamMeshRef.current;
    const pMesh = primeNodesMeshRef.current;
    if (!sMesh || !pMesh) return;

    const elapsed = state.clock.getElapsedTime();
    const qState = quantumHashMonitorBus.getState();
    const fm = engine.sampleRealtimeMetrics();
    const tl = isPrimaryQuadrant
      ? torsionLorenzEngine.stepPhysics(
          delta,
          elapsed,
          fm.frequencyMHz,
          engine.getSoundBankBusHz(),
          fm.rms,
          qState.aggregateHashRateHps,
          qState.dbMetrics.exponentialFactor
        )
      : torsionLorenzEngine.getSnapshot();

    sMesh.visible = visible;
    pMesh.visible = visible;
    calculusLineObj.visible = visible;
    derivativeLineObj.visible = visible;
    stringLineObj.visible = visible;
    trendSpeedLineObj.visible = visible;
    trendPolyLineObj.visible = visible;
    if (!visible) return;

    const prime39 = qState.dbMetrics.latestPrime39;
    const hashStr = qState.latestHash;
    const expFactor = qState.dbMetrics.exponentialFactor;
    const corrScore = qState.latestCorrelationScore;
    const streamSpeed = 0.28 + Math.log2(1 + expFactor) * 0.24;
    const audioLift = fm.active ? fm.rms * 0.65 : 0;

    // 1. Update 390 Flowing 39-Digit Prime x Blockchain Correlation Data-Stream Nodes
    let idx = 0;
    for (let lane = 0; lane < PRIME_STREAMS; lane++) {
      const laneOffset = (lane / PRIME_STREAMS) * Math.PI * 2;
      const hashNib = parseInt(hashStr[(lane * 6) % 64] || '8', 16) / 15;
      const laneRadius = 4.65 + lane * 0.11 + hashNib * 0.24;

      for (let d = 0; d < PRIME_DIGITS; d++) {
        const digitVal = (prime39.charCodeAt(d) - 48) / 9;
        const hashByte = parseInt(hashStr[(d * 2 + lane) % 64] || '7', 16) / 15;
        const progress = ((d / PRIME_DIGITS) + elapsed * streamSpeed * (0.65 + lane * 0.05)) % 1;
        const theta = progress * Math.PI * 2 + laneOffset;
        const helicalY =
          Math.sin(theta * 3 + digitVal * Math.PI * 2 + elapsed * 1.4) *
          (0.32 + corrScore * 0.55 + audioLift);
        const rad = laneRadius + (digitVal - 0.5) * 0.42 + (hashByte - 0.5) * 0.18;

        dummy.position.set(Math.cos(theta) * rad, helicalY, Math.sin(theta) * rad);
        const nodeScale = 0.65 + digitVal * 0.7 + hashByte * 0.45 + (qState.miningActive ? 0.18 : 0);
        dummy.scale.setScalar(nodeScale);
        dummy.rotation.set(theta, elapsed * 1.2 + d * 0.2, laneOffset);
        dummy.updateMatrix();
        sMesh.setMatrixAt(idx, dummy.matrix);

        // Hue encodes digit entropy shifted smoothly by SHA-256 byte correlation
        const hue = (0.48 + digitVal * 0.28 + hashByte * 0.22 + elapsed * 0.04) % 1;
        const light = 0.44 + corrScore * 0.26 + (digitVal > 0.7 ? 0.1 : 0);
        tmpColor.setHSL(hue, 0.96, light);
        sMesh.setColorAt(idx, tmpColor);
        idx++;
      }
    }
    sMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;

    // 2. Update 3D Enhanced Calculus Trajectory f(t) & Derivative f'(t) Ribbon (+Y Halo Arc)
    const samples = qState.calculusField.samples;
    const cPosAttr = calculusGeo.getAttribute('position') as THREE.BufferAttribute;
    const cColAttr = calculusGeo.getAttribute('color') as THREE.BufferAttribute;
    const dPosAttr = derivativeGeo.getAttribute('position') as THREE.BufferAttribute;
    const dColAttr = derivativeGeo.getAttribute('color') as THREE.BufferAttribute;

    const cPos = cPosAttr.array as Float32Array;
    const cCol = cColAttr.array as Float32Array;
    const dPos = dPosAttr.array as Float32Array;
    const dCol = dColAttr.array as Float32Array;

    const count = Math.min(MANIFOLD_SAMPLES, samples.length);
    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const angle = ((s.t + 1) * 0.5) * Math.PI * 2 + elapsed * 0.18;
      const fxClamped = Math.max(-2.5, Math.min(2.5, s.fx));
      const dfClamped = Math.max(-3.0, Math.min(3.0, s.dfx * 0.28));

      const rC = 3.25 + fxClamped * 0.45;
      const yC = 2.35 + fxClamped * 0.42;
      cPos[i * 3] = Math.cos(angle) * rC;
      cPos[i * 3 + 1] = yC;
      cPos[i * 3 + 2] = Math.sin(angle) * rC;

      tmpColor.setHSL(0.51 + Math.min(0.18, s.curvature * 0.04), 1.0, 0.6);
      cCol[i * 3] = tmpColor.r;
      cCol[i * 3 + 1] = tmpColor.g;
      cCol[i * 3 + 2] = tmpColor.b;

      const rD = 3.6 + dfClamped * 0.4;
      const yD = 2.55 + dfClamped * 0.5;
      dPos[i * 3] = Math.cos(angle) * rD;
      dPos[i * 3 + 1] = yD;
      dPos[i * 3 + 2] = Math.sin(angle) * rD;

      tmpColor.setHSL(0.09 + Math.abs(dfClamped) * 0.08, 1.0, 0.58);
      dCol[i * 3] = tmpColor.r;
      dCol[i * 3 + 1] = tmpColor.g;
      dCol[i * 3 + 2] = tmpColor.b;
    }
    cPosAttr.needsUpdate = true;
    cColAttr.needsUpdate = true;
    dPosAttr.needsUpdate = true;
    dColAttr.needsUpdate = true;

    // 3. Update 3D String Theory Calabi-Yau Harmonic Loop (-Y Polar Manifold) & 39 Prime Nodes
    const stPosAttr = stringGeo.getAttribute('position') as THREE.BufferAttribute;
    const stColAttr = stringGeo.getAttribute('color') as THREE.BufferAttribute;
    const stPos = stPosAttr.array as Float32Array;
    const stCol = stColAttr.array as Float32Array;

    const stringDim = qState.dbMetrics.dynamicPipeline.stringDimension;
    const modeCap = Math.max(3, Math.min(12, Math.floor(stringDim / 2)));

    for (let i = 0; i <= STRING_SEGMENTS; i++) {
      const frac = i / STRING_SEGMENTS;
      const sigma = frac * Math.PI * 2;
      let radialHarmonic = 0;
      let vertHarmonic = 0;
      for (let m = 1; m <= modeCap; m++) {
        const pDigit = (prime39.charCodeAt((m * 3) % 39) - 48) / 9;
        const amp = (0.42 / m) * (0.6 + pDigit * 0.65);
        radialHarmonic += amp * Math.cos(m * sigma - elapsed * (0.9 + m * 0.25));
        vertHarmonic += amp * Math.sin(m * sigma + elapsed * (1.1 + m * 0.2));
      }

      const stRad = 3.15 + radialHarmonic * 0.85;
      const stTheta = sigma - elapsed * 0.22;
      stPos[i * 3] = Math.cos(stTheta) * stRad;
      stPos[i * 3 + 1] = -2.35 + vertHarmonic * 0.68;
      stPos[i * 3 + 2] = Math.sin(stTheta) * stRad;

      tmpColor.setHSL((0.83 + frac * 0.16 + elapsed * 0.05) % 1, 0.98, 0.6);
      stCol[i * 3] = tmpColor.r;
      stCol[i * 3 + 1] = tmpColor.g;
      stCol[i * 3 + 2] = tmpColor.b;
    }
    stPosAttr.needsUpdate = true;
    stColAttr.needsUpdate = true;

    // 39 Prime Resonance Anchor Spheres seated along the Calabi-Yau String Manifold
    for (let i = 0; i < PRIME_DIGITS; i++) {
      const digitVal = (prime39.charCodeAt(i) - 48) / 9;
      const frac = i / PRIME_DIGITS;
      const segIdx = Math.min(STRING_SEGMENTS - 1, Math.floor(frac * STRING_SEGMENTS));
      dummy.position.set(stPos[segIdx * 3], stPos[segIdx * 3 + 1], stPos[segIdx * 3 + 2]);
      dummy.scale.setScalar(0.65 + digitVal * 0.85);
      dummy.updateMatrix();
      pMesh.setMatrixAt(i, dummy.matrix);

      tmpColor.setHSL(0.84 - digitVal * 0.35, 1.0, 0.56 + digitVal * 0.22);
      pMesh.setColorAt(i, tmpColor);
    }
    pMesh.instanceMatrix.needsUpdate = true;
    if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;

    // 4. Project Active Mining DB Hashing Speed & Polynomial Complexity onto 3D Floating Trend-Lines
    const tsPosAttr = trendSpeedGeo.getAttribute('position') as THREE.BufferAttribute;
    const tsColAttr = trendSpeedGeo.getAttribute('color') as THREE.BufferAttribute;
    const tpPosAttr = trendPolyGeo.getAttribute('position') as THREE.BufferAttribute;
    const tpColAttr = trendPolyGeo.getAttribute('color') as THREE.BufferAttribute;
    const tsPos = tsPosAttr.array as Float32Array;
    const tsCol = tsColAttr.array as Float32Array;
    const tpPos = tpPosAttr.array as Float32Array;
    const tpCol = tpColAttr.array as Float32Array;

    const batches = qState.recentBatches;
    const dbSeries = qState.dbMetrics.blockchainCorrelationSeries;
    const driftTheta = elapsed * 0.14;

    for (let i = 0; i < TREND_POINTS; i++) {
      const frac = i / (TREND_POINTS - 1);
      const b = batches[Math.max(0, batches.length - TREND_POINTS + i)];
      const db = dbSeries[Math.max(0, dbSeries.length - TREND_POINTS + i)];

      const rawSpeed = b
        ? b.hashRateHps
        : db
        ? db.expScale * 180 + db.correlationScore * 380
        : qState.aggregateHashRateHps;
      const speedNorm = Math.min(1.8, Math.log10(10 + rawSpeed) / 3.6);
      const polyDeg = b?.polynomialDegree ?? qState.dbMetrics.polynomialDegree;
      const polyNorm = Math.min(1.6, polyDeg / 12);

      // Orbiting tilted floating plane around R = 5.4..6.2 above the equatorial lattice
      const arcAngle = (frac - 0.5) * Math.PI * 1.2 + driftTheta;
      const rTrend = 5.55 + tl.decompressionPulse * 0.55;
      const xBase = Math.cos(arcAngle) * rTrend;
      const zBase = Math.sin(arcAngle) * rTrend;

      // Speed trend ribbon
      tsPos[i * 3] = xBase;
      tsPos[i * 3 + 1] = 2.65 + speedNorm * 1.45 + Math.sin(elapsed * 2 + frac * 6) * 0.08;
      tsPos[i * 3 + 2] = zBase;
      tmpColor.setHSL(0.52 + frac * 0.14, 1.0, 0.58 + tl.decompressionPulse * 0.18);
      tsCol[i * 3] = tmpColor.r;
      tsCol[i * 3 + 1] = tmpColor.g;
      tsCol[i * 3 + 2] = tmpColor.b;

      // Polynomial complexity & Lorenz chaos scaling trend ribbon
      const rPoly = rTrend + 0.35;
      tpPos[i * 3] = Math.cos(arcAngle) * rPoly;
      tpPos[i * 3 + 1] = 2.25 + polyNorm * 1.25 + tl.lorenzPercentile * 0.45;
      tpPos[i * 3 + 2] = Math.sin(arcAngle) * rPoly;
      tmpColor.setHSL(0.08 + polyNorm * 0.12, 1.0, 0.58);
      tpCol[i * 3] = tmpColor.r;
      tpCol[i * 3 + 1] = tmpColor.g;
      tpCol[i * 3 + 2] = tmpColor.b;
    }
    tsPosAttr.needsUpdate = true;
    tsColAttr.needsUpdate = true;
    tpPosAttr.needsUpdate = true;
    tpColAttr.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={streamMeshRef}
        args={[streamGeo, streamMat, STREAM_NODE_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={primeNodesMeshRef}
        args={[primeNodeGeo, primeNodeMat, PRIME_DIGITS]}
        frustumCulled={false}
      />
      <primitive object={calculusLineObj} />
      <primitive object={derivativeLineObj} />
      <primitive object={stringLineObj} />
      <primitive object={trendSpeedLineObj} />
      <primitive object={trendPolyLineObj} />
    </group>
  );
}
