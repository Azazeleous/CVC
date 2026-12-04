import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const SPRING_TURNS = 24;
const POINTS_PER_TURN = 32;
const TOTAL_POINTS = SPRING_TURNS * POINTS_PER_TURN;
const VORTEX_RING_SEGMENTS = 180;

export function SlinkyTorsionTube() {
  const { engine } = useP2PAudioFM();
  const lineRef = useRef<THREE.Line>(null);
  const vortexRef = useRef<THREE.Line>(null);

  const {
    geometry,
    material,
    lineObj,
    vortexGeo,
    vortexMat,
    vortexObj,
    tmpColor,
  } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TOTAL_POINTS * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TOTAL_POINTS * 3), 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    });

    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(VORTEX_RING_SEGMENTS * 3), 3)
    );
    vGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(VORTEX_RING_SEGMENTS * 3), 3)
    );

    const vMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });

    return {
      geometry: geo,
      material: mat,
      lineObj: new THREE.Line(geo, mat),
      vortexGeo: vGeo,
      vortexMat: vMat,
      vortexObj: new THREE.Line(vGeo, vMat),
      tmpColor: new THREE.Color(),
    };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      vortexGeo.dispose();
      vortexMat.dispose();
    };
  }, [geometry, material, vortexGeo, vortexMat]);

  useFrame((state) => {
    const line = lineRef.current;
    const vortex = vortexRef.current;
    if (!line || !vortex) return;

    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const tl = torsionLorenzEngine.getSnapshot();
    const audioBoost = fm.active ? 1 + fm.rms * 2.2 : 1.0;

    // N/S internal coiled string compression + exponential torsion by distance
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    const compressShrink = Math.max(
      0.56,
      Math.min(1.22, 1 - tl.torsionStrain * 0.24 - tl.angularDisplacementTheta * 0.06)
    );
    const releaseBloom = tl.decompressionPulse * 1.45;
    const torsionalTwist = tl.angularDisplacementTheta;
    const zetaDamp = Math.max(0.15, Math.min(2.5, tl.dampingRatioZeta));

    for (let i = 0; i < TOTAL_POINTS; i++) {
      const t = i / TOTAL_POINTS; // 0..1 South (-Y) -> North (+Y)
      const distFromEquatorialCore = Math.abs(t - 0.5) * 2.0; // 0 at center, 1 at N/S poles
      const expTorsion = torsionLorenzEngine.exponentialDistanceTorsion(
        distFromEquatorialCore * 2.4,
        tl.vortexAngularVel
      );

      // North & South internal torsion twists oppositely and winds/unwinds via I*theta'' + c*theta' + kappa*theta
      const poleDirection = t >= 0.5 ? 1 : -1;
      const twistPhase =
        t * Math.PI * 2 * SPRING_TURNS +
        poleDirection * (time * tl.vortexAngularVel + torsionalTwist * (1.2 + expTorsion * 0.14));

      const height = (t - 0.5) * 8.6 * compressShrink;
      const waveVal = fm.waveform[i % fm.waveform.length] || 0;

      // Un-release unwinds outward into outer diameter & circumference rings, damped by zeta
      const baseDiameter =
        (1.65 + releaseBloom * (1.65 / (0.65 + zetaDamp * 0.35))) *
        (0.85 + 0.25 * (1 - distFromEquatorialCore));
      const radialSwing = 1 + 0.12 * Math.sin(time * (2.4 + tl.dampedOmega) + t * 12) * (1 + tl.beaconPulse * 0.4);
      const radius = (baseDiameter + waveVal * 0.48 * audioBoost) * radialSwing;

      posArr[i * 3] = Math.cos(twistPhase) * radius;
      posArr[i * 3 + 1] = height + Math.sin(time * 2.4 + t * 10 + torsionalTwist) * 0.14;
      posArr[i * 3 + 2] = Math.sin(twistPhase) * radius;

      // Hue shifts from cyan (high compression) -> molten gold/magenta (decompression release)
      const hue =
        (0.52 + t * 0.28 + tl.decompressionPulse * 0.34 + tl.lorenzPercentile * 0.12) % 1;
      const light = 0.46 + tl.decompressionPulse * 0.22 + waveVal * 0.16;
      tmpColor.setHSL(hue, 1.0, Math.min(0.88, Math.max(0.25, light)));
      colArr[i * 3] = tmpColor.r;
      colArr[i * 3 + 1] = tmpColor.g;
      colArr[i * 3 + 2] = tmpColor.b;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // Outer Circumference Decompression Vortex Ring united with FM lines & rotational damping response
    const vPosAttr = vortexGeo.getAttribute('position') as THREE.BufferAttribute;
    const vColAttr = vortexGeo.getAttribute('color') as THREE.BufferAttribute;
    const vPos = vPosAttr.array as Float32Array;
    const vCol = vColAttr.array as Float32Array;

    const vortexR =
      4.4 + tl.decompressionPulse * 1.75 + tl.beaconPulse * 0.35 + Math.abs(torsionalTwist) * 0.18;
    for (let i = 0; i < VORTEX_RING_SEGMENTS; i++) {
      const a =
        (i / VORTEX_RING_SEGMENTS) * Math.PI * 2 +
        time * tl.vortexAngularVel * 0.65 +
        torsionalTwist * 0.45;
      const spiralPinch = Math.sin(a * 6 - time * 3.2) * (0.28 + tl.torsionStrain * 0.35);
      const r = vortexR + spiralPinch;
      vPos[i * 3] = Math.cos(a) * r;
      vPos[i * 3 + 1] =
        Math.sin(a * 3 + time * 2.2) * (0.22 + tl.decompressionPulse * 0.85) +
        Math.cos(a * 2) * torsionalTwist * 0.15;
      vPos[i * 3 + 2] = Math.sin(a) * r;

      const vHue = (i / VORTEX_RING_SEGMENTS + tl.fmCarrierMHz * 0.03 + tl.decompressionPulse * 0.25) % 1;
      tmpColor.setHSL(vHue, 1.0, 0.52 + tl.decompressionPulse * 0.28);
      vCol[i * 3] = tmpColor.r;
      vCol[i * 3 + 1] = tmpColor.g;
      vCol[i * 3 + 2] = tmpColor.b;
    }

    vPosAttr.needsUpdate = true;
    vColAttr.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={lineObj} ref={lineRef} />
      <primitive object={vortexObj} ref={vortexRef} />
    </group>
  );
}
