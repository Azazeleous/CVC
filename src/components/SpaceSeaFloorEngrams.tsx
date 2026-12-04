import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const MAX_CRYSTAL_GEMS = 64;
const SEPHIROTH_POSITIONS: Array<[number, number, number]> = [
  [0, 2.2, 0], // Keter
  [1.1, 1.5, 0.35], // Chokhmah
  [-1.1, 1.5, -0.35], // Binah
  [1.1, 0.55, 0.45], // Chesed
  [-1.1, 0.55, -0.45], // Gevurah
  [0, 0, 0], // Tiferet
  [0.95, -0.7, 0.4], // Netzach
  [-0.95, -0.7, -0.4], // Hod
  [0, -1.35, 0], // Yesod
  [0, -2.15, 0], // Malkuth
];

const SEPHIROTH_PATHS: Array<[number, number]> = [
  [0, 1], [0, 2], [0, 5],
  [1, 2], [1, 3], [1, 5],
  [2, 4], [2, 5],
  [3, 4], [3, 5], [3, 6],
  [4, 5], [4, 7],
  [5, 6], [5, 7], [5, 8],
  [6, 7], [6, 8], [6, 9],
  [7, 8], [7, 9],
  [8, 9],
];

const CUBED_6_ORB_AXES: Array<[number, number, number]> = [
  [2.65, 0, 0],
  [-2.65, 0, 0],
  [0, 2.65, 0],
  [0, -2.65, 0],
  [0, 0, 2.65],
  [0, 0, -2.65],
];

const SEA_FLOOR_Y = -6.85;

