import { SOUND_BANK_963HZ } from '../audio/fmAudioEngine';

export const HASH_ORB_COUNT = 256;
export const INFINITY_BEAD_COUNT = 280;
export const SCAN_VECTOR_COUNT = INFINITY_BEAD_COUNT - HASH_ORB_COUNT; // 24 leftover beads
export const SATCOM_ORBITER_COUNT = 320;
export const COAXIAL_DEPTHS = 14;

export interface HashOrbRecord {
  orbId: number;
  beadIndex: number;
  coaxialDepth: number;
  coaxialCluster: 'forward' | 'inverse';
  satcomId: string;
  satcomIndex: number;
  soundBankHz: number;
  hash: string;
  beforeDesc: string;
  afterDesc: string;
  collisionGate: number; // 0..1 from D3 collision heatmap
  fmAttunement: number; // 0..1 from FM spiral attunement
  gateOpen: boolean;
  lastBeadUpdateTs: number;
  lastPayloadSeq: number;
  topographyOpacityPercentile: number; // 90..100
  dataUrl: string;
}

export interface ScanVectorRecord {
  vectorIndex: number; // 0..23
  beadIndex: number; // 256..279
  satcomIndex: number;
  satcomId: string;
  latDeg: number;
  lonDeg: number;
  topographyPercentile: number; // 90..100
  opacityTarget: number; // 0.90..1.00
  lastScanTs: number;
}

export interface NodeTunnelPacket {
  id: string;
  orbId: number;
  beadId: number;
  satcomId: string;
  sha256: string;
  transport: 'rtc-datachannel+ws-sha256';
  ts: number;
  summary: string;
}

export interface BeadChainCounterStats {
  totalBeads: number;
  activeBeadCount: number;
  activeOrbDrivers: number;
  activeScanVectors: number;
  bloodRedWedgeTotal: number;
  bloodRedWedgeActive: number;
  bloodRedMirrorTotal: number;
  bloodRedMirrorActive: number;
  rollingCursorStart: number;
  rollingCursorEnd: number;
  updatedAt: number;
}

const SATCOM_NAMES: string[] = Array.from({ length: SATCOM_ORBITER_COUNT }, (_, idx) =>
  idx === 0 ? 'USV-Nav491' : idx === 1 ? 'Hubble Space Telescope' : `SAT-${1000 + idx}`
);

