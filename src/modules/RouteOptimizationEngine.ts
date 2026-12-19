/**
 * Predictive Route Optimization & Fleet Load Balancing Engine
 *
 * Combines:
 * - Real-time traffic congestion flux per road corridor
 * - Historical delivery-time profiles (time-of-day multipliers + historical variance)
 * - Load-coupled fuel consumption calculus (aerodynamic drag, rolling resistance, elevation grade, payload mass)
 * - Analytical Jacobian gradient vector & 3x3 Hessian curvature matrix for sensitivity analysis
 * - Turn-by-turn driver navigation guidance (bearing, relative maneuver, corridor name, eco-speed, ETA delta)
 * - Capacitated multi-vehicle fleet load balancing (variance-penalized dispatch + pairwise rebalance pass)
 */

export type TimeWindowId = 'off_peak' | 'morning_rush' | 'midday' | 'evening_rush';

export interface Waypoint {
  id: string;
  name: string;
  zoneType: 'depot' | 'hub' | 'terminal' | 'zone';
  lat: number;
  lng: number;
  elevation: number; // meters
}

export interface RouteEdge {
  from: string;
  to: string;
  roadName: string;
  baseDistanceKm: number;
  speedLimitKmh: number;
  historicalBaseMinutes: number;
  historicalVarianceMinutes: number;
  timeWindowMultipliers: Record<TimeWindowId, number>;
}

export interface TrafficMatrixCell {
  edgeId: string;
  congestionFactor: number; // 0.6 (free-flow) to 3.5 (severe gridlock)
  gradientSlope: number; // incline/decline ratio
  historicalVariance: number;
}

export type TurnManeuver =
  | 'DEPART'
  | 'CONTINUE_STRAIGHT'
  | 'SLIGHT_LEFT'
  | 'TURN_LEFT'
  | 'SLIGHT_RIGHT'
  | 'TURN_RIGHT'
  | 'ARRIVE';

export interface TurnByTurnStep {
  stepIndex: number;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  roadName: string;
  maneuver: TurnManeuver;
  instruction: string;
  bearingDegrees: number;
  distanceKm: number;
  recommendedSpeedKmh: number;
  liveEtaMinutes: number;
  historicalMinutes: number;
  etaDeltaMinutes: number;
  fuelLiters: number;
  congestionFactor: number;
  gradePercent: number;
  trafficLevel: 'CLEAR' | 'MODERATE' | 'HEAVY' | 'SEVERE';
}

export interface RouteOptimizationOptions {
  timeWindow?: TimeWindowId;
  payloadKg?: number;
  vehicleTareKg?: number;
  vehicleBaseFuelLPer100Km?: number;
  fuelWeight?: number; // objective weighting for fuel vs time (0.2..2.0)
}

export interface CalculusSensitivityReport {
  optimalEcoSpeedKmh: number;
  jacobianGradient: {
    dJ_dVelocity: number;
    dJ_dTraffic: number;
    dJ_dPayloadKg: number;
  };
  hessianMatrix: number[][]; // 3x3 curvature matrix over [velocity, traffic, payload]
  conditionEstimate: number;
}

export interface OptimizedRouteResult {
  pathIds: string[];
  totalDistanceKm: number;
  estimatedTimeMinutes: number;
  historicalBaselineMinutes: number;
  timeDeltaMinutes: number;
  p95RiskBufferMinutes: number;
  fuelConsumptionLiters: number;
  carbonEmissionKg: number;
  payloadKg: number;
  timeWindow: TimeWindowId;
  calculusConfidence: number;
  jacobianCostTensor: number[][];
  calculusSensitivity: CalculusSensitivityReport;
  turnByTurnSteps: TurnByTurnStep[];
  matrixTimestamp: string;
}

export interface FleetVehicle {
  id: string;
  name: string;
  driverName: string;
  depotId: string;
  maxPayloadKg: number;
  maxVolumeM3: number;
  baseFuelLPer100Km: number;
  vehicleTareKg?: number;
}

export interface DeliveryOrder {
  orderId: string;
  stopId: string;
  customer: string;
  weightKg: number;
  volumeM3: number;
  priority: 'standard' | 'express' | 'cold_chain';
  slaMinutes: number;
}

export interface VehicleAssignmentPlan {
  vehicleId: string;
  vehicleName: string;
  driverName: string;
  depotId: string;
  assignedOrders: DeliveryOrder[];
  stopSequence: string[];
  totalWeightKg: number;
  maxPayloadKg: number;
  weightUtilizationPct: number;
  totalVolumeM3: number;
  maxVolumeM3: number;
  volumeUtilizationPct: number;
  totalDistanceKm: number;
  estimatedTimeMinutes: number;
  historicalBaselineMinutes: number;
  fuelConsumptionLiters: number;
  carbonEmissionKg: number;
  slaBreaches: number;
  turnByTurnManifest: TurnByTurnStep[];
}

export interface FleetBalanceResult {
  timeWindow: TimeWindowId;
  vehicles: VehicleAssignmentPlan[];
  unassignedOrders: DeliveryOrder[];
  fleetKpis: {
    totalOrdersAssigned: number;
    totalOrdersRequested: number;
    loadBalanceIndex: number; // 0..100 (100 = perfectly balanced utilization)
    utilizationStdDevPct: number;
    avgUtilizationPct: number;
    totalDistanceKm: number;
    totalFuelLiters: number;
    totalCarbonKg: number;
    estimatedFuelSavingsPct: number;
    rebalanceSwapsPerformed: number;
  };
  computedAt: string;
}

const DIESEL_CO2_KG_PER_LITER = 2.68;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function computeBearingDegrees(from: Waypoint, to: Waypoint): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLon = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round(((deg + 360) % 360) * 10) / 10;
}

function compassLabel(deg: number): string {
  const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  return dirs[Math.round(deg / 45) % 8];
}

function classifyManeuver(prevBearing: number | null, nextBearing: number): TurnManeuver {
  if (prevBearing === null) return 'DEPART';
  let delta = ((nextBearing - prevBearing + 540) % 360) - 180; // [-180, 180)
  if (Math.abs(delta) < 18) return 'CONTINUE_STRAIGHT';
  if (delta >= 18 && delta < 55) return 'SLIGHT_RIGHT';
  if (delta >= 55) return 'TURN_RIGHT';
  if (delta <= -18 && delta > -55) return 'SLIGHT_LEFT';
  return 'TURN_LEFT';
}

