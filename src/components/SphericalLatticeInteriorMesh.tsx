import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  LATTICE_CELL_COUNT,
  sphericalLatticeStreamBus,
} from '../modules/SphericalLatticeStreamBus';

const LATTICE_SHELL_VS = `
  precision highp float;
  uniform float uTime;
  uniform float uPulse;
  uniform float uWavePhi;
  uniform vec4 uHashVec;
  varying vec3 vLocalPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 normDir = normalize(position);
    float phi = asin(clamp(normDir.y, -1.0, 1.0));
    float waveDist = abs(phi - uWavePhi);
    float waveRing = exp(-waveDist * waveDist * 16.0) * uPulse;
    float harmonic = sin(uv.x * 37.6991 + uTime * 1.4 + uHashVec.x * 6.2831)
                   * cos(uv.y * 18.8495 - uTime * 1.1 + uHashVec.y * 6.2831);
    vec3 displaced = position + normDir * (waveRing * 0.11 + harmonic * (0.015 + uPulse * 0.035));
    vLocalPos = displaced;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const LATTICE_SHELL_FS = `
  precision highp float;
  uniform float uTime;
  uniform float uPulse;
  uniform float uTransitionMix;
  uniform float uWavePhi;
  uniform float uEntropy;
  uniform vec4 uHashVec;
  uniform float uOpacityScale;
  varying vec3 vLocalPos;
  varying vec2 vUv;

  void main() {
    vec3 n = normalize(vLocalPos);
    float phi = asin(clamp(n.y, -1.0, 1.0));
    float theta = atan(n.z, n.x);

    // Dynamic hash-driven circumference partitioning (squares vs triangles)
    float u = fract(theta / 6.2831853 + uHashVec.x * 0.25 + uTime * 0.015);
    float v = clamp((phi / 3.1415926) + 0.5, 0.0, 1.0);

    vec2 sqGrid = vec2(u * (12.0 + floor(uHashVec.y * 8.0)), v * 8.0);
    vec2 sqDist = abs(fract(sqGrid) - 0.5);
    float squareEdge = 1.0 - smoothstep(0.41, 0.48, max(sqDist.x, sqDist.y));

    // Triangular diagonal lattice overlay modulated by hash bytes z & w
    float triSkew = fract(sqGrid.x + sqGrid.y * 0.5 + uHashVec.z * 0.5);
    float triSkewRev = fract(sqGrid.x - sqGrid.y * 0.5 + uHashVec.w * 0.5);
    float triDiag = 1.0 - smoothstep(0.0, 0.065, min(abs(triSkew - 0.5), abs(triSkewRev - 0.5)));

    // Wavefront sweep triggered when a new key or data packet is processed
    float waveDist = abs(phi - uWavePhi);
    float waveBand = exp(-waveDist * waveDist * 14.0) * (0.35 + uPulse * 1.25);

    // Smooth blend between cyan square state, violet/emerald triangle state, and golden packet pulse
    vec3 sqCol = vec3(0.08, 0.85, 0.96);
    vec3 triCol = vec3(0.68, 0.36, 0.98);
    vec3 pulseCol = vec3(0.99, 0.78, 0.22);

    float shapeMix = clamp(0.5 + 0.45 * sin(u * 12.566 + uHashVec.z * 6.2831 + uTime * 0.6), 0.0, 1.0);
    vec3 baseCol = mix(sqCol, triCol, shapeMix);
    vec3 col = mix(baseCol, pulseCol, clamp(waveBand * 0.72 + uTransitionMix * 0.25, 0.0, 1.0));

    float pattern = max(squareEdge * 0.55, triDiag * (0.45 + 0.45 * uEntropy));
    float alpha = (pattern * (0.14 + uPulse * 0.26) + waveBand * 0.32) * uOpacityScale;
    if (alpha < 0.015) discard;

    gl_FragColor = vec4(col * (1.0 + uPulse * 0.55), clamp(alpha, 0.0, 0.72));
  }