function pseudoShaHex(seed: number, salt: string): string {
  let h1 = 0x811c9dc5 ^ seed;
  let h2 = 0x9e3779b9 + seed * 31;
  for (let i = 0; i < salt.length; i++) {
    h1 ^= salt.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= salt.charCodeAt(i) + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return (
    part(h1) +
    part(h2) +
    part(h1 ^ 0xa5a55a5a) +
    part(h2 ^ 0x3c3c6969) +
    part(h1 + seed * 17) +
    part(h2 + seed * 53) +
    part((h1 << 3) ^ h2) +
    part((h2 << 5) ^ h1)
  ).slice(0, 64);
}

export function buildOrbHtmxDataUrl(orb: HashOrbRecord): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Orb #${orb.orbId} — HTMX 4.0 Telemetry Canvas</title>
<script src="https://unpkg.com/htmx.org@4.0.0-alpha1/dist/htmx.min.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #04070d;
    color: #cffafe;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 14px;
    font-size: 12px;
    line-height: 1.45;
  }
  .hdr {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid rgba(34,211,238,0.25);
    padding-bottom: 8px;
    margin-bottom: 10px;
  }
  .badge {
    padding: 2px 8px;
    border-radius: 6px;
    background: rgba(34,211,238,0.12);
    border: 1px solid rgba(34,211,238,0.35);
    color: #67e8f9;
    font-size: 11px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }
  .card {
    background: rgba(15,23,42,0.85);
    border: 1px solid rgba(148,163,184,0.22);
    border-radius: 8px;
    padding: 9px;
  }
  .lbl { color: #94a3b8; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 4px; }
  .before { color: #fcd34d; }
  .after { color: #34d399; }
  canvas {
    width: 100%;
    height: 148px;
    display: block;
    background: radial-gradient(circle at center, rgba(6,182,212,0.14), #02050a);
    border: 1px solid rgba(34,211,238,0.28);
    border-radius: 8px;
    margin-bottom: 10px;
  }
  .hash {
    word-break: break-all;
    color: #a5f3fc;
    font-size: 11px;
    background: rgba(2,6,23,0.9);
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid rgba(34,211,238,0.18);
    margin-bottom: 10px;
  }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  button {
    background: rgba(6,182,212,0.16);
    border: 1px solid rgba(34,211,238,0.45);
    color: #ecfeff;
    padding: 6px 10px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 11px;
    cursor: pointer;
  }
  button:hover { background: rgba(6,182,212,0.28); }
  #htmx-swap-target {
    margin-top: 8px;
    padding: 7px 9px;
    border-radius: 6px;
    background: rgba(16,185,129,0.09);
    border: 1px solid rgba(16,185,129,0.25);
    color: #6ee7b7;
    font-size: 11px;
  }
</style>
</head>
<body>
  <div class="hdr">
    <strong>HTMX 4.0 NODE CANVAS · ORB #${orb.orbId} &larr; BEAD #${orb.beadIndex}</strong>
    <span class="badge">${orb.soundBankHz.toFixed(2)} Hz · ${esc(orb.satcomId)}</span>
  </div>
  <div class="hash">SHA-256 TLS TUNNEL: ${esc(orb.hash)}</div>
  <div class="grid">
    <div class="card">
      <div class="lbl">Before State (Pre-Gate Wireframe)</div>
      <div class="before">${esc(orb.beforeDesc)}</div>
    </div>
    <div class="card">
      <div class="lbl">After State (Gated HTMX 4.0 Vector)</div>
      <div class="after">${esc(orb.afterDesc)}</div>
    </div>
  </div>
  <canvas id="orbCanvas" width="520" height="148"></canvas>
  <div class="actions">
    <button
      type="button"
      hx-get="#tunnel-sync"
      hx-target="#htmx-swap-target"
      hx-swap="morph"
      onclick="triggerTunnel('satcom-redirect')"
    >Redirect Through WebRTC + SHA TLS &rarr; ${esc(orb.satcomId)}</button>
    <button
      type="button"
      hx-trigger="click"
      onclick="triggerTunnel('morph-telemetry')"
    >HTMX 4.0 Morph Pulse</button>
  </div>
  <div id="htmx-swap-target">
    Unidirectional Gate: ${(orb.collisionGate * 100).toFixed(1)}% Collision Heatmap · ${(orb.fmAttunement * 100).toFixed(1)}% FM Attunement · Topography ${orb.topographyOpacityPercentile.toFixed(1)}%
  </div>
  <script>
    const canvas = document.getElementById('orbCanvas');
    const ctx = canvas.getContext('2d');
    const hz = ${orb.soundBankHz};
    const gate = ${orb.collisionGate};
    let phase = ${(orb.orbId * 0.27).toFixed(3)};
    function draw() {
      phase += 0.035;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      ctx.strokeStyle = 'rgba(34,211,238,0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x < canvas.width; x += 2) {
        const t = x / canvas.width;
        const y = cy + Math.sin(t * (hz / 45) + phase) * 38 * (0.4 + gate * 0.6) * Math.cos(t * 6.283 - phase * 0.5);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245,158,11,0.75)';
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = 46 + Math.sin(a * 4 + phase * 2) * 10;
        const px = cx + Math.cos(a) * r * 1.4;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      requestAnimationFrame(draw);
    }
    draw();
    function triggerTunnel(action) {
      const target = document.getElementById('htmx-swap-target');
      const now = new Date().toISOString().slice(11, 23);
      target.textContent = '[HTMX 4.0 MORPH @ ' + now + '] Tunnel ' + action + ' dispatched -> SATCOM ${esc(orb.satcomId)} (Seq #' + Math.floor(phase * 10) + ')';
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'nexus:htmx-orb-tunnel',
          orbId: ${orb.orbId},
          beadIndex: ${orb.beadIndex},
          satcomId: '${esc(orb.satcomId)}',
          action: action,
          ts: Date.now()
        }, '*');
      }
    }
  </script>
</body>
</html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

type Listener = () => void;

class NexusNodeTunnelBus {
  private orbs: HashOrbRecord[] = [];
  private scanVectors: ScanVectorRecord[] = [];
  private hoveredOrbId: number | null = null;
  private selectedOrbId: number | null = null;
  private latestGlobalHash =
    '97152e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b785';
  private listeners = new Set<Listener>();
  private beadStatsListeners = new Set<Listener>();
  private lastNotifyTs = 0;
  private lastBeadStatsNotifyTs = 0;
  private beadStats: BeadChainCounterStats = {
    totalBeads: INFINITY_BEAD_COUNT,
    activeBeadCount: INFINITY_BEAD_COUNT,
    activeOrbDrivers: HASH_ORB_COUNT,
    activeScanVectors: SCAN_VECTOR_COUNT,
    bloodRedWedgeTotal: 35,
    bloodRedWedgeActive: 35,
    bloodRedMirrorTotal: 35,
    bloodRedMirrorActive: 35,
    rollingCursorStart: 1,
    rollingCursorEnd: 20,
    updatedAt: Date.now(),
  };
  private liveBeadPositions = new Float32Array(INFINITY_BEAD_COUNT * 3);