function formatManeuverInstruction(
  maneuver: TurnManeuver,
  roadName: string,
  targetName: string,
  bearingDeg: number
): string {
  const dir = compassLabel(bearingDeg);
  switch (maneuver) {
    case 'DEPART':
      return `Depart heading ${dir} onto ${roadName} toward ${targetName}`;
    case 'CONTINUE_STRAIGHT':
      return `Continue straight on ${roadName} toward ${targetName}`;
    case 'SLIGHT_LEFT':
      return `Bear slight left onto ${roadName} toward ${targetName}`;
    case 'TURN_LEFT':
      return `Turn left onto ${roadName} toward ${targetName}`;
    case 'SLIGHT_RIGHT':
      return `Bear slight right onto ${roadName} toward ${targetName}`;
    case 'TURN_RIGHT':
      return `Turn right onto ${roadName} toward ${targetName}`;
    case 'ARRIVE':
      return `Arrive at ${targetName}`;
  }
}

function classifyTraffic(congestion: number): TurnByTurnStep['trafficLevel'] {
  if (congestion < 1.15) return 'CLEAR';
  if (congestion < 1.65) return 'MODERATE';
  if (congestion < 2.25) return 'HEAVY';
  return 'SEVERE';
}

export class RouteOptimizationEngine {
  private waypoints: Map<string, Waypoint> = new Map();
  private edges: RouteEdge[] = [];

  constructor() {
    this.initDefaultGraph();
  }

  private initDefaultGraph() {
    const defaultNodes: Waypoint[] = [
      { id: 'W1', name: 'Central Fulfillment Depot', zoneType: 'depot', lat: 37.7749, lng: -122.4194, elevation: 12 },
      { id: 'W2', name: 'Bayview Cross-Dock Hub', zoneType: 'hub', lat: 37.7833, lng: -122.4167, elevation: 25 },
      { id: 'W3', name: 'Embarcadero Cold Terminal', zoneType: 'terminal', lat: 37.7945, lng: -122.3955, elevation: 40 },
      { id: 'W4', name: 'Westside Micro-Fulfillment', zoneType: 'zone', lat: 37.7690, lng: -122.4468, elevation: 18 },
      { id: 'W5', name: 'Southport Industrial Park', zoneType: 'zone', lat: 37.7460, lng: -122.4040, elevation: 10 },
      { id: 'W6', name: 'Harbor Intermodal Yard', zoneType: 'depot', lat: 37.7565, lng: -122.3855, elevation: 8 },
      { id: 'W7', name: 'Eastbay Logistics Annex', zoneType: 'zone', lat: 37.8044, lng: -122.3620, elevation: 34 },
      { id: 'W8', name: 'Airport Cargo Gate', zoneType: 'terminal', lat: 37.7215, lng: -122.3920, elevation: 6 },
      // Multi-Continent Global Hubs
      { id: 'NA-SFO', name: 'North America San Francisco Hub', zoneType: 'hub', lat: 37.6213, lng: -122.379, elevation: 4 },
      { id: 'NA-JFK', name: 'North America New York Gateway', zoneType: 'hub', lat: 40.6413, lng: -73.7781, elevation: 5 },
      { id: 'EU-LHR', name: 'Europe London Heathrow Hub', zoneType: 'hub', lat: 51.47, lng: -0.4543, elevation: 25 },
      { id: 'EU-FRA', name: 'Europe Frankfurt Cargo Hub', zoneType: 'hub', lat: 50.0379, lng: 8.5622, elevation: 111 },
      { id: 'AP-TYO', name: 'Asia-Pacific Tokyo Narita Hub', zoneType: 'hub', lat: 35.772, lng: 140.3929, elevation: 43 },
      { id: 'AP-SIN', name: 'Asia-Pacific Singapore Changi Hub', zoneType: 'hub', lat: 1.3644, lng: 103.9915, elevation: 7 },
      { id: 'SA-GRU', name: 'South America São Paulo Guarulhos', zoneType: 'hub', lat: -23.4356, lng: -46.4731, elevation: 750 },
      { id: 'ME-DXB', name: 'Middle East Dubai Cargo Hub', zoneType: 'hub', lat: 25.2532, lng: 55.3657, elevation: 19 },
    ];

    for (const node of defaultNodes) {
      this.waypoints.set(node.id, node);
    }

    const corridors: Array<{
      a: string;
      b: string;
      roadName: string;
      distKm: number;
      speedKmh: number;
      histMin: number;
      varMin: number;
      mult: Record<TimeWindowId, number>;
    }> = [
      {
        a: 'W1',
        b: 'W2',
        roadName: 'Market & 8th Freight Arterial',
        distKm: 3.2,
        speedKmh: 58,
        histMin: 4.8,
        varMin: 1.4,
        mult: { off_peak: 0.9, morning_rush: 1.38, midday: 1.08, evening_rush: 1.45 },
      },
      {
        a: 'W1',
        b: 'W4',
        roadName: 'Oak-Fell Westbound Corridor',
        distKm: 4.8,
        speedKmh: 52,
        histMin: 7.4,
        varMin: 1.9,
        mult: { off_peak: 0.88, morning_rush: 1.25, midday: 1.05, evening_rush: 1.42 },
      },
      {
        a: 'W1',
        b: 'W5',
        roadName: 'US-101 South Freight Lanes',
        distKm: 5.4,
        speedKmh: 76,
        histMin: 6.2,
        varMin: 2.3,
        mult: { off_peak: 0.85, morning_rush: 1.44, midday: 1.12, evening_rush: 1.56 },
      },
      {
        a: 'W2',
        b: 'W3',
        roadName: 'Embarcadero Port Connector',
        distKm: 2.9,
        speedKmh: 62,
        histMin: 4.2,
        varMin: 1.1,
        mult: { off_peak: 0.9, morning_rush: 1.22, midday: 1.1, evening_rush: 1.3 },
      },
      {
        a: 'W2',
        b: 'W6',
        roadName: '3rd St Industrial Express',
        distKm: 4.4,
        speedKmh: 64,
        histMin: 5.9,
        varMin: 1.6,
        mult: { off_peak: 0.86, morning_rush: 1.28, midday: 1.04, evening_rush: 1.35 },
      },
      {
        a: 'W3',
        b: 'W7',
        roadName: 'I-80 East Logistics Span',
        distKm: 6.1,
        speedKmh: 82,
        histMin: 7.1,
        varMin: 3.1,
        mult: { off_peak: 0.82, morning_rush: 1.62, midday: 1.15, evening_rush: 1.72 },
      },
      {
        a: 'W3',
        b: 'W6',
        roadName: 'Terry Francois Pier Way',
        distKm: 4.6,
        speedKmh: 56,
        histMin: 6.5,
        varMin: 1.5,
        mult: { off_peak: 0.9, morning_rush: 1.18, midday: 1.06, evening_rush: 1.26 },
      },
      {
        a: 'W4',
        b: 'W5',
        roadName: 'I-280 Southbound Freight Bypass',
        distKm: 5.7,
        speedKmh: 85,
        histMin: 5.6,
        varMin: 1.3,
        mult: { off_peak: 0.84, morning_rush: 1.16, midday: 1.0, evening_rush: 1.24 },
      },
      {
        a: 'W5',
        b: 'W6',
        roadName: 'Cesar Chavez Intermodal Blvd',
        distKm: 2.6,
        speedKmh: 58,
        histMin: 3.8,
        varMin: 0.9,
        mult: { off_peak: 0.9, morning_rush: 1.15, midday: 1.03, evening_rush: 1.2 },
      },
      {
        a: 'W5',
        b: 'W8',
        roadName: 'Bayshore Cargo Parkway',
        distKm: 4.3,
        speedKmh: 78,
        histMin: 4.9,
        varMin: 1.4,
        mult: { off_peak: 0.85, morning_rush: 1.3, midday: 1.06, evening_rush: 1.4 },
      },
      {
        a: 'W6',
        b: 'W7',
        roadName: 'Transbay Freight Tube Bypass',
        distKm: 7.2,
        speedKmh: 80,
        histMin: 8.4,
        varMin: 2.4,
        mult: { off_peak: 0.86, morning_rush: 1.48, midday: 1.12, evening_rush: 1.54 },
      },
      {
        a: 'W6',
        b: 'W8',
        roadName: 'Harbor-Airport Direct Causeway',
        distKm: 5.1,
        speedKmh: 74,
        histMin: 5.8,
        varMin: 1.2,
        mult: { off_peak: 0.84, morning_rush: 1.22, midday: 1.02, evening_rush: 1.28 },
      },
    ];

    // Add bidirectional edges so fleet return legs and arbitrary stop-to-stop routing always work
    this.edges = [];
    for (const c of corridors) {
      this.edges.push({
        from: c.a,
        to: c.b,
        roadName: c.roadName,
        baseDistanceKm: c.distKm,
        speedLimitKmh: c.speedKmh,
        historicalBaseMinutes: c.histMin,
        historicalVarianceMinutes: c.varMin,
        timeWindowMultipliers: c.mult,
      });
      this.edges.push({
        from: c.b,
        to: c.a,
        roadName: c.roadName,
        baseDistanceKm: c.distKm,
        speedLimitKmh: c.speedKmh,
        historicalBaseMinutes: c.histMin,
        historicalVarianceMinutes: c.varMin,
        timeWindowMultipliers: c.mult,
      });
    }
  }

