import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';
import {
  PEARL_PACKAGE_MANIFEST,
  PEARL_RUBIK_FACE_SPECS,
  PEARL_SIX_ORB_COLORS,
  PEARL_SIX_ORB_OFFSETS,
  write4DRotationMatrix,
} from '../modules/PearlOasisPackage';
import { SphericalLatticeInteriorMesh } from './SphericalLatticeInteriorMesh';

const HYPER_EDGE_VS = `
  precision highp float;
  attribute float aW;
  uniform mat4 uRot4D;
  uniform float uWDist;
  varying float vW;
  void main() {
    vec4 p4 = uRot4D * vec4(position, aW);
    float s = uWDist / max(0.45, uWDist - p4.w);
    vW = clamp(p4.w * 0.5 + 0.5, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p4.xyz * s, 1.0);
  }
`;

const HYPER_EDGE_FS = `
  precision highp float;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uColC;
  uniform float uBoost;
  varying float vW;
  void main() {
    vec3 col = vW < 0.5 ? mix(uColA, uColB, vW * 2.0) : mix(uColB, uColC, (vW - 0.5) * 2.0);
    gl_FragColor = vec4(col * (0.9 + 0.35 * uBoost), clamp(0.62 + 0.2 * uBoost, 0.0, 0.92));
  }
`;

const QUANTUM_ROSE_VS = `
  precision highp float;
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const QUANTUM_ROSE_FS = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uEigenstates;
  uniform float uCoherence;
  uniform float uPerturb;
  void main() {
    float r = length(vUv) * 2.6;
    float theta = atan(vUv.y, vUv.x);
    float env = exp(-r * r * 0.55);
    float re = 0.0;
    float im = 0.0;
    float inc = 0.0;
    for (int n = -9; n <= 9; n++) {
      float fn = float(n);
      float an = abs(fn);
      if (an <= uEigenstates) {
        float amp = exp(-an * 0.35) * pow(max(r, 0.001), min(an, 4.0)) * env;
        float en = 0.35 + 0.68 * an + 0.06 * an * an;
        float ph = fn * theta - en * uTime + uPerturb * 0.4;
        re += amp * cos(ph);
        im += amp * sin(ph);
        inc += amp * amp;
      }
    }
    float prob = mix(inc, re * re + im * im, uCoherence);
    float intensity = 1.0 - exp(-prob * 1.8);
    float phase = atan(im, re) / 6.283185 + 0.5;
    vec3 col = 0.55 + 0.45 * cos(6.283185 * (phase + vec3(0.0, 0.33, 0.67)));
    float ring = smoothstep(0.02, 0.0, abs(length(vUv) - 0.92)) * 0.25;
    gl_FragColor = vec4(
      col * intensity + vec3(0.22, 0.74, 0.97) * ring,
      (intensity * 0.36 + ring) * smoothstep(1.0, 0.7, length(vUv))
    );
  }
`;

const MICRODOT_PROJ_GLSL = `
  vec3 project6Dto3D(vec3 p3, vec3 wuv, mat4 r4, float uAngleUV, float uAngleVW, float uWDist) {
    vec4 p4 = r4 * vec4(p3, wuv.x);
    float cu = cos(uAngleUV), su = sin(uAngleUV);
    float cv = cos(uAngleVW), sv = sin(uAngleVW);
    float uRot = wuv.y * cu - wuv.z * su;
    float vRot = wuv.y * su + wuv.z * cu;
    float w6 = p4.w * cv - vRot * sv;
    float v6 = p4.w * sv + vRot * cv;
    p4.x += uRot * 0.22;
    p4.y += v6 * 0.22;
    float s = uWDist / max(0.45, uWDist - clamp(w6, -1.9, 1.9));
    return p4.xyz * s;
  }
  vec3 hsl2rgb(vec3 c) {
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0));
  }
`;

const MICRODOT_POINTS_VS = `
  precision highp float;
  attribute vec3 aWUV;
  attribute float aHueGrade;
  uniform mat4 uRot4D;
  uniform float uWDist;
  uniform float uAngleUV;
  uniform float uAngleVW;
  uniform float uHueBase;
  uniform float uSignalEnergy;
  uniform float uPointSize;
  varying float vHue;
  ${MICRODOT_PROJ_GLSL}
  void main() {
    vec3 p = project6Dto3D(position, aWUV, uRot4D, uAngleUV, uAngleVW, uWDist);
    vHue = fract(uHueBase + aHueGrade * 0.42 + uSignalEnergy * 0.25);
    gl_PointSize = uPointSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const MICRODOT_POINTS_FS = `
  precision highp float;
  varying float vHue;
  ${MICRODOT_PROJ_GLSL}
  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r = length(uv);
    if (r > 1.0) discard;
    float theta = atan(uv.y, uv.x);
    float spiralPhase = theta - 3.6 * log(max(r, 0.04));
    float spiralArm = smoothstep(0.65, 0.96, cos(spiralPhase));
    float crossHair = max(smoothstep(0.09, 0.0, abs(uv.x)), smoothstep(0.09, 0.0, abs(uv.y))) * smoothstep(0.95, 0.25, r);
    float core = smoothstep(0.42, 0.08, r);
    float ring = smoothstep(0.96, 0.72, r) * smoothstep(0.55, 0.72, r);
    vec3 baseCol = hsl2rgb(vec3(vHue, 0.88, 0.62));
    vec3 goldCol = vec3(0.98, 0.82, 0.24);
    vec3 col = mix(baseCol, goldCol, clamp(spiralArm * 0.55 + crossHair * 0.45, 0.0, 1.0));
    float a = clamp(core * 0.9 + ring * 0.7 + spiralArm * 0.5 + crossHair * 0.4, 0.0, 1.0);
    gl_FragColor = vec4(col * (0.85 + 0.55 * spiralArm), 0.92 * a);
  }
