import {
  audit_coprime_totient_digit_rollover,
  F5520_DIGIT_MODULUS,
  goldenSpacetimeBridgeBus,
  HIGHER_PRIME_LADDER,
} from './GoldenSpacetimeBridgeEngine';

export type QuadId = 'A' | 'B' | 'C' | 'D';
export type ComputeProcedure = 'stride' | 'ladder' | 'shift-bit';
export type ComputeRole = 'primal' | 'inverse';

export interface TelemetryLearningWeights {
  stride: number;
  ladder: number;
  shiftBit: number;
  hardnessBias: number;
  foresightGain: number;
}

export interface QuadrantComputeNodeState {
  quadId: QuadId;
  pairedTwinId: QuadId;
  motionState: 'frozen' | 'orbiting-primary' | 'orbiting-mirrored';
  role: ComputeRole;
  procedure: ComputeProcedure;
  hardness: number; // 1..8
  regionPrecisionDeg: number; // 0.001° for frozen B/D anchors; 0.015°..0.125° for A/C orbits
  precisionDecimals: number; // 3 for frozen precision anchors, 2 for dynamic orbits
  latDeg: number;
  lonDeg: number;
  activePrime: number;
  bitGrowthRatio: number;
  primalDigit: number;
  inverseDigit: number;
  matchedWithPartner: boolean;
  inverseMatchesCount: number;
  lastTagHex: string;
}

export interface SphericalDigitIndexCell {
  id: string;
  quadId: QuadId;
  pairedTwinId: QuadId;
  latDeg: number;
  lonDeg: number;
  precisionDecimals: number;
  precisionDeg: number;
  formattedCoords: string;
  prime: number;
  phiP: number;
  mod1154Offset: number;
  markedDigitF5520: number;
  solvedInverseDigit: number;
  bitGrowthRatio: number;
  procedure: ComputeProcedure;
  hardness: number;
  role: ComputeRole;
  tagHex: string;
  matchBaseKey: string;
  matched: boolean;
  ts: number;
}

export interface AdaptiveTwinSystemState {
  autoAlternating: boolean;
  dynamicCrossPairing: boolean;
  searchQuery: string;
  selectedCellId: string | null;
  tickCount: number;
  evolutionCycles: number;
  totalTelemetrySamples: number;
  totalInverseMatches: number;
  weights: TelemetryLearningWeights;
  aiForesightPolicy: string;
  quadrants: Record<QuadId, QuadrantComputeNodeState>;
  indexCells: SphericalDigitIndexCell[];
  matchedIndexCells: SphericalDigitIndexCell[];
  totientTimeline: Array<{
    tick: number;
    prime: number;
    phiLogProj: number;
    bitGrowthRatio: number;
    rolloverDigit: number;
    inverseDigit: number;
  }>;
}

const PROCEDURES: readonly ComputeProcedure[] = ['stride', 'ladder', 'shift-bit'];
const DEFAULT_LAT_LON: Record<QuadId, { lat: number; lon: number; precisionDeg: number; decimals: number }> = {
  A: { lat: 28.45, lon: -64.2, precisionDeg: 0.015, decimals: 2 },
  B: { lat: 0.0, lon: -90.0, precisionDeg: 0.001, decimals: 3 }, // Frozen Anchor B
  C: { lat: -28.45, lon: 115.8, precisionDeg: 0.015, decimals: 2 },
  D: { lat: 0.0, lon: 90.0, precisionDeg: 0.001, decimals: 3 }, // Frozen Anchor D
};

function formatSignedCoord(val: number, posChar: string, negChar: string, decimals: number): string {
  const dir = val >= 0 ? posChar : negChar;
  return `${Math.abs(val).toFixed(decimals)}°${dir}`;
}

class OrbitalTwinLearningEngine {
  private listeners = new Set<() => void>();
  private state: AdaptiveTwinSystemState;
  private initialized = false;
  private commitCounter = 0;
  private commitInFlight = false;
  private pendingMatchesDelta = 0;
  private pendingSamplesDelta = 0;
  private pendingLedgerEntries: Array<{
    id: string;
    primalQuad: QuadId;
    inverseQuad: QuadId;
    procedure: ComputeProcedure;
    hardness: number;
    prime: number;
    markedDigit: number;
    inverseDigit: number;
    latDeg: number;
    lonDeg: number;
    precisionDeg: number;
    bitGrowthRatio: number;
    hashSlice: string;
    ts: number;
  }> = [];

