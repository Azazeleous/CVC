import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { affineTorusBasisBus } from '../modules/AffineTorusBasisEngine';
import { goldenSpacetimeBridgeBus } from '../modules/GoldenSpacetimeBridgeEngine';
import { sampleAtomicSundialClock } from '../modules/SymplecticRouthianKernel';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const MONOLITH_COUNT = 12; // 12 Stonehenge 4D-Eye Crystal Sierpinski nodes (every 30 deg / 30s)
const RING_RADIUS = 6.95; // Circumference of the 360-degree floor sundial clock

function detectSoftwareWebGL(gl: THREE.WebGLRenderer): boolean {
  try {
    const context = gl.getContext();
    const dbg = context.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(context.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    return /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);
  } catch {
    return false;
  }
}

/**
 * Generates a real recursive 3D Sierpinski Tetrahedron BufferGeometry (depth = 2 -> 16 solid tetrahedra)
 * with outward vertex normals for crisp specular & crystal refraction.
 */
function buildSierpinskiTetrahedronGeometry(radius: number, depth = 2): THREE.BufferGeometry {
  const s = radius / Math.sqrt(3);
  const v0 = new THREE.Vector3(s, s, s);
  const v1 = new THREE.Vector3(s, -s, -s);
  const v2 = new THREE.Vector3(-s, s, -s);
  const v3 = new THREE.Vector3(-s, -s, s);

  const positions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, centroid: THREE.Vector3) => {
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(ab, ac);
    const triCenter = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3);
    const outward = triCenter.sub(centroid);
    if (n.dot(outward) < 0) {
      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    } else {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  };

  const recurse = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, lvl: number) => {
    if (lvl <= 0) {
      const centroid = new THREE.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25);
      pushTri(a, b, c, centroid);
      pushTri(a, c, d, centroid);
      pushTri(a, d, b, centroid);
      pushTri(b, d, c, centroid);
      return;
    }
    const ab = a.clone().add(b).multiplyScalar(0.5);
    const ac = a.clone().add(c).multiplyScalar(0.5);
    const ad = a.clone().add(d).multiplyScalar(0.5);
    const bc = b.clone().add(c).multiplyScalar(0.5);
    const bd = b.clone().add(d).multiplyScalar(0.5);
    const cd = c.clone().add(d).multiplyScalar(0.5);
    recurse(a, ab, ac, ad, lvl - 1);
    recurse(ab, b, bc, bd, lvl - 1);
    recurse(ac, bc, c, cd, lvl - 1);
    recurse(ad, bd, cd, d, lvl - 1);
  };

  recurse(v0, v1, v2, v3, depth);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 12 Composite Stonehenge Crystal Sierpinski 4D-Eye Monolith Spheres placed evenly around
 * the circumference of the 360-degree fractal floor sundial clock.
 * Strictly anchored in 3D floor space (never as a 2D HUD overlay).
 */
