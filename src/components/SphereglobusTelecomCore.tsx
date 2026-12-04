import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { SPHERE_RADIUS } from '../modules/QuantumDecryptionSyncEngine';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';
import { SphericalLatticeInteriorMesh } from './SphericalLatticeInteriorMesh';

export function SphereglobusTelecomCore({ phaseOffset = 0 }: { phaseOffset?: number } = {}) {
  const { engine } = useP2PAudioFM();
  const globeGroupRef = useRef<THREE.Group>(null);
  const equatorRingRef = useRef<THREE.Mesh>(null);
  const verticalRingRef = useRef<THREE.Mesh>(null);
  const horizonVeilRef = useRef<THREE.Mesh>(null);

  const radius = SPHERE_RADIUS; // 4.4 matching Bead #140 North Pole Anchor (0, +4.4, 0)

  const { wireMat } = useMemo(() => {
    const sGeo = new THREE.SphereGeometry(radius, 48, 24);
    const wMat = new THREE.WireframeGeometry(sGeo);
    sGeo.dispose();
    return { wireMat: wMat };
  }, [radius]);

  useEffect(() => {
    return () => {
      wireMat.dispose();
    };
  }, [wireMat]);

  useFrame((state) => {
    const globe = globeGroupRef.current;
    const equator = equatorRingRef.current;
    const verticalRing = verticalRingRef.current;
    const horizon = horizonVeilRef.current;
    if (!globe || !equator || !verticalRing || !horizon) return;

    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const tl = torsionLorenzEngine.getSnapshot();
    const audioBoost = fm.active ? 1 + fm.rms * 1.15 : 1.0;

    // Spin strictly around the vertical Y polar axis so Magnetic North Pole remains permanently affixed to Bead #140 at (0, +4.4, 0)
    const spinDirection = Math.sin(time * 0.25) >= 0 ? 1 : -1;
    const cycleTime = time % 60;
    const rawRotation = cycleTime * 0.85 * spinDirection;
    const stepQuantization = Math.floor(rawRotation / 0.25) * 0.25;

    globe.rotation.x = 0;
    globe.rotation.z = 0;
    globe.rotation.y = stepQuantization;

    const barrelTumbler = Math.sin(time * 3.0);
    const scaleDiam = radius * (1.0 - 0.03 * barrelTumbler - tl.torsionStrain * 0.03);
    const scaleCirc =
      radius *
      (1.0 + 0.03 * barrelTumbler + tl.decompressionPulse * 0.14 + tl.beaconPulse * 0.04) *
      audioBoost;

    equator.scale.set(scaleCirc, scaleCirc, scaleCirc);
    verticalRing.scale.set(scaleDiam, radius, scaleDiam);

    horizon.rotation.z = -time * (0.08 + tl.vortexAngularVel * 0.04) * spinDirection;
  });

  return (
    <group ref={globeGroupRef}>
      {/* Sphereglobus Lat/Long Wireframe Cage */}
      <lineSegments geometry={wireMat}>
        <lineBasicMaterial color={0x00ffcc} transparent={true} opacity={0.32} />
      </lineSegments>

      {/* Dynamic Internal Cryptographic Lattice (Squares & Triangles driven by active hash stream) */}
      <SphericalLatticeInteriorMesh radius={radius} opacityScale={0.72} phaseOffset={phaseOffset} />

      {/* Pulsating Equatorial Beacon Line */}
      <mesh ref={equatorRingRef} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.9702, 0.99, 128]} />
        <meshBasicMaterial
          color={0x3b82f6}
          side={THREE.DoubleSide}
          transparent={true}
          opacity={0.85}
          toneMapped={false}
        />
      </mesh>

      {/* North-South Vertical Meridian Ring anchored directly to Bead #140 (0, +4.4, 0) */}
      <mesh ref={verticalRingRef} rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[0.9702, 0.99, 128]} />
        <meshBasicMaterial
          color={0x00ffff}
          side={THREE.DoubleSide}
          transparent={true}
          opacity={0.8}
          toneMapped={false}
        />
      </mesh>

      {/* Veil Horizon Line of Curvature */}
      <mesh ref={horizonVeilRef} rotation={[Math.PI / 4, 0, 0]}>
        <ringGeometry args={[4.8, 4.85, 128]} />
        <meshBasicMaterial
          color={0xf59e0b}
          side={THREE.DoubleSide}
          transparent={true}
          opacity={0.45}
          toneMapped={false}
        />
      </mesh>

      {/* Magnetic North Pole (+Y at 4.4) rigidly affixed to Bead #140 */}
      <mesh position={[0, radius, 0]}>
        <sphereGeometry args={[0.19, 16, 16]} />
        <meshBasicMaterial color={0x3b82f6} toneMapped={false} />
      </mesh>

      {/* Magnetic South Pole (-Y at -4.4) */}
      <mesh position={[0, -radius, 0]}>
        <sphereGeometry args={[0.19, 16, 16]} />
        <meshBasicMaterial color={0xf59e0b} toneMapped={false} />
      </mesh>
    </group>
  );
}