  constructor() {
    const baseReport = goldenSpacetimeBridgeBus.getState().logPileReport;
    const s0 = baseReport.stages[0];
    const s1 = baseReport.stages[1] ?? s0;
    const s2 = baseReport.stages[2] ?? s0;
    const s3 = baseReport.stages[3] ?? s0;

    const quadrants: Record<QuadId, QuadrantComputeNodeState> = {
      A: {
        quadId: 'A',
        pairedTwinId: 'D',
        motionState: 'orbiting-primary',
        role: 'primal',
        procedure: 'stride',
        hardness: 3,
        regionPrecisionDeg: DEFAULT_LAT_LON.A.precisionDeg,
        precisionDecimals: DEFAULT_LAT_LON.A.decimals,
        latDeg: DEFAULT_LAT_LON.A.lat,
        lonDeg: DEFAULT_LAT_LON.A.lon,
        activePrime: s0.prime,
        bitGrowthRatio: s0.bitGrowthRatio,
        primalDigit: s0.markedDigitF5520,
        inverseDigit: s0.solvedInverseDigit,
        matchedWithPartner: s0.rolloverVerified,
        inverseMatchesCount: 1,
        lastTagHex: s0.compoundedTagHex,
      },
      B: {
        quadId: 'B',
        pairedTwinId: 'C',
        motionState: 'frozen',
        role: 'primal',
        procedure: 'ladder',
        hardness: 4,
        regionPrecisionDeg: DEFAULT_LAT_LON.B.precisionDeg,
        precisionDecimals: DEFAULT_LAT_LON.B.decimals,
        latDeg: DEFAULT_LAT_LON.B.lat,
        lonDeg: DEFAULT_LAT_LON.B.lon,
        activePrime: s1.prime,
        bitGrowthRatio: s1.bitGrowthRatio,
        primalDigit: s1.markedDigitF5520,
        inverseDigit: s1.solvedInverseDigit,
        matchedWithPartner: s1.rolloverVerified,
        inverseMatchesCount: 1,
        lastTagHex: s1.compoundedTagHex,
      },
      C: {
        quadId: 'C',
        pairedTwinId: 'B',
        motionState: 'orbiting-mirrored',
        role: 'inverse',
        procedure: 'shift-bit',
        hardness: 4,
        regionPrecisionDeg: DEFAULT_LAT_LON.C.precisionDeg,
        precisionDecimals: DEFAULT_LAT_LON.C.decimals,
        latDeg: DEFAULT_LAT_LON.C.lat,
        lonDeg: DEFAULT_LAT_LON.C.lon,
        activePrime: s2.prime,
        bitGrowthRatio: s2.bitGrowthRatio,
        primalDigit: s2.markedDigitF5520,
        inverseDigit: s2.solvedInverseDigit,
        matchedWithPartner: s2.rolloverVerified,
        inverseMatchesCount: 1,
        lastTagHex: s2.compoundedTagHex,
      },
      D: {
        quadId: 'D',
        pairedTwinId: 'A',
        motionState: 'frozen',
        role: 'inverse',
        procedure: 'stride',
        hardness: 3,
        regionPrecisionDeg: DEFAULT_LAT_LON.D.precisionDeg,
        precisionDecimals: DEFAULT_LAT_LON.D.decimals,
        latDeg: DEFAULT_LAT_LON.D.lat,
        lonDeg: DEFAULT_LAT_LON.D.lon,
        activePrime: s3.prime,
        bitGrowthRatio: s3.bitGrowthRatio,
        primalDigit: s3.markedDigitF5520,
        inverseDigit: s3.solvedInverseDigit,
        matchedWithPartner: s3.rolloverVerified,
        inverseMatchesCount: 1,
        lastTagHex: s3.compoundedTagHex,
      },
    };

    const initialCells = this.buildInitialCells(quadrants, baseReport.stages);

    this.state = {
      autoAlternating: true,
      dynamicCrossPairing: true,
      searchQuery: '',
      selectedCellId: null,
      tickCount: 1,
      evolutionCycles: 0,
      totalTelemetrySamples: 4,
      totalInverseMatches: 4,
      weights: {
        stride: 0.34,
        ladder: 0.33,
        shiftBit: 0.33,
        hardnessBias: 0.48,
        foresightGain: 0.52,
      },
      aiForesightPolicy: 'Lock-step A<->D (D frozen) & B<->C (B frozen) alternating stride/ladder/shift-bit schedules.',
      quadrants,
      indexCells: initialCells,
      matchedIndexCells: initialCells,
      totientTimeline: baseReport.stages.map((st, idx) => ({
        tick: idx + 1,
        prime: st.prime,
        phiLogProj: Math.log2(1 + st.rawProjection),
        bitGrowthRatio: st.bitGrowthRatio,
        rolloverDigit: st.markedDigitF5520,
        inverseDigit: st.solvedInverseDigit,
      })),
    };
  }

