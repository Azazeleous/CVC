import { useFrame, useThree } from '@react-three/fiber';
import * as d3 from 'd3';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { goldenSpacetimeBridgeBus } from '../modules/GoldenSpacetimeBridgeEngine';
import {
  orbitalTwinLearningEngine,
  type AdaptiveTwinSystemState,
} from '../modules/OrbitalTwinLearningEngine';
import { SPHERE_RADIUS } from '../modules/QuantumDecryptionSyncEngine';
import {
  embedTorusPoint,
  sampleAtomicSundialClock,
  WINDING_PRESETS,
} from '../modules/SymplecticRouthianKernel';
import { FractalFloorSundial3DOverlay } from './FractalFloorSundialOverlay';
import { StonehengeSierpinskiRing } from './StonehengeSierpinskiRing';

const FLOOR_TORUS_Y = -6.78;
const TORUS_MAJOR_R = 8.4;
const TORUS_MINOR_R = 1.55;
const INNER_INDEX_R = SPHERE_RADIUS - 0.1; // 4.30m concave inside wall of SphereglobusTelecomCore (4.4m)
const MAX_HIGHLIGHT_BEACONS = 32;
const MAX_POINCARE_MARKERS = 160;
const MAX_T2_ORBIT_POINTS = 220;

const FRACTAL_TORUS_VS = `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  uniform float uTime;
  uniform float uAudioRms;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec3 displaced = position + normal * (0.045 * sin(uv.x * 25.1327 + uTime * 1.4) * cos(uv.y * 18.8495 - uTime) * (1.0 + uAudioRms * 1.6));
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRACTAL_TORUS_FS = `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  uniform float uTime;
  uniform float uWindingNu;
  uniform float uSundialRad;
  uniform float uAudioRms;
  uniform vec2 uActiveUV;
  uniform vec3 uSolverAccent;

  float wrapDist(float a, float b) {
    float d = abs(fract(a) - fract(b));
    return min(d, 1.0 - d);
  }

  void main() {
    // Map action-angle (u, v) into fractal interference & Sierpinski-like torus weave
    vec2 uv = vUv;
    float u = uv.x;
    float v = uv.y;

    // Winding phase wave along nu = omega1 / omega2
    float windingPhase = fract(v - uWindingNu * u + uTime * 0.03);
    float windingLine = smoothstep(0.06, 0.0, abs(windingPhase - 0.5)) * 0.85;

    // Iterated Sierpinski / Julia carpet modulation on torus surface
    vec2 z = vec2((u - 0.5) * 3.1, (v - 0.5) * 3.1);
    vec2 c = vec2(0.285 * cos(uSundialRad * 2.0 + 0.35), 0.285 * sin(uSundialRad * 2.0 + 0.52));
    float trap = 10.0;
    for (int i = 0; i < 6; i++) {
      z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
      trap = min(trap, length(z));
    }
    float fractalGlow = clamp(1.0 - trap * 0.72, 0.0, 1.0);

    // Base grid resonance lattice across floor plane
    float gridU = smoothstep(0.045, 0.0, abs(fract(u * 36.0) - 0.5));
    float gridV = smoothstep(0.055, 0.0, abs(fract(v * 18.0) - 0.5));
    float grid = max(gridU, gridV) * 0.45;

    // Highlighted Poincare cross-section slice u = 0 (mod 1)
    float uZeroSlice = smoothstep(0.012, 0.0, min(u, 1.0 - u)) * 0.9;

    // Live Action-Angle (u, v) surface spotlight on WebGL torus
    float du = wrapDist(u, uActiveUV.x);
    float dv = wrapDist(v, uActiveUV.y);
    float uvDist = length(vec2(du * 2.4, dv));
    float activeSpot = exp(-uvDist * 18.0) * 1.15;
    float activeCrosshair = (smoothstep(0.012, 0.0, du) + smoothstep(0.018, 0.0, dv)) * 0.45;

    // Sundial angular sweep highlight across the floor torus
    float angleDiff = abs(mod(u * 6.2831853 - uSundialRad + 3.1415926, 6.2831853) - 3.1415926);
    float sundialSweep = exp(-angleDiff * 6.5) * 0.7;

    vec3 deepCyan = vec3(0.04, 0.48, 0.68);
    vec3 fractalAmber = vec3(0.96, 0.68, 0.16);
    vec3 neonEmerald = vec3(0.14, 0.88, 0.64);
    vec3 violetOrbit = vec3(0.75, 0.52, 0.99);

    vec3 col = mix(deepCyan, fractalAmber, fractalGlow * 0.65 + sundialSweep * 0.55);
    col = mix(col, neonEmerald, windingLine * 0.85);
    col = mix(col, violetOrbit, activeCrosshair * 0.65);
    col += vec3(0.22, 0.85, 0.98) * grid * (0.65 + uAudioRms * 0.6);
    col += vec3(0.98, 0.92, 0.45) * uZeroSlice;
    col += uSolverAccent * activeSpot;

    float alpha = clamp(0.18 + grid * 0.35 + fractalGlow * 0.28 + windingLine * 0.45 + sundialSweep * 0.35 + activeSpot * 0.65 + uZeroSlice * 0.4, 0.0, 0.90);
    gl_FragColor = vec4(col, alpha);
  }