export function SpaceSeaFloorEngrams() {
  const { engine } = useP2PAudioFM();
  const seaFloorGroupRef = useRef<THREE.Group>(null);
  const crystalsRef = useRef<THREE.InstancedMesh>(null);
  const latticeGroupRef = useRef<THREE.Group>(null);
  const cubedOrbsRef = useRef<THREE.InstancedMesh>(null);
  const sephirothRef = useRef<THREE.InstancedMesh>(null);
  const mistRing1Ref = useRef<THREE.Mesh>(null);
  const mistRing2Ref = useRef<THREE.Mesh>(null);

  useEffect(() => {
    void torsionLorenzEngine.ensureEngramsLoaded();
  }, []);

  const {
    crystalGeo,
    crystalMat,
    seaBedGeo,
    seaBedWire,
    sephirothGeo,
    sephirothMat,
    sephirothLinesGeo,
    sephirothLinesMat,
    cubeOrbGeo,
    cubeOrbMat,
    fogDiscGeo1,
    fogDiscGeo2,
    fogDiscMat1,
    fogDiscMat2,
    dummy,
    tmpColor,
    crystalSeeds,
  } = useMemo(() => {
    const cGeo = new THREE.OctahedronGeometry(0.24, 0);
    const cMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.72,
      emissive: 0x0b1a2a,
      emissiveIntensity: 0.55,
      flatShading: true,
    });

    // Procedural orbiting lower space sea-floor bathymetry grid
    const floorPlane = new THREE.PlaneGeometry(24, 24, 36, 36);
    floorPlane.rotateX(-Math.PI / 2);
    const pos = floorPlane.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const radial = Math.sqrt(px * px + pz * pz);
      const dune =
        Math.sin(px * 0.55) * 0.34 +
        Math.cos(pz * 0.65) * 0.32 +
        Math.sin(radial * 0.9) * 0.25;
      pos.setY(i, dune - Math.min(2.0, radial * 0.06));
    }
    floorPlane.computeVertexNormals();
    const floorWire = new THREE.WireframeGeometry(floorPlane);

    // Volumetric sea-floor fog horizon veils
    const fGeo1 = new THREE.RingGeometry(1.4, 13.5, 64, 4);
    fGeo1.rotateX(-Math.PI / 2);
    const fGeo2 = new THREE.RingGeometry(2.6, 15.2, 64, 4);
    fGeo2.rotateX(-Math.PI / 2);

    const fMat1 = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fMat2 = new THREE.MeshBasicMaterial({
      color: 0x6366f1,
      transparent: true,
      opacity: 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // 10 Sephiroth nodes + Tree-of-Life links
    const spGeo = new THREE.SphereGeometry(0.11, 12, 12);
    const spMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

    const spLinePos: number[] = [];
    const spLineCol: number[] = [];
    const colA = new THREE.Color('#22d3ee');
    const colB = new THREE.Color('#f59e0b');
    for (let i = 0; i < SEPHIROTH_PATHS.length; i++) {
      const [aIdx, bIdx] = SEPHIROTH_PATHS[i];
      const pa = SEPHIROTH_POSITIONS[aIdx];
      const pb = SEPHIROTH_POSITIONS[bIdx];
      spLinePos.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2]);
      const mixC = colA.clone().lerp(colB, i / SEPHIROTH_PATHS.length);
      spLineCol.push(mixC.r, mixC.g, mixC.b, mixC.r, mixC.g, mixC.b);
    }
    const spLinesGeo = new THREE.BufferGeometry();
    spLinesGeo.setAttribute('position', new THREE.Float32BufferAttribute(spLinePos, 3));
    spLinesGeo.setAttribute('color', new THREE.Float32BufferAttribute(spLineCol, 3));
    const spLinesMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
    });

    // 6 Cubed axial encoder orbs
    const cbGeo = new THREE.OctahedronGeometry(0.19, 0);
    const cbMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });

    const seeds = Array.from({ length: MAX_CRYSTAL_GEMS }, (_, i) => ({
      radius: 2.2 + ((i * 1.6180339) % 1) * 8.6,
      angle: i * 2.3999632,
      speed: 0.16 + ((i * 7) % 13) * 0.025,
      tumbleSpeed: 0.9 + ((i * 5) % 9) * 0.35,
      size: 0.72 + ((i * 11) % 7) * 0.11,
      hueOffset: (i * 0.07) % 1,
    }));

    return {
      crystalGeo: cGeo,
      crystalMat: cMat,
      seaBedGeo: floorPlane,
      seaBedWire: floorWire,
      sephirothGeo: spGeo,
      sephirothMat: spMat,
      sephirothLinesGeo: spLinesGeo,
      sephirothLinesMat: spLinesMat,
      cubeOrbGeo: cbGeo,
      cubeOrbMat: cbMat,
      fogDiscGeo1: fGeo1,
      fogDiscGeo2: fGeo2,
      fogDiscMat1: fMat1,
      fogDiscMat2: fMat2,
      dummy: new THREE.Object3D(),
      tmpColor: new THREE.Color(),
      crystalSeeds: seeds,
    };
  }, []);

  useEffect(() => {
    return () => {
      crystalGeo.dispose();
      crystalMat.dispose();
      seaBedGeo.dispose();
      seaBedWire.dispose();
      sephirothGeo.dispose();
      sephirothMat.dispose();
      sephirothLinesGeo.dispose();
      sephirothLinesMat.dispose();
      cubeOrbGeo.dispose();
      cubeOrbMat.dispose();
      fogDiscGeo1.dispose();
      fogDiscGeo2.dispose();
      fogDiscMat1.dispose();
      fogDiscMat2.dispose();
    };
  }, [
    crystalGeo,
    crystalMat,
    seaBedGeo,
    seaBedWire,
    sephirothGeo,
    sephirothMat,
    sephirothLinesGeo,
    sephirothLinesMat,
    cubeOrbGeo,
    cubeOrbMat,
    fogDiscGeo1,
    fogDiscGeo2,
    fogDiscMat1,
    fogDiscMat2,
  ]);

  useFrame((state) => {
    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const tl = torsionLorenzEngine.getSnapshot();

    // 1. Orbiting Space Sea Floor & Fog Strata
    if (seaFloorGroupRef.current) {
      seaFloorGroupRef.current.rotation.y = time * 0.045;
    }
    if (mistRing1Ref.current) {
      mistRing1Ref.current.rotation.z = time * 0.08;
      fogDiscMat1.opacity = 0.12 + tl.decompressionPulse * 0.14 + fm.rms * 0.08;
    }
    if (mistRing2Ref.current) {
      mistRing2Ref.current.rotation.z = -time * 0.06;
      fogDiscMat2.opacity = 0.09 + tl.lorenzPercentile * 0.1;
    }

    // 2. Rolling Core-Memory Crystal Gems on Sea-Floor Bed
    const cMesh = crystalsRef.current;
    if (cMesh) {
      const dbEngrams = tl.engrams;
      const activeCount = Math.min(MAX_CRYSTAL_GEMS, Math.max(24, dbEngrams.length));
      cMesh.count = activeCount;

      for (let i = 0; i < activeCount; i++) {
        const eng = dbEngrams[i];
        const seed = crystalSeeds[i];
        const rad = eng ? eng.seaFloorRadius : seed.radius;
        const baseAng = eng ? eng.seaFloorAngle : seed.angle;
        const orbSpeed = seed.speed * (1 + tl.decompressionPulse * 1.4);
        const theta = baseAng + time * orbSpeed;

        const px = Math.cos(theta) * rad;
        const pz = Math.sin(theta) * rad;
        const floorContour =
          Math.sin(px * 0.55) * 0.34 +
          Math.cos(pz * 0.65) * 0.32 +
          Math.sin(rad * 0.9) * 0.25 -
          Math.min(2.0, rad * 0.06);
        // Rolling bounce over adjacent sea-floor crystal neighbors
        const rollHop = Math.abs(Math.sin(time * seed.tumbleSpeed + i)) * 0.18;

        dummy.position.set(px, SEA_FLOOR_Y + 0.26 + floorContour + rollHop, pz);
        dummy.rotation.set(
          time * seed.tumbleSpeed,
          theta + time * 0.4,
          time * seed.tumbleSpeed * 0.72
        );
        const isSelected = eng && eng.id === tl.selectedEngramId;
        dummy.scale.setScalar((isSelected ? 1.55 : seed.size) * (1 + tl.beaconPulse * 0.08));
        dummy.updateMatrix();
        cMesh.setMatrixAt(i, dummy.matrix);

        if (isSelected) {
          tmpColor.setHex(0xffffff);
        } else {
          const hue = eng ? eng.crystalHue : (seed.hueOffset + tl.lorenzPercentile * 0.25) % 1;
          tmpColor.setHSL(hue, 0.92, eng ? 0.58 : 0.44);
        }
        cMesh.setColorAt(i, tmpColor);
      }
      cMesh.instanceMatrix.needsUpdate = true;
      if (cMesh.instanceColor) cMesh.instanceColor.needsUpdate = true;
    }

    // 3. Hypertesseract 6-Orb Encoder/Decoder & 10 Sephiroth Nodes
    if (latticeGroupRef.current) {
      latticeGroupRef.current.rotation.y = time * 0.18;
      latticeGroupRef.current.rotation.x = Math.sin(time * 0.22) * 0.08;
    }

    const cbMesh = cubedOrbsRef.current;
    if (cbMesh) {
      for (let i = 0; i < CUBED_6_ORB_AXES.length; i++) {
        const ax = CUBED_6_ORB_AXES[i];
        const pulse = 1 + tl.decompressionPulse * 0.28 + Math.sin(time * 2.5 + i) * 0.06;
        dummy.position.set(ax[0] * pulse, ax[1] * pulse, ax[2] * pulse);
        dummy.rotation.set(time * 0.9 + i, time * 1.1, i * 0.5);
        dummy.scale.setScalar(0.9 + fm.rms * 0.7 + tl.decompressionPulse * 0.35);
        dummy.updateMatrix();
        cbMesh.setMatrixAt(i, dummy.matrix);

        tmpColor.setHSL((i / 6 + tl.lorenzPercentile * 0.4) % 1, 1.0, 0.6);
        cbMesh.setColorAt(i, tmpColor);
      }
      cbMesh.instanceMatrix.needsUpdate = true;
      if (cbMesh.instanceColor) cbMesh.instanceColor.needsUpdate = true;
    }

    const spMesh = sephirothRef.current;
    if (spMesh) {
      for (let i = 0; i < SEPHIROTH_POSITIONS.length; i++) {
        const p = SEPHIROTH_POSITIONS[i];
        dummy.position.set(p[0], p[1], p[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.85 + Math.sin(time * 3 + i * 0.6) * 0.2 + tl.beaconPulse * 0.25);
        dummy.updateMatrix();
        spMesh.setMatrixAt(i, dummy.matrix);

        tmpColor.setHSL((0.12 + i * 0.08 + tl.fmCarrierMHz * 0.01) % 1, 0.95, 0.62);
        spMesh.setColorAt(i, tmpColor);
      }
      spMesh.instanceMatrix.needsUpdate = true;
      if (spMesh.instanceColor) spMesh.instanceColor.needsUpdate = true;
    }
  });

  const handleCrystalClick = (e: ThreeEvent<MouseEvent>) => {
    if (typeof e.instanceId !== 'number') return;
    e.stopPropagation();
    const tl = torsionLorenzEngine.getSnapshot();
    const engram = tl.engrams[e.instanceId];
    const orbId = engram ? engram.encoderOrbId : (e.instanceId * 4) % 256;
    nexusNodeTunnelBus.selectOrb(orbId);
    if (engram) {
      void torsionLorenzEngine.decodeEngramWithOrb(engram.id, orbId);
    }
  };

  return (
    <group>
      {/* Hypertesseractal-Cubed-6-Orb-Sierpinski-Sephiroth Core Lattice */}
      <group ref={latticeGroupRef}>
        <lineSegments geometry={sephirothLinesGeo} material={sephirothLinesMat} />
        <instancedMesh
          ref={sephirothRef}
          args={[sephirothGeo, sephirothMat, SEPHIROTH_POSITIONS.length]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={cubedOrbsRef}
          args={[cubeOrbGeo, cubeOrbMat, CUBED_6_ORB_AXES.length]}
          frustumCulled={false}
        />
      </group>

      {/* Orbiting Lower Space Sea-Floor Bed, Horizon Fog Veil & Rolling Crystal Gems */}
      <group ref={seaFloorGroupRef}>
        <lineSegments position={[0, SEA_FLOOR_Y, 0]} geometry={seaBedWire}>
          <lineBasicMaterial color={0x0e7490} transparent={true} opacity={0.28} />
        </lineSegments>

        <mesh ref={mistRing1Ref} position={[0, SEA_FLOOR_Y + 0.35, 0]} geometry={fogDiscGeo1} material={fogDiscMat1} />
        <mesh ref={mistRing2Ref} position={[0, SEA_FLOOR_Y + 0.75, 0]} geometry={fogDiscGeo2} material={fogDiscMat2} />

        <instancedMesh
          ref={crystalsRef}
          args={[crystalGeo, crystalMat, MAX_CRYSTAL_GEMS]}
          frustumCulled={false}
          onClick={handleCrystalClick}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        />
      </group>
    </group>
  );
}