  /**
   * Computes edge-level physical & predictive metrics using calculus-based fuel/time cost curves.
   */
  private evaluateEdgePhysics(
    edge: RouteEdge,
    realtimeTraffic: Record<string, number>,
    opts: Required<RouteOptimizationOptions>
  ) {
    const forwardKey = `${edge.from}->${edge.to}`;
    const reverseKey = `${edge.to}->${edge.from}`;
    const rawCongestion = realtimeTraffic[forwardKey] ?? realtimeTraffic[reverseKey] ?? realtimeTraffic.global ?? 1.0;
    const congestion = Math.max(0.6, Math.min(3.5, Number.isFinite(rawCongestion) ? rawCongestion : 1.0));
    const histMult = edge.timeWindowMultipliers[opts.timeWindow] ?? 1.0;

    const sourceNode = this.waypoints.get(edge.from);
    const targetNode = this.waypoints.get(edge.to);
    const gradeRatio =
      sourceNode && targetNode
        ? (targetNode.elevation - sourceNode.elevation) / Math.max(100, edge.baseDistanceKm * 1000)
        : 0;

    // Physical fuel model per km:
    // f(v, rho, m) = baseLPerKm * (rollingFactor(m) + aeroDrag * (v/65)^2 + gradePenalty + stopGoPenalty(rho))
    const baseLPerKm = opts.vehicleBaseFuelLPer100Km / 100;
    const massRatio = opts.payloadKg / Math.max(1000, opts.vehicleTareKg);
    const rollingFactor = 0.62 * (1 + 0.42 * massRatio);
    const aeroCoeff = 0.38 / (65 * 65); // L-normalized aero drag per (km/h)^2
    const gradePenalty = Math.max(0, gradeRatio) * 18.0 - Math.min(0, gradeRatio) * 4.5;
    const stopGoPenalty = 0.24 * Math.max(0, congestion - 1.0) * (1 + 0.25 * massRatio);

    // Analytical eco-optimal speed v* minimizing J(v) = (60/v) + w_f * baseLPerKm * aeroCoeff * v^2
    // dJ/dv = -60/v^2 + 2 * w_f * baseLPerKm * aeroCoeff * v = 0  =>  v* = (30 / (w_f * baseLPerKm * aeroCoeff))^(1/3)
    const timeValueScale = 1.0;
    const fuelObjectiveScale = opts.fuelWeight * 16.0;
    const vStarRaw = Math.cbrt((30 * timeValueScale) / Math.max(1e-7, fuelObjectiveScale * baseLPerKm * aeroCoeff));
    const vStar = Math.max(38, Math.min(edge.speedLimitKmh, vStarRaw));

    // Effective achievable speed under live traffic & historical time-of-day load
    const trafficCapSpeed = edge.speedLimitKmh / (Math.pow(congestion, 0.72) * Math.pow(histMult, 0.35));
    const effectiveSpeedKmh = Math.max(12, Math.min(vStar, trafficCapSpeed));

    const historicalMinutes = edge.historicalBaseMinutes * histMult;
    const kinematicMinutes = (edge.baseDistanceKm / effectiveSpeedKmh) * 60;
    // Blend kinematic traffic travel time (65%) with historical corridor baseline (35%)
    const liveEtaMinutes = 0.65 * kinematicMinutes + 0.35 * historicalMinutes * Math.pow(congestion, 0.55);

    const fuelPerKm =
      baseLPerKm * Math.max(0.35, rollingFactor + aeroCoeff * effectiveSpeedKmh * effectiveSpeedKmh + gradePenalty + stopGoPenalty);
    const fuelLiters = edge.baseDistanceKm * fuelPerKm;

    // Combined scalar objective cost J (time + fuel + historical variance risk)
    const variancePenalty = 0.15 * edge.historicalVarianceMinutes * histMult;
    const marginalCost = liveEtaMinutes + fuelObjectiveScale * fuelLiters + variancePenalty;

    // Analytical first-order partial derivatives (Jacobian) at operating point (v, rho, m)
    const dJ_dV =
      edge.baseDistanceKm *
      (-60 / (effectiveSpeedKmh * effectiveSpeedKmh) + fuelObjectiveScale * baseLPerKm * 2 * aeroCoeff * effectiveSpeedKmh);
    const dJ_dRho =
      0.65 * kinematicMinutes * (0.72 / congestion) +
      fuelObjectiveScale * edge.baseDistanceKm * baseLPerKm * 0.24 * (1 + 0.25 * massRatio);
    const dJ_dM =
      fuelObjectiveScale *
      edge.baseDistanceKm *
      baseLPerKm *
      ((0.62 * 0.42 + 0.24 * 0.25 * Math.max(0, congestion - 1.0)) / Math.max(1000, opts.vehicleTareKg));

    // Analytical second-order partial derivatives (3x3 Hessian over [v, rho, m])
    const d2J_dV2 =
      edge.baseDistanceKm *
      (120 / Math.pow(effectiveSpeedKmh, 3) + fuelObjectiveScale * baseLPerKm * 2 * aeroCoeff);
    const d2J_dRho2 = 0.65 * kinematicMinutes * (0.72 * 0.28) / (congestion * congestion);
    const d2J_dRho_dM =
      fuelObjectiveScale * edge.baseDistanceKm * baseLPerKm * (0.24 * 0.25) / Math.max(1000, opts.vehicleTareKg);
    const d2J_dM2 = 1e-6; // linear mass coupling + small quadratic tire deflection regularization

    return {
      congestion,
      histMult,
      gradeRatio,
      vStar,
      effectiveSpeedKmh,
      historicalMinutes,
      liveEtaMinutes,
      fuelLiters,
      marginalCost,
      varianceMinutes: edge.historicalVarianceMinutes * histMult,
      jacobian: [dJ_dV, dJ_dRho, dJ_dM],
      hessian: [
        [d2J_dV2, 0, 0],
        [0, d2J_dRho2, d2J_dRho_dM],
        [0, d2J_dRho_dM, d2J_dM2],
      ],
    };
  }