`;

// Reusable pre-allocated math objects (Zero GC inside useFrame)
const _normalVec = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _cSquare = new THREE.Color('#22d3ee');
const _cTriangle = new THREE.Color('#c084fc');
const _cPulse = new THREE.Color('#fbbf24');
const _cKey = new THREE.Color('#34d399');

export interface SphericalLatticeInteriorMeshProps {
  /** Radius of the enclosing outer sphere; internal lattice sits comfortably inside it */
  radius: number;
  /** Subtle overall opacity multiplier so center mechanisms stay uncluttered */
  opacityScale?: number;
  /** Phase offset (radians) to differentiate multiple orbiting quadrant spheres */
  phaseOffset?: number;
}

export function SphericalLatticeInteriorMesh({
  radius,
  opacityScale = 0.85,
  phaseOffset = 0,
}: SphericalLatticeInteriorMeshProps) {
  const squaresRef = useRef<THREE.InstancedMesh>(null);
  const trianglesRef = useRef<THREE.InstancedMesh>(null);
  const shellRef = useRef<THREE.Mesh>(null);

  const interiorRadius = radius * 0.905;
  const cellBaseScale = Math.max(0.28, interiorRadius * 0.115);

  const resources = useMemo(() => {
    // Crisp hollow Square frame geometry (4-segment ring rotated 45 deg so corners align cleanly)
    const sqGeo = new THREE.RingGeometry(0.58, 0.92, 4, 1);
    sqGeo.rotateZ(Math.PI / 4);
    const sqMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: Math.min(0.9, 0.78 * opacityScale),
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    // Crisp hollow Triangle frame geometry (3-segment ring)
    const triGeo = new THREE.RingGeometry(0.56, 0.94, 3, 1);
    const triMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: Math.min(0.9, 0.82 * opacityScale),
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    // Interior geodesic shader shell encoding hash stream & travelling key pulse wave
    const shellGeo = new THREE.SphereGeometry(interiorRadius * 0.985, 36, 24);
    const shellUniforms = {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uTransitionMix: { value: 0 },
      uWavePhi: { value: -1.5 },
      uEntropy: { value: 0.5 },
      uHashVec: { value: new THREE.Vector4(0.2, 0.5, 0.8, 0.4) },
      uOpacityScale: { value: opacityScale },
    };
    const shellMat = new THREE.ShaderMaterial({
      uniforms: shellUniforms,
      vertexShader: LATTICE_SHELL_VS,
      fragmentShader: LATTICE_SHELL_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    return {
      sqGeo,
      sqMat,
      triGeo,
      triMat,
      shellGeo,
      shellMat,
      shellUniforms,
    };
  }, [interiorRadius, opacityScale]);

  useEffect(() => {
    if (squaresRef.current) {
      squaresRef.current.computeBoundingSphere();
    }
    if (trianglesRef.current) {
      trianglesRef.current.computeBoundingSphere();
    }
    return () => {
      resources.sqGeo.dispose();
      resources.sqMat.dispose();
      resources.triGeo.dispose();
      resources.triMat.dispose();
      resources.shellGeo.dispose();
      resources.shellMat.dispose();
    };
  }, [resources]);

  useFrame((state, delta) => {
    const elapsed = state.clock.getElapsedTime();
    sphericalLatticeStreamBus.advanceFrame(elapsed, delta);

    const scalars = sphericalLatticeStreamBus.getFrameScalars();
    const cells = sphericalLatticeStreamBus.cells;
    const pulse = scalars.pulseIntensity;
    const tMix = scalars.transitionMix;

    // Update Geodesic Interior Shell Uniforms
    resources.shellUniforms.uTime.value = elapsed + phaseOffset;
    resources.shellUniforms.uPulse.value = pulse;
    resources.shellUniforms.uTransitionMix.value = tMix;
    resources.shellUniforms.uWavePhi.value = scalars.wavefrontPhi;
    resources.shellUniforms.uEntropy.value = scalars.entropyMean;
    resources.shellUniforms.uHashVec.value.set(
      sphericalLatticeStreamBus.getSmoothHashByte(0),
      sphericalLatticeStreamBus.getSmoothHashByte(7),
      sphericalLatticeStreamBus.getSmoothHashByte(15),
      sphericalLatticeStreamBus.getSmoothHashByte(23)
    );

    const sqMesh = squaresRef.current;
    const triMesh = trianglesRef.current;
    if (!sqMesh || !triMesh) return;

    const rotOffset = elapsed * 0.18 + phaseOffset;
    const pulseToneColor =
      scalars.lastPulseKind === 'key' ? _cKey : _cPulse;

    for (let i = 0; i < LATTICE_CELL_COUNT; i++) {
      const cell = cells[i];
      const hByte = sphericalLatticeStreamBus.getSmoothHashByte(cell.hashByteIdx);

      // Wavefront sweeps smoothly across latitudes when key/packet is processed
      const phiDiff = cell.phi - scalars.wavefrontPhi;
      const localWave = scalars.wavefrontActive
        ? Math.exp(-phiDiff * phiDiff * 14.0) * pulse
        : 0;

      // Radial breathing & pulsation on cryptographic event
      const radialBreath =
        1.0 +
        0.025 * Math.sin(elapsed * 2.1 + cell.theta * 2.0 + cell.phi * 3.0) +
        pulse * 0.055 * (0.4 + 0.6 * cell.smoothEnergy) +
        localWave * 0.095;

      const sinR = Math.sin(rotOffset);
      const cosR = Math.cos(rotOffset);
      const rx = cell.baseX * cosR - cell.baseZ * sinR;
      const rz = cell.baseX * sinR + cell.baseZ * cosR;
      const ry = cell.baseY;

      const rCur = interiorRadius * radialBreath;
      _normalVec.set(rx, ry, rz).normalize();
      _targetPos.copy(_normalVec).multiplyScalar(rCur);
      _lookTarget.copy(_targetPos).add(_normalVec);

      // ---- 1. Position & Morph Square Instance ----
      _dummyObj.position.copy(_targetPos);
      _dummyObj.lookAt(_lookTarget);
      // Spin squares smoothly along local normal during hash/key transition
      _dummyObj.rotateZ(
        elapsed * 0.25 + hByte * Math.PI * 0.5 + tMix * 1.1 + localWave * 1.4
      );
      const sqScale =
        cellBaseScale *
        (0.28 + cell.smoothSquareWeight * 0.92) *
        (1.0 + localWave * 0.65 + pulse * 0.18);
      _dummyObj.scale.setScalar(sqScale);
      _dummyObj.updateMatrix();
      sqMesh.setMatrixAt(i, _dummyObj.matrix);

      _tmpColor.copy(_cSquare).lerp(
        pulseToneColor,
        Math.min(1, localWave * 0.85 + tMix * 0.38)
      );
      sqMesh.setColorAt(i, _tmpColor);

      // ---- 2. Position & Morph Triangle Instance ----
      // Sit slightly offset in radius so overlaid square+triangle transitions never z-fight
      _dummyObj.position.copy(_normalVec).multiplyScalar(rCur * 0.978);
      _lookTarget.copy(_dummyObj.position).add(_normalVec);
      _dummyObj.lookAt(_lookTarget);
      _dummyObj.rotateZ(
        -elapsed * 0.32 - hByte * Math.PI * 0.75 - tMix * 1.35 - localWave * 1.6
      );
      const triScale =
        cellBaseScale *
        (0.26 + cell.smoothTriangleWeight * 0.98) *
        (1.0 + localWave * 0.72 + pulse * 0.22);
      _dummyObj.scale.setScalar(triScale);
      _dummyObj.updateMatrix();
      triMesh.setMatrixAt(i, _dummyObj.matrix);

      _tmpColor.copy(_cTriangle).lerp(
        pulseToneColor,
        Math.min(1, localWave * 0.9 + tMix * 0.42)
      );
      triMesh.setColorAt(i, _tmpColor);
    }

    sqMesh.instanceMatrix.needsUpdate = true;
    if (sqMesh.instanceColor) sqMesh.instanceColor.needsUpdate = true;
    triMesh.instanceMatrix.needsUpdate = true;
    if (triMesh.instanceColor) triMesh.instanceColor.needsUpdate = true;

    if (shellRef.current) {
      shellRef.current.rotation.y = rotOffset * 0.5;
    }
  });

  return (
    <group name="spherical-lattice-interior-mapping">
      <mesh
        ref={shellRef}
        geometry={resources.shellGeo}
        material={resources.shellMat}
      />
      <instancedMesh
        ref={squaresRef}
        args={[resources.sqGeo, resources.sqMat, LATTICE_CELL_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={trianglesRef}
        args={[resources.triGeo, resources.triMat, LATTICE_CELL_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}
