import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SOUND_BANK_963HZ } from '../audio/fmAudioEngine';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import {
  HASH_ORB_COUNT,
  INFINITY_BEAD_COUNT,
  nexusNodeTunnelBus,
  SCAN_VECTOR_COUNT,
} from '../modules/NexusNodeTunnelBus';
import {
  quantumDecryptionEngine,
  SPHERE_RADIUS,
} from '../modules/QuantumDecryptionSyncEngine';

const BEAD_COUNT = INFINITY_BEAD_COUNT; // 280 beads (140 + 140)
const SEGMENTS = 360;
const TETHER_COUNT = 96;

const SIERPINSKI_VERT = `
  precision highp float;
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;
  void main() {
    vLocalPos = position;
    vNormalDir = normalize(normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// High-performance pure GPU Sierpinski Gasket tessellation shader on equator hemispheres
const SIERPINSKI_FRAG = `
  precision highp float;
  uniform float uTime;
  uniform float uAudioRms;
  uniform float uActivation;
  uniform float uFreqNorm;
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;

  float sierpinskiMask(vec2 uv, float iterScale) {
    vec2 p = floor(abs(uv) * iterScale);
    float acc = 1.0;
    for (int i = 0; i < 6; i++) {
      vec2 m = mod(p, 2.0);
      if (m.x >= 1.0 && m.y >= 1.0) {
        acc = 0.0;
      }
      p = floor(p * 0.5);
    }
    return acc;
  }

  void main() {
    if (uActivation <= 0.01) discard;

    // Equator focus + hollow center pole attenuation
    float radialR = length(vLocalPos);
    float equatorBand = 1.0 - smoothstep(0.18, 0.96, abs(vLocalPos.y) / max(0.001, radialR));
    if (equatorBand <= 0.02) discard;

    // Project sphere coords onto concave XZ / WY fractal triangle coordinates
    float angle = atan(vLocalPos.z, vLocalPos.x);
    vec2 triUv = vec2(
      fract((angle / 6.2831853) * 4.0 + uTime * 0.03),
      clamp((vLocalPos.y / max(0.001, radialR)) * 0.5 + 0.5, 0.0, 1.0)
    );

    float levelScale = 32.0 + floor(uFreqNorm * 16.0);
    float sUpper = sierpinskiMask(triUv, levelScale);
    float sMirror = sierpinskiMask(vec2(1.0 - triUv.x, 1.0 - triUv.y), levelScale);
    float pattern = max(sUpper, sMirror * 0.85);

    // Sharp wireframe-like analytic edge highlight without WebGL derivative extensions
    vec2 gridDist = abs(fract(triUv * 16.0 - 0.5) - 0.5);
    float edgeGlow = 1.0 - smoothstep(0.0, 0.09, min(gridDist.x, gridDist.y));

    vec3 bloodRed = vec3(0.92, 0.14, 0.14);
    vec3 electricCyan = vec3(0.02, 0.82, 0.94);
    vec3 col = mix(electricCyan, bloodRed, step(0.0, sin(angle * 2.0 + vLocalPos.y * 0.8)));

    float alpha = (pattern * 0.36 + edgeGlow * 0.45) * equatorBand * uActivation * (0.75 + uAudioRms * 0.9);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
  }