  private buildInitialCells(
    quadrants: Record<QuadId, QuadrantComputeNodeState>,
    stages: ReturnType<typeof audit_coprime_totient_digit_rollover>['stages']
  ): SphericalDigitIndexCell[] {
    const quads: QuadId[] = ['A', 'B', 'C', 'D'];
    return stages.map((st, idx) => {
      const qId = quads[idx % quads.length];
      const q = quadrants[qId];
      const latDeg = Number(
        (
          Math.sin((st.mod1154Offset / F5520_DIGIT_MODULUS) * Math.PI * 2 + idx) *
          68
        ).toFixed(q.precisionDecimals)
      );
      const lonDeg = Number(
        ((((st.mod1154Offset * 137.508) % 360) - 180)).toFixed(q.precisionDecimals)
      );
      const formattedCoords = `${formatSignedCoord(latDeg, 'N', 'S', q.precisionDecimals)}, ${formatSignedCoord(lonDeg, 'E', 'W', q.precisionDecimals)}`;
      return {
        id: `cell-init-${qId}-${idx}`,
        quadId: qId,
        pairedTwinId: q.pairedTwinId,
        latDeg,
        lonDeg,
        precisionDecimals: q.precisionDecimals,
        precisionDeg: q.regionPrecisionDeg,
        formattedCoords,
        prime: st.prime,
        phiP: st.phiP,
        mod1154Offset: st.mod1154Offset,
        markedDigitF5520: st.markedDigitF5520,
        solvedInverseDigit: st.solvedInverseDigit,
        bitGrowthRatio: st.bitGrowthRatio,
        procedure: q.procedure,
        hardness: q.hardness,
        role: q.role,
        tagHex: st.compoundedTagHex,
        matchBaseKey: `${st.markedDigitF5520}:${st.solvedInverseDigit}:p${st.prime}`,
        matched: st.rolloverVerified,
        ts: Date.now(),
      };
    });
  }