export function StonehengeSierpinskiRing() {
  const { gl } = useThree();
  const nodeGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const coreMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const irisRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const eyePupilRefs = useRef<Array<THREE.Mesh | null>>([]);

  const resources = useMemo(() => {
    const isSoftwareGl = detectSoftwareWebGL(gl);

    // 1. Stonehenge Basalt Octagonal Plinth Base (seated flush at y = 0 on floor)
    const plinthGeo = new THREE.CylinderGeometry(0.42, 0.54, 0.34, 8);
    plinthGeo.translate(0, 0.17, 0);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.78,
      metalness: 0.32,
    });

    // 2. Twin Stonehenge Megalith Pillars + Lintel Crown flanking the crystal sphere
    const pillarGeo = new THREE.BoxGeometry(0.14, 1.08, 0.18);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.44,
    });

    const lintelGeo = new THREE.BoxGeometry(0.96, 0.12, 0.24);
    const lintelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.52,
      metalness: 0.58,
    });

    // 3. Illuminated Plinth Collar Seam (brass/cyan grounding ring)
    const collarGeo = new THREE.TorusGeometry(0.45, 0.025, 10, 32);
    collarGeo.rotateX(Math.PI / 2);
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.65,
      roughness: 0.24,
      metalness: 0.88,
    });

    // 4. Recursive 3D Sierpinski Tetrahedron Core inside each crystal sphere
    const sierpinskiCoreGeo = buildSierpinskiTetrahedronGeometry(0.32, 2);
    const sierpinskiEdgeGeo = new THREE.EdgesGeometry(sierpinskiCoreGeo, 18);
    const sierpinskiCoreMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.75,
    });
    const sierpinskiEdgeMat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.78,
    });

    // 5. Outer 4D-Eye Crystal Sphere Shell (transmission on hardware GPU, clean transparent glass on software GL)
    const crystalSphereGeo = new THREE.SphereGeometry(0.42, 28, 20);
    const crystalSphereMat = isSoftwareGl
      ? new THREE.MeshPhysicalMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.36,
          roughness: 0.14,
          metalness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xe0f2fe,
          transmission: 0.86,
          ior: 1.48,
          thickness: 0.45,
          roughness: 0.06,
          metalness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.35,
          transparent: true,
          opacity: 0.92,
        });

    // 6. 4D-Eye Gimbal Iris Ring & Focal Pupil Anchor orbiting inside the crystal sphere
    const irisRingGeo = new THREE.TorusGeometry(0.49, 0.022, 12, 36);
    const irisRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.85,
    });

    const pupilGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pupilMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      toneMapped: false,
    });

    // Outer perimeter stone ring connecting the 12 monoliths along the sundial circumference
    const stonePerimeterGeo = new THREE.TorusGeometry(RING_RADIUS, 0.045, 10, 128);
    stonePerimeterGeo.rotateX(Math.PI / 2);
    const stonePerimeterMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.48,
      metalness: 0.74,
    });

    const monolithAngles = Array.from({ length: MONOLITH_COUNT }, (_, i) => {
      const angle = (i / MONOLITH_COUNT) * Math.PI * 2;
      return {
        index: i,
        angle,
        x: Math.cos(angle) * RING_RADIUS,
        z: Math.sin(angle) * RING_RADIUS,
        isCardinal: i % 3 === 0,
      };
    });

    return {
      plinthGeo,
      plinthMat,
      pillarGeo,
      pillarMat,
      lintelGeo,
      lintelMat,
      collarGeo,
      collarMat,
      sierpinskiCoreGeo,
      sierpinskiEdgeGeo,
      sierpinskiCoreMat,
      sierpinskiEdgeMat,
      crystalSphereGeo,
      crystalSphereMat,
      irisRingGeo,
      irisRingMat,
      pupilGeo,
      pupilMat,
      stonePerimeterGeo,
      stonePerimeterMat,
      monolithAngles,
    };
  }, [gl]);

  useEffect(() => {
    return () => {
      resources.plinthGeo.dispose();
      resources.plinthMat.dispose();
      resources.pillarGeo.dispose();
      resources.pillarMat.dispose();
      resources.lintelGeo.dispose();
      resources.lintelMat.dispose();
      resources.collarGeo.dispose();
      resources.collarMat.dispose();
      resources.sierpinskiCoreGeo.dispose();
      resources.sierpinskiEdgeGeo.dispose();
      resources.sierpinskiCoreMat.dispose();
      resources.sierpinskiEdgeMat.dispose();
      resources.crystalSphereGeo.dispose();
      resources.crystalSphereMat.dispose();
      resources.irisRingGeo.dispose();
      resources.irisRingMat.dispose();
      resources.pupilGeo.dispose();
      resources.pupilMat.dispose();
      resources.stonePerimeterGeo.dispose();
      resources.stonePerimeterMat.dispose();
    };
  }, [resources]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const affine = affineTorusBasisBus.getSnapshot();
    const tl = torsionLorenzEngine.getSnapshot();
    const live = goldenSpacetimeBridgeBus.getLiveSandbox();
    const sundial = sampleAtomicSundialClock(Math.floor(t * 1e6) % 1000);

    const activeSector =
      Math.floor(((sundial.sundialAngleRad % (Math.PI * 2)) / (Math.PI * 2)) * MONOLITH_COUNT) %
      MONOLITH_COUNT;

    for (let i = 0; i < MONOLITH_COUNT; i++) {
      const coreMesh = coreMeshRefs.current[i];
      const irisMesh = irisRingRefs.current[i];
      const pupilMesh = eyePupilRefs.current[i];

      const sectorBoost = i === activeSector ? 1.16 : 1.0;
      const phaseSpin = t * (0.45 + (i % 3) * 0.14) + tl.angularDisplacementTheta * 0.4 + i * 0.52;

      if (coreMesh) {
        coreMesh.rotation.y = phaseSpin;
        coreMesh.rotation.x = Math.sin(t * 0.5 + i) * 0.35 + affine.current.curvatureKappa * 0.15;
        coreMesh.scale.setScalar(sectorBoost);
      }

      if (irisMesh) {
        irisMesh.rotation.x = Math.PI * 0.5 + 0.35 * Math.sin(t * 0.7 + i * 0.6);
        irisMesh.rotation.y = -phaseSpin * 0.8 + live.windingNu;
      }

      if (pupilMesh) {
        pupilMesh.rotation.y = -phaseSpin * 1.4;
        pupilMesh.scale.setScalar(i === activeSector ? 1.35 : 0.9);
      }
    }
  });

  return (
    <group name="stonehenge-crystal-sierpinski-4d-eye-ring">
      {/* Circumferential stone-metallic ring seating the 12 floor clock stations */}
      <mesh
        geometry={resources.stonePerimeterGeo}
        material={resources.stonePerimeterMat}
        position={[0, 0.04, 0]}
      />

      {resources.monolithAngles.map((node) => (
        <group
          key={node.index}
          ref={(el) => {
            nodeGroupRefs.current[node.index] = el;
          }}
          position={[node.x, 0, node.z]}
          rotation={[0, -node.angle + Math.PI * 0.5, 0]}
        >
          {/* Seated basalt octagonal plinth */}
          <mesh geometry={resources.plinthGeo} material={resources.plinthMat} />
          <mesh
            geometry={resources.collarGeo}
            material={resources.collarMat}
            position={[0, 0.34, 0]}
          />

          {/* Twin flanking Stonehenge megalith pillars */}
          <mesh
            geometry={resources.pillarGeo}
            material={resources.pillarMat}
            position={[-0.38, 0.86, 0]}
          />
          <mesh
            geometry={resources.pillarGeo}
            material={resources.pillarMat}
            position={[0.38, 0.86, 0]}
          />

          {/* Trilithon lintel crown on the 4 cardinal clock stations */}
          {node.isCardinal && (
            <mesh
              geometry={resources.lintelGeo}
              material={resources.lintelMat}
              position={[0, 1.46, 0]}
            />
          )}

          {/* Suspended 4D-Eye Crystal Sphere + Recursive Sierpinski Tetrahedron Core */}
          <group position={[0, 0.86, 0]}>
            <mesh
              ref={(el) => {
                coreMeshRefs.current[node.index] = el;
              }}
              geometry={resources.sierpinskiCoreGeo}
              material={resources.sierpinskiCoreMat}
            >
              <lineSegments geometry={resources.sierpinskiEdgeGeo} material={resources.sierpinskiEdgeMat} />
            </mesh>

            <mesh geometry={resources.crystalSphereGeo} material={resources.crystalSphereMat} />

            <mesh
              ref={(el) => {
                irisRingRefs.current[node.index] = el;
              }}
              geometry={resources.irisRingGeo}
              material={resources.irisRingMat}
            />

            <mesh
              ref={(el) => {
                eyePupilRefs.current[node.index] = el;
              }}
              geometry={resources.pupilGeo}
              material={resources.pupilMat}
            />
          </group>
        </group>
      ))}
    </group>
  );
}