  constructor() {
    for (let i = 0; i < HASH_ORB_COUNT; i++) {
      const depth = i % COAXIAL_DEPTHS;
      const cluster = i % 2 === 0 ? 'forward' : 'inverse';
      const satcomIndex = Math.floor((i / HASH_ORB_COUNT) * SATCOM_ORBITER_COUNT) % SATCOM_ORBITER_COUNT;
      const satcomId = SATCOM_NAMES[satcomIndex];
      const soundBankHz = SOUND_BANK_963HZ[depth % SOUND_BANK_963HZ.length];
      const hash = pseudoShaHex(i + 1, `${satcomId}:${soundBankHz}`);

      const record: HashOrbRecord = {
        orbId: i,
        beadIndex: i,
        coaxialDepth: depth,
        coaxialCluster: cluster,
        satcomId,
        satcomIndex,
        soundBankHz,
        hash,
        beforeDesc: `Pre-gate wireframe voxel #${i} unattuned on Depth L${depth} (${cluster} coaxial phase)`,
        afterDesc: `Encoded HTMX 4.0 orb <- Bead #${i} (${soundBankHz.toFixed(2)} Hz bus) relayed via ${satcomId}`,
        collisionGate: 0.65,
        fmAttunement: 0.72,
        gateOpen: true,
        lastBeadUpdateTs: Date.now(),
        lastPayloadSeq: 1,
        topographyOpacityPercentile: 90 + ((i * 7) % 101) / 10,
        dataUrl: '',
      };
      record.dataUrl = buildOrbHtmxDataUrl(record);
      this.orbs.push(record);
    }

    // Remaining 24 leftover beads (256..279) become Spiro Scan Vector Orbs
    for (let v = 0; v < SCAN_VECTOR_COUNT; v++) {
      const beadIndex = HASH_ORB_COUNT + v;
      const satcomIndex = (256 + v * 2) % SATCOM_ORBITER_COUNT;
      const latDeg = -75 + (v / (SCAN_VECTOR_COUNT - 1)) * 150;
      const lonDeg = ((v * 137.508) % 360) - 180;
      const percentile = 90 + ((v * 4.17) % 10);
      this.scanVectors.push({
        vectorIndex: v,
        beadIndex,
        satcomIndex,
        satcomId: SATCOM_NAMES[satcomIndex],
        latDeg,
        lonDeg,
        topographyPercentile: Math.min(100, percentile),
        opacityTarget: Math.min(1.0, 0.9 + (percentile - 90) * 0.01),
        lastScanTs: Date.now(),
      });
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastNotifyTs < 120) return;
    this.lastNotifyTs = now;
    for (const listener of this.listeners) {
      listener();
    }
  }

  public setGlobalMiningHash(hash: string): void {
    if (!hash || hash === this.latestGlobalHash) return;
    this.latestGlobalHash = hash;
  }

  // Unidirectional Bead (0..255) -> HTMX 4.0 Orb (0..255) Gated Telemetry Update
  public pushBeadUpdate(
    beadIndex: number,
    collisionGate: number,
    fmAttunement: number,
    soundBankHz: number
  ): void {
    if (beadIndex < 0 || beadIndex >= HASH_ORB_COUNT) return;
    const orb = this.orbs[beadIndex];
    const clampedGate = Math.max(0, Math.min(1, collisionGate));
    const clampedFm = Math.max(0, Math.min(1, fmAttunement));
    const gateOpen = clampedGate * 0.55 + clampedFm * 0.45 >= 0.42;

    orb.collisionGate = clampedGate;
    orb.fmAttunement = clampedFm;
    orb.gateOpen = gateOpen;
    orb.soundBankHz = soundBankHz;

    if (gateOpen) {
      orb.lastPayloadSeq += 1;
      orb.lastBeadUpdateTs = Date.now();
      orb.topographyOpacityPercentile = Math.min(
        100,
        90 + (clampedGate * 0.6 + clampedFm * 0.4) * 10
      );
      const sliceOffset = (beadIndex * 2) % Math.max(1, this.latestGlobalHash.length - 8);
      const subHash = this.latestGlobalHash.slice(sliceOffset, sliceOffset + 12);
      orb.afterDesc = `Seq #${orb.lastPayloadSeq} gated [${(clampedGate * 100).toFixed(0)}% heat / ${soundBankHz.toFixed(0)}Hz] -> ${orb.satcomId} (${subHash})`;
    }

    if (this.hoveredOrbId === beadIndex || this.selectedOrbId === beadIndex) {
      this.emit(false);
    }
  }