  public async ensureStarted(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const res = await fetch('/api/telemetry/learning');
      if (res.ok) {
        const data = await res.json();
        const l = data?.learning;
        if (l) {
          const nextQuads = { ...this.state.quadrants };
          (['A', 'B', 'C', 'D'] as const).forEach((qid) => {
            if (l.quadrantMemory?.[qid]) {
              const m = l.quadrantMemory[qid];
              nextQuads[qid] = {
                ...nextQuads[qid],
                inverseMatchesCount: Math.max(nextQuads[qid].inverseMatchesCount, Number(m.inverseMatches) || 0),
                hardness: Math.max(1, Math.min(8, Number(m.bestHardness) || nextQuads[qid].hardness)),
                procedure: m.lastProcedure || nextQuads[qid].procedure,
                role: m.lastRole || nextQuads[qid].role,
              };
            }
          });

          const restoredCells: SphericalDigitIndexCell[] = Array.isArray(l.matchLedger)
            ? l.matchLedger.slice(-36).map((m: {
                id: string;
                primalQuad: QuadId;
                inverseQuad: QuadId;
                latDeg: number;
                lonDeg: number;
                precisionDeg: number;
                prime: number;
                markedDigit: number;
                inverseDigit: number;
                bitGrowthRatio: number;
                procedure: ComputeProcedure;
                hardness: number;
                hashSlice: string;
                ts: number;
              }) => {
                const precDec = m.precisionDeg <= 0.005 ? 3 : 2;
                return {
                  id: m.id,
                  quadId: m.primalQuad,
                  pairedTwinId: m.inverseQuad,
                  latDeg: Number(m.latDeg),
                  lonDeg: Number(m.lonDeg),
                  precisionDecimals: precDec,
                  precisionDeg: Number(m.precisionDeg),
                  formattedCoords: `${formatSignedCoord(m.latDeg, 'N', 'S', precDec)}, ${formatSignedCoord(m.lonDeg, 'E', 'W', precDec)}`,
                  prime: m.prime,
                  phiP: Math.max(1, m.prime - 1),
                  mod1154Offset: (m.prime * 31) % F5520_DIGIT_MODULUS,
                  markedDigitF5520: m.markedDigit,
                  solvedInverseDigit: m.inverseDigit,
                  bitGrowthRatio: m.bitGrowthRatio,
                  procedure: m.procedure,
                  hardness: m.hardness,
                  role: 'primal',
                  tagHex: m.hashSlice.toUpperCase(),
                  matchBaseKey: `${m.markedDigit}:${m.inverseDigit}:p${m.prime}`,
                  matched: m.markedDigit === m.inverseDigit,
                  ts: m.ts,
                };
              })
            : [];

          const mergedCells =
            restoredCells.length > 0
              ? [...restoredCells, ...this.state.indexCells].slice(-48)
              : this.state.indexCells;

          this.state = {
            ...this.state,
            evolutionCycles: Number(l.evolutionCycles) || 0,
            totalTelemetrySamples: Number(l.totalTelemetrySamples) || this.state.totalTelemetrySamples,
            totalInverseMatches: Number(l.totalInverseMatches) || this.state.totalInverseMatches,
            weights: l.weights || this.state.weights,
            aiForesightPolicy: l.aiForesightPolicy || this.state.aiForesightPolicy,
            quadrants: nextQuads,
            indexCells: mergedCells,
            matchedIndexCells: this.filterCells(mergedCells, this.state.searchQuery),
          };
          this.emit();
        }
      }
    } catch {
      // keep local state if offline
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  public getState(): AdaptiveTwinSystemState {
    return this.state;
  }

  private filterCells(cells: SphericalDigitIndexCell[], rawQuery: string): SphericalDigitIndexCell[] {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return cells;
    return cells.filter(
      (c) =>
        c.formattedCoords.toLowerCase().includes(q) ||
        c.quadId.toLowerCase() === q ||
        `${c.quadId}<->${c.pairedTwinId}`.toLowerCase().includes(q) ||
        String(c.prime).includes(q) ||
        String(c.markedDigitF5520).includes(q) ||
        String(c.solvedInverseDigit).includes(q) ||
        c.tagHex.toLowerCase().includes(q) ||
        c.procedure.toLowerCase().includes(q) ||
        c.matchBaseKey.toLowerCase().includes(q)
    );
  }

  public setSearchQuery(query: string): void {
    this.state = {
      ...this.state,
      searchQuery: query,
      matchedIndexCells: this.filterCells(this.state.indexCells, query),
    };
    this.emit();
  }

  public setSelectedCell(cellId: string | null): void {
    this.state = {
      ...this.state,
      selectedCellId: cellId,
    };
    this.emit();
  }

  public setAutoAlternating(enabled: boolean): void {
    this.state = {
      ...this.state,
      autoAlternating: enabled,
    };
    this.emit();
  }

  public setDynamicCrossPairing(enabled: boolean): void {
    this.state = {
      ...this.state,
      dynamicCrossPairing: enabled,
    };
    this.emit();
  }

  public rotateProcedureManual(quadId: QuadId): void {
    const current = this.state.quadrants[quadId];
    const nextProc = PROCEDURES[(PROCEDURES.indexOf(current.procedure) + 1) % PROCEDURES.length];
    const nextRole: ComputeRole = current.role === 'primal' ? 'inverse' : 'primal';
    const nextQuads = {
      ...this.state.quadrants,
      [quadId]: {
        ...current,
        procedure: nextProc,
        role: nextRole,
        hardness: ((current.hardness % 8) + 1),
      },
    };
    this.state = { ...this.state, quadrants: nextQuads };
    this.emit();
  }

  /**
   * Called automatically from live WebCrypto mining / hashing batches.
   * Executes lock-step stride/ladder/shift-bit alternation across frozen (B, D) and orbiting (A, C),
   * reinforces adaptive telemetry weights, encodes spatial precision lat/lon digits, and syncs memory.
   */
  public ingestHashTelemetry(params: {
    hashHex: string;
    nonce: number;
    correlationScore: number;
    leadingZeroBits: number;
    orbitAngleA: number;
    orbitAngleC: number;
  }): void {
    const tick = this.state.tickCount + 1;
    const report = audit_coprime_totient_digit_rollover(params.hashHex);
    const stages = report.stages;
    if (stages.length === 0) return;

    // 1. Update adaptive weights using exponential reinforcement from correlation & zero bits
    const signal = Math.min(1, Math.max(0.1, params.correlationScore * 0.65 + (params.leadingZeroBits / 16) * 0.35));
    const prevW = this.state.weights;
    const lr = 0.045;
    const dominantSlot = (params.nonce + tick) % 3;
    let wS = prevW.stride + (dominantSlot === 0 ? lr * signal : -lr * 0.15);
    let wL = prevW.ladder + (dominantSlot === 1 ? lr * signal : -lr * 0.15);
    let wB = prevW.shiftBit + (dominantSlot === 2 ? lr * signal : -lr * 0.15);
    wS = Math.max(0.12, wS);
    wL = Math.max(0.12, wL);
    wB = Math.max(0.12, wB);
    const sumW = wS + wL + wB;
    const nextWeights: TelemetryLearningWeights = {
      stride: Number((wS / sumW).toFixed(4)),
      ladder: Number((wL / sumW).toFixed(4)),
      shiftBit: Number((1 - Number((wS / sumW).toFixed(4)) - Number((wL / sumW).toFixed(4))).toFixed(4)),
      hardnessBias: Number(Math.min(0.95, Math.max(0.2, prevW.hardnessBias * 0.92 + signal * 0.08)).toFixed(4)),
      foresightGain: Number(Math.min(0.98, Math.max(0.25, prevW.foresightGain * 0.9 + (0.4 + params.correlationScore * 0.55) * 0.1)).toFixed(4)),
    };

    // 2. Dynamic Twin Alternation:
    // Primary pairs A <-> D (D frozen) & B <-> C (B frozen); when dynamicCrossPairing is on,
    // lock-step flips primal/inverse roles and alternates stride -> ladder -> shift-bit + hardness degree
    const altStep = this.state.autoAlternating ? tick : 0;
    const shiftProc = (baseIdx: number, offset: number): ComputeProcedure =>
      PROCEDURES[(baseIdx + offset) % PROCEDURES.length];

    const dynamicSwap = this.state.dynamicCrossPairing && tick % 4 === 3;
    const pairMap: Record<QuadId, QuadId> = dynamicSwap
      ? { A: 'C', C: 'A', B: 'D', D: 'B' }
      : { A: 'D', D: 'A', B: 'C', C: 'B' };

    const stageIndices: Record<QuadId, number> = {
      A: altStep % stages.length,
      B: (altStep + 1) % stages.length,
      C: (altStep + 2) % stages.length,
      D: (altStep + 3) % stages.length,
    };

    const dynamicHardness = (baseH: number, quadOffset: number) =>
      1 + ((baseH + Math.round(nextWeights.hardnessBias * 6) + quadOffset + (altStep % 3)) % 8);

    const nextQuads: Record<QuadId, QuadrantComputeNodeState> = { ...this.state.quadrants };
    const createdCells: SphericalDigitIndexCell[] = [];
    let newMatches = 0;

    (['A', 'B', 'C', 'D'] as const).forEach((qid, qIdx) => {
      const prevQ = this.state.quadrants[qid];
      const st = stages[stageIndices[qid]];
      const partnerId = pairMap[qid];
      const isFrozen = qid === 'B' || qid === 'D';
      const role: ComputeRole =
        (qid === 'A' || qid === 'B') !== (altStep % 2 === 1 && this.state.autoAlternating)
          ? 'primal'
          : 'inverse';
      const proc = this.state.autoAlternating ? shiftProc(qIdx, altStep) : prevQ.procedure;
      const hardness = this.state.autoAlternating ? dynamicHardness(2, qIdx) : prevQ.hardness;

      // Precision correlates directly to orbital region:
      // Frozen anchors B (-90 lon) and D (+90 lon) carry ultra-fine 0.001° (3 decimals);
      // Orbiting A/C track real-time spherical orbit angles at 0.015°..0.085° (2 decimals)
      const orbTheta = qid === 'A' ? params.orbitAngleA : qid === 'C' ? params.orbitAngleC : qid === 'B' ? -Math.PI * 0.5 : Math.PI * 0.5;
      const precisionDecimals = isFrozen ? 3 : 2;
      const precisionDeg = isFrozen
        ? 0.001
        : Number((0.012 + Math.abs(Math.sin(orbTheta)) * 0.045).toFixed(3));

      const rawLat = isFrozen
        ? (qid === 'B' ? 14.25 : -14.25) + ((st.mod1154Offset % 17) - 8) * 0.125
        : Math.sin(orbTheta + (st.mod1154Offset / F5520_DIGIT_MODULUS) * Math.PI) * 66;
      const rawLon = isFrozen
        ? (qid === 'B' ? -90.0 : 90.0) + ((st.solvedInverseDigit - 4.5) * 2.4)
        : ((((orbTheta * 180) / Math.PI + (st.mod1154Offset * 11)) % 360 + 540) % 360) - 180;

      const latDeg = Number(rawLat.toFixed(precisionDecimals));
      const lonDeg = Number(rawLon.toFixed(precisionDecimals));
      const formattedCoords = `${formatSignedCoord(latDeg, 'N', 'S', precisionDecimals)}, ${formatSignedCoord(lonDeg, 'E', 'W', precisionDecimals)}`;

      const matched = st.rolloverVerified && st.markedDigitF5520 === st.solvedInverseDigit;
      if (matched) newMatches++;

      nextQuads[qid] = {
        ...prevQ,
        pairedTwinId: partnerId,
        motionState: qid === 'A' ? 'orbiting-primary' : qid === 'C' ? 'orbiting-mirrored' : 'frozen',
        role,
        procedure: proc,
        hardness,
        regionPrecisionDeg: precisionDeg,
        precisionDecimals,
        latDeg,
        lonDeg,
        activePrime: st.prime,
        bitGrowthRatio: st.bitGrowthRatio,
        primalDigit: st.markedDigitF5520,
        inverseDigit: st.solvedInverseDigit,
        matchedWithPartner: matched,
        inverseMatchesCount: prevQ.inverseMatchesCount + (matched ? 1 : 0),
        lastTagHex: st.compoundedTagHex,
      };

      const cellId = `idx-${tick}-${qid}-${st.prime}`;
      createdCells.push({
        id: cellId,
        quadId: qid,
        pairedTwinId: partnerId,
        latDeg,
        lonDeg,
        precisionDecimals,
        precisionDeg,
        formattedCoords,
        prime: st.prime,
        phiP: st.phiP,
        mod1154Offset: st.mod1154Offset,
        markedDigitF5520: st.markedDigitF5520,
        solvedInverseDigit: st.solvedInverseDigit,
        bitGrowthRatio: st.bitGrowthRatio,
        procedure: proc,
        hardness,
        role,
        tagHex: st.compoundedTagHex,
        matchBaseKey: `${st.markedDigitF5520}:${st.solvedInverseDigit}:p${st.prime}:${proc}`,
        matched,
        ts: Date.now(),
      });

      if (matched && qIdx < 2) {
        this.pendingLedgerEntries.push({
          id: cellId,
          primalQuad: role === 'primal' ? qid : partnerId,
          inverseQuad: role === 'primal' ? partnerId : qid,
          procedure: proc,
          hardness,
          prime: st.prime,
          markedDigit: st.markedDigitF5520,
          inverseDigit: st.solvedInverseDigit,
          latDeg,
          lonDeg,
          precisionDeg,
          bitGrowthRatio: st.bitGrowthRatio,
          hashSlice: st.compoundedTagHex,
          ts: Date.now(),
        });
      }
    });

    const nextIndexCells = [...this.state.indexCells, ...createdCells].slice(-48);
    const pivotStage = stages[tick % stages.length];
    const nextTimeline = [
      ...this.state.totientTimeline,
      {
        tick,
        prime: pivotStage.prime,
        phiLogProj: Number(Math.log2(1 + pivotStage.rawProjection).toFixed(4)),
        bitGrowthRatio: pivotStage.bitGrowthRatio,
        rolloverDigit: pivotStage.markedDigitF5520,
        inverseDigit: pivotStage.solvedInverseDigit,
      },
    ].slice(-36);

    this.pendingSamplesDelta += 4;
    this.pendingMatchesDelta += newMatches;

    this.state = {
      ...this.state,
      tickCount: tick,
      totalTelemetrySamples: this.state.totalTelemetrySamples + 4,
      totalInverseMatches: this.state.totalInverseMatches + newMatches,
      weights: nextWeights,
      quadrants: nextQuads,
      indexCells: nextIndexCells,
      matchedIndexCells: this.filterCells(nextIndexCells, this.state.searchQuery),
      totientTimeline: nextTimeline,
    };

    this.emit();

    this.commitCounter++;
    if (this.commitCounter % 5 === 0) {
      void this.flushLearningMemory();
    }
  }

  public async flushLearningMemory(): Promise<void> {
    if (this.commitInFlight || this.pendingSamplesDelta <= 0) return;
    this.commitInFlight = true;
    const samplesDelta = this.pendingSamplesDelta;
    const matchesDelta = this.pendingMatchesDelta;
    const newEntries = this.pendingLedgerEntries.slice(-8);
    this.pendingSamplesDelta = 0;
    this.pendingMatchesDelta = 0;
    this.pendingLedgerEntries = [];

    try {
      const quadMem = {
        A: {
          inverseMatches: this.state.quadrants.A.inverseMatchesCount,
          bestHardness: this.state.quadrants.A.hardness,
          avgPrecisionDeg: this.state.quadrants.A.regionPrecisionDeg,
          lastProcedure: this.state.quadrants.A.procedure,
          lastRole: this.state.quadrants.A.role,
        },
        B: {
          inverseMatches: this.state.quadrants.B.inverseMatchesCount,
          bestHardness: this.state.quadrants.B.hardness,
          avgPrecisionDeg: this.state.quadrants.B.regionPrecisionDeg,
          lastProcedure: this.state.quadrants.B.procedure,
          lastRole: this.state.quadrants.B.role,
        },
        C: {
          inverseMatches: this.state.quadrants.C.inverseMatchesCount,
          bestHardness: this.state.quadrants.C.hardness,
          avgPrecisionDeg: this.state.quadrants.C.regionPrecisionDeg,
          lastProcedure: this.state.quadrants.C.procedure,
          lastRole: this.state.quadrants.C.role,
        },
        D: {
          inverseMatches: this.state.quadrants.D.inverseMatchesCount,
          bestHardness: this.state.quadrants.D.hardness,
          avgPrecisionDeg: this.state.quadrants.D.regionPrecisionDeg,
          lastProcedure: this.state.quadrants.D.procedure,
          lastRole: this.state.quadrants.D.role,
        },
      };

      const res = await fetch('/api/telemetry/learning/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          samplesDelta,
          matchesDelta,
          weights: this.state.weights,
          quadrantMemory: quadMem,
          newEntries,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.learning) {
          this.state = {
            ...this.state,
            evolutionCycles: data.learning.evolutionCycles ?? this.state.evolutionCycles,
            aiForesightPolicy: data.learning.aiForesightPolicy ?? this.state.aiForesightPolicy,
          };
          this.emit();
        }
      }
    } catch {
      this.pendingSamplesDelta += samplesDelta;
      this.pendingMatchesDelta += matchesDelta;
    } finally {
      this.commitInFlight = false;
    }
  }

  public async synthesizeForesightPolicy(): Promise<void> {
    try {
      const res = await fetch('/api/telemetry/learning/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.learning) {
          this.state = {
            ...this.state,
            evolutionCycles: data.learning.evolutionCycles ?? this.state.evolutionCycles,
            aiForesightPolicy: data.learning.aiForesightPolicy ?? this.state.aiForesightPolicy,
          };
          this.emit();
        }
      }
    } catch {
      // safe no-op offline
    }
  }
}

export const orbitalTwinLearningEngine = new OrbitalTwinLearningEngine();
export const HIGHER_PRIMES_LIST = HIGHER_PRIME_LADDER;
