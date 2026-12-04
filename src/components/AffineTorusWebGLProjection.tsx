import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  affineTorusBasisBus,
  buildAffineTorusBasis,
  evaluateAffineTorusStateAt,
  getLiveCouplingContext,
  precomputeAffinePoincareSections,
} from '../modules/AffineTorusBasisEngine';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const TRAJECTORY_SAMPLES = 360;
const POINCARE_RING_SAMPLES = 96;
const POINCARE_MARKER_COUNT = 48;

export function AffineTorusWebGLProjection() {
  const poincareMeshRef = useRef<THREE.InstancedMesh>(null);
  const probeRef = useRef<THREE.Mesh>(null);
  const velocityArrowRef = useRef<THREE.Mesh>(null);
  const accelArrowRef = useRef<THREE.Mesh>(null);

  const resources = useMemo(() => {
    // 1. Primary 3D Affine-Torus Epitrochoid / Multi-Spiral Trajectory Line
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(TRAJECTORY_SAMPLES * 3), 3)
    );
    const trajColors = new Float32Array(TRAJECTORY_SAMPLES * 3);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < TRAJECTORY_SAMPLES; i++) {
      tmpCol.setHSL(0.5 + 0.32 * (i / TRAJECTORY_SAMPLES), 0.92, 0.58);
      trajColors[i * 3] = tmpCol.r;
      trajColors[i * 3 + 1] = tmpCol.g;
      trajColors[i * 3 + 2] = tmpCol.b;
    }
    trajGeo.setAttribute('color', new THREE.BufferAttribute(trajColors, 3));
    const trajMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    });
    const trajLine = new THREE.Line(trajGeo, trajMat);

    // 2. Shifted Exact Poincare Section Ellipse: (c + u2) + u1*cos + v1*sin
    const poincareEllipseGeo = new THREE.BufferGeometry();
    poincareEllipseGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((POINCARE_RING_SAMPLES + 1) * 3), 3)
    );
    const poincareEllipseMat = new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.24,
      gapSize: 0.14,
      transparent: true,
      opacity: 0.68,
    });
    const poincareEllipseLine = new THREE.Line(poincareEllipseGeo, poincareEllipseMat);

    // 3. Basis Vectors {u1, v1, u2, v2} from guiding center c (4 line segments = 8 vertices)
    const basisGeo = new THREE.BufferGeometry();
    basisGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    const basisColors = new Float32Array([
      0.13, 0.83, 0.93, 0.13, 0.83, 0.93, // u1 cyan
      0.2, 0.83, 0.6, 0.2, 0.83, 0.6, // v1 emerald
      0.75, 0.52, 0.99, 0.75, 0.52, 0.99, // u2 violet
      0.98, 0.75, 0.14, 0.98, 0.75, 0.14, // v2 amber
    ]);
    basisGeo.setAttribute('color', new THREE.BufferAttribute(basisColors, 3));
    const basisMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    const basisSegments = new THREE.LineSegments(basisGeo, basisMat);

    // 4. Discrete Precomputed Poincare Markers phi2(k) = 2*pi*k
    const markerGeo = new THREE.OctahedronGeometry(0.085, 0);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      toneMapped: false,
    });

    // 5. Analytical Probe + Velocity Tangent Vector xDot(n) + Analytical Acceleration xDoubleDot(n)
    const probeGeo = new THREE.SphereGeometry(0.14, 14, 14);
    const probeMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      toneMapped: false,
    });

    const arrowGeo = new THREE.CylinderGeometry(0.014, 0.042, 0.75, 8);
    arrowGeo.rotateX(Math.PI / 2);
    arrowGeo.translate(0, 0, 0.375);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      toneMapped: false,
    });

    const accelArrowGeo = new THREE.CylinderGeometry(0.012, 0.036, 0.68, 8);
    accelArrowGeo.rotateX(Math.PI / 2);
    accelArrowGeo.translate(0, 0, 0.34);
    const accelArrowMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      toneMapped: false,
    });

    return {
      trajGeo,
      trajMat,
      trajLine,
      poincareEllipseGeo,
      poincareEllipseMat,
      poincareEllipseLine,
      basisGeo,
      basisMat,
      basisSegments,
      markerGeo,
      markerMat,
      probeGeo,
      probeMat,
      arrowGeo,
      arrowMat,
      accelArrowGeo,
      accelArrowMat,
      dummy: new THREE.Object3D(),
      tmpTarget: new THREE.Vector3(),
      tmpAccelTarget: new THREE.Vector3(),
    };
  }, []);

  useEffect(() => {
    return () => {
      resources.trajGeo.dispose();
      resources.trajMat.dispose();
      resources.poincareEllipseGeo.dispose();
      resources.poincareEllipseMat.dispose();
      resources.basisGeo.dispose();
      resources.basisMat.dispose();
      resources.markerGeo.dispose();
      resources.markerMat.dispose();
      resources.probeGeo.dispose();
      resources.probeMat.dispose();
      resources.arrowGeo.dispose();
      resources.arrowMat.dispose();
      resources.accelArrowGeo.dispose();
      resources.accelArrowMat.dispose();
    };
  }, [resources]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, Math.max(0.004, delta));
    affineTorusBasisBus.advanceFrame(dt);

    const cfg = affineTorusBasisBus.getLiveConfig();
    const tNow = affineTorusBasisBus.getLiveSimTime();
    const zeta = torsionLorenzEngine.getSnapshot().dampingRatioZeta;
    const coupling = getLiveCouplingContext();
    const basis = buildAffineTorusBasis(cfg, 0, coupling);

    // 1. Update full 3D affine-torus trajectory curve around guiding center
    const trajAttr = resources.trajGeo.getAttribute('position') as THREE.BufferAttribute;
    const trajArr = trajAttr.array as Float32Array;
    const spanT = (Math.PI * 2) / Math.max(0.2, cfg.omega1);
    for (let i = 0; i < TRAJECTORY_SAMPLES; i++) {
      const sampleT = (i / (TRAJECTORY_SAMPLES - 1)) * spanT;
      const st = evaluateAffineTorusStateAt(cfg, i, sampleT, zeta, coupling);
      trajArr[i * 3] = st.x[0];
      trajArr[i * 3 + 1] = st.x[1];
      trajArr[i * 3 + 2] = st.x[2];
    }
    trajAttr.needsUpdate = true;

    // 2. Update shifted Poincare ellipse (c + u2) + u1*cos(a) + v1*sin(a)
    const pAttr = resources.poincareEllipseGeo.getAttribute('position') as THREE.BufferAttribute;
    const pArr = pAttr.array as Float32Array;
    const cx = basis.c[0] + basis.u2[0];
    const cy = basis.c[1] + basis.u2[1];
    const cz = basis.c[2] + basis.u2[2];
    for (let i = 0; i <= POINCARE_RING_SAMPLES; i++) {
      const ang = (i / POINCARE_RING_SAMPLES) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      pArr[i * 3] = cx + basis.u1[0] * ca + basis.v1[0] * sa;
      pArr[i * 3 + 1] = cy + basis.u1[1] * ca + basis.v1[1] * sa;
      pArr[i * 3 + 2] = cz + basis.u1[2] * ca + basis.v1[2] * sa;
    }
    pAttr.needsUpdate = true;
    resources.poincareEllipseLine.computeLineDistances();

    // 3. Update live basis vector segments {u1, v1, u2, v2} from guiding center c
    const bAttr = resources.basisGeo.getAttribute('position') as THREE.BufferAttribute;
    const bArr = bAttr.array as Float32Array;
    const vecs = [basis.u1, basis.v1, basis.u2, basis.v2] as const;
    for (let i = 0; i < 4; i++) {
      const v = vecs[i];
      bArr[i * 6] = basis.c[0];
      bArr[i * 6 + 1] = basis.c[1];
      bArr[i * 6 + 2] = basis.c[2];
      bArr[i * 6 + 3] = basis.c[0] + v[0];
      bArr[i * 6 + 4] = basis.c[1] + v[1];
      bArr[i * 6 + 5] = basis.c[2] + v[2];
    }
    bAttr.needsUpdate = true;

    // 4. Update discrete precomputed Poincare puncture markers
    const poincareMesh = poincareMeshRef.current;
    if (poincareMesh) {
      const pts = precomputeAffinePoincareSections(cfg, POINCARE_MARKER_COUNT, 0, coupling);
      const { dummy } = resources;
      for (let i = 0; i < POINCARE_MARKER_COUNT; i++) {
        const pt = pts[i];
        dummy.position.set(pt.x[0], pt.x[1], pt.x[2]);
        dummy.scale.setScalar(i === 0 ? 1.45 : 0.85);
        dummy.updateMatrix();
        poincareMesh.setMatrixAt(i, dummy.matrix);
      }
      poincareMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Move analytical probe, orient O(1) velocity tangent arrow xDot(n), and analytical acceleration arrow xDoubleDot(n)
    const liveSample = evaluateAffineTorusStateAt(cfg, 0, tNow, zeta, coupling);
    if (probeRef.current) {
      probeRef.current.position.set(liveSample.x[0], liveSample.x[1], liveSample.x[2]);
    }
    if (velocityArrowRef.current) {
      velocityArrowRef.current.position.set(liveSample.x[0], liveSample.x[1], liveSample.x[2]);
      resources.tmpTarget.set(
        liveSample.x[0] + liveSample.xDot[0],
        liveSample.x[1] + liveSample.xDot[1],
        liveSample.x[2] + liveSample.xDot[2]
      );
      velocityArrowRef.current.lookAt(resources.tmpTarget);
      const arrowScale = Math.max(0.5, Math.min(2.2, liveSample.speed * 0.14));
      velocityArrowRef.current.scale.set(1, 1, arrowScale);
    }
    if (accelArrowRef.current) {
      accelArrowRef.current.position.set(liveSample.x[0], liveSample.x[1], liveSample.x[2]);
      resources.tmpAccelTarget.set(
        liveSample.x[0] + liveSample.xDoubleDot[0],
        liveSample.x[1] + liveSample.xDoubleDot[1],
        liveSample.x[2] + liveSample.xDoubleDot[2]
      );
      accelArrowRef.current.lookAt(resources.tmpAccelTarget);
      const accelScale = Math.max(0.4, Math.min(2.1, liveSample.accelMag * 0.055));
      accelArrowRef.current.scale.set(1, 1, accelScale);
    }
  });

  return (
    <group name="affine-torus-webgl-projection">
      <primitive object={resources.trajLine} />
      <primitive object={resources.poincareEllipseLine} />
      <primitive object={resources.basisSegments} />
      <instancedMesh
        ref={poincareMeshRef}
        args={[resources.markerGeo, resources.markerMat, POINCARE_MARKER_COUNT]}
        frustumCulled={false}
      />
      <mesh ref={probeRef} geometry={resources.probeGeo} material={resources.probeMat} />
      <mesh ref={velocityArrowRef} geometry={resources.arrowGeo} material={resources.arrowMat} />
      <mesh
        ref={accelArrowRef}
        geometry={resources.accelArrowGeo}
        material={resources.accelArrowMat}
      />
    </group>
  );
}
