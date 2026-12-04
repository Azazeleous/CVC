import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import {
  spatialProjectionBus,
  type MappedSpatialRenderObject,
} from '../modules/SpatialProjectionBus';

const MANIFOLD_VERT = `
  precision highp float;
  uniform float uTime;
  uniform float uAudioRms;
  uniform float uCoeff0;
  uniform float uCoeff1;
  uniform float uCoeff2;
  varying vec3 vNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vNormal = normal;
    vec3 p = position;
    float wave = sin(p.x * (2.2 + abs(uCoeff0)) + uTime * 1.4)
               * cos(p.y * (2.0 + abs(uCoeff1)) - uTime * 1.1)
               * (0.14 + abs(uCoeff2) * 0.08 + uAudioRms * 0.25);
    p += normal * wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const MANIFOLD_FRAG = `
  precision highp float;
  uniform float uTime;
  uniform float uAudioRms;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec3 vNormal;
  varying vec2 vUv;

  void main() {
    float stripe = 0.5 + 0.5 * sin(vUv.x * 24.0 + uTime * 1.6 + vUv.y * 12.0);
    float rim = pow(1.0 - abs(vNormal.z), 1.6);
    vec3 col = mix(uColorA, uColorB, stripe * 0.65 + rim * 0.35);
    col += uColorB * uAudioRms * 0.45;
    gl_FragColor = vec4(col, 0.88);
  }
