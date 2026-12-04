import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import * as d3 from 'd3';

export function D3CollisionHeatmapMesh() {
  const groupRef = useRef<THREE.Group>(null);

  // Generate D3 interpolated color scale and quadraton triangulated grid geometry (Radius 4.0)
  const { gridGeometry, particlePositions, particleColors } = useMemo(() => {
    const colorScale = d3.scaleSequential(d3.interpolateTurbo).domain([0, 100]);

    const latSegments = 18;
    const longSegments = 36;
    const radius = 4.0; // Expanded 25%
    const positions: number[] = [];
    const colors: number[] = [];

    const color = new THREE.Color();

    for (let lat = 0; lat < latSegments; lat++) {
      const theta1 = (lat / latSegments) * Math.PI - Math.PI / 2;
      const theta2 = ((lat + 1) / latSegments) * Math.PI - Math.PI / 2;

      for (let lon = 0; lon < longSegments; lon++) {
        const phi1 = (lon / longSegments) * Math.PI * 2;
        const phi2 = ((lon + 1) / longSegments) * Math.PI * 2;

        const x1 = radius * Math.cos(theta1) * Math.cos(phi1);
        const y1 = radius * Math.sin(theta1);
        const z1 = radius * Math.cos(theta1) * Math.sin(phi1);

        const x2 = radius * Math.cos(theta1) * Math.cos(phi2);
        const y2 = radius * Math.sin(theta1);
        const z2 = radius * Math.cos(theta1) * Math.sin(phi2);

        const x3 = radius * Math.cos(theta2) * Math.cos(phi2);
        const y3 = radius * Math.sin(theta2);
        const z3 = radius * Math.cos(theta2) * Math.sin(phi2);

        const x4 = radius * Math.cos(theta2) * Math.cos(phi1);
        const y4 = radius * Math.sin(theta2);
        const z4 = radius * Math.cos(theta2) * Math.sin(phi1);

        const densityVal = (Math.sin(lat * 3 + lon * 2) + 1) * 50;
        const hexStr = colorScale(densityVal);
        color.set(hexStr);

        positions.push(x1, y1, z1, x2, y2, z2, x2, y2, z2, x3, y3, z3);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);

        positions.push(x3, y3, z3, x4, y4, z4, x4, y4, z4, x1, y1, z1);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    const pCount = 600;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const r = 4.1 + Math.random() * 0.45;
      pPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pPos[i * 3 + 2] = r * Math.cos(phi);

      color.setHSL(Math.random(), 0.9, 0.6);
      pCol[i * 3] = color.r;
      pCol[i * 3 + 1] = color.g;
      pCol[i * 3 + 2] = color.b;
    }

    return {
      gridGeometry: geom,
      particlePositions: pPos,
      particleColors: pCol,
    };
  }, []);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;
    const time = state.clock.getElapsedTime();
    group.rotation.y = time * 0.05;
  });

  return (
    <group ref={groupRef}>
      <lineSegments geometry={gridGeometry}>
        <lineBasicMaterial vertexColors={true} transparent={true} opacity={0.65} linewidth={1.5} />
      </lineSegments>

      <points>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[particlePositions, 3]}
          />
          <bufferAttribute
            attach="attributes-color"
            args={[particleColors, 3]}
          />
        </bufferGeometry>
        <pointsMaterial size={0.06} vertexColors={true} transparent={true} opacity={0.85} toneMapped={false} />
      </points>

      {/* N/S Ley Lines connected to Origin (0,0,0,0) and Bead #140 North Pole at 4.4 */}
      <line>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[new Float32Array([0, 4.4, 0, 0, 0, 0, 0, -4.4, 0]), 3]}
          />
        </bufferGeometry>
        <lineBasicMaterial color={0x00ffff} transparent={true} opacity={0.8} linewidth={2} />
      </line>

      {/* Outer Cube Face Safe Distance Anchors (1,1) */}
      <mesh position={[4.5, 4.5, 4.5]}>
        <boxGeometry args={[0.2, 0.2, 0.2]} />
        <meshBasicMaterial color={0xf59e0b} wireframe={true} />
      </mesh>
      <mesh position={[-4.5, -4.5, -4.5]}>
        <boxGeometry args={[0.2, 0.2, 0.2]} />
        <meshBasicMaterial color={0xf59e0b} wireframe={true} />
      </mesh>
    </group>
  );
}
