import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  COAXIAL_DEPTHS,
  nexusNodeTunnelBus,
  SATCOM_ORBITER_COUNT,
  SCAN_VECTOR_COUNT,
} from '../modules/NexusNodeTunnelBus';

export function StratosphereSatcomDebrisSystem() {
  const groupRef = useRef<THREE.Group>(null);
  const spiralGroupRef = useRef<THREE.Group>(null);
  const debrisMeshRef = useRef<THREE.InstancedMesh>(null);
  const cloverRelayRef = useRef<THREE.LineSegments>(null);
  const scanRaysRef = useRef<THREE.LineSegments>(null);
  const celestialRef = useRef<THREE.Group>(null);

  const radius = 4.4;

  const {
    quadratonGeo,
    cloverGeo,
    scanRayGeo,
    spiralObjs,
    debrisData,
    cloverRelayPositions,
  } = useMemo(() => {
    const latSegs = 60;
    const lonSegs = 120;
    const pos: number[] = [];
    const cols: number[] = [];
    const color = new THREE.Color();

    for (let lat = 0; lat < latSegs; lat++) {
      const t1 = (lat / latSegs) * Math.PI - Math.PI / 2;
      const t2 = ((lat + 1) / latSegs) * Math.PI - Math.PI / 2;

      for (let lon = 0; lon < lonSegs; lon++) {
        const p1 = (lon / lonSegs) * Math.PI * 2;
        const p2 = ((lon + 1) / lonSegs) * Math.PI * 2;

        const x1 = radius * Math.cos(t1) * Math.cos(p1);
        const y1 = radius * Math.sin(t1);
        const z1 = radius * Math.cos(t1) * Math.sin(p1);

        const x2 = radius * Math.cos(t1) * Math.cos(p2);
        const y2 = radius * Math.sin(t1);
        const z2 = radius * Math.cos(t1) * Math.sin(p2);

        const x3 = radius * Math.cos(t2) * Math.cos(p2);
        const y3 = radius * Math.sin(t2);
        const z3 = radius * Math.cos(t2) * Math.sin(p2);

        color.setHSL((lon / lonSegs + lat / latSegs) * 0.5, 0.8, 0.5);

        pos.push(x1, y1, z1, x2, y2, z2, x2, y2, z2, x3, y3, z3);
        cols.push(
          color.r,
          color.g,
          color.b,
          color.r,
          color.g,
          color.b,
          color.r,
          color.g,
          color.b,
          color.r,
          color.g,
          color.b
        );
      }
    }

    const qGeo = new THREE.BufferGeometry();
    qGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    qGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));

    // Cloverfield Overlapping Topography Curves (4 intersecting clover petals)
    const cPos: number[] = [];
    const cloverSteps = 256;
    const cloverAmp = 4.6;
    for (let s = 0; s < cloverSteps; s++) {
      const a1 = (s / cloverSteps) * Math.PI * 2;
      const a2 = ((s + 1) / cloverSteps) * Math.PI * 2;
      // 4-leaf rose curve r = R * cos(2*theta) + offset
      const r1 = cloverAmp * (0.45 + 0.55 * Math.abs(Math.cos(2 * a1)));
      const r2 = cloverAmp * (0.45 + 0.55 * Math.abs(Math.cos(2 * a2)));
      cPos.push(
        Math.cos(a1) * r1,
        Math.sin(a1 * 2) * 0.85,
        Math.sin(a1) * r1,
        Math.cos(a2) * r2,
        Math.sin(a2 * 2) * 0.85,
        Math.sin(a2) * r2
      );
    }

    // Add 84 relay segments bridging selected SATCOMs to the 14 Coaxial Depth Stations
    const relayStationStartIdx = cPos.length / 3;
    const relayLinksCount = 84;
    for (let k = 0; k < relayLinksCount; k++) {
      const depth = k % COAXIAL_DEPTHS;
      const zDepth = (depth - COAXIAL_DEPTHS * 0.5) * 0.42;
      const angle = (k / relayLinksCount) * Math.PI * 2;
      cPos.push(
        Math.cos(angle) * 2.2,
        Math.sin(angle * 2) * 0.6,
        zDepth,
        Math.cos(angle) * 5.2,
        Math.sin(angle) * 1.4,
        Math.sin(angle) * 5.2
      );
    }

    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));

    // 24 Leftover Scan Vector Lat/Long Topography Beams (each is a segment from core -> sphere grid)
    const srPos = new Float32Array(SCAN_VECTOR_COUNT * 6);
    const srGeo = new THREE.BufferGeometry();
    srGeo.setAttribute('position', new THREE.BufferAttribute(srPos, 3));

    const spiralPoints1: THREE.Vector3[] = [];
    const spiralPoints2: THREE.Vector3[] = [];
    const turns = 5;
    const steps = 200;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const phi = t * Math.PI;
      const theta1 = t * turns * Math.PI * 2 * 1.618;
      const theta2 = -t * turns * Math.PI * 2 * 1.618;
      const r = radius * Math.sin(phi);

      spiralPoints1.push(
        new THREE.Vector3(r * Math.cos(theta1), radius * Math.cos(phi), r * Math.sin(theta1))
      );
      spiralPoints2.push(
        new THREE.Vector3(r * Math.cos(theta2), radius * Math.cos(phi), r * Math.sin(theta2))
      );
    }

    const sGeo1 = new THREE.BufferGeometry().setFromPoints(spiralPoints1);
    const sGeo2 = new THREE.BufferGeometry().setFromPoints(spiralPoints2);

    const sMat1 = new THREE.LineBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.6 });
    const sMat2 = new THREE.LineBasicMaterial({ color: 0xff00ff, transparent: true, opacity: 0.6 });

    const line1 = new THREE.Line(sGeo1, sMat1);
    const line2 = new THREE.Line(sGeo2, sMat2);

    // 320 SATCOM & Space Debris Orbiters aligned with Cloverfield leaf sectors & coaxial depths
    const dData = Array.from({ length: SATCOM_ORBITER_COUNT }, (_, idx) => {
      const leafSector = idx % 4;
      const depth = idx % COAXIAL_DEPTHS;
      return {
        name: nexusNodeTunnelBus.getSatcomName(idx),
        orbitRadius:
          (idx === 0 ? 5.8 : idx === 1 ? 6.4 : 4.9 + (leafSector * 0.75) + (depth / COAXIAL_DEPTHS) * 1.6) *
          0.99,
        speed: 0.22 + (idx % 14) * 0.025,
        inclination:
          idx === 0 ? 0.785 : idx === 1 ? 0.523 : ((leafSector - 1.5) * 0.48) + ((idx % 9) - 4) * 0.08,
        phase: (idx / SATCOM_ORBITER_COUNT) * Math.PI * 2,
        coaxialDepth: depth,
      };
    });

    return {
      quadratonGeo: qGeo,
      cloverGeo: cGeo,
      scanRayGeo: srGeo,
      spiralObjs: [line1, line2],
      debrisData: dData,
      cloverRelayPositions: {
        startVertex: relayStationStartIdx,
        count: relayLinksCount,
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      quadratonGeo.dispose();
      cloverGeo.dispose();
      scanRayGeo.dispose();
      spiralObjs.forEach((line) => {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      });
    };
  }, [quadratonGeo, cloverGeo, scanRayGeo, spiralObjs]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useFrame((state) => {
    const group = groupRef.current;
    const dMesh = debrisMeshRef.current;
    const celestial = celestialRef.current;
    if (!group || !dMesh || !celestial) return;

    const time = state.clock.getElapsedTime();

    group.rotation.x = 0;
    group.rotation.z = 0;
    group.rotation.y = time * 0.04;

    const cloverPosAttr = cloverGeo.getAttribute('position') as THREE.BufferAttribute;
    const cloverArr = cloverPosAttr.array as Float32Array;
    const baseVtxOffset = cloverRelayPositions.startVertex * 3;

    for (let i = 0; i < debrisData.length; i++) {
      const d = debrisData[i];
      const saclIndexFactor = 1.0 + Math.sin(time * 0.1 + i) * 0.02;
      const theta = time * d.speed * 0.5 * saclIndexFactor + d.phase;
      // Cloverfield overlapping harmonic envelope modulates satellite orbital radius
      const cloverEnvelope = 1 + 0.08 * Math.cos(theta * 2);
      const x = d.orbitRadius * cloverEnvelope * Math.cos(theta) * Math.cos(d.inclination);
      const y = d.orbitRadius * Math.sin(d.inclination) * Math.sin(theta * 0.5);
      const z = d.orbitRadius * cloverEnvelope * Math.sin(theta);

      dummy.position.set(x, y, z);
      dummy.rotation.set(time * 0.2, time * 0.3, 0);
      dummy.updateMatrix();
      dMesh.setMatrixAt(i, dummy.matrix);

      // Update live Cloverfield P2P relay chord between coaxial depth & SATCOM orbiter
      if (i < cloverRelayPositions.count) {
        const segIdx = baseVtxOffset + i * 6;
        const zDepth = (d.coaxialDepth - COAXIAL_DEPTHS * 0.5) * 0.42;
        cloverArr[segIdx] = Math.cos(theta) * 1.65;
        cloverArr[segIdx + 1] = Math.sin(theta * 2) * 0.45;
        cloverArr[segIdx + 2] = zDepth;
        cloverArr[segIdx + 3] = x;
        cloverArr[segIdx + 4] = y;
        cloverArr[segIdx + 5] = z;
      }

      // Color by depth cluster (963Hz Solfeggio harmony)
      tmpColor.setHSL((d.coaxialDepth / COAXIAL_DEPTHS) * 0.55 + 0.42, 0.95, 0.58);
      dMesh.setColorAt(i, tmpColor);
    }
    dMesh.instanceMatrix.needsUpdate = true;
    if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
    cloverPosAttr.needsUpdate = true;

    // Update the 24 Scan Vector Lat/Long Topography Ray Segments (90-100% percentile tracking)
    const scanVectors = nexusNodeTunnelBus.getScanVectors();
    const srAttr = scanRayGeo.getAttribute('position') as THREE.BufferAttribute;
    const srArr = srAttr.array as Float32Array;
    for (let v = 0; v < scanVectors.length; v++) {
      const sv = scanVectors[v];
      const latRad = (sv.latDeg * Math.PI) / 180;
      const lonRad = (sv.lonDeg * Math.PI) / 180;
      const gx = radius * Math.cos(latRad) * Math.cos(lonRad);
      const gy = radius * Math.sin(latRad);
      const gz = radius * Math.cos(latRad) * Math.sin(lonRad);

      srArr[v * 6] = gx * 0.45;
      srArr[v * 6 + 1] = gy * 0.45;
      srArr[v * 6 + 2] = gz * 0.45;
      srArr[v * 6 + 3] = gx * 1.05;
      srArr[v * 6 + 4] = gy * 1.05;
      srArr[v * 6 + 5] = gz * 1.05;
    }
    srAttr.needsUpdate = true;

    celestial.rotation.y = time * 0.03;
  });

  return (
    <group ref={groupRef}>
      <lineSegments geometry={quadratonGeo}>
        <lineBasicMaterial vertexColors={true} transparent={true} opacity={0.35} />
      </lineSegments>

      {/* Cloverfield Overlapping Topography & Coaxial Relay Mesh */}
      <lineSegments ref={cloverRelayRef} geometry={cloverGeo}>
        <lineBasicMaterial
          color={0x38bdf8}
          transparent={true}
          opacity={0.28}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* 24 Lat/Long Scan Vector Rays feeding 90-100% Topography Pipeline */}
      <lineSegments ref={scanRaysRef} geometry={scanRayGeo}>
        <lineBasicMaterial color={0xfbbf24} transparent={true} opacity={0.75} toneMapped={false} />
      </lineSegments>

      <group ref={spiralGroupRef}>
        <primitive object={spiralObjs[0]} />
        <primitive object={spiralObjs[1]} />
      </group>

      <instancedMesh ref={debrisMeshRef} args={[undefined, undefined, debrisData.length]}>
        <sphereGeometry args={[0.0792, 8, 8]} />
        <meshBasicMaterial color={0xffffff} toneMapped={false} />
      </instancedMesh>

      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[7.326, 7.425, 128]} />
        <meshBasicMaterial
          color={0xf59e0b}
          side={THREE.DoubleSide}
          transparent={true}
          opacity={0.3}
          toneMapped={false}
        />
      </mesh>

      <group ref={celestialRef}>
        <mesh position={[11.88, 3.96, 0]}>
          <sphereGeometry args={[0.792, 16, 16]} />
          <meshBasicMaterial color={0xffaa00} toneMapped={false} />
        </mesh>
        <mesh position={[-11.88, -3.96, 0]}>
          <sphereGeometry args={[0.495, 16, 16]} />
          <meshBasicMaterial color={0xdddddd} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
