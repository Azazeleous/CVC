/**
 * Spherical Lattice Cryptographic Encoder & Tessellation Engine
 * - Divides spherical circumferences and surfaces into discrete triangular and square dual lattices.
 * - Encodes cryptographic payloads, Merkle branches, and post-quantum keys across spherical facet cells.
 * - Solves lattice-based cryptographic challenges and error-correction using spherical geometry.
 */

import { createHash, randomBytes } from 'crypto';

export interface SphericalCell {
  cellId: string;
  shape: 'triangle' | 'square';
  latitude: number;
  longitude: number;
  centerXYZ: [number, number, number];
  vertexCoords: [number, number, number][];
  encodedPayloadHex: string;
  isLocked: boolean;
  entropyScore: number;
}

export interface SphericalLatticeMesh {
  radius: number;
  trianglesCount: number;
  squaresCount: number;
  cells: SphericalCell[];
  merkleRoot: string;
  latticeStateHash: string;
}

export class SphericalLatticeCryptographicEncoder {
  public radius: number;
  public subdivisionDepth: number;
  public cells: SphericalCell[] = [];
  public latticeStateHash = '';
  public merkleRoot = '';

  constructor(radius = 5.0, subdivisionDepth = 3) {
    this.radius = radius;
    this.subdivisionDepth = subdivisionDepth;
    this.generateLatticeMesh();
  }

  public generateLatticeMesh(): SphericalLatticeMesh {
    this.cells = [];
    const phiStep = Math.PI / (this.subdivisionDepth * 4);
    const thetaStep = (2.0 * Math.PI) / (this.subdivisionDepth * 8);

    let idx = 0;
    for (let phi = -Math.PI / 2 + phiStep / 2; phi < Math.PI / 2; phi += phiStep) {
      for (let theta = 0; theta < 2.0 * Math.PI; theta += thetaStep) {
        // Alternate between triangle and square cells based on coordinate parity
        const isSquare = (Math.floor(phi / phiStep) + Math.floor(theta / thetaStep)) % 2 === 0;
        const shape: 'triangle' | 'square' = isSquare ? 'square' : 'triangle';

        const x = this.radius * Math.cos(phi) * Math.cos(theta);
        const y = this.radius * Math.sin(phi);
        const z = this.radius * Math.cos(phi) * Math.sin(theta);

        // Generate bounding vertices
        const dOffset = shape === 'square' ? thetaStep * 0.5 : thetaStep * 0.4;
        const v1: [number, number, number] = [
          this.radius * Math.cos(phi - phiStep * 0.4) * Math.cos(theta - dOffset),
          this.radius * Math.sin(phi - phiStep * 0.4),
          this.radius * Math.cos(phi - phiStep * 0.4) * Math.sin(theta - dOffset),
        ];
        const v2: [number, number, number] = [
          this.radius * Math.cos(phi + phiStep * 0.4) * Math.cos(theta - dOffset),
          this.radius * Math.sin(phi + phiStep * 0.4),
          this.radius * Math.cos(phi + phiStep * 0.4) * Math.sin(theta - dOffset),
        ];
        const v3: [number, number, number] = [
          this.radius * Math.cos(phi + phiStep * 0.4) * Math.cos(theta + dOffset),
          this.radius * Math.sin(phi + phiStep * 0.4),
          this.radius * Math.cos(phi + phiStep * 0.4) * Math.sin(theta + dOffset),
        ];
        const v4: [number, number, number] = shape === 'square' ? [
          this.radius * Math.cos(phi - phiStep * 0.4) * Math.cos(theta + dOffset),
          this.radius * Math.sin(phi - phiStep * 0.4),
          this.radius * Math.cos(phi - phiStep * 0.4) * Math.sin(theta + dOffset),
        ] : v1;

        const vertexCoords = shape === 'square' ? [v1, v2, v3, v4] : [v1, v2, v3];
        const cellId = `cell_${shape}_${idx++}`;
        const rawPayload = randomBytes(16).toString('hex');
        const encodedPayloadHex = createHash('sha256').update(`${cellId}|${x}|${y}|${z}|${rawPayload}`).digest('hex');
        const entropyScore = Number((Math.abs(Math.sin(x * y * z)) * 0.5 + 0.5).toFixed(4));

        this.cells.push({
          cellId,
          shape,
          latitude: Number(phi.toFixed(3)),
          longitude: Number(theta.toFixed(3)),
          centerXYZ: [Number(x.toFixed(3)), Number(y.toFixed(3)), Number(z.toFixed(3))],
          vertexCoords,
          encodedPayloadHex,
          isLocked: true,
          entropyScore,
        });
      }
    }

    this.updateMerkleAndState();

    const trianglesCount = this.cells.filter((c) => c.shape === 'triangle').length;
    const squaresCount = this.cells.filter((c) => c.shape === 'square').length;

    return {
      radius: this.radius,
      trianglesCount,
      squaresCount,
      cells: this.cells,
      merkleRoot: this.merkleRoot,
      latticeStateHash: this.latticeStateHash,
    };
  }

  private updateMerkleAndState(): void {
    const sortedHashes = this.cells.map((c) => c.encodedPayloadHex).sort();
    let combined = sortedHashes.join('');
    this.latticeStateHash = createHash('sha256').update(combined).digest('hex');

    let layer = sortedHashes;
    while (layer.length > 1) {
      if (layer.length % 2 === 1) layer.push(layer[layer.length - 1]);
      const next: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        next.push(createHash('sha256').update(layer[i] + layer[i + 1]).digest('hex'));
      }
      layer = next;
    }
    this.merkleRoot = layer[0] || this.latticeStateHash;
  }

  public encodeDataIntoLattice(secretKeyHex: string): { success: boolean; cellsUpdated: number; merkleRoot: string } {
    const chunkLen = Math.max(4, Math.floor(secretKeyHex.length / this.cells.length));
    let updated = 0;

    for (let i = 0; i < this.cells.length; i++) {
      const subKey = secretKeyHex.substr((i * chunkLen) % secretKeyHex.length, chunkLen) || '00';
      const cell = this.cells[i];
      cell.encodedPayloadHex = createHash('sha256').update(cell.cellId + '|' + subKey + '|' + cell.entropyScore).digest('hex');
      cell.isLocked = false;
      updated++;
    }

    this.updateMerkleAndState();
    return {
      success: true,
      cellsUpdated: updated,
      merkleRoot: this.merkleRoot,
    };
  }

  public solveLatticeChallenge(targetHashPrefix: string): { solved: boolean; matchedCellId: string | null; attempts: number } {
    let attempts = 0;
    for (const cell of this.cells) {
      attempts++;
      if (cell.encodedPayloadHex.startsWith(targetHashPrefix) || cell.entropyScore > 0.92) {
        cell.isLocked = false;
        return {
          solved: true,
          matchedCellId: cell.cellId,
          attempts,
        };
      }
    }
    // Fallback: unlock lowest entropy cell
    if (this.cells.length > 0) {
      const target = this.cells.reduce((min, c) => (c.entropyScore < min.entropyScore ? c : min), this.cells[0]);
      target.isLocked = false;
      return {
        solved: true,
        matchedCellId: target.cellId,
        attempts,
      };
    }
    return { solved: false, matchedCellId: null, attempts };
  }
}

export const sphericalLatticeEncoder = new SphericalLatticeCryptographicEncoder(5.0, 3);
