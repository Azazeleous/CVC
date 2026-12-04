import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import { useMiningEngine } from '../hooks/useMiningEngine';

export function UnifiedNexusRenderer({ prime }: { prime: string }) {
  const dataPoints = useMiningEngine(prime);
  const spiralRef = useRef<THREE.Group>(null);
  
  // Create Spiral Path
  const curve = useMemo(() => {
    const points = [];
    for (let i = 0; i <= 100; i++) {
      const t = i / 10;
      points.push(new THREE.Vector3(Math.cos(t) * 2, Math.sin(t) * 2, t * 0.5));
    }
    return new THREE.CatmullRomCurve3(points);
  }, []);

  // Animation based on data speed, applied only to the LED group
  useFrame(() => {
    if (spiralRef.current) {
      const speed = dataPoints.length * 0.001 + 0.01;
      spiralRef.current.rotation.z += speed;
    }
  });

  return (
    <group>
      {/* Static Prime Number Display - Floating independently */}
      <Text position={[0, 5, 0]} fontSize={0.4} color="white">
        Prime: {prime}
      </Text>
      
      {/* Static Spiral Tunnel (The Drum) */}
      <mesh>
        <tubeGeometry args={[curve, 100, 1, 16, false]} />
        <meshBasicMaterial color="orange" wireframe />
      </mesh>

      {/* Static Internal Bearings */}
      {Array.from({ length: 10 }).map((_, i) => (
        <mesh key={`b-${i}`} position={[Math.cos(i) * 0.5, Math.sin(i) * 0.5, i * 0.2]}>
          <sphereGeometry args={[0.2]} />
          <meshBasicMaterial color="blue" />
        </mesh>
      ))}

      {/* Rotating Prime LED Spiral */}
      <group ref={spiralRef}>
        {prime.split('').map((digit, i) => {
          const pos = curve.getPoint(i / prime.length);
          const color = i % 2 === 0 ? 'red' : 'green';
          const invColor = i % 2 === 0 ? 'cyan' : 'magenta';
          return (
            <group key={i} position={pos}>
              {/* Outside LED */}
              <mesh>
                <sphereGeometry args={[0.05]} />
                <meshBasicMaterial color={color} />
              </mesh>
              {/* Inside LED (offset) */}
              <mesh position={[-0.2, 0, 0]}>
                <sphereGeometry args={[0.03]} />
                <meshBasicMaterial color={invColor} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}