  /**
   * Computes calculus cost map across all edges given real-time traffic, historical window, and vehicle load.
   */
  public computeCalculusCostMatrix(
    realtimeTraffic: Record<string, number>,
    options: RouteOptimizationOptions = {}
  ): Map<string, number> {
    const resolvedOpts: Required<RouteOptimizationOptions> = {
      timeWindow: options.timeWindow ?? 'midday',
      payloadKg: Math.max(0, Math.min(25000, options.payloadKg ?? 850)),
      vehicleTareKg: Math.max(1200, options.vehicleTareKg ?? 3200),
      vehicleBaseFuelLPer100Km: Math.max(4, Math.min(45, options.vehicleBaseFuelLPer100Km ?? 14.5)),
      fuelWeight: Math.max(0.2, Math.min(2.5, options.fuelWeight ?? 1.0)),
    };

    const costMap = new Map<string, number>();
    for (const edge of this.edges) {
      const key = `${edge.from}->${edge.to}`;
      const evalRes = this.evaluateEdgePhysics(edge, realtimeTraffic, resolvedOpts);
      costMap.set(key, evalRes.marginalCost);
    }
    return costMap;
  }

  /**
   * Finds optimal shortest path using Dijkstra over calculus cost tensors, returning
   * turn-by-turn driver guidance, historical vs. live ETA breakdown, fuel burn, and Jacobian/Hessian matrices.
   */
  public optimizeRoute(
    startId: string,
    endId: string,
    realtimeTraffic: Record<string, number> = {},
    options: RouteOptimizationOptions = {}
  ): OptimizedRouteResult {
    const resolvedOpts: Required<RouteOptimizationOptions> = {
      timeWindow: options.timeWindow ?? 'midday',
      payloadKg: Math.max(0, Math.min(25000, options.payloadKg ?? 850)),
      vehicleTareKg: Math.max(1200, options.vehicleTareKg ?? 3200),
      vehicleBaseFuelLPer100Km: Math.max(4, Math.min(45, options.vehicleBaseFuelLPer100Km ?? 14.5)),
      fuelWeight: Math.max(0.2, Math.min(2.5, options.fuelWeight ?? 1.0)),
    };

    if (!this.waypoints.has(startId) || !this.waypoints.has(endId)) {
      throw new Error(`Unknown waypoint ID (${startId} -> ${endId})`);
    }

    if (startId === endId) {
      const wp = this.waypoints.get(startId)!;
      return {
        pathIds: [startId],
        totalDistanceKm: 0,
        estimatedTimeMinutes: 0,
        historicalBaselineMinutes: 0,
        timeDeltaMinutes: 0,
        p95RiskBufferMinutes: 0,
        fuelConsumptionLiters: 0,
        carbonEmissionKg: 0,
        payloadKg: resolvedOpts.payloadKg,
        timeWindow: resolvedOpts.timeWindow,
        calculusConfidence: 0.995,
        jacobianCostTensor: [],
        calculusSensitivity: {
          optimalEcoSpeedKmh: 62,
          jacobianGradient: { dJ_dVelocity: 0, dJ_dTraffic: 0, dJ_dPayloadKg: 0 },
          hessianMatrix: [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
          ],
          conditionEstimate: 1,
        },
        turnByTurnSteps: [
          {
            stepIndex: 1,
            fromId: startId,
            toId: endId,
            fromName: wp.name,
            toName: wp.name,
            roadName: 'On-Site Staging Yard',
            maneuver: 'ARRIVE',
            instruction: `Already staged at ${wp.name}`,
            bearingDegrees: 0,
            distanceKm: 0,
            recommendedSpeedKmh: 0,
            liveEtaMinutes: 0,
            historicalMinutes: 0,
            etaDeltaMinutes: 0,
            fuelLiters: 0,
            congestionFactor: 1,
            gradePercent: 0,
            trafficLevel: 'CLEAR',
          },
        ],
        matrixTimestamp: new Date().toISOString(),
      };
    }

    const costs = this.computeCalculusCostMatrix(realtimeTraffic, resolvedOpts);
    const distances = new Map<string, number>();
    const previous = new Map<string, string | null>();
    const unvisited = new Set<string>();

    for (const id of this.waypoints.keys()) {
      distances.set(id, Infinity);
      previous.set(id, null);
      unvisited.add(id);
    }

    distances.set(startId, 0);

    while (unvisited.size > 0) {
      let currentId: string | null = null;
      let smallestDist = Infinity;

      for (const id of unvisited) {
        const d = distances.get(id)!;
        if (d < smallestDist) {
          smallestDist = d;
          currentId = id;
        }
      }

      if (currentId === null || smallestDist === Infinity) break;
      if (currentId === endId) break;

      unvisited.delete(currentId);

      const outgoing = this.edges.filter((e) => e.from === currentId);
      for (const edge of outgoing) {
        if (!unvisited.has(edge.to)) continue;
        const edgeKey = `${edge.from}->${edge.to}`;
        const edgeCost = costs.get(edgeKey) ?? edge.baseDistanceKm;
        const alt = distances.get(currentId)! + edgeCost;

        if (alt < distances.get(edge.to)!) {
          distances.set(edge.to, alt);
          previous.set(edge.to, currentId);
        }
      }
    }

    const path: string[] = [];
    let curr: string | null = endId;
    while (curr !== null) {
      path.unshift(curr);
      curr = previous.get(curr) || null;
    }

    const finalPath = path.length > 1 ? path : [startId, endId];

    let totalDist = 0;
    let totalEta = 0;
    let totalHistorical = 0;
    let totalVarianceSq = 0;
    let totalFuel = 0;
    let sumVStar = 0;
    const aggJacobian = [0, 0, 0];
    const aggHessian = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const jacobianTensor: number[][] = [];
    const turnByTurnSteps: TurnByTurnStep[] = [];
    let prevBearing: number | null = null;

    for (let i = 0; i < finalPath.length - 1; i++) {
      const f = finalPath[i];
      const t = finalPath[i + 1];
      const fromWp = this.waypoints.get(f)!;
      const toWp = this.waypoints.get(t)!;
      const edge =
        this.edges.find((e) => e.from === f && e.to === t) ?? {
          from: f,
          to: t,
          roadName: 'Direct Regional Connector',
          baseDistanceKm: 4.5,
          speedLimitKmh: 60,
          historicalBaseMinutes: 5.5,
          historicalVarianceMinutes: 1.5,
          timeWindowMultipliers: { off_peak: 0.9, morning_rush: 1.25, midday: 1.05, evening_rush: 1.3 },
        };

      const phys = this.evaluateEdgePhysics(edge, realtimeTraffic, resolvedOpts);
      const bearing = computeBearingDegrees(fromWp, toWp);
      const maneuver = classifyManeuver(prevBearing, bearing);
      prevBearing = bearing;

      totalDist += edge.baseDistanceKm;
      totalEta += phys.liveEtaMinutes;
      totalHistorical += phys.historicalMinutes;
      totalVarianceSq += phys.varianceMinutes * phys.varianceMinutes;
      totalFuel += phys.fuelLiters;
      sumVStar += phys.vStar;

      for (let k = 0; k < 3; k++) {
        aggJacobian[k] += phys.jacobian[k];
        for (let j = 0; j < 3; j++) {
          aggHessian[k][j] += phys.hessian[k][j];
        }
      }

      jacobianTensor.push([
        round2(edge.baseDistanceKm),
        round2(phys.marginalCost),
        round2(phys.congestion),
        round2(phys.fuelLiters),
      ]);

      turnByTurnSteps.push({
        stepIndex: i + 1,
        fromId: f,
        toId: t,
        fromName: fromWp.name,
        toName: toWp.name,
        roadName: edge.roadName,
        maneuver,
        instruction: formatManeuverInstruction(maneuver, edge.roadName, toWp.name, bearing),
        bearingDegrees: bearing,
        distanceKm: round2(edge.baseDistanceKm),
        recommendedSpeedKmh: Math.round(phys.effectiveSpeedKmh),
        liveEtaMinutes: round2(phys.liveEtaMinutes),
        historicalMinutes: round2(phys.historicalMinutes),
        etaDeltaMinutes: round2(phys.liveEtaMinutes - phys.historicalMinutes),
        fuelLiters: round2(phys.fuelLiters),
        congestionFactor: round2(phys.congestion),
        gradePercent: round2(phys.gradeRatio * 100),
        trafficLevel: classifyTraffic(phys.congestion),
      });
    }

    // Add final ARRIVE confirmation step for driver clarity
    const destWp = this.waypoints.get(finalPath[finalPath.length - 1])!;
    turnByTurnSteps.push({
      stepIndex: turnByTurnSteps.length + 1,
      fromId: destWp.id,
      toId: destWp.id,
      fromName: destWp.name,
      toName: destWp.name,
      roadName: destWp.name,
      maneuver: 'ARRIVE',
      instruction: `Arrive at ${destWp.name} — verify dock bay assignment`,
      bearingDegrees: prevBearing ?? 0,
      distanceKm: 0,
      recommendedSpeedKmh: 0,
      liveEtaMinutes: 0,
      historicalMinutes: 0,
      etaDeltaMinutes: 0,
      fuelLiters: 0,
      congestionFactor: 1.0,
      gradePercent: 0,
      trafficLevel: 'CLEAR',
    });

    const p95RiskBuffer = 1.645 * Math.sqrt(totalVarianceSq);
    const carbonKg = totalFuel * DIESEL_CO2_KG_PER_LITER;
    const legCount = Math.max(1, finalPath.length - 1);
    const diagMin = Math.max(1e-5, Math.min(Math.abs(aggHessian[0][0]), Math.abs(aggHessian[1][1])));
    const diagMax = Math.max(Math.abs(aggHessian[0][0]), Math.abs(aggHessian[1][1]), 1e-4);
    const condEst = round2(Math.min(999, diagMax / diagMin));
    const confidence = round3(Math.max(0.84, Math.min(0.992, 0.99 - p95RiskBuffer / Math.max(30, totalEta * 6))));

    return {
      pathIds: finalPath,
      totalDistanceKm: round2(totalDist),
      estimatedTimeMinutes: round2(totalEta),
      historicalBaselineMinutes: round2(totalHistorical),
      timeDeltaMinutes: round2(totalEta - totalHistorical),
      p95RiskBufferMinutes: round2(p95RiskBuffer),
      fuelConsumptionLiters: round2(totalFuel),
      carbonEmissionKg: round2(carbonKg),
      payloadKg: resolvedOpts.payloadKg,
      timeWindow: resolvedOpts.timeWindow,
      calculusConfidence: confidence,
      jacobianCostTensor: jacobianTensor,
      calculusSensitivity: {
        optimalEcoSpeedKmh: Math.round(sumVStar / legCount),
        jacobianGradient: {
          dJ_dVelocity: round3(aggJacobian[0]),
          dJ_dTraffic: round3(aggJacobian[1]),
          dJ_dPayloadKg: round3(aggJacobian[2] * 1000) / 1000,
        },
        hessianMatrix: aggHessian.map((row) => row.map((v) => round3(v))),
        conditionEstimate: condEst,
      },
      turnByTurnSteps,
      matrixTimestamp: new Date().toISOString(),
    };
  }