`;

function appendSierpinskiEdgeTriangle(
  outPos: number[],
  outCol: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  depth: number,
  colorEdge: THREE.Color
) {
  if (depth <= 0) {
    outPos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    outPos.push(b.x, b.y, b.z, c.x, c.y, c.z);
    outPos.push(c.x, c.y, c.z, a.x, a.y, a.z);
    for (let k = 0; k < 6; k++) {
      outCol.push(colorEdge.r, colorEdge.g, colorEdge.b);
    }
    return;
  }

  const ab = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const bc = new THREE.Vector3().addVectors(b, c).multiplyScalar(0.5);
  const ca = new THREE.Vector3().addVectors(c, a).multiplyScalar(0.5);

  appendSierpinskiEdgeTriangle(outPos, outCol, a, ab, ca, depth - 1, colorEdge);
  appendSierpinskiEdgeTriangle(outPos, outCol, ab, b, bc, depth - 1, colorEdge);
  appendSierpinskiEdgeTriangle(outPos, outCol, ca, bc, c, depth - 1, colorEdge);
}

interface BeadedBraidedInfinityChainProps {
  sierpinski4DEnabled?: boolean;
  isPrimaryQuadrant?: boolean;
}

export function BeadedBraidedInfinityChain({
  sierpinski4DEnabled = false,
  isPrimaryQuadrant = true,
}: BeadedBraidedInfinityChainProps) {
  const { engine } = useP2PAudioFM();
  const beadsMeshRef = useRef<THREE.InstancedMesh>(null);
  const ropeLine1Ref = useRef<THREE.Line>(null);
  const ropeLine2Ref = useRef<THREE.Line>(null);
  const innerBraid1Ref = useRef<THREE.Line>(null);
  const innerBraid2Ref = useRef<THREE.Line>(null);
  const zSpringRef = useRef<THREE.Line>(null);
  const sierpinskiRef = useRef<THREE.LineSegments>(null);
  const lattice4DRef = useRef<THREE.LineSegments>(null);
  const shaderShellRef = useRef<THREE.Mesh>(null);
  const batchCursorRef = useRef(0);
  const syncFrameRef = useRef(0);
  const activationRef = useRef(sierpinski4DEnabled ? 1 : 0);

  const {
    sphereGeo,
    ropeGeo1,
    ropeGeo2,
    innerBraidGeo1,
    innerBraidGeo2,
    zSpringGeo,
    sierpinskiGeo,
    lattice4DGeo,
    shaderSphereGeo,
    sierpinskiShaderMat,
    ropeObj1,
    ropeObj2,
    innerBraidObj1,
    innerBraidObj2,
    zSpringObj,
    dummy,
    tmpColor,
    topologyPosBuffer,
    topologyScaleBuffer,
  } = useMemo(() => {
    const sGeo = new THREE.SphereGeometry(0.052, 8, 8);
    const rGeo1 = new THREE.BufferGeometry();
    rGeo1.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEGMENTS * 3), 3));
    const rGeo2 = new THREE.BufferGeometry();
    rGeo2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEGMENTS * 3), 3));

    // Inner-sphere braided string geometries hugging inner sphere lines
    const ibGeo1 = new THREE.BufferGeometry();
    ibGeo1.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEGMENTS * 3), 3));
    const ibGeo2 = new THREE.BufferGeometry();
    ibGeo2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEGMENTS * 3), 3));

    const zsGeo = new THREE.BufferGeometry();
    zsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TETHER_COUNT * 3), 3));

    const shGeo = new THREE.SphereGeometry(SPHERE_RADIUS * 0.975, 64, 32);
    const shMat = new THREE.ShaderMaterial({
      vertexShader: SIERPINSKI_VERT,
      fragmentShader: SIERPINSKI_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uAudioRms: { value: 0 },
        uActivation: { value: 0 },
        uFreqNorm: { value: 0.45 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    // Mirror-Inverse Equator Sierpinski Tessellated Hemispheres (XZ & WY planes with hollow center void)
    const sPos: number[] = [];
    const sCol: number[] = [];
    const cRed = new THREE.Color('#ef4444');
    const cCyan = new THREE.Color('#06b6d4');
    const R = SPHERE_RADIUS;
    const voidR = 0.88;

    const planes: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Color]> = [
      [
        new THREE.Vector3(-voidR, 0.25, voidR * 0.4),
        new THREE.Vector3(-R, 0, 0),
        new THREE.Vector3(0, R * 0.72, -R * 0.72),
        cRed,
      ],
      [
        new THREE.Vector3(-voidR, -0.25, -voidR * 0.4),
        new THREE.Vector3(-R, 0, 0),
        new THREE.Vector3(0, -R * 0.72, R * 0.72),
        cCyan,
      ],
      [
        new THREE.Vector3(voidR, 0.25, -voidR * 0.4),
        new THREE.Vector3(R, 0, 0),
        new THREE.Vector3(0, R * 0.72, R * 0.72),
        cRed,
      ],
      [
        new THREE.Vector3(voidR, -0.25, voidR * 0.4),
        new THREE.Vector3(R, 0, 0),
        new THREE.Vector3(0, -R * 0.72, -R * 0.72),
        cCyan,
      ],
    ];

    for (const [v1, v2, v3, col] of planes) {
      appendSierpinskiEdgeTriangle(sPos, sCol, v1, v2, v3, 3, col);
    }

    const sGeoFinal = new THREE.BufferGeometry();
    sGeoFinal.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    sGeoFinal.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));

    // Internal 4D Graph Lattice encased within 70-bead normalized cardinal steps in +-X, +-Y, +-Z, +-W
    const lPos: number[] = [];
    const lCol: number[] = [];
    const cardExtent = 3.08;
    const wShift = 0.65;
    const verts4D: THREE.Vector3[] = [];
    for (let m = 0; m < 16; m++) {
      const sx = m & 1 ? 1 : -1;
      const sy = m & 2 ? 1 : -1;
      const sz = m & 4 ? 1 : -1;
      const sw = m & 8 ? 1 : -1;
      const projScale = sw > 0 ? 1.0 : 0.62;
      verts4D.push(
        new THREE.Vector3(
          sx * cardExtent * projScale + sw * wShift * 0.25,
          sy * cardExtent * projScale,
          sz * cardExtent * projScale
        )
      );
    }
    for (let a = 0; a < 16; a++) {
      for (let bit = 0; bit < 4; bit++) {
        const b = a ^ (1 << bit);
        if (b > a) {
          lPos.push(verts4D[a].x, verts4D[a].y, verts4D[a].z, verts4D[b].x, verts4D[b].y, verts4D[b].z);
          const colEdge = bit === 3 ? cRed : cCyan;
          lCol.push(colEdge.r, colEdge.g, colEdge.b, colEdge.r, colEdge.g, colEdge.b);
        }
      }
    }

    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
    lGeo.setAttribute('color', new THREE.Float32BufferAttribute(lCol, 3));

    const rMat1 = new THREE.LineBasicMaterial({
      color: 0x00ffcc,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
    });
    const rMat2 = new THREE.LineBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    const ibMat1 = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
    });
    const ibMat2 = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
    });
    const zsMat = new THREE.LineBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
    });

    return {
      sphereGeo: sGeo,
      ropeGeo1: rGeo1,
      ropeGeo2: rGeo2,
      innerBraidGeo1: ibGeo1,
      innerBraidGeo2: ibGeo2,
      zSpringGeo: zsGeo,
      sierpinskiGeo: sGeoFinal,
      lattice4DGeo: lGeo,
      shaderSphereGeo: shGeo,
      sierpinskiShaderMat: shMat,
      ropeObj1: new THREE.Line(rGeo1, rMat1),
      ropeObj2: new THREE.Line(rGeo2, rMat2),
      innerBraidObj1: new THREE.Line(ibGeo1, ibMat1),
      innerBraidObj2: new THREE.Line(ibGeo2, ibMat2),
      zSpringObj: new THREE.Line(zsGeo, zsMat),
      dummy: new THREE.Object3D(),
      tmpColor: new THREE.Color(),
      topologyPosBuffer: new Float32Array(BEAD_COUNT * 3),
      topologyScaleBuffer: new Float32Array(BEAD_COUNT),
    };
  }, []);

  const sphereMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0x0d3b46),
        emissiveIntensity: 0.65,
        roughness: 0.22,
        metalness: 0.6,
        toneMapped: false,
      }),
    []
  );

  useEffect(() => {
    return () => {
      sphereGeo.dispose();
      ropeGeo1.dispose();
      ropeGeo2.dispose();
      innerBraidGeo1.dispose();
      innerBraidGeo2.dispose();
      zSpringGeo.dispose();
      sierpinskiGeo.dispose();
      lattice4DGeo.dispose();
      shaderSphereGeo.dispose();
      sierpinskiShaderMat.dispose();
      sphereMat.dispose();
      (ropeObj1.material as THREE.Material).dispose();
      (ropeObj2.material as THREE.Material).dispose();
      (innerBraidObj1.material as THREE.Material).dispose();
      (innerBraidObj2.material as THREE.Material).dispose();
      (zSpringObj.material as THREE.Material).dispose();
    };
  }, [
    sphereGeo,
    ropeGeo1,
    ropeGeo2,
    innerBraidGeo1,
    innerBraidGeo2,
    zSpringGeo,
    sierpinskiGeo,
    lattice4DGeo,
    shaderSphereGeo,
    sierpinskiShaderMat,
    sphereMat,
    ropeObj1,
    ropeObj2,
    innerBraidObj1,
    innerBraidObj2,
    zSpringObj,
  ]);

  useFrame((state, delta) => {
    const mesh = beadsMeshRef.current;
    const line1 = ropeLine1Ref.current;
    const line2 = ropeLine2Ref.current;
    const iBraid1 = innerBraid1Ref.current;
    const iBraid2 = innerBraid2Ref.current;
    const zSpring = zSpringRef.current;
    if (!mesh || !line1 || !line2 || !iBraid1 || !iBraid2 || !zSpring) return;

    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const audioBoost = fm.active ? 1 + fm.rms * 0.45 : 1.0;
    const freqNorm = (fm.frequencyMHz - 87.5) / (108.0 - 87.5);
    const activeBusHz = engine.getSoundBankBusHz();
    const R = SPHERE_RADIUS;

    // Real-time FM transceiver signal amplitude & health metric (0..1) driving subtle 280-bead rope pulse
    const rawSignalAmp = fm.active
      ? Math.min(1, fm.rms * 2.35 + fm.carrierDeviation * 0.65 + (fm.transmitting ? 0.22 : 0.08))
      : 0.22 + 0.1 * Math.sin(time * 2.4);
    const signalHealthPulse = 0.5 + 0.5 * Math.sin(time * (4.2 + rawSignalAmp * 3.5));

    // Modulate 280-bead rope material emissive intensity & braided line opacity from live FM amplitude
    sphereMat.emissiveIntensity = 0.42 + rawSignalAmp * 1.45 + signalHealthPulse * 0.28 * rawSignalAmp;
    sphereMat.emissive.setHSL(0.5 + freqNorm * 0.14, 0.92, 0.22 + rawSignalAmp * 0.26);
    (ropeObj1.material as THREE.LineBasicMaterial).opacity = 0.52 + rawSignalAmp * 0.4;
    (ropeObj2.material as THREE.LineBasicMaterial).opacity = 0.56 + rawSignalAmp * 0.38;
    (innerBraidObj1.material as THREE.LineBasicMaterial).opacity = 0.5 + rawSignalAmp * 0.42;
    (innerBraidObj2.material as THREE.LineBasicMaterial).opacity = 0.48 + rawSignalAmp * 0.42;

    // Smooth activation interpolation for Sierpinski Shader & 4D Lattice view
    const targetAct = sierpinski4DEnabled ? 1.0 : 0.0;
    activationRef.current += (targetAct - activationRef.current) * Math.min(1, delta * 8.0);
    const act = activationRef.current;

    sierpinskiShaderMat.uniforms.uTime.value = time;
    sierpinskiShaderMat.uniforms.uAudioRms.value = fm.rms;
    sierpinskiShaderMat.uniforms.uActivation.value = act;
    sierpinskiShaderMat.uniforms.uFreqNorm.value = freqNorm;

    if (shaderShellRef.current) {
      shaderShellRef.current.visible = act > 0.01;
    }
    if (sierpinskiRef.current) {
      sierpinskiRef.current.visible = act > 0.01;
      sierpinskiRef.current.rotation.y = Math.sin(time * 0.2) * 0.08;
      (sierpinskiRef.current.material as THREE.LineBasicMaterial).opacity = act * 0.85;
    }
    if (lattice4DRef.current) {
      lattice4DRef.current.visible = act > 0.01;
      lattice4DRef.current.rotation.y = -time * 0.12;
      lattice4DRef.current.rotation.x = Math.sin(time * 0.15) * 0.08;
      (lattice4DRef.current.material as THREE.LineBasicMaterial).opacity = act * 0.55;
    }

    const posAttr1 = ropeGeo1.getAttribute('position') as THREE.BufferAttribute;
    const posArr1 = posAttr1.array as Float32Array;
    const posAttr2 = ropeGeo2.getAttribute('position') as THREE.BufferAttribute;
    const posArr2 = posAttr2.array as Float32Array;
    const ibAttr1 = innerBraidGeo1.getAttribute('position') as THREE.BufferAttribute;
    const ibArr1 = ibAttr1.array as Float32Array;
    const ibAttr2 = innerBraidGeo2.getAttribute('position') as THREE.BufferAttribute;
    const ibArr2 = ibAttr2.array as Float32Array;
    const zsAttr = zSpringGeo.getAttribute('position') as THREE.BufferAttribute;
    const zsArr = zsAttr.array as Float32Array;

    const scale = 3.85;
    const innerR = R * 0.88; // Inner-sphere golden spiral ley-line radius
    const outerR = R * 1.0; // Outer-sphere golden spiral ley-line radius
    const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // 137.508 deg golden spiral increment

    for (let i = 0; i < SEGMENTS; i++) {
      const t = (i / SEGMENTS) * Math.PI * 2;
      const denom = 1 + Math.sin(t) * Math.sin(t);

      // Primary Infinity Figure-8 Braided Strands
      const x1 = (scale * Math.cos(t + time * 0.2) / denom) * audioBoost;
      const y1 = (scale * Math.sin(t + time * 0.2) * Math.cos(t + time * 0.2) / denom) * audioBoost;
      const z1 = Math.sin((t + time * 0.2) * 2) * 0.75;
      posArr1[i * 3] = x1;
      posArr1[i * 3 + 1] = y1;
      posArr1[i * 3 + 2] = z1;

      const x2 = (scale * Math.cos(-t - time * 0.2) / denom) * audioBoost;
      const y2 = (scale * Math.sin(-t - time * 0.2) * Math.cos(-t - time * 0.2) / denom) * audioBoost;
      const z2 = Math.sin((-t - time * 0.2) * 2) * 0.75;
      posArr2[i * 3] = x2;
      posArr2[i * 3 + 1] = y2;
      posArr2[i * 3 + 2] = z2;

      // Inner-Outer Golden Spiral Ley-Line Braided Strings wrapping sphere longitudes & latitudes
      const spiralFrac = i / SEGMENTS;
      const yNorm = 1 - spiralFrac * 2; // North -> South sweep across latitude bands
      const latAngle = Math.asin(Math.max(-0.995, Math.min(0.995, yNorm)));
      const quantizedLat = Math.round(latAngle / (Math.PI / 16)) * (Math.PI / 16) * 0.35 + latAngle * 0.65;
      const goldenLon = i * (goldenAngle * 0.35) + time * 0.16;
      const rBraid1 = innerR + Math.sin(t * 14 + time * 1.8) * 0.12 * audioBoost;
      const rBraid2 = outerR * 0.96 - Math.sin(t * 14 + time * 1.8) * 0.12 * audioBoost;

      ibArr1[i * 3] = rBraid1 * Math.cos(quantizedLat) * Math.cos(goldenLon);
      ibArr1[i * 3 + 1] = rBraid1 * Math.sin(quantizedLat);
      ibArr1[i * 3 + 2] = rBraid1 * Math.cos(quantizedLat) * Math.sin(goldenLon);

      ibArr2[i * 3] = rBraid2 * Math.cos(-quantizedLat) * Math.cos(-goldenLon + Math.PI * 0.25);
      ibArr2[i * 3 + 1] = rBraid2 * Math.sin(-quantizedLat);
      ibArr2[i * 3 + 2] = rBraid2 * Math.cos(-quantizedLat) * Math.sin(-goldenLon + Math.PI * 0.25);
    }
    posAttr1.needsUpdate = true;
    posAttr2.needsUpdate = true;
    ibAttr1.needsUpdate = true;
    ibAttr2.needsUpdate = true;

    for (let i = 0; i < TETHER_COUNT; i++) {
      const zT = (i / TETHER_COUNT) * 8.4 - 4.2;
      const polarity = i % 2 === 0 ? 1.0 : -1.0;
      const angle = zT * Math.PI * 3.5 + time * 1.8 * polarity;
      const rSpring = 1.45 + Math.sin(time * 2.5 * polarity + zT * 2) * 0.25 * audioBoost;

      zsArr[i * 3] = Math.cos(angle) * rSpring;
      zsArr[i * 3 + 1] = Math.sin(angle) * rSpring * 0.45;
      zsArr[i * 3 + 2] = zT;
    }
    zsAttr.needsUpdate = true;

    const batchStart = batchCursorRef.current;
    const batchEnd = (batchStart + 20) % BEAD_COUNT;

    const gForceCurvature = 1.0 + Math.sin(time * 1.6) * 0.06 * audioBoost;
    const scaleIncrement = (1 / 35) * (0.94 + 0.06 * Math.cos(time * 2.1 + fm.rms * 3.0));
    const lonStepRad = (Math.PI * 2) / 24; // 24 Sphere Meridian Ley Lines (15 deg spacing)
    const latStepRad = Math.PI / 12; // 12 Latitude Ley Parallels

    for (let i = 0; i < BEAD_COUNT; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let beadScale = 1.0;

      // Golden-spiral index spread around sphere ley lines (alternating inner <-> outer shell braid)
      const isOuterSpiral = i % 2 === 0;
      const shellR = isOuterSpiral
        ? outerR * (0.985 + 0.02 * gForceCurvature)
        : innerR * (0.97 + 0.04 * Math.sin(time * 1.4 + i * 0.15));

      // Polar angle swept evenly using spherical Fibonacci golden spiral locked gently onto nearest lat/lon ley line intersections
      const fibFrac = (i + 0.5) / BEAD_COUNT;
      const rawLat = Math.asin(Math.max(-1, Math.min(1, 1 - 2 * fibFrac)));
      const snappedLat = Math.round(rawLat / latStepRad) * latStepRad;
      const leyLat = rawLat * 0.65 + snappedLat * 0.35;

      const rawLon = i * goldenAngle + time * (isOuterSpiral ? 0.14 : -0.11);
      const snappedLon = Math.round(rawLon / lonStepRad) * lonStepRad;
      const leyLon = rawLon * 0.68 + snappedLon * 0.32;

      const braidWeave = (isOuterSpiral ? 1 : -1) * Math.sin(i * 0.52 + time * 2.1) * 0.085;
      const rAnchor = shellR + braidWeave;

      if (i === 139) {
        // Bead #140 anchored immovably at North Pole (0, +R, 0)
        x = 0;
        y = R;
        z = 0;
        beadScale = 1.95;
        tmpColor.setHex(0x38bdf8);
      } else if (i < 70) {
        // Beads 1..70: Inner-Outer Golden Spiral ascending northern ley bands from 1% HSL
        const f = (i + 1) / 70;
        x = rAnchor * Math.cos(leyLat) * Math.cos(leyLon);
        y = rAnchor * Math.sin(leyLat);
        z = rAnchor * Math.cos(leyLat) * Math.sin(leyLon);
        tmpColor.setHSL(0.01 + f * 0.32, 1.0, 0.54);
        beadScale = 0.88 + 0.24 * f;
      } else if (i < 140) {
        // Beads 71..139: Mid-sphere golden spiral equatorial-to-polar ley lines
        const f = (i - 69) / 70;
        x = rAnchor * Math.cos(leyLat) * Math.cos(leyLon);
        y = rAnchor * Math.sin(leyLat);
        z = rAnchor * Math.cos(leyLat) * Math.sin(leyLon);
        tmpColor.setHSL(0.33 + f * 0.22, 1.0, 0.56);
        beadScale = 0.96;
      } else if (i < 210) {
        // Beads 141..210: Inner-Outer Golden Spiral descending southern ley bands
        const f = (i - 140) / 70;
        x = rAnchor * Math.cos(leyLat) * Math.cos(leyLon);
        y = rAnchor * Math.sin(leyLat);
        z = rAnchor * Math.cos(leyLat) * Math.sin(leyLon);
        tmpColor.setHSL(0.55 + f * 0.18, 1.0, 0.55);
        beadScale = 0.96;
      } else if (i < 245) {
        // Beads 211..245: 35 Blood-Red Upper Wedge Beads woven along outer/inner South-West ley lines
        x = rAnchor * Math.cos(leyLat) * Math.cos(leyLon);
        y = rAnchor * Math.sin(leyLat);
        z = rAnchor * Math.cos(leyLat) * Math.sin(leyLon);
        tmpColor.setHex(0xdc2626);
        beadScale = 1.16;
      } else {
        // Beads 246..280: 35 Mirror Blood-Red / Scan-Vector Spear Beads along South Pole ley spiral
        x = rAnchor * Math.cos(leyLat) * Math.cos(leyLon);
        y = rAnchor * Math.sin(leyLat);
        z = rAnchor * Math.cos(leyLat) * Math.sin(leyLon);
        if (i >= HASH_ORB_COUNT) {
          tmpColor.setHex(0xf97316);
          beadScale = 1.25;
        } else {
          tmpColor.setHex(0xb91c1c);
          beadScale = 1.16;
        }
      }

      // Subtle traveling FM signal-health pulse along the 280-bead rope
      const beadWavePhase = Math.sin(time * (4.8 + rawSignalAmp * 2.6) - i * 0.095);
      const fmScalePulse = 1 + (0.06 + rawSignalAmp * 0.28) * beadWavePhase;
      const pulsedBeadScale = i === 139 ? beadScale * (1 + rawSignalAmp * 0.14 * beadWavePhase) : beadScale * fmScalePulse;

      // Subtle emissive luminance boost per bead proportional to FM transceiver amplitude
      if (i !== 139) {
        tmpColor.offsetHSL(0, 0, rawSignalAmp * 0.15 * (0.5 + 0.5 * beadWavePhase));
      }

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(pulsedBeadScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tmpColor);

      topologyPosBuffer[i * 3] = x;
      topologyPosBuffer[i * 3 + 1] = y;
      topologyPosBuffer[i * 3 + 2] = z;
      topologyScaleBuffer[i] = pulsedBeadScale;

      if (isPrimaryQuadrant) {
        if (i < HASH_ORB_COUNT) {
          const inBatch =
            batchStart < batchEnd ? i >= batchStart && i < batchEnd : i >= batchStart || i < batchEnd;
          if (inBatch) {
            const rMag = Math.sqrt(x * x + y * y + z * z);
            const collisionGate = Math.max(0.2, Math.min(1, 1 - Math.abs(rMag - R * 0.88) * 0.25));
            const specBin = fm.spectrum[i % fm.spectrum.length] / 255;
            const fmAttunement = fm.active ? Math.min(1, 0.5 + specBin * 0.5) : 0.72;
            const depthHz = SOUND_BANK_963HZ[i % SOUND_BANK_963HZ.length] || activeBusHz;
            nexusNodeTunnelBus.pushBeadUpdate(i, collisionGate, fmAttunement, depthHz);
          }
        } else {
          const vIdx = i - HASH_ORB_COUNT;
          if ((vIdx + Math.floor(time * 10)) % 6 === 0 && vIdx < SCAN_VECTOR_COUNT) {
            const latDeg = (Math.asin(Math.max(-1, Math.min(1, y / R))) * 180) / Math.PI;
            const lonDeg = (Math.atan2(z, x) * 180) / Math.PI;
            const pct = 90 + (0.5 + 0.5 * Math.sin(time * 1.4 + vIdx)) * 10;
            nexusNodeTunnelBus.pushScanVectorUpdate(vIdx, latDeg, lonDeg, pct);
          }
        }
      }
    }

    batchCursorRef.current = batchEnd;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    if (!isPrimaryQuadrant) return;

    nexusNodeTunnelBus.updateLiveBeadPositions(topologyPosBuffer);

    syncFrameRef.current += 1;
    if (syncFrameRef.current % 6 === 0) {
      const orbs = nexusNodeTunnelBus.getOrbs();
      const scanVecs = nexusNodeTunnelBus.getScanVectors();
      const nowMs = Date.now();
      let activeOrbDrivers = 0;
      let activeScanVectors = 0;
      let bloodRedWedgeActive = 0;
      let bloodRedMirrorActive = 0;

      for (let i = 0; i < orbs.length; i++) {
        if (orbs[i].gateOpen) {
          activeOrbDrivers += 1;
          if (i >= 210 && i < 245) {
            bloodRedWedgeActive += 1;
          } else if (i >= 245) {
            bloodRedMirrorActive += 1;
          }
        }
      }

      for (let v = 0; v < scanVecs.length; v++) {
        const sv = scanVecs[v];
        if (nowMs - sv.lastScanTs <= 1400) {
          activeScanVectors += 1;
          bloodRedMirrorActive += 1;
        }
      }

      nexusNodeTunnelBus.updateBeadChainStats({
        activeBeadCount: activeOrbDrivers + activeScanVectors,
        activeOrbDrivers,
        activeScanVectors,
        bloodRedWedgeActive,
        bloodRedMirrorActive,
        rollingCursorStart: batchStart + 1,
        rollingCursorEnd: batchEnd === 0 ? BEAD_COUNT : batchEnd,
      });
    }

    if (syncFrameRef.current % 12 === 0) {
      quantumDecryptionEngine.updateBeadTopology(topologyPosBuffer, topologyScaleBuffer);
      quantumDecryptionEngine.updateFromSpatialLoop({
        miningHash: quantumDecryptionEngine.getSnapshot().miningHash,
        fmMHz: fm.frequencyMHz,
        fineTuneKhz: engine.getFineTuneKhz(),
        soundBankHz: activeBusHz,
        scaleIncrement,
        gForceCurvaturePeak: gForceCurvature,
      });
    }
  });

  return (
    <group>
      {/* 0.0.0.0 Black Zero-Void Host Node strictly preceding 1% HSL Bead #1 */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.25, 20, 20]} />
        <meshBasicMaterial color={0x020408} />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <octahedronGeometry args={[0.31, 0]} />
        <meshBasicMaterial color={0x38bdf8} wireframe={true} transparent={true} opacity={0.55} />
      </mesh>

      {/* High-Performance GPU Shader: Equator Hemisphere Sierpinski Tessellation (toggled) */}
      <mesh ref={shaderShellRef} geometry={shaderSphereGeo} material={sierpinskiShaderMat} visible={false} />

      {/* Equator Sierpinski Tessellated Hemispheres Wireframe (XZ/WY Planes with Hollow Center Void) */}
      <lineSegments ref={sierpinskiRef} geometry={sierpinskiGeo} visible={false}>
        <lineBasicMaterial vertexColors={true} transparent={true} opacity={0.82} toneMapped={false} />
      </lineSegments>

      {/* Internal 4D Graph Lattice encased within +/-70-bead bounds */}
      <lineSegments ref={lattice4DRef} geometry={lattice4DGeo} visible={false}>
        <lineBasicMaterial vertexColors={true} transparent={true} opacity={0.55} />
      </lineSegments>

      {/* Primary Infinity Figure-8 & Layered Inner-Sphere Braided Strings around inner lines */}
      <primitive object={ropeObj1} ref={ropeLine1Ref} />
      <primitive object={ropeObj2} ref={ropeLine2Ref} />
      <primitive object={innerBraidObj1} ref={innerBraid1Ref} />
      <primitive object={innerBraidObj2} ref={innerBraid2Ref} />
      <primitive object={zSpringObj} ref={zSpringRef} />

      <instancedMesh
        ref={beadsMeshRef}
        args={[sphereGeo, sphereMat, BEAD_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}