`;

function createDossierCanvasTexture(item: MappedSpatialRenderObject): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 448;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 768, 448);
    grad.addColorStop(0, '#071122');
    grad.addColorStop(1, '#0c1b33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 768, 448);

    ctx.strokeStyle = item.kind === 'web-grounding' ? '#38bdf8' : '#22d3ee';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 748, 428);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(
      `${item.kind.toUpperCase()}  |  SEMANTIC ${(item.semanticScore * 100).toFixed(0)}%  |  ${item.laneUsed.toUpperCase()}`,
      28,
      46
    );

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(item.title.slice(0, 44), 28, 92);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '20px sans-serif';
    const words = (item.summary || '').split(/\s+/);
    let line = '';
    let y = 140;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 700) {
        ctx.fillText(line, 28, y);
        line = w;
        y += 30;
        if (y > 390) break;
      } else {
        line = test;
      }
    }
    if (line && y <= 390) {
      ctx.fillText(line, 28, y);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px monospace';
    ctx.fillText(
      `POS [${item.worldPosition.join(', ')}] · CLICK CARD TO INSPECT OR PROJECT SKYBOX`,
      28,
      422
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ImageOrDossierNode({
  item,
  fftDriven,
  selected,
}: {
  item: MappedSpatialRenderObject;
  fftDriven: boolean;
  selected: boolean;
}) {
  const { engine } = useP2PAudioFM();
  const groupRef = useRef<THREE.Group>(null);
  const borderMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const originTarget = useMemo(() => new THREE.Vector3(0, 0.4, 0), []);

  useEffect(() => {
    let disposed = false;
    let activeTex: THREE.Texture | null = null;

    if (item.assetData.imageUrl) {
      const loader = new THREE.TextureLoader();
      loader.load(
        item.assetData.imageUrl,
        (loaded) => {
          if (disposed) {
            loaded.dispose();
            return;
          }
          loaded.colorSpace = THREE.SRGBColorSpace;
          activeTex = loaded;
          setTexture(loaded);
        },
        undefined,
        () => {
          if (!disposed) {
            const fallback = createDossierCanvasTexture(item);
            activeTex = fallback;
            setTexture(fallback);
          }
        }
      );
    } else if (item.assetData.videoUrl) {
      const video = document.createElement('video');
      video.src = item.assetData.videoUrl;
      video.crossOrigin = 'anonymous';
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      void video.play().catch(() => {});
      videoElRef.current = video;
      const vTex = new THREE.VideoTexture(video);
      vTex.colorSpace = THREE.SRGBColorSpace;
      activeTex = vTex;
      setTexture(vTex);
    } else {
      const cTex = createDossierCanvasTexture(item);
      activeTex = cTex;
      setTexture(cTex);
    }

    return () => {
      disposed = true;
      if (activeTex) activeTex.dispose();
      if (videoElRef.current) {
        try {
          videoElRef.current.pause();
          videoElRef.current.src = '';
        } catch {
          // ignore
        }
        videoElRef.current = null;
      }
    };
  }, [item]);

  useFrame((state) => {
    const grp = groupRef.current;
    if (!grp) return;
    const t = state.clock.getElapsedTime();
    const fm = engine.sampleRealtimeMetrics();
    const bin = fftDriven ? (fm.spectrum[item.fftBandIndex % fm.spectrum.length] || 0) / 255 : 0;

    grp.position.set(
      item.worldPosition[0],
      item.worldPosition[1] + Math.sin(t * 1.4 + item.arrayIndex) * (0.12 + bin * 0.35),
      item.worldPosition[2]
    );
    grp.lookAt(originTarget);
    const s = item.placement.scale * (1 + bin * 0.14 + (selected ? 0.08 : 0));
    grp.scale.setScalar(s);

    if (borderMatRef.current) {
      borderMatRef.current.opacity = selected ? 0.92 : 0.45 + bin * 0.38;
    }
  });

  const [w, h] = item.panelDimensions;

  return (
    <group
      ref={groupRef}
      position={item.worldPosition}
      onClick={(e) => {
        e.stopPropagation();
        spatialProjectionBus.selectObject(item.id);
      }}
    >
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial
          map={texture}
          color={texture ? 0xffffff : 0x0f172a}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0, -0.02]}>
        <planeGeometry args={[w + 0.12, h + 0.12]} />
        <meshBasicMaterial
          ref={borderMatRef}
          color={selected ? 0xf59e0b : 0x22d3ee}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function MathematicaManifoldNode({
  item,
  fftDriven,
  selected,
}: {
  item: MappedSpatialRenderObject;
  fftDriven: boolean;
  selected: boolean;
}) {
  const { engine } = useP2PAudioFM();
  const meshRef = useRef<THREE.Mesh>(null);
  const phaseRef = useRef(0);

  const coeffs = item.assetData.matrixCoeffs || [1.2, -0.8, 1.5, 0.7, -1.1, 0.9];

  const { geo, mat } = useMemo(() => {
    const g = new THREE.TorusKnotGeometry(0.85, 0.26, 96, 18);
    const m = new THREE.ShaderMaterial({
      vertexShader: MANIFOLD_VERT,
      fragmentShader: MANIFOLD_FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uAudioRms: { value: 0 },
        uCoeff0: { value: coeffs[0] ?? 1.0 },
        uCoeff1: { value: coeffs[1] ?? -0.8 },
        uCoeff2: { value: coeffs[2] ?? 1.2 },
        uColorA: { value: new THREE.Color('#0284c7') },
        uColorB: { value: new THREE.Color(selected ? '#f59e0b' : '#22d3ee') },
      },
    });
    return { geo: g, mat: m };
  }, [coeffs, selected]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    phaseRef.current += dt;
    const fm = engine.sampleRealtimeMetrics();
    const bin = fftDriven ? (fm.spectrum[item.fftBandIndex % fm.spectrum.length] || 0) / 255 : 0;

    mat.uniforms.uTime.value = phaseRef.current;
    mat.uniforms.uAudioRms.value = THREE.MathUtils.damp(
      mat.uniforms.uAudioRms.value,
      fm.rms + bin * 0.5,
      6.0,
      dt
    );

    if (meshRef.current) {
      meshRef.current.rotation.y += dt * (0.45 + Math.abs(coeffs[3] ?? 0.5) * 0.35);
      meshRef.current.rotation.x = Math.sin(phaseRef.current * 0.7) * 0.4;
      meshRef.current.position.y =
        item.worldPosition[1] + Math.sin(phaseRef.current * 1.5 + item.arrayIndex) * 0.2;
      meshRef.current.scale.setScalar(item.placement.scale * (0.95 + bin * 0.25));
    }
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geo}
      material={mat}
      position={item.worldPosition}
      onClick={(e) => {
        e.stopPropagation();
        spatialProjectionBus.selectObject(item.id);
      }}
    />
  );
}

export function SpatialRenderObjectArray() {
  const [projState, setProjState] = useState(() => spatialProjectionBus.getState());

  useEffect(() => {
    return spatialProjectionBus.subscribe(() => {
      setProjState(spatialProjectionBus.getState());
    });
  }, []);

  if (projState.renderObjects.length === 0) {
    return null;
  }

  return (
    <group name="spatial-render-object-array">
      {projState.renderObjects.map((item) =>
        item.kind === 'mathematica-manifold' ? (
          <MathematicaManifoldNode
            key={item.id}
            item={item}
            fftDriven={projState.fftDrivenProjection}
            selected={projState.selectedObjectId === item.id}
          />
        ) : (
          <ImageOrDossierNode
            key={item.id}
            item={item}
            fftDriven={projState.fftDrivenProjection}
            selected={projState.selectedObjectId === item.id}
          />
        )
      )}
    </group>
  );
}