  /**
   * Multi-vehicle Capacitated Load Balancing & Dispatch Planner for Fleet Managers.
   * Balances payload weight/volume utilization across vehicles while optimizing live traffic + fuel + historical SLA.
   */
  public balanceFleetLoad(
    vehicles: FleetVehicle[],
    orders: DeliveryOrder[],
    realtimeTraffic: Record<string, number> = {},
    timeWindow: TimeWindowId = 'midday'
  ): FleetBalanceResult {
    const validVehicles = vehicles.filter((v) => this.waypoints.has(v.depotId) && v.maxPayloadKg > 0 && v.maxVolumeM3 > 0);
    const validOrders = orders.filter((o) => this.waypoints.has(o.stopId) && o.weightKg >= 0 && o.volumeM3 >= 0);

    // Sort orders: cold_chain & express first, then heaviest weight (Best-Fit Decreasing heuristic)
    const priorityRank: Record<DeliveryOrder['priority'], number> = {
      cold_chain: 0,
      express: 1,
      standard: 2,
    };
    const sortedOrders = [...validOrders].sort((a, b) => {
      const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
      if (pDiff !== 0) return pDiff;
      return b.weightKg - a.weightKg;
    });

    interface WorkingPlan {
      vehicle: FleetVehicle;
      orders: DeliveryOrder[];
      weightKg: number;
      volumeM3: number;
    }

    const plans: WorkingPlan[] = validVehicles.map((v) => ({
      vehicle: v,
      orders: [],
      weightKg: 0,
      volumeM3: 0,
    }));
    const unassigned: DeliveryOrder[] = [];

    // Helper: compute route metrics for a vehicle's ordered stops (starting from its depot)
    const evaluateVehicleRoute = (plan: WorkingPlan) => {
      if (plan.orders.length === 0) {
        return {
          stopSequence: [plan.vehicle.depotId],
          totalDistanceKm: 0,
          estimatedTimeMinutes: 0,
          historicalBaselineMinutes: 0,
          fuelConsumptionLiters: 0,
          carbonEmissionKg: 0,
          slaBreaches: 0,
          turnByTurnManifest: [] as TurnByTurnStep[],
        };
      }

      // Nearest-neighbor ordering from depot with express/cold_chain prioritized
      const remaining = [...plan.orders];
      const orderedStops: DeliveryOrder[] = [];
      let currentStop = plan.vehicle.depotId;
      let remainingPayload = plan.weightKg;

      let totalDist = 0;
      let totalEta = 0;
      let totalHist = 0;
      let totalFuel = 0;
      let slaBreaches = 0;
      const stopSequence: string[] = [plan.vehicle.depotId];
      const manifest: TurnByTurnStep[] = [];
      let stepCounter = 1;

      while (remaining.length > 0) {
        let bestIdx = 0;
        let bestScore = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const cand = remaining[i];
          const leg = this.optimizeRoute(currentStop, cand.stopId, realtimeTraffic, {
            timeWindow,
            payloadKg: remainingPayload,
            vehicleBaseFuelLPer100Km: plan.vehicle.baseFuelLPer100Km,
            vehicleTareKg: plan.vehicle.vehicleTareKg ?? 3200,
          });
          const urgencyBonus = cand.priority === 'cold_chain' ? -6 : cand.priority === 'express' ? -3 : 0;
          const score = leg.estimatedTimeMinutes + leg.fuelConsumptionLiters * 4 + urgencyBonus;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
        const chosen = remaining.splice(bestIdx, 1)[0];
        orderedStops.push(chosen);
        const leg = this.optimizeRoute(currentStop, chosen.stopId, realtimeTraffic, {
          timeWindow,
          payloadKg: remainingPayload,
          vehicleBaseFuelLPer100Km: plan.vehicle.baseFuelLPer100Km,
          vehicleTareKg: plan.vehicle.vehicleTareKg ?? 3200,
        });

        totalDist += leg.totalDistanceKm;
        totalEta += leg.estimatedTimeMinutes + 4; // 4 min dock handoff service time
        totalHist += leg.historicalBaselineMinutes + 4;
        totalFuel += leg.fuelConsumptionLiters;
        if (totalEta > chosen.slaMinutes) slaBreaches += 1;
        stopSequence.push(chosen.stopId);

        for (const s of leg.turnByTurnSteps) {
          manifest.push({
            ...s,
            stepIndex: stepCounter++,
            instruction:
              s.maneuver === 'ARRIVE'
                ? `Deliver ${chosen.orderId} (${chosen.weightKg}kg, ${chosen.customer}) at ${s.toName}`
                : s.instruction,
          });
        }

        currentStop = chosen.stopId;
        remainingPayload = Math.max(0, remainingPayload - chosen.weightKg);
      }

      return {
        stopSequence,
        totalDistanceKm: round2(totalDist),
        estimatedTimeMinutes: round2(totalEta),
        historicalBaselineMinutes: round2(totalHist),
        fuelConsumptionLiters: round2(totalFuel),
        carbonEmissionKg: round2(totalFuel * DIESEL_CO2_KG_PER_LITER),
        slaBreaches,
        turnByTurnManifest: manifest,
      };
    };

    // Phase 1: Variance-penalized predictive assignment
    for (const order of sortedOrders) {
      const avgUtil =
        plans.length > 0
          ? plans.reduce((acc, p) => acc + p.weightKg / p.vehicle.maxPayloadKg, 0) / plans.length
          : 0;

      let bestPlanIdx = -1;
      let bestScore = Infinity;

      for (let i = 0; i < plans.length; i++) {
        const p = plans[i];
        if (p.weightKg + order.weightKg > p.vehicle.maxPayloadKg) continue;
        if (p.volumeM3 + order.volumeM3 > p.vehicle.maxVolumeM3) continue;

        const lastStop = p.orders.length > 0 ? p.orders[p.orders.length - 1].stopId : p.vehicle.depotId;
        const leg = this.optimizeRoute(lastStop, order.stopId, realtimeTraffic, {
          timeWindow,
          payloadKg: p.weightKg + order.weightKg,
          vehicleBaseFuelLPer100Km: p.vehicle.baseFuelLPer100Km,
          vehicleTareKg: p.vehicle.vehicleTareKg ?? 3200,
        });

        const nextUtil = (p.weightKg + order.weightKg) / p.vehicle.maxPayloadKg;
        const balancePenalty = 48 * Math.pow(Math.max(0, nextUtil - avgUtil), 2) + 18 * nextUtil;
        const score = leg.estimatedTimeMinutes + leg.fuelConsumptionLiters * 6 + balancePenalty;

        if (score < bestScore) {
          bestScore = score;
          bestPlanIdx = i;
        }
      }

      if (bestPlanIdx >= 0) {
        plans[bestPlanIdx].orders.push(order);
        plans[bestPlanIdx].weightKg += order.weightKg;
        plans[bestPlanIdx].volumeM3 += order.volumeM3;
      } else {
        unassigned.push(order);
      }
    }

    // Phase 2: Iterative load-rebalance pass (move stops from most-loaded to least-loaded vehicle if spread shrinks)
    let rebalanceSwapsPerformed = 0;
    const computeSpread = () => {
      if (plans.length <= 1) return 0;
      const utils = plans.map((p) => p.weightKg / p.vehicle.maxPayloadKg);
      return Math.max(...utils) - Math.min(...utils);
    };

    for (let iter = 0; iter < 8 && plans.length > 1; iter++) {
      let maxIdx = 0;
      let minIdx = 0;
      for (let i = 1; i < plans.length; i++) {
        if (plans[i].weightKg / plans[i].vehicle.maxPayloadKg > plans[maxIdx].weightKg / plans[maxIdx].vehicle.maxPayloadKg) {
          maxIdx = i;
        }
        if (plans[i].weightKg / plans[i].vehicle.maxPayloadKg < plans[minIdx].weightKg / plans[minIdx].vehicle.maxPayloadKg) {
          minIdx = i;
        }
      }
      const beforeSpread = computeSpread();
      if (maxIdx === minIdx || beforeSpread < 0.08) break;

      const donor = plans[maxIdx];
      const receiver = plans[minIdx];
      let moved = false;

      for (let oi = donor.orders.length - 1; oi >= 0; oi--) {
        const cand = donor.orders[oi];
        if (
          receiver.weightKg + cand.weightKg <= receiver.vehicle.maxPayloadKg &&
          receiver.volumeM3 + cand.volumeM3 <= receiver.vehicle.maxVolumeM3
        ) {
          const donorNextUtil = (donor.weightKg - cand.weightKg) / donor.vehicle.maxPayloadKg;
          const recvNextUtil = (receiver.weightKg + cand.weightKg) / receiver.vehicle.maxPayloadKg;
          const newPairDiff = Math.abs(donorNextUtil - recvNextUtil);
          const oldPairDiff =
            donor.weightKg / donor.vehicle.maxPayloadKg - receiver.weightKg / receiver.vehicle.maxPayloadKg;

          if (newPairDiff < oldPairDiff - 0.02) {
            donor.orders.splice(oi, 1);
            donor.weightKg -= cand.weightKg;
            donor.volumeM3 -= cand.volumeM3;
            receiver.orders.push(cand);
            receiver.weightKg += cand.weightKg;
            receiver.volumeM3 += cand.volumeM3;
            rebalanceSwapsPerformed += 1;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }

    // Build final vehicle plans
    const finalPlans: VehicleAssignmentPlan[] = plans.map((p) => {
      const routeMetrics = evaluateVehicleRoute(p);
      return {
        vehicleId: p.vehicle.id,
        vehicleName: p.vehicle.name,
        driverName: p.vehicle.driverName,
        depotId: p.vehicle.depotId,
        assignedOrders: p.orders,
        stopSequence: routeMetrics.stopSequence,
        totalWeightKg: round2(p.weightKg),
        maxPayloadKg: p.vehicle.maxPayloadKg,
        weightUtilizationPct: round2((p.weightKg / p.vehicle.maxPayloadKg) * 100),
        totalVolumeM3: round2(p.volumeM3),
        maxVolumeM3: p.vehicle.maxVolumeM3,
        volumeUtilizationPct: round2((p.volumeM3 / p.vehicle.maxVolumeM3) * 100),
        totalDistanceKm: routeMetrics.totalDistanceKm,
        estimatedTimeMinutes: routeMetrics.estimatedTimeMinutes,
        historicalBaselineMinutes: routeMetrics.historicalBaselineMinutes,
        fuelConsumptionLiters: routeMetrics.fuelConsumptionLiters,
        carbonEmissionKg: routeMetrics.carbonEmissionKg,
        slaBreaches: routeMetrics.slaBreaches,
        turnByTurnManifest: routeMetrics.turnByTurnManifest,
      };
    });

    // Fleet-wide KPIs
    const utilsPct = finalPlans.map((p) => p.weightUtilizationPct);
    const avgUtil = utilsPct.length > 0 ? utilsPct.reduce((a, b) => a + b, 0) / utilsPct.length : 0;
    const variance =
      utilsPct.length > 0 ? utilsPct.reduce((acc, u) => acc + Math.pow(u - avgUtil, 2), 0) / utilsPct.length : 0;
    const stdDev = Math.sqrt(variance);
    const loadBalanceIndex = round2(Math.max(0, Math.min(100, 100 - stdDev * 1.8)));

    const totalDistanceKm = round2(finalPlans.reduce((a, p) => a + p.totalDistanceKm, 0));
    const totalFuelLiters = round2(finalPlans.reduce((a, p) => a + p.fuelConsumptionLiters, 0));
    const totalCarbonKg = round2(finalPlans.reduce((a, p) => a + p.carbonEmissionKg, 0));

    // Estimate naive unoptimized single-stop round-trip fuel baseline for savings comparison
    let naiveFuel = 0;
    for (const o of validOrders) {
      const origin = validVehicles[0]?.depotId ?? 'W1';
      const leg = this.optimizeRoute(origin, o.stopId, realtimeTraffic, {
        timeWindow,
        payloadKg: o.weightKg,
        vehicleBaseFuelLPer100Km: 16.5,
      });
      naiveFuel += leg.fuelConsumptionLiters * 1.35;
    }
    const fuelSavingsPct =
      naiveFuel > 0 ? round2(Math.max(0, Math.min(48, ((naiveFuel - totalFuelLiters) / naiveFuel) * 100))) : 0;

    return {
      timeWindow,
      vehicles: finalPlans,
      unassignedOrders: unassigned,
      fleetKpis: {
        totalOrdersAssigned: validOrders.length - unassigned.length,
        totalOrdersRequested: validOrders.length,
        loadBalanceIndex,
        utilizationStdDevPct: round2(stdDev),
        avgUtilizationPct: round2(avgUtil),
        totalDistanceKm,
        totalFuelLiters,
        totalCarbonKg,
        estimatedFuelSavingsPct: fuelSavingsPct,
        rebalanceSwapsPerformed,
      },
      computedAt: new Date().toISOString(),
    };
  }

  public getDefaultFleet(): FleetVehicle[] {
    return [
      {
        id: 'FLT-101',
        name: 'EcoVan Sprinter #101',
        driverName: 'Elena Vance',
        depotId: 'W1',
        maxPayloadKg: 1400,
        maxVolumeM3: 14,
        baseFuelLPer100Km: 11.8,
        vehicleTareKg: 2600,
      },
      {
        id: 'FLT-204',
        name: 'Reefer Box Truck #204',
        driverName: 'Marcus Chen',
        depotId: 'W6',
        maxPayloadKg: 2200,
        maxVolumeM3: 22,
        baseFuelLPer100Km: 15.6,
        vehicleTareKg: 3900,
      },
      {
        id: 'FLT-309',
        name: 'Hybrid Urban Carrier #309',
        driverName: 'Priya Nair',
        depotId: 'W1',
        maxPayloadKg: 1650,
        maxVolumeM3: 16,
        baseFuelLPer100Km: 10.4,
        vehicleTareKg: 2900,
      },
    ];
  }

  public getDefaultOrders(): DeliveryOrder[] {
    return [
      { orderId: 'ORD-8801', stopId: 'W3', customer: 'Pier 27 Cold Storage', weightKg: 620, volumeM3: 6.2, priority: 'cold_chain', slaMinutes: 28 },
      { orderId: 'ORD-8802', stopId: 'W4', customer: 'Sunset Medical Supply', weightKg: 410, volumeM3: 3.8, priority: 'express', slaMinutes: 24 },
      { orderId: 'ORD-8803', stopId: 'W5', customer: 'Southport Auto Parts', weightKg: 540, volumeM3: 5.5, priority: 'standard', slaMinutes: 42 },
      { orderId: 'ORD-8804', stopId: 'W7', customer: 'Eastbay Retail Depot', weightKg: 680, volumeM3: 7.0, priority: 'standard', slaMinutes: 48 },
      { orderId: 'ORD-8805', stopId: 'W8', customer: 'SFO Air Freight Bay 4', weightKg: 590, volumeM3: 5.4, priority: 'express', slaMinutes: 34 },
      { orderId: 'ORD-8806', stopId: 'W2', customer: 'Bayview Market Hub', weightKg: 380, volumeM3: 4.1, priority: 'cold_chain', slaMinutes: 26 },
      { orderId: 'ORD-8807', stopId: 'W6', customer: 'Harbor Crane Terminal', weightKg: 470, volumeM3: 4.6, priority: 'standard', slaMinutes: 45 },
    ];
  }

  public getWaypoints(): Waypoint[] {
    return Array.from(this.waypoints.values());
  }

  public getEdges(): RouteEdge[] {
    return this.edges;
  }

  public computeGlobalVrpMatrix(mode: 'air_freight' | 'oceanic_cargo' | 'intermodal' = 'air_freight'): {
    nodeIds: string[];
    nodeNames: string[];
    transportMode: string;
    distanceMatrixKm: number[][];
    timeMatrixHours: number[][];
    fuelConsumptionLiters: number[][];
    carbonEmissionKg: number[][];
    computedAt: string;
  } {
    // Select the multi-continent hubs for global VRP matrix
    const globalHubIds = ['NA-SFO', 'NA-JFK', 'EU-LHR', 'EU-FRA', 'AP-TYO', 'AP-SIN', 'SA-GRU', 'ME-DXB'];
    const nodes = globalHubIds.map((id) => this.waypoints.get(id)).filter(Boolean) as Waypoint[];
    const n = nodes.length;

    const distanceMatrixKm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const timeMatrixHours: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const fuelConsumptionLiters: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const carbonEmissionKg: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

    const speedKmh = mode === 'air_freight' ? 820 : mode === 'oceanic_cargo' ? 36 : 110;
    const fuelBurnRatePerKm = mode === 'air_freight' ? 1.45 : mode === 'oceanic_cargo' ? 0.32 : 0.85; // liters / ton-km equivalent scaled
    const co2PerLiter = 3.15; // jet fuel / bunker fuel average

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const p1 = nodes[i];
        const p2 = nodes[j];
        // Haversine distance
        const R = 6371;
        const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
        const dLon = ((p2.lng - p1.lng) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((p1.lat * Math.PI) / 180) * Math.cos((p2.lat * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const dist = Math.round(R * c * 10) / 10;

        distanceMatrixKm[i][j] = dist;
        const hours = Math.round((dist / speedKmh + (mode === 'air_freight' ? 2.5 : 12)) * 10) / 10; // handling overhead
        timeMatrixHours[i][j] = hours;
        const fuel = Math.round(dist * fuelBurnRatePerKm * 1.8 * 10) / 10;
        fuelConsumptionLiters[i][j] = fuel;
        carbonEmissionKg[i][j] = Math.round(fuel * co2PerLiter * 10) / 10;
      }
    }

    return {
      nodeIds: nodes.map((w) => w.id),
      nodeNames: nodes.map((w) => w.name),
      transportMode: mode,
      distanceMatrixKm,
      timeMatrixHours,
      fuelConsumptionLiters,
      carbonEmissionKg,
      computedAt: new Date().toISOString(),
    };
  }
}

export const routeOptimizer = new RouteOptimizationEngine();

