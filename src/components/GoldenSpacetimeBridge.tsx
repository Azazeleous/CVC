import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  F5520_DIGIT_MODULUS,
  GOLDEN_RATIO_PHI,
  goldenSpacetimeBridgeBus,
  rhs_radial_rotation,
  type Vec3,
} from '../modules/GoldenSpacetimeBridgeEngine';
import { SPHERE_RADIUS } from '../modules/QuantumDecryptionSyncEngine';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';
import { computeBishopFrames } from '../modules/SymplecticRouthianKernel';

const SPIRAL_SEGMENTS = 360;
const SPIRAL_TURNS = 7.0;
const VECTOR_NODE_COUNT = 36; // Sampling turns where r_hat, v_rot & F_rad are visualized via rhs_radial_rotation
const DAMPING_RING_SEGMENTS = 128;

export function GoldenSpacetimeBridge() {
  const bridgeGroupRef = useRef<THREE.Group>(null);
  const rotArrowsRef = useRef<THREE.InstancedMesh>(null);
  const radArrowsRef = useRef<THREE.InstancedMesh>(null);
  const primeBeaconsRef = useRef<THREE.InstancedMesh>(null);
  const probeMeshRef = useRef<THREE.Mesh>(null);
  const regimeLinesRef = useRef<Array<THREE.Line | null>>([]);

  const resources = useMemo(() => {
    const R = SPHERE_RADIUS * 1.015;

    // 1. Primary & Mirror Spherical Curvature Spiral Ribbons
    const buildSpiralGeo = (sign: number) => {
      const pos = new Float32Array(SPIRAL_SEGMENTS * 3);
      const col = new Float32Array(SPIRAL_SEGMENTS * 3);
      const c = new THREE.Color();
      for (let i = 0; i < SPIRAL_SEGMENTS; i++) {
        const u = i / (SPIRAL_SEGMENTS - 1);
        const lat = (u - 0.5) * Math.PI * 0.9;
        const azim = sign * u * Math.PI * 2 * SPIRAL_TURNS;
        const cylR = R * Math.cos(lat);
        pos[i * 3] = cylR * Math.cos(azim);
        pos[i * 3 + 1] = R * Math.sin(lat);
        pos[i * 3 + 2] = cylR * Math.sin(azim);

        c.setHSL(sign > 0 ? (0.11 + u * 0.38) % 1 : (0.54 + u * 0.35) % 1, 0.95, 0.58);
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return geo;
    };

    const primarySpiralGeo = buildSpiralGeo(1);
    const mirrorSpiralGeo = buildSpiralGeo(-1);
    const spiralMatA = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    const spiralMatB = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });

    // 2. Instanced Arrow Geometry for Tangential Momentum (v_rot) and Radial Vector (r_hat)
    const arrowGeo = new THREE.CylinderGeometry(0.01, 0.036, 0.34, 6);
    arrowGeo.rotateX(Math.PI / 2);
    const rotArrowMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });
    const radArrowMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.78,
      toneMapped: false,
    });

    // 3. Higher-Prime Totient Coprime Beacons (1009, 3329, 7919, 65521, 1000000007)
    const beaconGeo = new THREE.OctahedronGeometry(0.16, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.7,
    });

    // Log-Pile radial spokes connecting each higher-prime offset to Origin [0,0,0]
    const spokePositions = new Float32Array(5 * 2 * 3);
    const spokeGeo = new THREE.BufferGeometry();
    spokeGeo.setAttribute('position', new THREE.BufferAttribute(spokePositions, 3));
    const spokeMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
    });

    // 4. Four-Regime Damping Continuation Rings (zeta = 0, 0 < zeta < 1, zeta = 1, zeta > 1)
    const regimeColors = [0x38bdf8, 0x22d3ee, 0x34d399, 0xf59e0b];
    const regimeRings = regimeColors.map((colHex) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(DAMPING_RING_SEGMENTS * 3), 3)
      );
      const mat = new THREE.LineBasicMaterial({
        color: colHex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
      });
      return { geo, mat, line: new THREE.Line(geo, mat) };
    });

    // 5. Symplectic Probe Geometry + Canonical Orbit Guide Ring
    const probeGeo = new THREE.SphereGeometry(0.13, 14, 14);
    const probeMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      toneMapped: false,
    });

    const orbitRingPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      orbitRingPts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R));
    }
    const orbitRingGeo = new THREE.BufferGeometry().setFromPoints(orbitRingPts);
    const orbitRingMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
    });

    const spiralPts: Vec3[] = [];
    for (let i = 0; i < VECTOR_NODE_COUNT; i++) {
      const u = i / (VECTOR_NODE_COUNT - 1);
      const lat = (u - 0.5) * Math.PI * 0.86;
      const azim = u * Math.PI * 2 * SPIRAL_TURNS;
      const cylR = Math.max(0.25, R * Math.cos(lat));
      spiralPts.push([cylR * Math.cos(azim), R * Math.sin(lat), cylR * Math.sin(azim)]);
    }
    const bishopFrames = computeBishopFrames(spiralPts);

    return {
      R,
      primarySpiralGeo,
      mirrorSpiralGeo,
      spiralMatA,
      spiralMatB,
      primaryLine: new THREE.Line(primarySpiralGeo, spiralMatA),
      mirrorLine: new THREE.Line(mirrorSpiralGeo, spiralMatB),
      arrowGeo,
      rotArrowMat,
      radArrowMat,
      beaconGeo,
      beaconMat,
      spokeGeo,
      spokeMat,
      spokeLine: new THREE.LineSegments(spokeGeo, spokeMat),
      regimeRings,
      probeGeo,
      probeMat,
      orbitRingGeo,
      orbitRingMat,
      orbitRingLine: new THREE.Line(orbitRingGeo, orbitRingMat),
      bishopFrames,
      dummy: new THREE.Object3D(),
      tmpPos: new THREE.Vector3(),
      tmpTarget: new THREE.Vector3(),
      tmpBx: new THREE.Vector3(),
      tmpBy: new THREE.Vector3(),
      tmpBz: new THREE.Vector3(),
      tmpBasisMat: new THREE.Matrix4(),
      tmpColor: new THREE.Color(),
    };
  }, []);

  useEffect(() => {
    return () => {
      resources.primarySpiralGeo.dispose();
      resources.mirrorSpiralGeo.dispose();
      resources.spiralMatA.dispose();
      resources.spiralMatB.dispose();
      resources.arrowGeo.dispose();
      resources.rotArrowMat.dispose();
      resources.radArrowMat.dispose();
      resources.beaconGeo.dispose();
      resources.beaconMat.dispose();
      resources.spokeGeo.dispose();
      resources.spokeMat.dispose();
      resources.regimeRings.forEach((r) => {
        r.geo.dispose();
        r.mat.dispose();
      });
      resources.probeGeo.dispose();
      resources.probeMat.dispose();
      resources.orbitRingGeo.dispose();
      resources.orbitRingMat.dispose();
    };
  }, [resources]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const bridge = goldenSpacetimeBridgeBus.getState();
    const tl = torsionLorenzEngine.getSnapshot();
    const R = resources.R;

    const Bz = bridge.magneticBz;
    const omega0 = bridge.initialOmega0;
    const B: Vec3 = [0, 0, Bz];
    const E: Vec3 = [0, 0, 0];
    const g: Vec3 = [0, 0, 0];

    // Rotate the entire spherical curvature spiral cleanly at exact spin omega0
    // (preserving identical rotational spin across every turn of the spiral)
    if (bridgeGroupRef.current) {
      bridgeGroupRef.current.rotation.y = t * omega0;
    }

    // Evaluate rhs_radial_rotation along each spiral turn offset and align via Rotation-Minimizing Bishop Frame {T, N1, N2}
    const rotMesh = rotArrowsRef.current;
    const radMesh = radArrowsRef.current;
    if (rotMesh && radMesh) {
      const { dummy, tmpPos, tmpTarget, tmpBx, tmpBy, tmpBz, tmpBasisMat, bishopFrames, tmpColor } = resources;
      for (let i = 0; i < VECTOR_NODE_COUNT; i++) {
        const u = i / (VECTOR_NODE_COUNT - 1);
        const lat = (u - 0.5) * Math.PI * 0.86;
        const azim = u * Math.PI * 2 * SPIRAL_TURNS;
        const cylR = Math.max(0.25, R * Math.cos(lat));

        const px = cylR * Math.cos(azim);
        const pz = cylR * Math.sin(azim);
        const py = R * Math.sin(lat);

        const pTanPhi = (1.0 * omega0 + 0.5 * 1.0 * Bz) * cylR;
        const posXY: Vec3 = [px, pz, py];
        const pVec: Vec3 = [-Math.sin(azim) * pTanPhi, Math.cos(azim) * pTanPhi, 0];
        const rhs = rhs_radial_rotation(posXY, pVec, 1.0, 1.0, E, B, g);

        tmpPos.set(px, py, pz);

        // Bishop rotation-minimizing frame {N1, N2, T} eliminates gimbal flips across inflection latitudes
        const bf = bishopFrames[i];
        dummy.position.copy(tmpPos);
        if (bf) {
          tmpBx.set(bf.N1[0], bf.N1[1], bf.N1[2]);
          tmpBy.set(bf.N2[0], bf.N2[1], bf.N2[2]);
          tmpBz.set(bf.T[0], bf.T[1], bf.T[2]);
          tmpBasisMat.makeBasis(tmpBx, tmpBy, tmpBz);
          dummy.quaternion.setFromRotationMatrix(tmpBasisMat);
        } else {
          tmpTarget.set(px + rhs.v_rot[0], py + rhs.v_rot[2], pz + rhs.v_rot[1]);
          dummy.lookAt(tmpTarget);
        }
        const vScale = Math.max(0.45, Math.min(2.2, Math.hypot(rhs.v_rot[0], rhs.v_rot[1]) * 0.55));
        dummy.scale.set(0.95, 0.95, vScale);
        dummy.updateMatrix();
        rotMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHSL((0.5 + u * 0.14) % 1, 0.95, 0.6);
        rotMesh.setColorAt(i, tmpColor);

        // Unit radial vector r_hat normal to spherical curvature paired with Bishop N1 axis
        dummy.position.copy(tmpPos);
        tmpTarget.set(px + rhs.r_hat[0], py + rhs.r_hat[2], pz + rhs.r_hat[1]);
        dummy.lookAt(tmpTarget);
        dummy.scale.set(0.75, 0.75, 0.85);
        dummy.updateMatrix();
        radMesh.setMatrixAt(i, dummy.matrix);
      }
      rotMesh.instanceMatrix.needsUpdate = true;
      if (rotMesh.instanceColor) rotMesh.instanceColor.needsUpdate = true;
      radMesh.instanceMatrix.needsUpdate = true;
    }

    // Place Higher-Prime Euler Totient F_5520 coprime beacons at exact modular 1154 angular offsets
    const beaconMesh = primeBeaconsRef.current;
    const stages = bridge.logPileReport.stages;
    const spokeAttr = resources.spokeGeo.getAttribute('position') as THREE.BufferAttribute;
    const spokeArr = spokeAttr.array as Float32Array;
    if (beaconMesh && stages.length >= 5) {
      const { dummy, tmpColor } = resources;
      for (let i = 0; i < 5; i++) {
        const st = stages[i];
        const angle = (st.mod1154Offset / F5520_DIGIT_MODULUS) * Math.PI * 2;
        const elev = ((st.solvedInverseDigit - 4.5) / 9) * 1.4;
        const bx = Math.cos(angle) * R;
        const bz = Math.sin(angle) * R;
        const by = elev;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(t * 0.7 + i, t * 0.9, 0);
        dummy.scale.setScalar(1.0 + (st.rolloverVerified ? 0.22 * Math.sin(t * 3 + i) : 0));
        dummy.updateMatrix();
        beaconMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHSL((0.08 + i * 0.13) % 1, 1.0, st.rolloverVerified ? 0.62 : 0.35);
        beaconMesh.setColorAt(i, tmpColor);

        // Radial bridge spoke from [0,0,0] out to higher-prime beacon
        spokeArr[i * 6] = 0;
        spokeArr[i * 6 + 1] = 0;
        spokeArr[i * 6 + 2] = 0;
        spokeArr[i * 6 + 3] = bx;
        spokeArr[i * 6 + 4] = by;
        spokeArr[i * 6 + 5] = bz;
      }
      beaconMesh.instanceMatrix.needsUpdate = true;
      if (beaconMesh.instanceColor) beaconMesh.instanceColor.needsUpdate = true;
      spokeAttr.needsUpdate = true;
    }

    // Symplectic canonical angular momentum probe moving at omega0 along spherical equator
    if (probeMeshRef.current) {
      const probeAng = t * omega0 * GOLDEN_RATIO_PHI;
      probeMeshRef.current.position.set(Math.cos(probeAng) * R, 0, Math.sin(probeAng) * R);
    }

    // Four-Regime Damping Continuation Rings (zeta = 0, 0<zeta<1, zeta=1, zeta>1)
    const damp = bridge.dampingReport;
    const zetaValues = [0, damp.activeZeta, 1.0, 1.65];
    for (let rIdx = 0; rIdx < resources.regimeRings.length; rIdx++) {
      const ring = resources.regimeRings[rIdx];
      const posAttr = ring.geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const zVal = zetaValues[rIdx];
      const baseRingR = R * (0.94 + rIdx * 0.042);

      for (let s = 0; s < DAMPING_RING_SEGMENTS; s++) {
        const frac = s / DAMPING_RING_SEGMENTS;
        const a = frac * Math.PI * 2;
        const decay = zVal === 0 ? 1.0 : Math.exp(-zVal * frac * 1.4);
        const modAmp =
          0.18 *
          decay *
          Math.cos(a * (4 + rIdx) - t * (1.2 + damp.omega0 * 0.25) + tl.angularDisplacementTheta);
        const radNow = baseRingR + modAmp;
        arr[s * 3] = Math.cos(a) * radNow;
        arr[s * 3 + 1] = Math.sin(a * 2 + rIdx * 0.7) * 0.28 * decay;
        arr[s * 3 + 2] = Math.sin(a) * radNow;
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <group ref={bridgeGroupRef} name="golden-spacetime-bridge">
      {/* Dual Spherical Curvature Helices preserving identical rotational spin per turn */}
      <primitive object={resources.primaryLine} />
      <primitive object={resources.mirrorLine} />

      {/* Canonical Equator Orbit + Higher-Prime Log-Pile Spokes */}
      <primitive object={resources.orbitRingLine} />
      <primitive object={resources.spokeLine} />

      {/* Four-Regime Damping Continuation Torus Loops (zeta = 0, 0<zeta<1, zeta=1, zeta>1) */}
      {resources.regimeRings.map((ring, idx) => (
        <primitive
          key={idx}
          object={ring.line}
          ref={(el: THREE.Line | null) => {
            regimeLinesRef.current[idx] = el;
          }}
        />
      ))}

      {/* Tangential Momentum v_rot Vectors along Spherical Curvature Turns */}
      <instancedMesh
        ref={rotArrowsRef}
        args={[resources.arrowGeo, resources.rotArrowMat, VECTOR_NODE_COUNT]}
        frustumCulled={false}
      />

      {/* Unit Radial Vectors r_hat Normal to Spherical Curvature */}
      <instancedMesh
        ref={radArrowsRef}
        args={[resources.arrowGeo, resources.radArrowMat, VECTOR_NODE_COUNT]}
        frustumCulled={false}
      />

      {/* Euler Totient F_5520 Higher-Prime Coprime Beacons */}
      <instancedMesh
        ref={primeBeaconsRef}
        args={[resources.beaconGeo, resources.beaconMat, 5]}
        frustumCulled={false}
      />

      {/* Live Conserved-Angular-Momentum Symplectic Horizon Probe */}
      <mesh
        ref={probeMeshRef}
        geometry={resources.probeGeo}
        material={resources.probeMat}
      />
    </group>
  );
}
