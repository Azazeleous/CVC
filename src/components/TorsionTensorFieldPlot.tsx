import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const GRID_SIZE = 4;
const VECTOR_COUNT = GRID_SIZE * GRID_SIZE * GRID_SIZE * GRID_SIZE; // 4x4x4x4 = 256 vectors
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.39996 rad
const EARTH_RADIUS = 4.0;

export function TorsionTensorFieldPlot() {
  const { engine } = useP2PAudioFM();
  const instancedMeshRef = useRef<THREE.InstancedMesh>(null);
  const coreMeshRef = useRef<THREE.Mesh>(null);

  const { arrowGeo, arrowMat, dummy, tmpColor, tmpPos, tmpTarget } = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.014, 0.042, 0.24, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    return {
      arrowGeo: geo,
      arrowMat: mat,
      dummy: new THREE.Object3D(),
      tmpColor: new THREE.Color(),
      tmpPos: new THREE.Vector3(),
      tmpTarget: new THREE.Vector3(),
    };
  }, []);

  useEffect(() => {
    return () => {
      arrowGeo.dispose();
      arrowMat.dispose();
    };
  }, [arrowGeo, arrowMat]);

  // Precompute 4x4x4x4 lattice metadata & every-4th golden spiral pole-to-origin coordinates
  const tensorNodes = useMemo(() => {
    const nodes: {
      isGoldenSpiral: boolean;
      hemisphere: 1 | -1;
      spiralIndex: number; // 0..31 per hemisphere
      spiralFrac: number; // 0 (pole) -> 1 (0,0,0,0 origin core)
      latRad: number;
      lonRad: number;
      basePos: THREE.Vector3;
      wNorm: number;
    }[] = [];

    const spacing = 1.45;
    const offset = ((GRID_SIZE - 1) * spacing) / 2;

    let i = 0;
    let spiralCounter = 0;
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let z = 0; z < GRID_SIZE; z++) {
          for (let w = 0; w < GRID_SIZE; w++) {
            const isGoldenSpiral = i % 4 === 0; // 64 of 256 arrows (32 North->Origin, 32 South->Origin)
            const hemisphere: 1 | -1 = Math.floor(spiralCounter / 2) % 2 === 0 ? 1 : -1;
            const pairIdx = Math.floor(spiralCounter / 2); // 0..31 for 64? Wait: 64 arrows -> 32 upper, 32 lower
            const isUpper = spiralCounter % 2 === 0;
            const hemiSign: 1 | -1 = isUpper ? 1 : -1;
            const localIdx = Math.floor(spiralCounter / 2); // 0..31
            const spiralFrac = localIdx / 31; // 0 at pole -> 1 at center origin (0,0,0,0)

            // Evenly space Earth latitude & longitude layers across the sphere width
            const latDeg = hemiSign * (90 - spiralFrac * 90);
            const latRad = (latDeg * Math.PI) / 180;
            const lonRad = hemiSign * (localIdx * GOLDEN_ANGLE);

            const wScale = 0.72 + (w / (GRID_SIZE - 1)) * 0.56;
            const basePos = new THREE.Vector3(
              (x * spacing - offset) * wScale,
              (y * spacing - offset) * wScale,
              (z * spacing - offset) * wScale
            );

            nodes.push({
              isGoldenSpiral,
              hemisphere: hemiSign,
              spiralIndex: localIdx,
              spiralFrac,
              latRad,
              lonRad,
              basePos,
              wNorm: w / (GRID_SIZE - 1),
            });

            if (isGoldenSpiral) spiralCounter++;
            i++;
            void pairIdx;
            void hemisphere;
          }
        }
      }
    }
    return nodes;
  }, []);

  useFrame((state) => {
    const mesh = instancedMeshRef.current;
    if (!mesh) return;

    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const tl = torsionLorenzEngine.getSnapshot();
    const audioBoost = fm.active ? 1 + fm.rms * 1.8 : 1.0;

    if (coreMeshRef.current) {
      const pulse =
        1 +
        0.18 * Math.sin(time * (2.2 + tl.dampedOmega)) +
        (fm.active ? fm.rms * 0.5 : 0) +
        tl.decompressionPulse * 0.25;
      coreMeshRef.current.scale.setScalar(pulse);
      coreMeshRef.current.rotation.y = time * 0.9 + tl.angularDisplacementTheta;
    }

    for (let i = 0; i < VECTOR_COUNT; i++) {
      const node = tensorNodes[i];

      if (node.isGoldenSpiral) {
        // Two reverse-mirrored golden spirals converging from North Pole & South Pole into (0,0,0,0)
        const f = node.spiralFrac; // 0 at pole -> 1 at origin core
        const rShell = EARTH_RADIUS * (1.0 - f * 0.96); // evenly tapered sphere-to-origin golden radius
        const theta = node.lonRad + node.hemisphere * (time * 0.35 + tl.angularDisplacementTheta * 0.55);
        const cosLat = Math.cos(node.latRad);

        // Even latitude & longitude dimensional shell alignment meeting cleanly at (0,0,0,0)
        const gx = rShell * cosLat * Math.cos(theta);
        const gz = rShell * cosLat * Math.sin(theta);
        const gy = node.hemisphere * EARTH_RADIUS * (1.0 - f) * Math.sin(Math.abs(node.latRad));

        tmpPos.set(gx, gy, gz);
        dummy.position.copy(tmpPos);

        // Aim arrow inward along the golden spiral toward center origin core (0,0,0,0)
        tmpTarget.set(
          gx * 0.65 + Math.cos(theta + Math.PI * 0.5) * 0.18 * node.hemisphere,
          gy * 0.65,
          gz * 0.65 + Math.sin(theta + Math.PI * 0.5) * 0.18 * node.hemisphere
        );
        dummy.lookAt(tmpTarget);

        const scaleLen = (0.85 + 0.35 * (1 - f)) * (fm.active ? 1 + fm.rms * 0.7 : 1);
        dummy.scale.set(1.15, 1.15, scaleLen);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        // North Golden Spiral (Gold -> Cyan core) vs South Inverse Golden Spiral (Amber -> Magenta core)
        const hue = node.hemisphere === 1 ? 0.13 + f * 0.36 : 0.85 - f * 0.38;
        tmpColor.setHSL(((hue % 1) + 1) % 1, 1.0, 0.58 + f * 0.18);
        mesh.setColorAt(i, tmpColor);
      } else {
        const pos = node.basePos;
        const distFromOrigin = pos.length();
        const directionPolarity = i % 2 === 0 ? 1.0 : -1.0;
        const tApplied =
          time * directionPolarity + node.wNorm * Math.PI + tl.angularDisplacementTheta * directionPolarity;

        const strainX = Math.sin(pos.y * 1.8 + tApplied * 1.6) * 0.75 * audioBoost;
        const strainY = Math.cos(pos.x * 1.8 + tApplied * 1.3) * 0.75 * audioBoost;
        const strainZ = Math.sin(distFromOrigin * 2.4 - tApplied * 2.2) * 0.75 * audioBoost;

        dummy.position.copy(pos);
        tmpTarget.set(pos.x + strainX, pos.y + strainY, pos.z + strainZ);
        dummy.lookAt(tmpTarget);

        const scaleLen = 0.45 + Math.abs(strainX + strainY + strainZ) * 0.32;
        dummy.scale.set(0.85, 0.85, scaleLen);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        const stress = Math.min(1.0, distFromOrigin * 0.18 + Math.abs(strainX) * 0.45);
        tmpColor.setHSL((((stress * 0.55 + tApplied * 0.04) % 1) + 1) % 1, 0.95, 0.5);
        mesh.setColorAt(i, tmpColor);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      {/* Golden Origin Center Core (0,0,0,0) uniting North & South inverse golden spirals */}
      <mesh ref={coreMeshRef} position={[0, 0, 0]}>
        <icosahedronGeometry args={[0.16, 1]} />
        <meshBasicMaterial color={0xfbbf24} wireframe={true} toneMapped={false} />
      </mesh>

      <instancedMesh
        ref={instancedMeshRef}
        args={[arrowGeo, arrowMat, VECTOR_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}