`;

function drawD3PrismCellCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  twinState: AdaptiveTwinSystemState
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(4, 9, 18, 0.90)';
  ctx.fillRect(0, 0, w, h);

  // Subtle geometric border
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.48)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  const stages = goldenSpacetimeBridgeBus.getState().logPileReport.stages;
  const timeline = twinState.totientTimeline;

  // Header strip
  ctx.fillStyle = '#a5f3fc';
  ctx.font = '600 15px monospace';
  ctx.fillText('EULER TOTIENT φ(p) & BIT-GROWTH D3 CELL', 16, 28);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '12px monospace';
  ctx.fillText(
    `TWINS A<->D(F) · B(F)<->C · CYC #${twinState.evolutionCycles} · MATCH ${twinState.totalInverseMatches}`,
    16,
    48
  );

  // Top Plot: D3 Linear/Log projection of phi(p) * ln(p)/ln(phi)
  const plotLeft = 44;
  const plotRight = w - 20;
  const topY0 = 72;
  const topY1 = 232;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(plotLeft, topY0, plotRight - plotLeft, topY1 - topY0);

  if (stages.length >= 2) {
    const xScale = d3
      .scaleLinear()
      .domain([0, stages.length - 1])
      .range([plotLeft + 12, plotRight - 12]);
    const maxLogProj = d3.max(stages, (d) => Math.log2(1 + d.rawProjection)) ?? 30;
    const yScale = d3
      .scaleLinear()
      .domain([0, Math.max(10, maxLogProj * 1.1)])
      .range([topY1 - 16, topY0 + 16]);

    const areaGen = d3
      .area<typeof stages[number]>()
      .x((_, i) => xScale(i))
      .y0(topY1 - 2)
      .y1((d) => yScale(Math.log2(1 + d.rawProjection)))
      .curve(d3.curveMonotoneX)
      .context(ctx);

    ctx.beginPath();
    areaGen(stages);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.fill();

    const lineGen = d3
      .line<typeof stages[number]>()
      .x((_, i) => xScale(i))
      .y((d) => yScale(Math.log2(1 + d.rawProjection)))
      .curve(d3.curveMonotoneX)
      .context(ctx);

    ctx.beginPath();
    lineGen(stages);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    stages.forEach((st, idx) => {
      const cx = xScale(idx);
      const cy = yScale(Math.log2(1 + st.rawProjection));
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = st.rolloverVerified ? '#34d399' : '#f43f5e';
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(`p=${st.prime}`, cx - 22, topY1 + 14);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`${st.markedDigitF5520}→${st.solvedInverseDigit}`, cx - 10, cy - 10);
    });
  }

  // Bottom Plot: Rolling Bit-Growth Ratio over Time (D3 timeline)
  const botY0 = 268;
  const botY1 = h - 38;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(plotLeft, botY0, plotRight - plotLeft, botY1 - botY0);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '11px monospace';
  ctx.fillText('BIT-GROWTH RATIO ROLLOVER TIMELINE', plotLeft, botY0 - 6);

  if (timeline.length >= 2) {
    const xT = d3
      .scaleLinear()
      .domain([0, timeline.length - 1])
      .range([plotLeft + 8, plotRight - 8]);
    const maxBit = d3.max(timeline, (d) => d.bitGrowthRatio) ?? 4;
    const yT = d3
      .scaleLinear()
      .domain([0.8, Math.max(2.5, maxBit * 1.12)])
      .range([botY1 - 12, botY0 + 14]);

    const growthLine = d3
      .line<typeof timeline[number]>()
      .x((_, i) => xT(i))
      .y((d) => yT(d.bitGrowthRatio))
      .curve(d3.curveStepAfter)
      .context(ctx);

    ctx.beginPath();
    growthLine(timeline);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const last = timeline[timeline.length - 1];
    ctx.fillStyle = '#34d399';
    ctx.font = '12px monospace';
    ctx.fillText(
      `LATEST: ${last.bitGrowthRatio.toFixed(3)}x · F5520[${last.rolloverDigit}≡${last.inverseDigit}]`,
      plotLeft,
      h - 14
    );
  }
}

function drawInnerSphereLatLonCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  twinState: AdaptiveTwinSystemState
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(2, 6, 15, 0.34)';
  ctx.fillRect(0, 0, w, h);

  const lonScale = d3.scaleLinear().domain([-180, 180]).range([0, w]);
  const latScale = d3.scaleLinear().domain([90, -90]).range([0, h]);

  // Latitude & Longitude Precision Grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = lonScale(lon);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '11px monospace';
    ctx.fillText(`${lon}°`, x + 3, h * 0.5 - 4);
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = latScale(lat);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '11px monospace';
    ctx.fillText(`${lat}°`, 8, y - 3);
  }

  // Equator highlight
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, latScale(0));
  ctx.lineTo(w, latScale(0));
  ctx.stroke();

  const hasSearch = twinState.searchQuery.trim().length > 0;
  const matchedIds = new Set(twinState.matchedIndexCells.map((c) => c.id));

  twinState.indexCells.forEach((cell) => {
    const cx = lonScale(cell.lonDeg);
    const cy = latScale(cell.latDeg);
    const isHighlighted =
      cell.id === twinState.selectedCellId || (hasSearch && matchedIds.has(cell.id));

    const quadColor =
      cell.quadId === 'A'
        ? '#38bdf8'
        : cell.quadId === 'B'
          ? '#34d399'
          : cell.quadId === 'C'
            ? '#f43f5e'
            : '#f59e0b';

    ctx.beginPath();
    ctx.arc(cx, cy, isHighlighted ? 11 : 5, 0, Math.PI * 2);
    ctx.fillStyle = isHighlighted ? 'rgba(250, 204, 21, 0.32)' : 'rgba(15, 23, 42, 0.65)';
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? '#fef08a' : quadColor;
    ctx.lineWidth = isHighlighted ? 2.4 : 1.4;
    ctx.stroke();

    ctx.fillStyle = isHighlighted ? '#fef08a' : quadColor;
    ctx.font = isHighlighted ? 'bold 12px monospace' : '10px monospace';
    ctx.fillText(
      `${cell.quadId}↔${cell.pairedTwinId} [${cell.markedDigitF5520}→${cell.solvedInverseDigit}] ${cell.formattedCoords}`,
      Math.min(w - 210, Math.max(4, cx + 8)),
      Math.min(h - 8, Math.max(14, cy + 4))
    );
  });
}