`;

const MICRODOT_LINES_VS = `
  precision highp float;
  attribute vec3 aWUV;
  attribute float aHueGrade;
  uniform mat4 uRot4D;
  uniform float uWDist;
  uniform float uAngleUV;
  uniform float uAngleVW;
  uniform float uHueBase;
  uniform float uSignalEnergy;
  varying float vHue;
  ${MICRODOT_PROJ_GLSL}
  void main() {
    vec3 p = project6Dto3D(position, aWUV, uRot4D, uAngleUV, uAngleVW, uWDist);
    vHue = fract(uHueBase + aHueGrade * 0.42 + uSignalEnergy * 0.25);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const MICRODOT_LINES_FS = `
  precision highp float;
  varying float vHue;
  ${MICRODOT_PROJ_GLSL}
  void main() {
    vec3 col = hsl2rgb(vec3(vHue, 0.75, 0.55));
    gl_FragColor = vec4(col, 0.14);
  }
`;

const ORIGIN_SPHERE_FRESNEL_VS = `
  precision highp float;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ORIGIN_SPHERE_FRESNEL_FS = `
  precision highp float;
  uniform float uTime;
  uniform float uSierpinskiBoost;
  uniform float uAudioRms;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  float sierpinskiBand(vec2 uv) {
    vec2 p = floor(abs(uv) * 32.0);
    float acc = 1.0;
    for (int i = 0; i < 5; i++) {
      vec2 m = mod(p, 2.0);
      if (m.x >= 1.0 && m.y >= 1.0) acc = 0.0;
      p = floor(p * 0.5);
    }
    return acc;
  }

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(0.0, abs(dot(viewDir, normalize(vNormal)))), 2.8);
    float angle = atan(vLocalPos.z, vLocalPos.x);
    float lat = vLocalPos.y / max(0.001, length(vLocalPos));
    float equator = 1.0 - smoothstep(0.12, 0.55, abs(lat));
    vec2 triUv = vec2(fract((angle / 6.2831853) * 6.0 + uTime * 0.04), lat * 0.5 + 0.5);
    float sMask = sierpinskiBand(triUv) * equator * (0.28 + 0.72 * uSierpinskiBoost);

    vec3 pearlCyan = vec3(0.22, 0.76, 0.97);
    vec3 pearlGold = vec3(0.98, 0.82, 0.24);
    vec3 col = mix(pearlCyan, pearlGold, clamp(sMask + 0.25 * sin(uTime + angle * 3.0), 0.0, 1.0));
    float alpha = clamp(fresnel * (0.34 + uAudioRms * 0.28) + sMask * 0.32, 0.0, 0.72);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createGoldenSpiralOsmosisTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.98)');
    grad.addColorStop(0.32, 'rgba(56, 189, 248, 0.72)');
    grad.addColorStop(0.75, 'rgba(168, 85, 247, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(64, 6);
    ctx.lineTo(64, 122);
    ctx.moveTo(6, 64);
    ctx.lineTo(122, 64);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.95)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    for (let s = 0; s <= 120; s++) {
      const t = s / 18.0;
      const r = 3.0 * Math.exp(0.306349 * t);
      if (r > 56) break;
      const px = 64 + r * Math.cos(t);
      const py = 64 + r * Math.sin(t);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface PearlOasisOriginCoreProps {
  sierpinski4DEnabled?: boolean;
}

/**
 * Full 3D integration of `machackabook/The-Pearl-of-The-Oasis`
 * (GAIA / NEXUS · 4D Sierpinski & Golden Spiral Engine)
 * centered flush at world origin [0, 0, 0] in ZWJ same-width space,
 * anchoring the main origin sphere's Sierpinski anchor directly into
 * the Pearl's 0.0.0.0 Dovetail Core & Six-Axis Sierpinski-Sephiroth recursion.
 */
export function PearlOasisOriginCore({
  sierpinski4DEnabled = false,
}: PearlOasisOriginCoreProps) {
  const { engine } = useP2PAudioFM();

  const masterGroupRef = useRef<THREE.Group>(null);
  const rubikGroupRef = useRef<THREE.Group>(null);
  const sixOrbGroupRef = useRef<THREE.Group>(null);
  const sixOrbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const flushCoreRef = useRef<THREE.LineSegments>(null);
  const sideBCubeRef = useRef<THREE.LineSegments>(null);
  const dovetailLinesRef = useRef<THREE.LineSegments>(null);
  const hamRingRef = useRef<THREE.Mesh>(null);
  const hamInnerRef = useRef<THREE.Mesh>(null);
  const microBeforeRef = useRef<THREE.LineLoop>(null);
  const microAfterRef = useRef<THREE.LineLoop>(null);
  const sephirothGroupRef = useRef<THREE.Group>(null);
  const osmosisSpiralGroupRef = useRef<THREE.Group>(null);
  const goldenSpiralBlocksRef = useRef<THREE.InstancedMesh>(null);
  const sierpinskiAnchorRef = useRef<THREE.LineSegments>(null);
  const activationRef = useRef(sierpinski4DEnabled ? 1 : 0);

  const resources = useMemo(() => {
    const rot4D = new THREE.Matrix4();

    // 1. 4D Hypercube Tesseract (depth=1 -> 16 sub-tesseracts + central tesseract)
    const hyperPos: number[] = [];
    const hyperW: number[] = [];
    const centers: Array<[number, number, number, number]> = [[0, 0, 0, 0]];
    const half0 = 1.65;
    const step = half0 * 0.52;
    for (let mask = 0; mask < 16; mask++) {
      centers.push([
        mask & 1 ? step : -step,
        mask & 2 ? step : -step,
        mask & 4 ? step : -step,
        mask & 8 ? step : -step,
      ]);
    }
    for (let ci = 0; ci < centers.length; ci++) {
      const c = centers[ci];
      const h = ci === 0 ? half0 : half0 * 0.45;
      for (let v = 0; v < 16; v++) {
        for (let bit = 0; bit < 4; bit++) {
          if ((v & (1 << bit)) === 0) {
            const u = v | (1 << bit);
            const p1x = c[0] + (v & 1 ? h : -h);
            const p1y = c[1] + (v & 2 ? h : -h);
            const p1z = c[2] + (v & 4 ? h : -h);
            const p1w = c[3] + (v & 8 ? h : -h);
            const p2x = c[0] + (u & 1 ? h : -h);
            const p2y = c[1] + (u & 2 ? h : -h);
            const p2z = c[2] + (u & 4 ? h : -h);
            const p2w = c[3] + (u & 8 ? h : -h);
            hyperPos.push(p1x, p1y, p1z, p2x, p2y, p2z);
            hyperW.push(p1w, p2w);
          }
        }
      }
    }
    const hyperGeo = new THREE.BufferGeometry();
    hyperGeo.setAttribute('position', new THREE.Float32BufferAttribute(hyperPos, 3));
    hyperGeo.setAttribute('aW', new THREE.Float32BufferAttribute(hyperW, 1));
    const hyperUniforms = {
      uRot4D: { value: rot4D },
      uWDist: { value: 3.8 },
      uColA: { value: new THREE.Color(0x38bdf8) },
      uColB: { value: new THREE.Color(0x34d399) },
      uColC: { value: new THREE.Color(0xfacc15) },
      uBoost: { value: 0 },
    };
    const hyperMat = new THREE.ShaderMaterial({
      vertexShader: HYPER_EDGE_VS,
      fragmentShader: HYPER_EDGE_FS,
      uniforms: hyperUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 2. 3-Axis 6-Face Inner Rubik Cube + 2x Doubled Outer Hypercube Shell (192 instances)
    const INNER_HALF = PEARL_PACKAGE_MANIFEST.rubikInnerHalf;
    const OUTER_HALF = PEARL_PACKAGE_MANIFEST.rubikOuterHalf;
    const RUBIK_TOTAL = 6 * 16 * 2;
    const rubikCubeletGeo = new THREE.BoxGeometry(0.46, 0.46, 0.46);
    const rubikCubeletMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.58,
      transparent: true,
      opacity: 0.62,
    });
    const rubikMatrices: THREE.Matrix4[] = [];
    const rubikColors: THREE.Color[] = [];
    const convergePts: number[] = [];
    const dummy = new THREE.Object3D();
    for (let f = 0; f < PEARL_RUBIK_FACE_SPECS.length; f++) {
      const spec = PEARL_RUBIK_FACE_SPECS[f];
      const nVec = new THREE.Vector3(...spec.normal);
      const uVec = new THREE.Vector3(...spec.uAxis);
      const vVec = new THREE.Vector3(...spec.vAxis);
      for (let shell = 0; shell < 2; shell++) {
        const halfExtent = shell === 0 ? INNER_HALF : OUTER_HALF;
        const spacing = shell === 0 ? 1.15 : 2.3;
        const scaleUnit = shell === 0 ? 1.0 : 1.75;
        for (let m = 0; m < 16; m++) {
          const gx = (m % 4) - 1.5;
          const gy = Math.floor(m / 4) - 1.5;
          const pos = nVec
            .clone()
            .multiplyScalar(halfExtent)
            .addScaledVector(uVec, gx * spacing)
            .addScaledVector(vVec, gy * spacing);
          dummy.position.copy(pos);
          dummy.scale.setScalar(scaleUnit);
          dummy.lookAt(0, 0, 0);
          dummy.updateMatrix();
          rubikMatrices.push(dummy.matrix.clone());
          rubikColors.push(
            new THREE.Color(spec.color).multiplyScalar(shell === 0 ? 0.95 : 0.62)
          );
          if (shell === 1 && (m === 0 || m === 3 || m === 12 || m === 15 || m === 5 || m === 10)) {
            convergePts.push(pos.x, pos.y, pos.z, 0, 0, 0);
          }
        }
      }
    }
    const innerCageBox = new THREE.BoxGeometry(INNER_HALF * 2, INNER_HALF * 2, INNER_HALF * 2);
    const innerCageGeo = new THREE.EdgesGeometry(innerCageBox);
    innerCageBox.dispose();
    const innerCageMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });

    const outerCageBox = new THREE.BoxGeometry(OUTER_HALF * 2, OUTER_HALF * 2, OUTER_HALF * 2);
    const outerCageGeo = new THREE.EdgesGeometry(outerCageBox);
    outerCageBox.dispose();
    const outerCageMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
    });

    const convergeGeo = new THREE.BufferGeometry();
    convergeGeo.setAttribute('position', new THREE.Float32BufferAttribute(convergePts, 3));
    const convergeMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
    });

    // 6 Sierpinski Orb Hypercube Lattice Prisms
    const sixOrbGeo = new THREE.OctahedronGeometry(0.26, 1);
    const sixOrbMats = PEARL_SIX_ORB_COLORS.map(
      (col, oi) =>
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.55,
          roughness: 0.22,
          metalness: 0.72,
          wireframe: oi % 2 === 1,
        })
    );

    // 3. Dual Quantum Rose Ψ(r,θ,t) GPU Eigenstate Interference Planes
    const roseGeo = new THREE.PlaneGeometry(13.2, 13.2);
    const roseUniforms = {
      uTime: { value: 0 },
      uEigenstates: { value: 5.0 },
      uCoherence: { value: 0.86 },
      uPerturb: { value: 0 },
    };
    const roseMat = new THREE.ShaderMaterial({
      uniforms: roseUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: QUANTUM_ROSE_VS,
      fragmentShader: QUANTUM_ROSE_FS,
    });

    // 4. Dual Mirror Symmetry: Flush 0.0.0.0 Dovetail Core + Side-B Fourier Cube + Dovetail Sync Lines
    const flushOct = new THREE.OctahedronGeometry(0.55, 0);
    const flushOriginGeo = new THREE.EdgesGeometry(flushOct);
    flushOct.dispose();
    const flushOriginMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
    });

    const sideBBox = new THREE.BoxGeometry(9.6, 9.6, 9.6);
    const sideBFourierGeo = new THREE.EdgesGeometry(sideBBox);
    sideBBox.dispose();
    const sideBFourierMat = new THREE.LineBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
    });

    const dovetailPts: number[] = [];
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const rx = Math.cos(ang) * 4.8;
      const ry = Math.sin(ang) * 4.8;
      dovetailPts.push(rx, ry, -3.4, 0, 0, 0);
      dovetailPts.push(0, 0, 0, -rx, -ry, 3.4);
    }
    const dovetailGeo = new THREE.BufferGeometry();
    dovetailGeo.setAttribute('position', new THREE.Float32BufferAttribute(dovetailPts, 3));
    const dovetailMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
    });

    // 5. Hamiltonian Phase Driver 4D Energy Field
    const hamRingGeo = new THREE.RingGeometry(1.8, 2.1, 48);
    const hamRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const hamInnerGeo = new THREE.SphereGeometry(1.2, 24, 24);
    const hamInnerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
    });

    // 6. 6D Microdot Field (7x7x7 = 343 equidistant projected cell intersections)
    const MICRODOT_DIM = 7;
    const mdPositions: number[] = [];
    const mdExtraUV: number[] = [];
    const mdHueGrades: number[] = [];
    const mdGridCoords: Array<{ x: number; y: number; z: number; w: number; u: number; v: number }> = [];
    const gridIdxMap = new Map<string, number>();

    for (let ix = 0; ix < MICRODOT_DIM; ix++) {
      for (let iy = 0; iy < MICRODOT_DIM; iy++) {
        for (let iz = 0; iz < MICRODOT_DIM; iz++) {
          const nx = (ix / (MICRODOT_DIM - 1) - 0.5) * 4.8;
          const ny = (iy / (MICRODOT_DIM - 1) - 0.5) * 4.8;
          const nz = (iz / (MICRODOT_DIM - 1) - 0.5) * 4.8;
          const nw = ((ix + iy + iz) / ((MICRODOT_DIM - 1) * 3) - 0.5) * 2.2;
          const nu = ((ix - iy) / (MICRODOT_DIM - 1)) * 1.4;
          const nv = ((iy - iz) / (MICRODOT_DIM - 1)) * 1.4;
          const pIdx = mdGridCoords.length;
          gridIdxMap.set(`${ix},${iy},${iz}`, pIdx);
          mdGridCoords.push({ x: nx, y: ny, z: nz, w: nw, u: nu, v: nv });
          mdPositions.push(nx, ny, nz);
          mdExtraUV.push(nw, nu, nv);
          mdHueGrades.push(((ix + iy * 2 + iz * 3) % 12) / 12);
        }
      }
    }

    const mdLinePositions: number[] = [];
    const mdLineExtraUV: number[] = [];
    const mdLineHueGrades: number[] = [];
    const pushMdEdge = (aIdx: number, bIdx: number) => {
      const a = mdGridCoords[aIdx];
      const b = mdGridCoords[bIdx];
      mdLinePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      mdLineExtraUV.push(a.w, a.u, a.v, b.w, b.u, b.v);
      mdLineHueGrades.push(mdHueGrades[aIdx], mdHueGrades[bIdx]);
    };
    for (let ix = 0; ix < MICRODOT_DIM; ix++) {
      for (let iy = 0; iy < MICRODOT_DIM; iy++) {
        for (let iz = 0; iz < MICRODOT_DIM; iz++) {
          const cur = gridIdxMap.get(`${ix},${iy},${iz}`)!;
          if (ix + 1 < MICRODOT_DIM) pushMdEdge(cur, gridIdxMap.get(`${ix + 1},${iy},${iz}`)!);
          if (iy + 1 < MICRODOT_DIM) pushMdEdge(cur, gridIdxMap.get(`${ix},${iy + 1},${iz}`)!);
          if (iz + 1 < MICRODOT_DIM) pushMdEdge(cur, gridIdxMap.get(`${ix},${iy},${iz + 1}`)!);
        }
      }
    }

    const microdotUniforms = {
      uRot4D: { value: rot4D },
      uWDist: { value: 3.8 },
      uTime: { value: 0 },
      uAngleUV: { value: 0 },
      uAngleVW: { value: 0 },
      uHueBase: { value: 192 / 360 },
      uSignalEnergy: { value: 0.15 },
      uPointSize: { value: 5.5 },
    };

    const microdotPointsGeo = new THREE.BufferGeometry();
    microdotPointsGeo.setAttribute('position', new THREE.Float32BufferAttribute(mdPositions, 3));
    microdotPointsGeo.setAttribute('aWUV', new THREE.Float32BufferAttribute(mdExtraUV, 3));
    microdotPointsGeo.setAttribute('aHueGrade', new THREE.Float32BufferAttribute(mdHueGrades, 1));
    const microdotPointsMat = new THREE.ShaderMaterial({
      uniforms: microdotUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: MICRODOT_POINTS_VS,
      fragmentShader: MICRODOT_POINTS_FS,
    });

    const microdotLinesGeo = new THREE.BufferGeometry();
    microdotLinesGeo.setAttribute('position', new THREE.Float32BufferAttribute(mdLinePositions, 3));
    microdotLinesGeo.setAttribute('aWUV', new THREE.Float32BufferAttribute(mdLineExtraUV, 3));
    microdotLinesGeo.setAttribute('aHueGrade', new THREE.Float32BufferAttribute(mdLineHueGrades, 1));
    const microdotLinesMat = new THREE.ShaderMaterial({
      uniforms: microdotUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: MICRODOT_LINES_VS,
      fragmentShader: MICRODOT_LINES_FS,
    });

    const microBeforeRingGeo = new THREE.RingGeometry(4.4, 4.44, 48);
    const microBeforeRingMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
    });
    const microAfterRingGeo = new THREE.RingGeometry(4.7, 4.74, 48);
    const microAfterRingMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
    });

    // 7. Sephiroth Six-Axis Sierpinski Recursion + Golden-Spiral Osmosis Amalgamation
    const goldenSpiralTex = createGoldenSpiralOsmosisTexture();
    const baseAxes = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];
    const triCombos: ReadonlyArray<[number, number, number]> = [
      [0, 2, 4], [0, 2, 5], [0, 3, 4], [0, 3, 5],
      [1, 2, 4], [1, 2, 5], [1, 3, 4], [1, 3, 5],
    ];
    const edgeCombos: ReadonlyArray<[number, number]> = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [2, 5], [3, 4], [3, 5],
    ];

    const sephLinePts: number[] = [];
    const facePts: number[] = [];
    const edgePts: number[] = [];
    const gemPts: number[] = [];
    const intersectionAnchors: THREE.Vector3[] = [];

    const recurseSephiroth = (center: THREE.Vector3, size: number, depth: number) => {
      const verts = baseAxes.map((ax) => ax.clone().multiplyScalar(size).add(center));
      if (depth === 0) {
        for (const [i, j] of edgeCombos) {
          sephLinePts.push(verts[i].x, verts[i].y, verts[i].z, verts[j].x, verts[j].y, verts[j].z);
          const mid = verts[i].clone().add(verts[j]).multiplyScalar(0.5);
          edgePts.push(mid.x, mid.y, mid.z);
        }
        for (const [a, b, c] of triCombos) {
          const cen = verts[a].clone().add(verts[b]).add(verts[c]).divideScalar(3);
          facePts.push(cen.x, cen.y, cen.z);
        }
        for (const v of verts) {
          gemPts.push(v.x, v.y, v.z);
          intersectionAnchors.push(v.clone());
        }
        return;
      }
      const nextSize = size * 0.45;
      const offset = size * 0.55;
      for (const ax of baseAxes) {
        recurseSephiroth(center.clone().add(ax.clone().multiplyScalar(offset)), nextSize, depth - 1);
      }
    };
    recurseSephiroth(new THREE.Vector3(0, 0, 0), 3.1, 1);

    const sephLineGeo = new THREE.BufferGeometry();
    sephLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(sephLinePts, 3));
    const sephLineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
    });

    const mkPtsGeo = (arr: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      return g;
    };
    const mkPtsMat = (color: number, size: number) =>
      new THREE.PointsMaterial({
        color,
        size,
        map: goldenSpiralTex,
        alphaTest: 0.02,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

    const facePtsGeo = mkPtsGeo(facePts);
    const facePtsMat = mkPtsMat(0xf43f5e, 0.32);
    const edgePtsGeo = mkPtsGeo(edgePts);
    const edgePtsMat = mkPtsMat(0x34d399, 0.28);
    const gemPtsGeo = mkPtsGeo(gemPts);
    const gemPtsMat = mkPtsMat(0xfacc15, 0.4);

    // North/South Polar Apex Diameter Bridges + Sephiroth Twin Coaxial Barrels
    const polarPts: number[] = [];
    for (let k = 0; k < 12; k++) {
      const phi = (k / 12) * Math.PI * 2;
      const rx = Math.cos(phi) * 2.2;
      const rz = Math.sin(phi) * 2.2;
      polarPts.push(0, 3.6, 0, rx, 0.9, rz);
      polarPts.push(0, -3.6, 0, -rx, -0.9, -rz);
    }
    const polarGeo = new THREE.BufferGeometry();
    polarGeo.setAttribute('position', new THREE.Float32BufferAttribute(polarPts, 3));
    const polarMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
    });

    // Golden-Spiral Pathed Osmosis Amalgamation connecting Sierpinski Intersections + Origin
    const PHI_STEP = PEARL_PACKAGE_MANIFEST.goldenAngle;
    const sortedAnchors = intersectionAnchors
      .slice()
      .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const curvePts: THREE.Vector3[] = [];
    const takeCount = Math.min(36, sortedAnchors.length);
    for (let i = 0; i < takeCount; i++) {
      const anchor = sortedAnchors[(i * 7) % sortedAnchors.length];
      const theta = i * PHI_STEP;
      const spiralRad = 0.28 * Math.exp(0.055 * i);
      curvePts.push(
        new THREE.Vector3(
          anchor.x * 0.72 + Math.cos(theta) * spiralRad * 0.35,
          anchor.y * 0.72 + Math.sin(theta) * spiralRad * 0.35,
          anchor.z * 0.72 + (i / Math.max(1, takeCount - 1) - 0.5) * 1.15
        )
      );
    }
    const osmosisSpline = new THREE.CatmullRomCurve3(curvePts, true, 'catmullrom', 0.45);
    const osmosisCurveGeo = new THREE.BufferGeometry().setFromPoints(osmosisSpline.getPoints(180));
    const osmosisCurveMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
    });
    const osmosisLineObj = new THREE.Line(osmosisCurveGeo, osmosisCurveMat);

    const nexusSpokePts: number[] = [];
    for (let i = 0; i < takeCount; i += 2) {
      const a = sortedAnchors[(i * 7) % sortedAnchors.length];
      nexusSpokePts.push(0, 0, 0, a.x, a.y, a.z);
    }
    const nexusSpokeGeo = new THREE.BufferGeometry();
    nexusSpokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(nexusSpokePts, 3));
    const nexusSpokeMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
    });

    // 8. Golden Spiral PoW Block Constellation (512 GPU-instanced golden-angle crystal blocks)
    const SPIRAL_BLOCK_COUNT = 512;
    const spiralBlockGeo = new THREE.BoxGeometry(0.18, 0.18, 0.04);
    const spiralBlockMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spiralMatrices: THREE.Matrix4[] = [];
    const spiralColors: THREE.Color[] = [];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < SPIRAL_BLOCK_COUNT; i++) {
      const halfIdx = i < SPIRAL_BLOCK_COUNT / 2 ? i : i - SPIRAL_BLOCK_COUNT / 2;
      const sideSign = i < SPIRAL_BLOCK_COUNT / 2 ? 1 : -1;
      const frac = halfIdx / (SPIRAL_BLOCK_COUNT / 2);
      const radius = 0.75 + Math.sqrt(frac) * 4.95;
      const theta = halfIdx * PHI_STEP * sideSign;
      const yLift = sideSign * (0.2 + frac * 1.45) * Math.sin(theta * 0.5);
      dummy.position.set(Math.cos(theta) * radius, yLift, Math.sin(theta) * radius);
      dummy.rotation.set(theta * 0.25, -theta, sideSign * 0.4);
      dummy.scale.setScalar(0.65 + (1 - frac) * 0.65);
      dummy.updateMatrix();
      spiralMatrices.push(dummy.matrix.clone());
      tmpCol.setHSL((0.52 + frac * 0.34 + (sideSign > 0 ? 0 : 0.12)) % 1, 0.88, 0.62);
      spiralColors.push(tmpCol.clone());
    }

    // 9. Main Origin Containment Sphere + Sierpinski Anchor Bridge (World Space radius = 2.32)
    const originR = PEARL_PACKAGE_MANIFEST.originSphereRadius;
    const originSphereGeo = new THREE.SphereGeometry(originR, 48, 32);
    const originSphereUniforms = {
      uTime: { value: 0 },
      uSierpinskiBoost: { value: 0 },
      uAudioRms: { value: 0 },
    };
    const originSphereMat = new THREE.ShaderMaterial({
      uniforms: originSphereUniforms,
      vertexShader: ORIGIN_SPHERE_FRESNEL_VS,
      fragmentShader: ORIGIN_SPHERE_FRESNEL_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    // Sierpinski Anchor Tetrahedron-Octahedron Lattice locking the Origin Sphere Shell directly to [0, 0, 0]
    const anchorPts: number[] = [];
    const anchorCols: number[] = [];
    const cRed = new THREE.Color('#ef4444');
    const cCyan = new THREE.Color('#06b6d4');
    const cGold = new THREE.Color('#facc15');
    const pushSierpAnchorTri = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      c: THREE.Vector3,
      depth: number,
      col: THREE.Color
    ) => {
      if (depth <= 0) {
        anchorPts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        anchorPts.push(b.x, b.y, b.z, c.x, c.y, c.z);
        anchorPts.push(c.x, c.y, c.z, a.x, a.y, a.z);
        for (let k = 0; k < 6; k++) anchorCols.push(col.r, col.g, col.b);
        return;
      }
      const ab = a.clone().add(b).multiplyScalar(0.5);
      const bc = b.clone().add(c).multiplyScalar(0.5);
      const ca = c.clone().add(a).multiplyScalar(0.5);
      pushSierpAnchorTri(a, ab, ca, depth - 1, col);
      pushSierpAnchorTri(ab, b, bc, depth - 1, col);
      pushSierpAnchorTri(ca, bc, c, depth - 1, col);
    };

    const octVerts = baseAxes.map((ax) => ax.clone().multiplyScalar(originR * 0.985));
    triCombos.forEach(([i, j, k], idx) => {
      pushSierpAnchorTri(octVerts[i], octVerts[j], octVerts[k], 2, idx % 2 === 0 ? cCyan : cRed);
    });
    // Six cardinal Sierpinski-to-Pearl ZWJ center tethers locking outer vertices straight into [0,0,0]
    for (const v of octVerts) {
      anchorPts.push(0, 0, 0, v.x, v.y, v.z);
      anchorCols.push(cGold.r, cGold.g, cGold.b, cGold.r, cGold.g, cGold.b);
    }

    const sierpinskiAnchorGeo = new THREE.BufferGeometry();
    sierpinskiAnchorGeo.setAttribute('position', new THREE.Float32BufferAttribute(anchorPts, 3));
    sierpinskiAnchorGeo.setAttribute('color', new THREE.Float32BufferAttribute(anchorCols, 3));
    const sierpinskiAnchorMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
    });

    return {
      rot4D,
      hyperGeo,
      hyperMat,
      hyperUniforms,
      RUBIK_TOTAL,
      rubikCubeletGeo,
      rubikCubeletMat,
      rubikMatrices,
      rubikColors,
      innerCageGeo,
      innerCageMat,
      outerCageGeo,
      outerCageMat,
      convergeGeo,
      convergeMat,
      sixOrbGeo,
      sixOrbMats,
      roseGeo,
      roseMat,
      roseUniforms,
      flushOriginGeo,
      flushOriginMat,
      sideBFourierGeo,
      sideBFourierMat,
      dovetailGeo,
      dovetailMat,
      hamRingGeo,
      hamRingMat,
      hamInnerGeo,
      hamInnerMat,
      microdotPointsGeo,
      microdotPointsMat,
      microdotLinesGeo,
      microdotLinesMat,
      microdotUniforms,
      microBeforeRingGeo,
      microBeforeRingMat,
      microAfterRingGeo,
      microAfterRingMat,
      goldenSpiralTex,
      sephLineGeo,
      sephLineMat,
      facePtsGeo,
      facePtsMat,
      edgePtsGeo,
      edgePtsMat,
      gemPtsGeo,
      gemPtsMat,
      polarGeo,
      polarMat,
      osmosisCurveGeo,
      osmosisCurveMat,
      osmosisLineObj,
      nexusSpokeGeo,
      nexusSpokeMat,
      SPIRAL_BLOCK_COUNT,
      spiralBlockGeo,
      spiralBlockMat,
      spiralMatrices,
      spiralColors,
      originSphereGeo,
      originSphereMat,
      originSphereUniforms,
      sierpinskiAnchorGeo,
      sierpinskiAnchorMat,
    };
  }, []);

  // Populate static InstancedMesh transforms once on mount
  const rubikMeshRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const rMesh = rubikMeshRef.current;
    if (rMesh) {
      for (let i = 0; i < resources.rubikMatrices.length; i++) {
        rMesh.setMatrixAt(i, resources.rubikMatrices[i]);
        rMesh.setColorAt(i, resources.rubikColors[i]);
      }
      rMesh.instanceMatrix.needsUpdate = true;
      if (rMesh.instanceColor) rMesh.instanceColor.needsUpdate = true;
    }

    const sMesh = goldenSpiralBlocksRef.current;
    if (sMesh) {
      for (let i = 0; i < resources.spiralMatrices.length; i++) {
        sMesh.setMatrixAt(i, resources.spiralMatrices[i]);
        sMesh.setColorAt(i, resources.spiralColors[i]);
      }
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
    }
  }, [resources]);

  // Complete GPU resource disposal on unmount
  useEffect(() => {
    return () => {
      resources.hyperGeo.dispose();
      resources.hyperMat.dispose();
      resources.rubikCubeletGeo.dispose();
      resources.rubikCubeletMat.dispose();
      resources.innerCageGeo.dispose();
      resources.innerCageMat.dispose();
      resources.outerCageGeo.dispose();
      resources.outerCageMat.dispose();
      resources.convergeGeo.dispose();
      resources.convergeMat.dispose();
      resources.sixOrbGeo.dispose();
      resources.sixOrbMats.forEach((m) => m.dispose());
      resources.roseGeo.dispose();
      resources.roseMat.dispose();
      resources.flushOriginGeo.dispose();
      resources.flushOriginMat.dispose();
      resources.sideBFourierGeo.dispose();
      resources.sideBFourierMat.dispose();
      resources.dovetailGeo.dispose();
      resources.dovetailMat.dispose();
      resources.hamRingGeo.dispose();
      resources.hamRingMat.dispose();
      resources.hamInnerGeo.dispose();
      resources.hamInnerMat.dispose();
      resources.microdotPointsGeo.dispose();
      resources.microdotPointsMat.dispose();
      resources.microdotLinesGeo.dispose();
      resources.microdotLinesMat.dispose();
      resources.microBeforeRingGeo.dispose();
      resources.microBeforeRingMat.dispose();
      resources.microAfterRingGeo.dispose();
      resources.microAfterRingMat.dispose();
      resources.goldenSpiralTex.dispose();
      resources.sephLineGeo.dispose();
      resources.sephLineMat.dispose();
      resources.facePtsGeo.dispose();
      resources.facePtsMat.dispose();
      resources.edgePtsGeo.dispose();
      resources.edgePtsMat.dispose();
      resources.gemPtsGeo.dispose();
      resources.gemPtsMat.dispose();
      resources.polarGeo.dispose();
      resources.polarMat.dispose();
      resources.osmosisCurveGeo.dispose();
      resources.osmosisCurveMat.dispose();
      resources.nexusSpokeGeo.dispose();
      resources.nexusSpokeMat.dispose();
      resources.spiralBlockGeo.dispose();
      resources.spiralBlockMat.dispose();
      resources.originSphereGeo.dispose();
      resources.originSphereMat.dispose();
      resources.sierpinskiAnchorGeo.dispose();
      resources.sierpinskiAnchorMat.dispose();
    };
  }, [resources]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const audioRms = fm.active ? fm.rms : 0;
    const tl = torsionLorenzEngine.getSnapshot();
    const targetAct = sierpinski4DEnabled ? 1 : 0;
    activationRef.current += (targetAct - activationRef.current) * Math.min(1, dt * 4.5);
    const act = activationRef.current;

    // 4D Tesseract & 6D Microdot shared rotation matrix (zero allocations)
    write4DRotationMatrix(
      resources.rot4D,
      t * 0.22 + tl.angularDisplacementTheta * 0.35,
      t * 0.31,
      t * 0.17 + audioRms * 0.4,
      t * 0.14
    );

    resources.hyperUniforms.uBoost.value = act * 0.7 + audioRms * 0.5 + tl.decompressionPulse * 0.3;
    resources.roseUniforms.uTime.value = t * 0.65;
    resources.roseUniforms.uPerturb.value = audioRms * 2.2 + act * 0.8 + Math.abs(tl.angularVelocityOmega) * 0.15;

    resources.microdotUniforms.uTime.value = t;
    resources.microdotUniforms.uAngleUV.value = t * 0.28 + tl.angularDisplacementTheta * 0.25;
    resources.microdotUniforms.uAngleVW.value = t * 0.21;
    resources.microdotUniforms.uSignalEnergy.value =
      0.15 + audioRms * 0.85 + act * 0.25 + tl.decompressionPulse * 0.2;

    resources.originSphereUniforms.uTime.value = t;
    resources.originSphereUniforms.uSierpinskiBoost.value = act;
    resources.originSphereUniforms.uAudioRms.value = audioRms;

    // Exact animation cadence from The-Pearl-of-The-Oasis-main/index.html coupled with torsion oscillator theta
    const hamPhase = t * 1.15;
    if (hamRingRef.current) {
      hamRingRef.current.rotation.z = hamPhase * 0.7 + tl.angularDisplacementTheta;
      hamRingRef.current.rotation.x = Math.PI * 0.5 + 0.25 * Math.cos(hamPhase * 1.5);
    }
    if (hamInnerRef.current) {
      hamInnerRef.current.rotation.y = hamPhase * 0.5 + tl.angularDisplacementTheta * 0.8;
      hamInnerRef.current.rotation.x = hamPhase * 0.3;
    }
    if (flushCoreRef.current) {
      flushCoreRef.current.rotation.y = -hamPhase * 0.6 - tl.angularDisplacementTheta;
      flushCoreRef.current.rotation.z = hamPhase * 0.4;
    }
    if (sideBCubeRef.current) {
      sideBCubeRef.current.rotation.y = -t * 0.08 + tl.angularDisplacementTheta * 0.25;
    }
    if (dovetailLinesRef.current) {
      resources.dovetailMat.opacity = 0.15 + 0.09 * Math.sin(hamPhase) + act * 0.12;
    }
    if (microBeforeRef.current) {
      microBeforeRef.current.rotation.z = t * 0.18;
    }
    if (microAfterRef.current) {
      microAfterRef.current.rotation.z = -t * 0.22;
      microAfterRef.current.rotation.x = Math.sin(t * 0.35) * 0.25;
    }
    if (sephirothGroupRef.current) {
      sephirothGroupRef.current.rotation.y += dt * (0.09 + act * 0.14);
      if (osmosisSpiralGroupRef.current) {
        osmosisSpiralGroupRef.current.rotation.y = sephirothGroupRef.current.rotation.y;
      }
    }
    if (rubikGroupRef.current) {
      rubikGroupRef.current.rotation.y += dt * 0.06;
      rubikGroupRef.current.rotation.x = Math.sin(t * 0.25) * 0.09;
    }
    if (sixOrbGroupRef.current) {
      sixOrbGroupRef.current.rotation.y -= dt * 0.65;
      sixOrbGroupRef.current.rotation.z += dt * 0.35;
      const activeIdx = Math.floor(t * 0.8) % 6;
      for (let oi = 0; oi < 6; oi++) {
        const mesh = sixOrbRefs.current[oi];
        if (!mesh) continue;
        const pulse = oi === activeIdx ? 1.32 + 0.2 * Math.sin(hamPhase * 2.0) : 0.88;
        mesh.scale.setScalar(pulse);
      }
    }
    if (goldenSpiralBlocksRef.current) {
      goldenSpiralBlocksRef.current.rotation.y -= dt * 0.12;
    }
    if (sierpinskiAnchorRef.current) {
      sierpinskiAnchorRef.current.rotation.y = t * 0.09 + tl.angularDisplacementTheta * 0.4;
      resources.sierpinskiAnchorMat.opacity = 0.36 + act * 0.42 + audioRms * 0.14;
    }
    if (masterGroupRef.current) {
      masterGroupRef.current.rotation.y =
        Math.sin(t * 0.12) * 0.16 + tl.angularDisplacementTheta * 0.18;
    }
  });

  const coreScale = PEARL_PACKAGE_MANIFEST.masterCoreScale;

  return (
    <group
      name="pearl-of-the-oasis-origin-sphere"
      position={[0, 0, 0]}
      userData={{
        zwjAnchor: PEARL_PACKAGE_MANIFEST.originAnchor,
        repository: PEARL_PACKAGE_MANIFEST.repository,
      }}
    >
      {/* Main Origin Containment Sphere + Sierpinski Anchor Lattice locked to [0, 0, 0] */}
      <mesh geometry={resources.originSphereGeo} material={resources.originSphereMat} />
      <SphericalLatticeInteriorMesh
        radius={PEARL_PACKAGE_MANIFEST.originSphereRadius}
        opacityScale={0.9}
        phaseOffset={Math.PI * 0.25}
      />
      <lineSegments
        ref={sierpinskiAnchorRef}
        geometry={resources.sierpinskiAnchorGeo}
        material={resources.sierpinskiAnchorMat}
      />

      {/* Entire Pearl of The Oasis Master Group scaled flush into ZWJ centered origin space */}
      <group ref={masterGroupRef} scale={coreScale}>
        {/* Local core illumination for Rubik cubelets & 6 Sierpinski prism orbs */}
        <pointLight color="#38bdf8" intensity={1.8} distance={10} />
        <pointLight color="#facc15" intensity={1.2} distance={8} position={[0, 2.5, 0]} />

        {/* 1. 4D Tesseract Hypercube */}
        <lineSegments geometry={resources.hyperGeo} material={resources.hyperMat} />

        {/* 2. 3-Axis 6-Face Inner Rubik Cube + 2x Doubled Outer Hypercube Shell + 6-Orb Sierpinski Prisms */}
        <group ref={rubikGroupRef}>
          <instancedMesh
            ref={rubikMeshRef}
            args={[resources.rubikCubeletGeo, resources.rubikCubeletMat, resources.RUBIK_TOTAL]}
          />
          <lineSegments geometry={resources.innerCageGeo} material={resources.innerCageMat} />
          <lineSegments geometry={resources.outerCageGeo} material={resources.outerCageMat} />
          <lineSegments geometry={resources.convergeGeo} material={resources.convergeMat} />

          <group ref={sixOrbGroupRef}>
            {PEARL_SIX_ORB_OFFSETS.map((off, oi) => (
              <mesh
                key={oi}
                ref={(el) => {
                  sixOrbRefs.current[oi] = el;
                }}
                position={[off[0] * 0.85, off[1] * 0.85, off[2] * 0.85]}
                geometry={resources.sixOrbGeo}
                material={resources.sixOrbMats[oi]}
              />
            ))}
          </group>
        </group>

        {/* 3. Opposing Dual Quantum Rose Ψ(r,θ,t) GPU Eigenstate Interference Planes */}
        <mesh position={[0, 0, -3.4]} geometry={resources.roseGeo} material={resources.roseMat} />
        <mesh
          position={[0, 0, 3.4]}
          rotation={[0, Math.PI, 0]}
          geometry={resources.roseGeo}
          material={resources.roseMat}
        />

        {/* 4. Dual Mirror Symmetry: Flush 0.0.0.0 Dovetail Core + Side-B Fourier Cube + Dovetail Sync */}
        <group>
          <lineSegments
            ref={flushCoreRef}
            geometry={resources.flushOriginGeo}
            material={resources.flushOriginMat}
          />
          <lineSegments
            ref={sideBCubeRef}
            geometry={resources.sideBFourierGeo}
            material={resources.sideBFourierMat}
          />
          <lineSegments
            ref={dovetailLinesRef}
            geometry={resources.dovetailGeo}
            material={resources.dovetailMat}
          />
        </group>

        {/* 5. Hamiltonian Phase Driver 4D Energy Field */}
        <group>
          <mesh
            ref={hamRingRef}
            rotation={[Math.PI * 0.5, 0, 0]}
            geometry={resources.hamRingGeo}
            material={resources.hamRingMat}
          />
          <mesh
            ref={hamInnerRef}
            geometry={resources.hamInnerGeo}
            material={resources.hamInnerMat}
          />
        </group>

        {/* 6. 6D Microdot Field & Golden-Spiral Osmosis Reticle */}
        <group>
          <points geometry={resources.microdotPointsGeo} material={resources.microdotPointsMat} />
          <lineSegments
            geometry={resources.microdotLinesGeo}
            material={resources.microdotLinesMat}
          />
          <lineLoop
            ref={microBeforeRef}
            geometry={resources.microBeforeRingGeo}
            material={resources.microBeforeRingMat}
          />
          <lineLoop
            ref={microAfterRef}
            geometry={resources.microAfterRingGeo}
            material={resources.microAfterRingMat}
          />
        </group>

        {/* 7. Sephiroth Six-Axis Sierpinski Recursion + Polar Apex Bridges */}
        <group ref={sephirothGroupRef}>
          <lineSegments geometry={resources.sephLineGeo} material={resources.sephLineMat} />
          <points geometry={resources.facePtsGeo} material={resources.facePtsMat} />
          <points geometry={resources.edgePtsGeo} material={resources.edgePtsMat} />
          <points geometry={resources.gemPtsGeo} material={resources.gemPtsMat} />
          <lineSegments geometry={resources.polarGeo} material={resources.polarMat} />
        </group>

        {/* 8. Golden-Spiral Pathed Osmosis Amalgamation + Nexus Spokes to [0, 0, 0] */}
        <group ref={osmosisSpiralGroupRef}>
          <primitive object={resources.osmosisLineObj} />
          <lineSegments geometry={resources.nexusSpokeGeo} material={resources.nexusSpokeMat} />
        </group>

        {/* 9. Golden Spiral PoW Block Constellation */}
        <instancedMesh
          ref={goldenSpiralBlocksRef}
          args={[
            resources.spiralBlockGeo,
            resources.spiralBlockMat,
            resources.SPIRAL_BLOCK_COUNT,
          ]}
        />
      </group>
    </group>
  );
}
