import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useMiningEngine } from '../hooks/useMiningEngine';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { HASH_ORB_COUNT, nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import { quantumDecryptionEngine, SPHERE_RADIUS } from '../modules/QuantumDecryptionSyncEngine';
import { quantumHashMonitorBus } from '../modules/QuantumHashMonitorBus';
import { torsionLorenzEngine } from '../modules/TorsionLorenzEngine';

const SAFE_ORBIT_OFFSET = 2.2;

export function HashNumeralParticles() {
  const dataPoints = useMiningEngine('97152');
  const { engine, sendNodeTunnel } = useP2PAudioFM();
  const instancedMeshRef = useRef<THREE.InstancedMesh>(null);
  const shadowMeshRef = useRef<THREE.InstancedMesh>(null);
  const tetherLinesRef = useRef<THREE.LineSegments>(null);
  const hoveredIdRef = useRef<number | null>(null);

  const latestHashRef = useRef<string>(
    '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785'
  );

  useEffect(() => {
    if (dataPoints.length > 0) {
      const latest = dataPoints[dataPoints.length - 1];
      if (latest && typeof latest.hash === 'string') {
        latestHashRef.current = latest.hash;
        nexusNodeTunnelBus.setGlobalMiningHash(latest.hash);
        quantumDecryptionEngine.updateFromSpatialLoop({
          miningHash: latest.hash,
          fmMHz: quantumDecryptionEngine.getSnapshot().fmMHz,
          fineTuneKhz: quantumDecryptionEngine.getSnapshot().fineTuneKhz,
          soundBankHz: quantumDecryptionEngine.getSnapshot().soundBankHz,
          scaleIncrement: quantumDecryptionEngine.getSnapshot().scaleIncrement,
          gForceCurvaturePeak: quantumDecryptionEngine.getSnapshot().gForceCurvaturePeak,
        });
      }
    }
  }, [dataPoints]);

  const {
    particleData,
    geo,
    mat,
    shadowGeo,
    shadowMat,
    tetherGeo,
    tetherMat,
    tetherObj,
    dummy,
    tmpColor,
  } = useMemo(() => {
    const d = new THREE.Object3D();
    const c = new THREE.Color();

    // Outer Encoder/Decoder Orbs orbit-locked 2.2 above correlated beads
    const g = new THREE.SphereGeometry(0.072, 12, 12);
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      toneMapped: false,
    });

    // Secondary Shadow Location markers inside sub-ley conjugate zone
    const sGeo = new THREE.OctahedronGeometry(0.052, 0);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      toneMapped: false,
    });

    // Radial tether segments: 2 segments per orb (orb -> bead, bead -> shadow)
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(HASH_ORB_COUNT * 4 * 3), 3)
    );
    tGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(HASH_ORB_COUNT * 4 * 3), 3)
    );
    const tMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
    });

    const particles = [];
    for (let i = 0; i < HASH_ORB_COUNT; i++) {
      particles.push({
        charIndex: i % 64,
        pulseFreq: 2 + (i % 6),
        spinRate: 0.35 + ((i * 7) % 15) * 0.05,
      });
    }

    return {
      particleData: particles,
      geo: g,
      mat: m,
      shadowGeo: sGeo,
      shadowMat: sMat,
      tetherGeo: tGeo,
      tetherMat: tMat,
      tetherObj: new THREE.LineSegments(tGeo, tMat),
      dummy: d,
      tmpColor: c,
    };
  }, []);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      tetherGeo.dispose();
      tetherMat.dispose();
    };
  }, [geo, mat, shadowGeo, shadowMat, tetherGeo, tetherMat]);

  useFrame((state) => {
    const mesh = instancedMeshRef.current;
    const shadowMesh = shadowMeshRef.current;
    if (!mesh || !shadowMesh) return;

    const time = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const tl = torsionLorenzEngine.getSnapshot();
    const qhm = quantumHashMonitorBus.getState();

    const beadPositions = nexusNodeTunnelBus.getLiveBeadPositions();
    const orbs = nexusNodeTunnelBus.getOrbs();
    const hoveredId = hoveredIdRef.current;
    const hashStr = latestHashRef.current;

    const tPosAttr = tetherGeo.getAttribute('position') as THREE.BufferAttribute;
    const tColAttr = tetherGeo.getAttribute('color') as THREE.BufferAttribute;
    const tPos = tPosAttr.array as Float32Array;
    const tCol = tColAttr.array as Float32Array;

    // Telemetry hue baseline gradient matching live Lorenz percentile, mining correlation & decompression pulse
    const telemetryHueBase =
      (qhm.latestCorrelationScore * 0.38 +
        tl.lorenzPercentile * 0.32 +
        tl.decompressionPulse * 0.25) %
      1;
    const shadowPhaseShift = tl.torsionStrain * 0.16;

    for (let i = 0; i < HASH_ORB_COUNT; i++) {
      const p = particleData[i];
      const bx = beadPositions[i * 3];
      const by = beadPositions[i * 3 + 1];
      const bz = beadPositions[i * 3 + 2];

      const mag = Math.sqrt(bx * bx + by * by + bz * bz);
      let nx = 0;
      let ny = 1;
      let nz = 0;
      if (mag > 0.0001) {
        nx = bx / mag;
        ny = by / mag;
        nz = bz / mag;
      } else {
        const a = (i / HASH_ORB_COUNT) * Math.PI * 2;
        nx = Math.cos(a);
        ny = 0;
        nz = Math.sin(a);
      }

      // Strictly lock tethered outer orb at safe distance 2.2 above its correlated bead
      const ox = bx + nx * SAFE_ORBIT_OFFSET;
      const oy = by + ny * SAFE_ORBIT_OFFSET;
      const oz = bz + nz * SAFE_ORBIT_OFFSET;

      dummy.position.set(ox, oy, oz);
      const orbRec = orbs[i];
      const gateBoost = orbRec?.gateOpen ? 1.15 : 0.78;
      const hoverBoost = hoveredId === i ? 1.85 : 1.0;
      const scale =
        (0.68 + 0.28 * Math.sin(time * p.pulseFreq + i)) *
        (fm.active ? 1 + fm.rms * 0.95 : 1) *
        gateBoost *
        hoverBoost;

      dummy.scale.setScalar(scale);
      dummy.rotation.x = time * p.spinRate * 0.4;
      dummy.rotation.y = time * p.spinRate * 0.6;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Compute secondary shadow location projected gently inside sub-ley conjugate shell with azimuthal torsion lag
      const cosLag = Math.cos(shadowPhaseShift);
      const sinLag = Math.sin(shadowPhaseShift);
      const rawSx = nx * SPHERE_RADIUS * 0.78;
      const rawSz = nz * SPHERE_RADIUS * 0.78;
      const sx = rawSx * cosLag - rawSz * sinLag;
      const sy = ny * SPHERE_RADIUS * 0.78;
      const sz = rawSx * sinLag + rawSz * cosLag;

      dummy.position.set(sx, sy, sz);
      dummy.scale.setScalar(scale * 0.74);
      dummy.rotation.x = -time * p.spinRate * 0.3;
      dummy.rotation.y = -time * p.spinRate * 0.5;
      dummy.updateMatrix();
      shadowMesh.setMatrixAt(i, dummy.matrix);

      // Telemetry Hue Gradient matching telemetry metric (correlation + FM attunement + Lorenz + hash char entropy)
      const charCode = hashStr.charCodeAt(p.charIndex % hashStr.length) || 48;
      const charFactor = (charCode % 16) / 16;
      const attunement = orbRec?.fmAttunement ?? 0.7;
      const colGate = orbRec?.collisionGate ?? 0.6;

      if (hoveredId === i) {
        tmpColor.setHex(0xffffff);
      } else {
        const hue =
          (telemetryHueBase + attunement * 0.24 + colGate * 0.16 + charFactor * 0.14) % 1;
        const light = 0.48 + (orbRec?.gateOpen ? 0.12 : 0) + fm.rms * 0.18;
        tmpColor.setHSL(hue, 0.98, Math.min(0.85, light));
      }
      mesh.setColorAt(i, tmpColor);

      // Shadow secondary location carries companion shifted telemetry hue
      const sHue =
        (telemetryHueBase + attunement * 0.24 + colGate * 0.16 + 0.12) % 1;
      tmpColor.setHSL(sHue, 0.9, 0.36 + tl.decompressionPulse * 0.22);
      shadowMesh.setColorAt(i, tmpColor);

      // Update tether line vertices: segment A (orb -> bead), segment B (bead -> shadow)
      const baseV = i * 4;
      tPos[baseV * 3] = ox;
      tPos[baseV * 3 + 1] = oy;
      tPos[baseV * 3 + 2] = oz;

      tPos[(baseV + 1) * 3] = bx;
      tPos[(baseV + 1) * 3 + 1] = by;
      tPos[(baseV + 1) * 3 + 2] = bz;

      tPos[(baseV + 2) * 3] = bx;
      tPos[(baseV + 2) * 3 + 1] = by;
      tPos[(baseV + 2) * 3 + 2] = bz;

      tPos[(baseV + 3) * 3] = sx;
      tPos[(baseV + 3) * 3 + 1] = sy;
      tPos[(baseV + 3) * 3 + 2] = sz;

      // Tether colors blend smoothly from orb telemetry hue down to shadow conjugate hue
      tmpColor.setHSL((telemetryHueBase + attunement * 0.24) % 1, 0.95, 0.56);
      tCol[baseV * 3] = tmpColor.r;
      tCol[baseV * 3 + 1] = tmpColor.g;
      tCol[baseV * 3 + 2] = tmpColor.b;
      tCol[(baseV + 1) * 3] = tmpColor.r * 0.7;
      tCol[(baseV + 1) * 3 + 1] = tmpColor.g * 0.7;
      tCol[(baseV + 1) * 3 + 2] = tmpColor.b * 0.7;

      tCol[(baseV + 2) * 3] = tmpColor.r * 0.45;
      tCol[(baseV + 2) * 3 + 1] = tmpColor.g * 0.45;
      tCol[(baseV + 2) * 3 + 2] = tmpColor.b * 0.45;
      tCol[(baseV + 3) * 3] = tmpColor.r * 0.28;
      tCol[(baseV + 3) * 3 + 1] = tmpColor.g * 0.28;
      tCol[(baseV + 3) * 3 + 2] = tmpColor.b * 0.28;
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;
    if (shadowMesh.instanceColor) shadowMesh.instanceColor.needsUpdate = true;
    tPosAttr.needsUpdate = true;
    tColAttr.needsUpdate = true;
  });

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (typeof e.instanceId === 'number') {
      e.stopPropagation();
      hoveredIdRef.current = e.instanceId;
      nexusNodeTunnelBus.setHoveredOrbId(e.instanceId);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    hoveredIdRef.current = null;
    nexusNodeTunnelBus.setHoveredOrbId(null);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (typeof e.instanceId === 'number') {
      e.stopPropagation();
      const selected = nexusNodeTunnelBus.selectOrb(e.instanceId);
      if (selected) {
        // Utilize outer orb as encoder/decoder for encrypted sea-floor Memory Engram crystals
        const tl = torsionLorenzEngine.getSnapshot();
        const matchingEngram =
          tl.engrams.find((eng) => eng.encoderOrbId === selected.orbId) ??
          tl.engrams[tl.engrams.length - 1];
        if (matchingEngram) {
          void torsionLorenzEngine.decodeEngramWithOrb(matchingEngram.id, selected.orbId);
        } else {
          const qState = quantumHashMonitorBus.getState();
          void torsionLorenzEngine.encodeAndStoreEngram({
            title: `Orb-${selected.orbId} Lexicon Crystal`,
            description: `Encoded via Outer Orb #${selected.orbId} tracing Bead #${selected.beadIndex} (+2.2 normal offset)`,
            compressedPatternPrefix: qState.latestHash.slice(0, 6),
            hashRateHps: qState.aggregateHashRateHps,
            polynomialDegree: qState.dbMetrics.polynomialDegree,
            encoderOrbId: selected.orbId,
          });
        }

        sendNodeTunnel(selected.orbId, selected.beadIndex, selected.satcomId, {
          action: 'orb-htmx4-launch',
          hash: selected.hash,
          soundBankHz: selected.soundBankHz,
          beforeDesc: selected.beforeDesc,
          afterDesc: selected.afterDesc,
        });
      }
    }
  };

  return (
    <group>
      <instancedMesh
        ref={instancedMeshRef}
        args={[geo, mat, HASH_ORB_COUNT]}
        frustumCulled={false}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      />
      <instancedMesh
        ref={shadowMeshRef}
        args={[shadowGeo, shadowMat, HASH_ORB_COUNT]}
        frustumCulled={false}
      />
      <primitive object={tetherObj} ref={tetherLinesRef} />
    </group>
  );
}