function drawAtomicSundialTexture(ctx: CanvasRenderingContext2D, size: number) {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  ctx.fillStyle = '#070b14';
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();

  // Concentric calibration rings for 6m (360°), ms, us, ns, and 100-ps vernier ticks
  const ringRadii = [0.95, 0.84, 0.72, 0.58, 0.42];
  ringRadii.forEach((rFrac, i) => {
    ctx.beginPath();
    ctx.arc(c, c, c * rFrac, 0, Math.PI * 2);
    ctx.strokeStyle = i === 0 ? 'rgba(245, 158, 11, 0.75)' : 'rgba(34, 211, 238, 0.32)';
    ctx.lineWidth = i === 0 ? 2.5 : 1.2;
    ctx.stroke();
  });

  // 360 degree / 360-second ticks around outer bezel
  for (let deg = 0; deg < 360; deg++) {
    const rad = (deg * Math.PI) / 180;
    const isMin = deg % 60 === 0;
    const isMajor = deg % 15 === 0;
    const rOuter = c * 0.95;
    const rInner = c * (isMin ? 0.85 : isMajor ? 0.89 : 0.925);

    ctx.beginPath();
    ctx.moveTo(c + Math.cos(rad) * rInner, c + Math.sin(rad) * rInner);
    ctx.lineTo(c + Math.cos(rad) * rOuter, c + Math.sin(rad) * rOuter);
    ctx.strokeStyle = isMin ? '#fbbf24' : isMajor ? '#22d3ee' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = isMin ? 2.8 : isMajor ? 1.6 : 0.8;
    ctx.stroke();

    if (isMin) {
      const tx = c + Math.cos(rad) * (c * 0.77);
      const ty = c + Math.sin(rad) * (c * 0.77);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${deg / 60}m`, tx, ty);
    }
  }

  // Inner 100-picosecond decade vernier notches (100 increments of 100 ps per 10 ns)
  for (let p = 0; p < 100; p++) {
    const rad = (p / 100) * Math.PI * 2;
    const rOut = c * 0.58;
    const rIn = c * (p % 10 === 0 ? 0.44 : 0.52);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(rad) * rIn, c + Math.sin(rad) * rIn);
    ctx.lineTo(c + Math.cos(rad) * rOut, c + Math.sin(rad) * rOut);
    ctx.strokeStyle = p % 10 === 0 ? '#34d399' : 'rgba(52, 211, 153, 0.35)';
    ctx.lineWidth = p % 10 === 0 ? 2 : 0.9;
    ctx.stroke();
  }

  ctx.fillStyle = '#a5f3fc';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ATOMIC SUNDIAL · 360° = 6m · 100ps VERNIER', c, c - 26);
}

export function SpatialTotientAtlas3D() {
  const { gl } = useThree();
  const { engine } = useP2PAudioFM();

  const innerBeaconsRef = useRef<THREE.InstancedMesh>(null);
  const poincareBeaconsRef = useRef<THREE.InstancedMesh>(null);
  const gnomonSweepRef = useRef<THREE.Mesh>(null);
  const vernierNeedleRef = useRef<THREE.Mesh>(null);
  const bishopGroupRef = useRef<THREE.Group>(null);
  const lastDrawMsRef = useRef(0);

  const resources = useMemo(() => {
    const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());

    // 1. Offscreen D3 CanvasTexture for Central Square/Prism/Cell Totient Plots
    const prismCanvas = document.createElement('canvas');
    prismCanvas.width = 512;
    prismCanvas.height = 512;
    const prismCtx = prismCanvas.getContext('2d')!;
    drawD3PrismCellCanvas(prismCtx, 512, 512, orbitalTwinLearningEngine.getState());
    const prismTex = new THREE.CanvasTexture(prismCanvas);
    prismTex.colorSpace = THREE.SRGBColorSpace;
    prismTex.anisotropy = maxAniso;

    const prismBoxGeo = new THREE.BoxGeometry(1.74, 1.74, 1.74);
    const prismBoxMat = new THREE.MeshBasicMaterial({
      map: prismTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // 2. Concave Inner-Sphere Searchable Lat/Lon Index Texture (THREE.BackSide)
    const sphereCanvas = document.createElement('canvas');
    sphereCanvas.width = 1024;
    sphereCanvas.height = 512;
    const sphereCtx = sphereCanvas.getContext('2d')!;
    drawInnerSphereLatLonCanvas(sphereCtx, 1024, 512, orbitalTwinLearningEngine.getState());
    const sphereTex = new THREE.CanvasTexture(sphereCanvas);
    sphereTex.colorSpace = THREE.SRGBColorSpace;
    sphereTex.anisotropy = maxAniso;

    const innerSphereGeo = new THREE.SphereGeometry(INNER_INDEX_R, 48, 24);
    const innerSphereMat = new THREE.MeshBasicMaterial({
      map: sphereTex,
      transparent: true,
      opacity: 0.86,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const beaconGeo = new THREE.OctahedronGeometry(0.11, 0);
    const beaconMat = new THREE.MeshBasicMaterial({ toneMapped: false });

    // 3. Base-Floor Fractal 3D Torus Resonance Mesh (T^2 -> R^3)
    const torusGeo = new THREE.TorusGeometry(TORUS_MAJOR_R, TORUS_MINOR_R, 40, 112);
    torusGeo.rotateX(Math.PI / 2);
    const torusUniforms = {
      uTime: { value: 0 },
      uWindingNu: { value: WINDING_PRESETS['golden-phi'].nu },
      uSundialRad: { value: 0 },
      uAudioRms: { value: 0 },
      uActiveUV: { value: new THREE.Vector2(0, 0) },
      uSolverAccent: { value: new THREE.Color(0xc084fc) },
    };
    const torusMat = new THREE.ShaderMaterial({
      uniforms: torusUniforms,
      vertexShader: FRACTAL_TORUS_VS,
      fragmentShader: FRACTAL_TORUS_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    // Geodesic preset winding reference curve
    const windingLineGeo = new THREE.BufferGeometry();
    windingLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(256 * 3), 3)
    );
    const windingLineMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });
    const windingLine = new THREE.Line(windingLineGeo, windingLineMat);

    // Live Action-Angle Dashed Violet T^2 Orbit Path
    const t2OrbitGeo = new THREE.BufferGeometry();
    t2OrbitGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_T2_ORBIT_POINTS * 3), 3)
    );
    const t2OrbitMat = new THREE.LineDashedMaterial({
      color: 0xc084fc,
      dashSize: 0.36,
      gapSize: 0.2,
      transparent: true,
      opacity: 0.95,
    });
    const t2OrbitLine = new THREE.Line(t2OrbitGeo, t2OrbitMat);
    t2OrbitLine.frustumCulled = false;

    // Live Particle Probe + Rotation-Minimizing Bishop Parallel-Transport Frame {T, N1, N2}
    const particleGeo = new THREE.SphereGeometry(0.17, 16, 16);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, toneMapped: false });

    const makeAxisGeo = (axis: 'x' | 'y' | 'z', len: number) => {
      const g = new THREE.CylinderGeometry(0.022, 0.036, len, 8);
      if (axis === 'x') {
        g.rotateZ(-Math.PI / 2);
        g.translate(len * 0.5, 0, 0);
      } else if (axis === 'y') {
        g.translate(0, len * 0.5, 0);
      } else {
        g.rotateX(Math.PI / 2);
        g.translate(0, 0, len * 0.5);
      }
      return g;
    };
    const bishopTGeo = makeAxisGeo('x', 0.95); // T vector on local X axis
    const bishopN1Geo = makeAxisGeo('y', 0.72); // N1 vector on local Y axis
    const bishopN2Geo = makeAxisGeo('z', 0.72); // N2 vector on local Z axis
    const bishopTMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, toneMapped: false });
    const bishopN1Mat = new THREE.MeshBasicMaterial({ color: 0x34d399, toneMapped: false });
    const bishopN2Mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false });

    const poincareGeo = new THREE.SphereGeometry(0.1, 10, 10);
    const poincareMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      toneMapped: false,
    });

    // 4. Reflective 360° Atomic Sundial Disc (6m = 360s down to 100ps)
    const dialCanvas = document.createElement('canvas');
    dialCanvas.width = 1024;
    dialCanvas.height = 1024;
    const dialCtx = dialCanvas.getContext('2d')!;
    drawAtomicSundialTexture(dialCtx, 1024);
    const dialTex = new THREE.CanvasTexture(dialCanvas);
    dialTex.colorSpace = THREE.SRGBColorSpace;
    dialTex.anisotropy = maxAniso;

    const dialGeo = new THREE.RingGeometry(2.1, TORUS_MAJOR_R - TORUS_MINOR_R - 0.15, 96);
    dialGeo.rotateX(-Math.PI / 2);
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.16,
      metalness: 0.88,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const gnomonGeo = new THREE.BoxGeometry(0.12, 0.16, 4.6);
    gnomonGeo.translate(0, 0.12, 2.3);
    const gnomonMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      toneMapped: false,
    });

    const vernierGeo = new THREE.BoxGeometry(0.06, 0.22, 2.4);
    vernierGeo.translate(0, 0.16, 1.2);
    const vernierMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      toneMapped: false,
    });

    return {
      prismCanvas,
      prismCtx,
      prismTex,
      prismBoxGeo,
      prismBoxMat,
      sphereCanvas,
      sphereCtx,
      sphereTex,
      innerSphereGeo,
      innerSphereMat,
      beaconGeo,
      beaconMat,
      torusGeo,
      torusMat,
      torusUniforms,
      windingLineGeo,
      windingLineMat,
      windingLine,
      t2OrbitGeo,
      t2OrbitMat,
      t2OrbitLine,
      particleGeo,
      particleMat,
      bishopTGeo,
      bishopN1Geo,
      bishopN2Geo,
      bishopTMat,
      bishopN1Mat,
      bishopN2Mat,
      poincareGeo,
      poincareMat,
      dialTex,
      dialGeo,
      dialMat,
      gnomonGeo,
      gnomonMat,
      vernierGeo,
      vernierMat,
      dummy: new THREE.Object3D(),
      tmpColor: new THREE.Color(),
      tmpT: new THREE.Vector3(),
      tmpN1: new THREE.Vector3(),
      tmpN2: new THREE.Vector3(),
      tmpBasisMat: new THREE.Matrix4(),
    };
  }, [gl]);

  useEffect(() => {
    return () => {
      resources.prismTex.dispose();
      resources.prismBoxGeo.dispose();
      resources.prismBoxMat.dispose();
      resources.sphereTex.dispose();
      resources.innerSphereGeo.dispose();
      resources.innerSphereMat.dispose();
      resources.beaconGeo.dispose();
      resources.beaconMat.dispose();
      resources.torusGeo.dispose();
      resources.torusMat.dispose();
      resources.windingLineGeo.dispose();
      resources.windingLineMat.dispose();
      resources.t2OrbitGeo.dispose();
      resources.t2OrbitMat.dispose();
      resources.particleGeo.dispose();
      resources.particleMat.dispose();
      resources.bishopTGeo.dispose();
      resources.bishopN1Geo.dispose();
      resources.bishopN2Geo.dispose();
      resources.bishopTMat.dispose();
      resources.bishopN1Mat.dispose();
      resources.bishopN2Mat.dispose();
      resources.poincareGeo.dispose();
      resources.poincareMat.dispose();
      resources.dialTex.dispose();
      resources.dialGeo.dispose();
      resources.dialMat.dispose();
      resources.gnomonGeo.dispose();
      resources.gnomonMat.dispose();
      resources.vernierGeo.dispose();
      resources.vernierMat.dispose();
    };
  }, [resources]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const nowMs = performance.now();
    const fm = engine.sampleRealtimeMetrics();
    const audioRms = fm.active ? fm.rms : 0;

    // Advance live symplectic Routhian / Boris / RK4 physics every frame
    goldenSpacetimeBridgeBus.stepRealtime(4, 0.05);
    const bridge = goldenSpacetimeBridgeBus.getState();
    const live = goldenSpacetimeBridgeBus.getLiveSandbox();
    const twinState = orbitalTwinLearningEngine.getState();
    const sundial = sampleAtomicSundialClock(Math.floor(t * 1e6) % 1000);

    // Update Fractal Floor Torus uniforms & highlighted (u, v) WebGL surface spot
    resources.torusUniforms.uTime.value = t;
    resources.torusUniforms.uWindingNu.value = live.windingNu;
    resources.torusUniforms.uSundialRad.value = sundial.sundialAngleRad;
    resources.torusUniforms.uAudioRms.value = audioRms;
    resources.torusUniforms.uActiveUV.value.set(live.u, 1.0 - live.v);
    resources.torusUniforms.uSolverAccent.value.setHex(
      live.activeSolver === 'routhian'
        ? 0xc084fc
        : live.activeSolver === 'boris'
          ? 0x38bdf8
          : 0xf43f5e
    );

    // Update 6m / 100ps Sundial hands
    if (gnomonSweepRef.current) {
      gnomonSweepRef.current.rotation.y = -sundial.sundialAngleRad;
    }
    if (vernierNeedleRef.current) {
      const vernierRad = ((sundial.nanos * 10 + sundial.sub100PsDigit) / 1000) * Math.PI * 2;
      vernierNeedleRef.current.rotation.y = -vernierRad;
    }

    // Update Geodesic reference polyline on T^2
    const posAttr = resources.windingLineGeo.getAttribute('position') as THREE.BufferAttribute;
    const wArr = posAttr.array as Float32Array;
    const nu = bridge.torusAudit.windingNu;
    for (let i = 0; i < 256; i++) {
      const u = (i / 255) * 3.0;
      const v = nu * u + t * 0.04;
      const pt = embedTorusPoint(u, v, TORUS_MAJOR_R, TORUS_MINOR_R + 0.03);
      wArr[i * 3] = pt[0];
      wArr[i * 3 + 1] = pt[1];
      wArr[i * 3 + 2] = pt[2];
    }
    posAttr.needsUpdate = true;

    // Update Dashed Violet T^2 Action-Angle Orbit directly from live solver ring buffer
    const t2History = live.torusOrbitHistory;
    const t2PosAttr = resources.t2OrbitGeo.getAttribute('position') as THREE.BufferAttribute;
    const t2Arr = t2PosAttr.array as Float32Array;
    const t2Count = Math.min(MAX_T2_ORBIT_POINTS, t2History.length);
    for (let i = 0; i < t2Count; i++) {
      const sample = t2History[t2History.length - t2Count + i];
      t2Arr[i * 3] = sample.x;
      t2Arr[i * 3 + 1] = sample.y;
      t2Arr[i * 3 + 2] = sample.z;
    }
    resources.t2OrbitGeo.setDrawRange(0, t2Count);
    t2PosAttr.needsUpdate = true;
    if (t2Count > 1) {
      resources.t2OrbitLine.computeLineDistances();
    }

    // Orient Particle-Attached Bishop Parallel-Transport Frame {T, N1, N2}
    if (bishopGroupRef.current) {
      bishopGroupRef.current.position.set(
        live.particleTorusPos[0],
        live.particleTorusPos[1],
        live.particleTorusPos[2]
      );
      resources.tmpT.set(live.bishopT[0], live.bishopT[1], live.bishopT[2]);
      resources.tmpN1.set(live.bishopN1[0], live.bishopN1[1], live.bishopN1[2]);
      resources.tmpN2.set(live.bishopN2[0], live.bishopN2[1], live.bishopN2[2]);
      resources.tmpBasisMat.makeBasis(resources.tmpT, resources.tmpN1, resources.tmpN2);
      bishopGroupRef.current.quaternion.setFromRotationMatrix(resources.tmpBasisMat);
    }

    // Update Live Poincare Surface-of-Section u = 0 punctures on the torus meridian
    const poincMesh = poincareBeaconsRef.current;
    if (poincMesh) {
      const pts = live.poincarePunctures;
      const { dummy } = resources;
      const count = Math.min(MAX_POINCARE_MARKERS, pts.length);
      for (let i = 0; i < MAX_POINCARE_MARKERS; i++) {
        if (i < count) {
          const p = pts[pts.length - count + i];
          const angV = Math.atan2(p.pr, live.m * Math.sqrt(0.25) * (p.r - live.rEq)) / (Math.PI * 2);
          const pos3 = embedTorusPoint(0, angV, TORUS_MAJOR_R, TORUS_MINOR_R + 0.065);
          dummy.position.set(pos3[0], pos3[1], pos3[2]);
          dummy.scale.setScalar(p.shellId === live.shellId ? 1.15 : 0.72);
        } else {
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.001);
        }
        dummy.updateMatrix();
        poincMesh.setMatrixAt(i, dummy.matrix);
      }
      poincMesh.instanceMatrix.needsUpdate = true;
    }

    // Update searchable 3D inner-sphere markers corresponding to matched cells
    const innerMesh = innerBeaconsRef.current;
    if (innerMesh) {
      const cells = twinState.matchedIndexCells;
      const { dummy, tmpColor } = resources;
      for (let i = 0; i < MAX_HIGHLIGHT_BEACONS; i++) {
        if (i < cells.length) {
          const cell = cells[cells.length - 1 - i];
          const latRad = (cell.latDeg * Math.PI) / 180;
          const lonRad = (cell.lonDeg * Math.PI) / 180;
          const rad = INNER_INDEX_R - 0.14;
          const cylR = rad * Math.cos(latRad);
          dummy.position.set(
            cylR * Math.cos(lonRad),
            rad * Math.sin(latRad),
            cylR * Math.sin(lonRad)
          );
          const isFocus =
            cell.id === twinState.selectedCellId || twinState.searchQuery.trim().length > 0;
          dummy.scale.setScalar(isFocus ? 1.45 + 0.25 * Math.sin(t * 5 + i) : 0.72);
          dummy.updateMatrix();
          innerMesh.setMatrixAt(i, dummy.matrix);
          tmpColor.setHex(
            isFocus
              ? 0xfef08a
              : cell.quadId === 'A'
                ? 0x38bdf8
                : cell.quadId === 'B'
                  ? 0x34d399
                  : cell.quadId === 'C'
                    ? 0xf43f5e
                    : 0xf59e0b
          );
          innerMesh.setColorAt(i, tmpColor);
        } else {
          dummy.position.set(0, 0, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          innerMesh.setMatrixAt(i, dummy.matrix);
        }
      }
      innerMesh.instanceMatrix.needsUpdate = true;
      if (innerMesh.instanceColor) innerMesh.instanceColor.needsUpdate = true;
    }

    // Refresh offscreen D3 CanvasTextures at ~2.5 Hz so plots & searchable digits stay crisp with zero GC stutter
    if (nowMs - lastDrawMsRef.current > 400) {
      lastDrawMsRef.current = nowMs;
      drawD3PrismCellCanvas(resources.prismCtx, 512, 512, twinState);
      resources.prismTex.needsUpdate = true;
      drawInnerSphereLatLonCanvas(resources.sphereCtx, 1024, 512, twinState);
      resources.sphereTex.needsUpdate = true;
    }
  });

  return (
    <group name="spatial-totient-atlas-3d">
      {/* 1. Central Square / Prism / Cell D3 Euler Totient & Bit-Growth Projection Box */}
      <mesh geometry={resources.prismBoxGeo} material={resources.prismBoxMat} />

      {/* 2. Searchable Inner-Sphere Concave Lat/Lon Precision Index (R = 4.30m) */}
      <mesh geometry={resources.innerSphereGeo} material={resources.innerSphereMat} />
      <instancedMesh
        ref={innerBeaconsRef}
        args={[resources.beaconGeo, resources.beaconMat, MAX_HIGHLIGHT_BEACONS]}
        frustumCulled={false}
      />

      {/* 3. Base-Floor Fractal 3D Torus Resonance Mesh + Dashed Violet T^2 Orbit + Bishop Triad + 360° Atomic Sundial */}
      <group position={[0, FLOOR_TORUS_Y, 0]}>
        <mesh geometry={resources.torusGeo} material={resources.torusMat} />
        <primitive object={resources.windingLine} />
        <primitive object={resources.t2OrbitLine} />

        {/* Particle + Attached Rotation-Minimizing Bishop Frame {T, N1, N2} */}
        <group ref={bishopGroupRef} name="live-bishop-particle-frame">
          <mesh geometry={resources.particleGeo} material={resources.particleMat} />
          <mesh geometry={resources.bishopTGeo} material={resources.bishopTMat} />
          <mesh geometry={resources.bishopN1Geo} material={resources.bishopN1Mat} />
          <mesh geometry={resources.bishopN2Geo} material={resources.bishopN2Mat} />
        </group>

        <instancedMesh
          ref={poincareBeaconsRef}
          args={[resources.poincareGeo, resources.poincareMat, MAX_POINCARE_MARKERS]}
          frustumCulled={false}
        />

        {/* Reflective 360-degree 6-minute / 100-picosecond Atomic Sundial Dial + D3 SVG Floor Overlay */}
        <mesh geometry={resources.dialGeo} material={resources.dialMat} position={[0, 0.04, 0]} />
        <mesh ref={gnomonSweepRef} geometry={resources.gnomonGeo} material={resources.gnomonMat} />
        <mesh ref={vernierNeedleRef} geometry={resources.vernierGeo} material={resources.vernierMat} />
        <FractalFloorSundial3DOverlay />
        <StonehengeSierpinskiRing />
      </group>
    </group>
  );
}