  // Scan vector beads (256..279) feed Spiro lat/long grid topography (90-100 percentile)
  public pushScanVectorUpdate(
    vectorIndex: number,
    latDeg: number,
    lonDeg: number,
    topographyPercentile: number
  ): void {
    const rec = this.scanVectors[vectorIndex];
    if (!rec) return;
    const pct = Math.max(90, Math.min(100, topographyPercentile));
    rec.latDeg = latDeg;
    rec.lonDeg = lonDeg;
    rec.topographyPercentile = pct;
    rec.opacityTarget = 0.9 + (pct - 90) * 0.01;
    rec.lastScanTs = Date.now();
  }

  public getOrb(orbId: number): HashOrbRecord | null {
    return this.orbs[orbId] ?? null;
  }

  public getOrbs(): readonly HashOrbRecord[] {
    return this.orbs;
  }

  public getScanVectors(): readonly ScanVectorRecord[] {
    return this.scanVectors;
  }

  public getHoveredOrb(): HashOrbRecord | null {
    return this.hoveredOrbId !== null ? this.orbs[this.hoveredOrbId] ?? null : null;
  }

  public getSelectedOrb(): HashOrbRecord | null {
    return this.selectedOrbId !== null ? this.orbs[this.selectedOrbId] ?? null : null;
  }

  public setHoveredOrbId(orbId: number | null): void {
    if (this.hoveredOrbId === orbId) return;
    this.hoveredOrbId = orbId;
    this.emit(true);
  }

  public selectOrb(orbId: number | null): HashOrbRecord | null {
    this.selectedOrbId = orbId;
    if (orbId !== null && this.orbs[orbId]) {
      this.orbs[orbId].dataUrl = buildOrbHtmxDataUrl(this.orbs[orbId]);
    }
    this.emit(true);
    return orbId !== null ? this.orbs[orbId] ?? null : null;
  }

  public refreshSelectedOrbDataUrl(): string | null {
    if (this.selectedOrbId === null) return null;
    const orb = this.orbs[this.selectedOrbId];
    if (!orb) return null;
    orb.dataUrl = buildOrbHtmxDataUrl(orb);
    this.emit(true);
    return orb.dataUrl;
  }

  public subscribeBeadStats(listener: Listener): () => void {
    this.beadStatsListeners.add(listener);
    return () => {
      this.beadStatsListeners.delete(listener);
    };
  }

  public getBeadChainStats(): BeadChainCounterStats {
    return this.beadStats;
  }

  public updateBeadChainStats(stats: Omit<BeadChainCounterStats, 'totalBeads' | 'bloodRedWedgeTotal' | 'bloodRedMirrorTotal' | 'updatedAt'>): void {
    const now = performance.now();
    this.beadStats = {
      totalBeads: INFINITY_BEAD_COUNT,
      activeBeadCount: stats.activeBeadCount,
      activeOrbDrivers: stats.activeOrbDrivers,
      activeScanVectors: stats.activeScanVectors,
      bloodRedWedgeTotal: 35,
      bloodRedWedgeActive: stats.bloodRedWedgeActive,
      bloodRedMirrorTotal: 35,
      bloodRedMirrorActive: stats.bloodRedMirrorActive,
      rollingCursorStart: stats.rollingCursorStart,
      rollingCursorEnd: stats.rollingCursorEnd,
      updatedAt: Date.now(),
    };
    if (now - this.lastBeadStatsNotifyTs < 150) return;
    this.lastBeadStatsNotifyTs = now;
    queueMicrotask(() => {
      for (const listener of this.beadStatsListeners) {
        listener();
      }
    });
  }

  public updateLiveBeadPositions(posBuffer: Float32Array): void {
    const len = Math.min(this.liveBeadPositions.length, posBuffer.length);
    for (let i = 0; i < len; i++) {
      this.liveBeadPositions[i] = posBuffer[i];
    }
  }

  public getLiveBeadPositions(): Float32Array {
    return this.liveBeadPositions;
  }

  public getSatcomName(idx: number): string {
    return SATCOM_NAMES[idx % SATCOM_NAMES.length];
  }
}

export const nexusNodeTunnelBus = new NexusNodeTunnelBus();
