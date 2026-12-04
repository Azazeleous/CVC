import * as THREE from 'three';

/**
 * Zero-Width Joiner (U+200D) same-width centered origin anchor token
 * tying The Pearl of The Oasis (0.0.0.0 Dovetail Core) directly to the
 * Sierpinski main origin sphere anchor at world [0, 0, 0].
 */
export const ZWJ_CHAR = '\u200D';
export const PEARL_ORIGIN_ZWJ_ANCHOR = `${ZWJ_CHAR}0.0.0.0${ZWJ_CHAR}`;

export interface PearlArchiveAsset {
  id: string;
  label: string;
  assetUrl: string;
  containerFormat: 'zip-as-json';
  crcVerified: boolean;
  entryCount: number;
}

export const PEARL_UPLOADED_ARCHIVES: readonly PearlArchiveAsset[] = [
  {
    id: 'pearl-repo-main',
    label: 'The-Pearl-of-The-Oasis-main',
    assetUrl: '/assets/aistudio/The-Pearl-of-The-Oasis-main_4c25af99.json',
    containerFormat: 'zip-as-json',
    crcVerified: true,
    entryCount: 86,
  },
  {
    id: 'pearl-snapshot',
    label: 'pearl',
    assetUrl: '/assets/aistudio/pearl_31c840bd.json',
    containerFormat: 'zip-as-json',
    crcVerified: true,
    entryCount: 83,
  },
  {
    id: 'graphing-snapshot',
    label: 'graphing',
    assetUrl: '/assets/aistudio/graphing_5dc1cb8c.json',
    containerFormat: 'zip-as-json',
    crcVerified: true,
    entryCount: 83,
  },
  {
    id: 'lifeline-snapshot',
    label: 'lifeline',
    assetUrl: '/assets/aistudio/lifeline_15b6368d.json',
    containerFormat: 'zip-as-json',
    crcVerified: true,
    entryCount: 118,
  },
] as const;

export const PEARL_PACKAGE_MANIFEST = {
  repository: 'machackabook/The-Pearl-of-The-Oasis',
  title: 'GAIA / NEXUS · 4D Sierpinski & Golden Spiral Engine',
  originAnchor: PEARL_ORIGIN_ZWJ_ANCHOR,
  originCoords: [0, 0, 0] as readonly [number, number, number],
  /** Containment radius in NexusCanvas world units (fits cleanly inside orbital corridor >= 4.75) */
  originSphereRadius: 2.32,
  /** Uniform scale mapping Pearl masterGroup (~±6.2 units) flush inside the 2.32 origin sphere */
  masterCoreScale: 0.34,
  checkpoints: {
    hypersparseRubik: 'CKPT-HYPERSPARSE-RUBIK-20261127',
    realConnections: 'CKPT-REAL-CONNECTIONS-20261127',
  },
  rubikInnerHalf: 2.65,
  rubikOuterHalf: 5.3,
  goldenAngle: Math.PI * (3 - Math.sqrt(5)),
} as const;

export interface RubikFaceSpec {
  face: 'TOP' | 'BOTTOM' | 'RIGHT' | 'LEFT' | 'FRONT' | 'BACK';
  pair: number;
  normal: readonly [number, number, number];
  uAxis: readonly [number, number, number];
  vAxis: readonly [number, number, number];
  color: number;
}

export const PEARL_RUBIK_FACE_SPECS: readonly RubikFaceSpec[] = [
  { face: 'TOP', pair: 0, normal: [0, 1, 0], uAxis: [1, 0, 0], vAxis: [0, 0, 1], color: 0x10b981 },
  { face: 'BOTTOM', pair: 0, normal: [0, -1, 0], uAxis: [1, 0, 0], vAxis: [0, 0, 1], color: 0xf59e0b },
  { face: 'RIGHT', pair: 1, normal: [1, 0, 0], uAxis: [0, 1, 0], vAxis: [0, 0, 1], color: 0x38bdf8 },
  { face: 'LEFT', pair: 1, normal: [-1, 0, 0], uAxis: [0, 1, 0], vAxis: [0, 0, 1], color: 0x06b6d4 },
  { face: 'FRONT', pair: 2, normal: [0, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 1, 0], color: 0xf43f5e },
  { face: 'BACK', pair: 2, normal: [0, 0, -1], uAxis: [1, 0, 0], vAxis: [0, 1, 0], color: 0xa78bfa },
] as const;

export const PEARL_SIX_ORB_OFFSETS: readonly (readonly [number, number, number])[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;

export const PEARL_SIX_ORB_COLORS: readonly number[] = [
  0x10b981, 0xf59e0b, 0x38bdf8, 0x06b6d4, 0xf43f5e, 0xa78bfa,
] as const;

/**
 * Zero-allocation 4D rotation matrix writer (XY, ZW, XW, YZ planes)
 * writing directly into a pre-allocated THREE.Matrix4 for GPU uniform uploads.
 */
export function write4DRotationMatrix(
  out: THREE.Matrix4,
  xy: number,
  zw: number,
  xw: number,
  yz: number
): THREE.Matrix4 {
  const cxy = Math.cos(xy);
  const sxy = Math.sin(xy);
  const czw = Math.cos(zw);
  const szw = Math.sin(zw);
  const cxw = Math.cos(xw);
  const sxw = Math.sin(xw);
  const cyz = Math.cos(yz);
  const syz = Math.sin(yz);

  // R = R_yz * R_xw * (R_xy * R_zw)
  // First block-diagonal M0 = R_xy * R_zw
  // Row-major entries for clean composition, then assigned via set(...)
  const m00 = cxy;
  const m01 = -sxy;
  const m10 = sxy;
  const m11 = cxy;
  const m22 = czw;
  const m23 = -szw;
  const m32 = szw;
  const m33 = czw;

  // Apply R_xw on rows (0, 3)
  const a00 = cxw * m00;
  const a01 = cxw * m01;
  const a02 = -sxw * m32;
  const a03 = -sxw * m33;

  const a10 = m10;
  const a11 = m11;
  const a12 = 0;
  const a13 = 0;

  const a20 = 0;
  const a21 = 0;
  const a22 = m22;
  const a23 = m23;

  const a30 = sxw * m00;
  const a31 = sxw * m01;
  const a32 = cxw * m32;
  const a33 = cxw * m33;

  // Apply R_yz on rows (1, 2)
  const b10 = cyz * a10 - syz * a20;
  const b11 = cyz * a11 - syz * a21;
  const b12 = cyz * a12 - syz * a22;
  const b13 = cyz * a13 - syz * a23;

  const b20 = syz * a10 + cyz * a20;
  const b21 = syz * a11 + cyz * a21;
  const b22 = syz * a12 + cyz * a22;
  const b23 = syz * a13 + cyz * a23;

  return out.set(
    a00, a01, a02, a03,
    b10, b11, b12, b13,
    b20, b21, b22, b23,
    a30, a31, a32, a33
  );
}
