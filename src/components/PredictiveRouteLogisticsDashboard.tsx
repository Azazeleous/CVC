import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Code2,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Fuel,
  Gauge,
  Globe,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  routeOptimizer,
  type DeliveryOrder,
  type FleetBalanceResult,
  type FleetVehicle,
  type OptimizedRouteResult,
  type TimeWindowId,
  type TurnByTurnStep,
  type TurnManeuver,
} from '../modules/RouteOptimizationEngine';
import { secureSyncManager } from '../modules/SecureSyncManager';
import { secureApiClient } from '../modules/SecureApiPattern';

type RouteViewMode = 'driver' | 'fleet' | 'vrp-matrix' | 'api';

const TIME_WINDOWS: Array<{ id: TimeWindowId; label: string }> = [
  { id: 'off_peak', label: 'Off-Peak (04:00)' },
  { id: 'morning_rush', label: 'Morning Rush (08:30)' },
  { id: 'midday', label: 'Midday Window (13:00)' },
  { id: 'evening_rush', label: 'Evening Peak (17:45)' },
];

function ManeuverIcon({ maneuver }: { maneuver: TurnManeuver }) {
  switch (maneuver) {
    case 'DEPART':
      return <Navigation className="w-4 h-4 text-cyan-300" />;
    case 'TURN_LEFT':
    case 'SLIGHT_LEFT':
      return <CornerUpLeft className="w-4 h-4 text-amber-300" />;
    case 'TURN_RIGHT':
    case 'SLIGHT_RIGHT':
      return <CornerUpRight className="w-4 h-4 text-amber-300" />;
    case 'ARRIVE':
      return <MapPin className="w-4 h-4 text-emerald-300" />;
    default:
      return <ArrowUpRight className="w-4 h-4 text-cyan-300" />;
  }
}

export function PredictiveRouteLogisticsDashboard() {
  const waypoints = useMemo(() => routeOptimizer.getWaypoints(), []);
  const edges = useMemo(() => routeOptimizer.getEdges(), []);

  const [viewMode, setViewMode] = useState<RouteViewMode>('driver');
  const [startId, setStartId] = useState('W1');
  const [endId, setEndId] = useState('W8');
  const [timeWindow, setTimeWindow] = useState<TimeWindowId>('morning_rush');
  const [globalTraffic, setGlobalTraffic] = useState<number>(1.3);
  const [jammedCorridor, setJammedCorridor] = useState<string>('W1->W5');
  const [jamMultiplier, setJamMultiplier] = useState<number>(2.4);
  const [payloadKg, setPayloadKg] = useState<number>(950);
  const [fuelWeight, setFuelWeight] = useState<number>(1.0);

  const [routeResult, setRouteResult] = useState<OptimizedRouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Fleet Manager Load Balancing state
  const [fleet] = useState<FleetVehicle[]>(() => routeOptimizer.getDefaultFleet());
  const [orders, setOrders] = useState<DeliveryOrder[]>(() => routeOptimizer.getDefaultOrders());
  const [fleetResult, setFleetResult] = useState<FleetBalanceResult | null>(null);
  const [fleetLoading, setFleetLoading] = useState(false);
  const [expandedVehicleId, setExpandedVehicleId] = useState<string | null>('FLT-101');

  // Multi-Continent VRP Matrix state
  const [vrpMode, setVrpMode] = useState<'air_freight' | 'oceanic_cargo' | 'intermodal'>('air_freight');
  const [vrpData, setVrpData] = useState<{
    nodeIds: string[];
    nodeNames: string[];
    transportMode: string;
    distanceMatrixKm: number[][];
    timeMatrixHours: number[][];
    fuelConsumptionLiters: number[][];
    carbonEmissionKg: number[][];
    computedAt: string;
  } | null>(null);
  const [vrpLoading, setVrpLoading] = useState(false);
  const [vrpMetricView, setVrpMetricView] = useState<'distance' | 'time' | 'fuel' | 'carbon'>('distance');

  // New Order composer state
  const [newStopId, setNewStopId] = useState('W7');
  const [newCustomer, setNewCustomer] = useState('Bay Freight Annex #9');
  const [newWeightKg, setNewWeightKg] = useState(420);
  const [newPriority, setNewPriority] = useState<DeliveryOrder['priority']>('express');

  const buildTrafficPayload = (): Record<string, number> => {
    const map: Record<string, number> = { global: globalTraffic };
    if (jammedCorridor !== 'NONE') {
      map[jammedCorridor] = jamMultiplier;
    }
    return map;
  };

  const runRouteOptimization = async () => {
    setRouteLoading(true);
    setRouteError(null);
    const traffic = buildTrafficPayload();
    try {
      const res = await fetch('/api/logistics/optimize-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startId,
          endId,
          realtimeTraffic: traffic,
          timeWindow,
          payloadKg,
          fuelWeight,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.route) {
        setRouteResult(json.route);
      } else {
        setRouteError(json.error || 'Failed to compute route.');
      }
    } catch {
      const localRes = routeOptimizer.optimizeRoute(startId, endId, traffic, {
        timeWindow,
        payloadKg,
        fuelWeight,
      });
      setRouteResult(localRes);
    } finally {
      setRouteLoading(false);
    }
  };

  const runFleetBalancing = async (activeOrders = orders) => {
    setFleetLoading(true);
    const traffic = buildTrafficPayload();
    try {
      const res = await fetch('/api/logistics/fleet-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicles: fleet,
          orders: activeOrders,
          realtimeTraffic: traffic,
          timeWindow,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.balance) {
        setFleetResult(json.balance);
      }
    } catch {
      const localBal = routeOptimizer.balanceFleetLoad(fleet, activeOrders, traffic, timeWindow);
      setFleetResult(localBal);
    } finally {
      setFleetLoading(false);
    }
  };

  const fetchVrpMatrix = async (mode = vrpMode) => {
    setVrpLoading(true);
    try {
      const res = await fetch('/api/logistics/vrp-matrix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.vrpMatrix) {
        setVrpData(json.vrpMatrix);
      }
    } catch {
      const local = routeOptimizer.computeGlobalVrpMatrix(mode);
      setVrpData(local);
    } finally {
      setVrpLoading(false);
    }
  };

  useEffect(() => {
    void runRouteOptimization();
    void runFleetBalancing();
    void fetchVrpMatrix();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void fetchVrpMatrix(vrpMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vrpMode]);

  const handleSyncRouteToLake = async () => {
    if (!routeResult) return;
    setSyncNotice('Encrypting route manifest with AES-256-GCM + QC-LDPC(112,64) + RS-GF(256)...');
    try {
      const packet = await secureSyncManager.encryptAndEncodeAsync(
        {
          manifestType: 'PREDICTIVE_ROUTE_GUIDANCE',
          path: routeResult.pathIds,
          totalDistanceKm: routeResult.totalDistanceKm,
          estimatedTimeMinutes: routeResult.estimatedTimeMinutes,
          fuelConsumptionLiters: routeResult.fuelConsumptionLiters,
          payloadKg: routeResult.payloadKg,
          timeWindow: routeResult.timeWindow,
        },
        'gcp-us-east5'
      );
      const resp = await secureApiClient.executeSecureRequest({
        endpoint: '/api/gateway/sync',
        method: 'POST',
        cloudRegion: 'gcp-us-east5',
        idempotencyKey: packet.id,
        commandName: 'LOGISTICS_ROUTE_MANIFEST_SYNC',
        payload: {
          packet,
          vectorClock: secureSyncManager.getStatus().vectorClock,
          eccTelemetry: {
            qcLdpcBlockCount: packet.qcLdpc.blockCount,
            qcLdpcCorrectedBits: 0,
            qcLdpcSyndromeWeight: 0,
            rsCorrectedBytes: 0,
          },
        },
      });
      if (resp.success) {
        setSyncNotice(`Synced encrypted manifest ${packet.id} -> Data Lake ACK ${resp.data?.ackId || ''}`);
      } else {
        setSyncNotice(`Sync failed: ${resp.error || 'Gateway error'}`);
      }
    } catch {
      setSyncNotice('Unable to dispatch encrypted manifest while offline.');
    }
  };

  const handleAddOrder = () => {
    const nextOrder: DeliveryOrder = {
      orderId: `ORD-${Math.floor(8900 + Math.random() * 900)}`,
      stopId: newStopId,
      customer: newCustomer.trim() || `Zone ${newStopId} Consignee`,
      weightKg: Math.max(50, Math.min(2500, Number(newWeightKg) || 350)),
      volumeM3: Math.round(((Number(newWeightKg) || 350) / 100) * 10) / 10,
      priority: newPriority,
      slaMinutes: newPriority === 'cold_chain' ? 25 : newPriority === 'express' ? 32 : 48,
    };
    const next = [...orders, nextOrder];
    setOrders(next);
    void runFleetBalancing(next);
  };

  const handleRemoveOrder = (orderId: string) => {
    const next = orders.filter((o) => o.orderId !== orderId);
    setOrders(next);
    void runFleetBalancing(next);
  };

  // Map lat/lng to SVG coordinates for clean corridor visualization
  const svgCoords = useMemo(() => {
    const minLat = Math.min(...waypoints.map((w) => w.lat)) - 0.008;
    const maxLat = Math.max(...waypoints.map((w) => w.lat)) + 0.008;
    const minLng = Math.min(...waypoints.map((w) => w.lng)) - 0.01;
    const maxLng = Math.max(...waypoints.map((w) => w.lng)) + 0.01;
    const map = new Map<string, { x: number; y: number }>();
    for (const w of waypoints) {
      const x = 40 + ((w.lng - minLng) / Math.max(0.001, maxLng - minLng)) * 440;
      const y = 210 - ((w.lat - minLat) / Math.max(0.001, maxLat - minLat)) * 175;
      map.set(w.id, { x, y });
    }
    return map;
  }, [waypoints]);

  const uniqueCorridors = useMemo(() => {
    const seen = new Set<string>();
    return edges.filter((e) => {
      const key = [e.from, e.to].sort().join('--');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [edges]);

  const activeEdgeSet = useMemo(() => {
    const set = new Set<string>();
    if (!routeResult) return set;
    for (let i = 0; i < routeResult.pathIds.length - 1; i++) {
      const a = routeResult.pathIds[i];
      const b = routeResult.pathIds[i + 1];
      set.add(`${a}->${b}`);
      set.add(`${b}->${a}`);
    }
    return set;
  }, [routeResult]);

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100">
      {/* Top Mode Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-900/90 border border-cyan-400/30">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-cyan-200">
              PREDICTIVE ROUTE OPTIMIZATION &amp; MULTI-CONTINENT VRP MATRICES
            </div>
            <div className="text-[11px] text-slate-400">
              Real-Time Traffic · Global Hub VRP Cost Matrices · Intercontinental Fuel &amp; Carbon Calculus
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-black/60 p-1 rounded-xl border border-white/10 overflow-x-auto">
          <button
            type="button"
            onClick={() => setViewMode('driver')}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'driver' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" /> Driver Turn-by-Turn
          </button>
          <button
            type="button"
            onClick={() => setViewMode('fleet')}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'fleet' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5" /> Fleet Load Balancing
          </button>
          <button
            type="button"
            onClick={() => setViewMode('vrp-matrix')}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'vrp-matrix' ? 'bg-fuchsia-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" /> Multi-Continent VRP Matrix
          </button>
          <button
            type="button"
            onClick={() => setViewMode('api')}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'api' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" /> REST API
          </button>
        </div>
      </div>

      {/* Shared Traffic & Historical Window Controls */}
      {viewMode !== 'vrp-matrix' && (
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">HISTORICAL TIME WINDOW</label>
              <select
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value as TimeWindowId)}
                className="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
              >
                {TIME_WINDOWS.map((tw) => (
                  <option key={tw.id} value={tw.id}>
                    {tw.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                LIVE TRAFFIC FLUX ({globalTraffic.toFixed(1)}x)
              </label>
              <input
                type="range"
                min={0.7}
                max={2.6}
                step={0.1}
                value={globalTraffic}
                onChange={(e) => setGlobalTraffic(parseFloat(e.target.value))}
                className="w-full mt-2 accent-cyan-400 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">CONGESTED CORRIDOR INCIDENT</label>
              <select
                value={jammedCorridor}
                onChange={(e) => setJammedCorridor(e.target.value)}
                className="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
              >
                <option value="NONE">None (Baseline Traffic)</option>
                <option value="W1->W5">US-101 South (W1 ↔ W5)</option>
                <option value="W3->W7">I-80 East Span (W3 ↔ W7)</option>
                <option value="W4->W5">I-280 Bypass (W4 ↔ W5)</option>
                <option value="W6->W8">Harbor Causeway (W6 ↔ W8)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                INCIDENT SEVERITY ({jamMultiplier.toFixed(1)}x)
              </label>
              <input
                type="range"
                min={1.4}
                max={3.5}
                step={0.1}
                disabled={jammedCorridor === 'NONE'}
                value={jamMultiplier}
                onChange={(e) => setJamMultiplier(parseFloat(e.target.value))}
                className="w-full mt-2 accent-amber-400 cursor-pointer disabled:opacity-40"
              />
            </div>
          </div>

          {viewMode === 'driver' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-white/10 items-end">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">ORIGIN DEPOT / HUB</label>
                <select
                  value={startId}
                  onChange={(e) => setStartId(e.target.value)}
                  className="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
                >
                  {waypoints.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id} · {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">DESTINATION STOP</label>
                <select
                  value={endId}
                  onChange={(e) => setEndId(e.target.value)}
                  className="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
                >
                  {waypoints.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id} · {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  VEHICLE PAYLOAD ({payloadKg} kg)
                </label>
                <input
                  type="range"
                  min={100}
                  max={3500}
                  step={50}
                  value={payloadKg}
                  onChange={(e) => setPayloadKg(parseInt(e.target.value, 10))}
                  className="w-full mt-2 accent-emerald-400 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  ECO-FUEL PRIORITY ({fuelWeight.toFixed(1)}x)
                </label>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={fuelWeight}
                  onChange={(e) => setFuelWeight(parseFloat(e.target.value))}
                  className="w-full mt-2 accent-amber-400 cursor-pointer"
                />
              </div>
              <button
                type="button"
                disabled={routeLoading}
                onClick={() => void runRouteOptimization()}
                className="w-full py-2 px-3 rounded-xl bg-cyan-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${routeLoading ? 'animate-spin' : ''}`} />
                Compute Route
              </button>
            </div>
          )}

          {viewMode === 'fleet' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-[11px] text-slate-400">
                Capacitated fleet rebalancing across {fleet.length} vehicles and {orders.length} active delivery orders.
              </span>
              <button
                type="button"
                disabled={fleetLoading}
                onClick={() => void runFleetBalancing()}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fleetLoading ? 'animate-spin' : ''}`} />
                Rebalance Fleet Loads
              </button>
            </div>
          )}
        </div>
      )}

      {routeError && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200">{routeError}</div>
      )}

      {/* VIEW 1: DRIVER TURN-BY-TURN GUIDANCE */}
      {viewMode === 'driver' && routeResult && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-cyan-400" /> ROUTE DISTANCE
              </div>
              <div className="text-xl font-bold text-cyan-300 mt-1">{routeResult.totalDistanceKm} km</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Eco-speed target: {routeResult.calculusSensitivity.optimalEcoSpeedKmh} km/h
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-400" /> PREDICTIVE ETA
              </div>
              <div className="text-xl font-bold text-emerald-300 mt-1">{routeResult.estimatedTimeMinutes} min</div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Hist: {routeResult.historicalBaselineMinutes}m · Δ{' '}
                <span className={routeResult.timeDeltaMinutes > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                  {routeResult.timeDeltaMinutes >= 0 ? '+' : ''}
                  {routeResult.timeDeltaMinutes}m
                </span>{' '}
                · P95 +{routeResult.p95RiskBufferMinutes}m
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                <Fuel className="w-3.5 h-3.5 text-amber-400" /> FUEL CONSUMPTION
              </div>
              <div className="text-xl font-bold text-amber-300 mt-1">{routeResult.fuelConsumptionLiters} L</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Payload: {routeResult.payloadKg} kg · CO₂ {routeResult.carbonEmissionKg} kg
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-fuchsia-400" /> CALCULUS CONFIDENCE
              </div>
              <div className="text-xl font-bold text-fuchsia-300 mt-1">
                {(routeResult.calculusConfidence * 100).toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Hessian cond κ ≈ {routeResult.calculusSensitivity.conditionEstimate}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-200">CORRIDOR GRAPH &amp; ACTIVE PATH</span>
                <span className="text-[10px] text-slate-400">{routeResult.pathIds.join(' → ')}</span>
              </div>

              <svg viewBox="0 0 520 250" className="w-full h-56 rounded-xl bg-slate-950 border border-white/10">
                {uniqueCorridors.map((edge) => {
                  const p1 = svgCoords.get(edge.from);
                  const p2 = svgCoords.get(edge.to);
                  if (!p1 || !p2) return null;
                  const fwd = `${edge.from}->${edge.to}`;
                  const rev = `${edge.to}->${edge.from}`;
                  const isActive = activeEdgeSet.has(fwd);
                  const isJammed = jammedCorridor === fwd || jammedCorridor === rev;
                  const stroke = isActive ? '#22d3ee' : isJammed ? '#f43f5e' : '#334155';
                  return (
                    <g key={fwd}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={stroke}
                        strokeWidth={isActive ? 3.5 : isJammed ? 2.5 : 1.5}
                        strokeDasharray={isJammed && !isActive ? '5 4' : undefined}
                      />
                    </g>
                  );
                })}
                {waypoints.map((wp) => {
                  const pos = svgCoords.get(wp.id);
                  if (!pos) return null;
                  const inPath = routeResult.pathIds.includes(wp.id);
                  const isEndpoint = wp.id === startId || wp.id === endId;
                  return (
                    <g key={wp.id}>
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={isEndpoint ? 11 : inPath ? 9 : 7}
                        fill={isEndpoint ? '#10b981' : inPath ? '#06b6d4' : '#1e293b'}
                        stroke={inPath ? '#ecfeff' : '#64748b'}
                        strokeWidth={1.8}
                      />
                      <text
                        x={pos.x}
                        y={pos.y + 3.5}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="bold"
                        fill={inPath ? '#020617' : '#cbd5e1'}
                      >
                        {wp.id}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="p-3 rounded-xl bg-slate-950/90 border border-white/10 space-y-2 tabular-nums">
                <div className="text-[10px] font-bold text-fuchsia-300">
                  JACOBIAN GRADIENT ∇J &amp; 3×3 HESSIAN CURVATURE MATRIX
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div className="p-1.5 rounded bg-black/60 border border-white/5">
                    <div className="text-slate-400">∂J / ∂v</div>
                    <div className="text-cyan-200 font-bold">
                      {routeResult.calculusSensitivity.jacobianGradient.dJ_dVelocity}
                    </div>
                  </div>
                  <div className="p-1.5 rounded bg-black/60 border border-white/5">
                    <div className="text-slate-400">∂J / ∂ρ (traffic)</div>
                    <div className="text-amber-200 font-bold">
                      {routeResult.calculusSensitivity.jacobianGradient.dJ_dTraffic}
                    </div>
                  </div>
                  <div className="p-1.5 rounded bg-black/60 border border-white/5">
                    <div className="text-slate-400">∂J / ∂m (kg)</div>
                    <div className="text-emerald-200 font-bold">
                      {routeResult.calculusSensitivity.jacobianGradient.dJ_dPayloadKg}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleSyncRouteToLake()}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Sync Encrypted Manifest to Data Lake (QC-LDPC)
                </button>
                {syncNotice && <div className="text-[10px] text-emerald-300">{syncNotice}</div>}
              </div>
            </div>

            <div className="lg:col-span-7 p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-200 flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-emerald-400" /> TURN-BY-TURN DRIVER GUIDANCE ({routeResult.turnByTurnSteps.length} STEPS)
                </span>
                <span className="text-[10px] text-slate-400">Window: {routeResult.timeWindow}</span>
              </div>

              <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
                {routeResult.turnByTurnSteps.map((step: TurnByTurnStep) => (
                  <div
                    key={step.stepIndex}
                    className="p-3 rounded-xl bg-slate-900/90 border border-white/10 flex items-start gap-3"
                  >
                    <div className="p-2 rounded-lg bg-black/60 border border-white/10 shrink-0 mt-0.5">
                      <ManeuverIcon maneuver={step.maneuver} />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-white text-xs">
                          {step.stepIndex}. {step.instruction}
                        </span>
                        {step.maneuver !== 'ARRIVE' && (
                          <span
                            className={`text-[10px] font-bold ${
                              step.trafficLevel === 'SEVERE'
                                ? 'text-rose-300'
                                : step.trafficLevel === 'HEAVY'
                                  ? 'text-amber-300'
                                  : step.trafficLevel === 'MODERATE'
                                    ? 'text-cyan-300'
                                    : 'text-emerald-300'
                            }`}
                          >
                            {step.trafficLevel} ({step.congestionFactor}x)
                          </span>
                        )}
                      </div>
                      {step.maneuver !== 'ARRIVE' && (
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {step.distanceKm} km · Eco {step.recommendedSpeedKmh} km/h · ETA {step.liveEtaMinutes}m · Fuel{' '}
                          {step.fuelLiters} L · Brg {step.bearingDegrees}°
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: FLEET MANAGER LOAD BALANCING */}
      {viewMode === 'fleet' && fleetResult && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-emerald-400/30">
              <div className="text-[10px] text-slate-400">LOAD BALANCE SCORE</div>
              <div className="text-xl font-bold text-emerald-300 mt-1">
                {fleetResult.fleetKpis.loadBalanceIndex}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Spread σ = {fleetResult.fleetKpis.utilizationStdDevPct}% · {fleetResult.fleetKpis.rebalanceSwapsPerformed}{' '}
                swaps
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400">AVG FLEET UTILIZATION</div>
              <div className="text-xl font-bold text-cyan-300 mt-1">
                {fleetResult.fleetKpis.avgUtilizationPct}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {fleetResult.fleetKpis.totalOrdersAssigned}/{fleetResult.fleetKpis.totalOrdersRequested} orders assigned
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400">TOTAL FLEET FUEL</div>
              <div className="text-xl font-bold text-amber-300 mt-1">{fleetResult.fleetKpis.totalFuelLiters} L</div>
              <div className="text-[10px] text-emerald-300 mt-0.5">
                ~{fleetResult.fleetKpis.estimatedFuelSavingsPct}% saved vs unoptimized
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10">
              <div className="text-[10px] text-slate-400">FLEET DISTANCE &amp; CO₂</div>
              <div className="text-xl font-bold text-fuchsia-300 mt-1">
                {fleetResult.fleetKpis.totalDistanceKm} km
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {fleetResult.fleetKpis.totalCarbonKg} kg CO₂ total
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {fleetResult.vehicles.map((vp) => {
              const isExpanded = expandedVehicleId === vp.vehicleId;
              const utilColor =
                vp.weightUtilizationPct > 90
                  ? 'bg-amber-400'
                  : vp.weightUtilizationPct > 55
                    ? 'bg-emerald-400'
                    : 'bg-cyan-400';
              return (
                <div
                  key={vp.vehicleId}
                  className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-cyan-200">{vp.vehicleName}</div>
                      <div className="text-[10px] text-slate-400">
                        {vp.vehicleId} · Driver: {vp.driverName} · Depot {vp.depotId}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-300 tabular-nums shrink-0">
                      {vp.slaBreaches === 0 ? 'SLA OK' : `${vp.slaBreaches} SLA RISK`}
                    </span>
                  </div>

                  <div className="space-y-1.5 tabular-nums">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-400">Payload Load</span>
                      <span className="text-white font-bold">
                        {vp.totalWeightKg} / {vp.maxPayloadKg} kg ({vp.weightUtilizationPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full ${utilColor}`} style={{ width: `${Math.min(100, vp.weightUtilizationPct)}%` }} />
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-300 flex flex-wrap items-center gap-1">
                    {vp.stopSequence.map((s, idx) => (
                      <span key={`${s}-${idx}`} className="flex items-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-cyan-200">{s}</span>
                        {idx < vp.stopSequence.length - 1 && <ArrowRight className="w-3 h-3 text-slate-500" />}
                      </span>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedVehicleId(isExpanded ? null : vp.vehicleId)}
                    className="mt-auto py-1.5 px-3 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-cyan-200 font-bold cursor-pointer text-[11px]"
                  >
                    {isExpanded ? 'Hide Driver Manifest' : `Inspect Driver Manifest (${vp.turnByTurnManifest.length} steps)`}
                  </button>

                  {isExpanded && (
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pt-2 border-t border-white/10">
                      {vp.turnByTurnManifest.map((st) => (
                        <div key={st.stepIndex} className="text-[10px] p-2 rounded bg-slate-900/90 border border-white/5">
                          <div className="text-white font-semibold">
                            {st.stepIndex}. {st.instruction}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Delivery Orders */}
          <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-200">DELIVERY ORDER QUEUE ({orders.length} ORDERS)</span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={newStopId}
                  onChange={(e) => setNewStopId(e.target.value)}
                  className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-white"
                >
                  {waypoints.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newCustomer}
                  onChange={(e) => setNewCustomer(e.target.value)}
                  placeholder="Consignee"
                  className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-white w-32"
                />
                <input
                  type="number"
                  min={50}
                  max={2500}
                  step={50}
                  value={newWeightKg}
                  onChange={(e) => setNewWeightKg(parseInt(e.target.value, 10) || 200)}
                  className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-white w-20 tabular-nums"
                />
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as DeliveryOrder['priority'])}
                  className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-white"
                >
                  <option value="standard">standard</option>
                  <option value="express">express</option>
                  <option value="cold_chain">cold_chain</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddOrder}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Order
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {orders.map((o) => (
                <div
                  key={o.orderId}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-white/10 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {o.orderId} → {o.stopId} · {o.customer}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {o.weightKg} kg · {o.priority} · SLA {o.slaMinutes}m
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveOrder(o.orderId)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: MULTI-CONTINENT VRP COST MATRICES & FUEL CONSUMPTION */}
      {viewMode === 'vrp-matrix' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-black/75 border border-fuchsia-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/30 text-fuchsia-300">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-fuchsia-200">
                    MULTI-CONTINENT VEHICLE ROUTING PROBLEM (VRP) &amp; FUEL MATRICES
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Global Intercontinental Hubs · Distance, Travel Time, Fuel Consumption &amp; Carbon Intensity Matrices
                  </div>
                </div>
              </div>

              {/* Transport Mode Toggle */}
              <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-white/15">
                <button
                  type="button"
                  onClick={() => setVrpMode('air_freight')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    vrpMode === 'air_freight' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Air Freight
                </button>
                <button
                  type="button"
                  onClick={() => setVrpMode('oceanic_cargo')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    vrpMode === 'oceanic_cargo' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Oceanic Cargo
                </button>
                <button
                  type="button"
                  onClick={() => setVrpMode('intermodal')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    vrpMode === 'intermodal' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Intermodal Freight
                </button>
              </div>
            </div>

            {/* Metric Selector Tabs */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setVrpMetricView('distance')}
                className={`px-3 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                  vrpMetricView === 'distance' ? 'bg-cyan-500/20 border border-cyan-400 text-cyan-200' : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Distance Matrix (km)
              </button>
              <button
                type="button"
                onClick={() => setVrpMetricView('time')}
                className={`px-3 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                  vrpMetricView === 'time' ? 'bg-emerald-500/20 border border-emerald-400 text-emerald-200' : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Travel Time (hours)
              </button>
              <button
                type="button"
                onClick={() => setVrpMetricView('fuel')}
                className={`px-3 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                  vrpMetricView === 'fuel' ? 'bg-amber-500/20 border border-amber-400 text-amber-200' : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Fuel Consumption (L)
              </button>
              <button
                type="button"
                onClick={() => setVrpMetricView('carbon')}
                className={`px-3 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                  vrpMetricView === 'carbon' ? 'bg-fuchsia-500/20 border border-fuchsia-400 text-fuchsia-200' : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Carbon Emissions (kg CO₂)
              </button>
            </div>

            {vrpLoading ? (
              <div className="py-12 text-center text-slate-400">Computing global VRP matrices across continents...</div>
            ) : vrpData ? (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-xl border border-white/15 bg-slate-950">
                  <table className="w-full text-left border-collapse text-[11px] tabular-nums">
                    <thead>
                      <tr className="border-b border-white/15 bg-white/5 text-cyan-300">
                        <th className="p-2.5 font-bold sticky left-0 bg-slate-950 z-10 border-r border-white/10">
                          Global Hub
                        </th>
                        {vrpData.nodeIds.map((id) => (
                          <th key={id} className="p-2.5 font-bold text-center border-r border-white/10 whitespace-nowrap">
                            {id}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {vrpData.nodeIds.map((rowId, i) => {
                        const matrixValues =
                          vrpMetricView === 'distance'
                            ? vrpData.distanceMatrixKm
                            : vrpMetricView === 'time'
                              ? vrpData.timeMatrixHours
                              : vrpMetricView === 'fuel'
                                ? vrpData.fuelConsumptionLiters
                                : vrpData.carbonEmissionKg;

                        return (
                          <tr key={rowId} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                            <td className="p-2.5 font-bold text-cyan-200 sticky left-0 bg-slate-950 z-10 border-r border-white/10 whitespace-nowrap">
                              {rowId} · {vrpData.nodeNames[i].split(' ')[0]}
                            </td>
                            {vrpData.nodeIds.map((colId, j) => {
                              const val = matrixValues[i][j];
                              return (
                                <td
                                  key={colId}
                                  className={`p-2.5 text-center border-r border-white/5 ${
                                    i === j ? 'text-slate-600 bg-white/2' : 'text-slate-200'
                                  }`}
                                >
                                  {i === j ? '—' : val.toLocaleString()}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400">ACTIVE TRANSPORT MODE</div>
                    <div className="text-sm font-bold text-cyan-300 mt-1 uppercase">{vrpData.transportMode}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Global VRP Hub Count: {vrpData.nodeIds.length}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400">MATRIX TIMESTAMP</div>
                    <div className="text-xs font-bold text-emerald-300 mt-1">{vrpData.computedAt}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Great-Circle Haversine Formula</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                    <div className="text-[10px] text-slate-400">OPTIMIZATION ENGINE</div>
                    <div className="text-xs font-bold text-fuchsia-300 mt-1">Multi-Continent VRP Active</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Ready for vehicle routing integration</div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* VIEW 4: LIVE REST API CONTRACT */}
      {viewMode === 'api' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-cyan-200 font-bold">
              <span>POST /api/logistics/optimize-route</span>
              <span className="text-[10px] text-emerald-300">LIVE</span>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 border border-white/10 text-[10px] text-cyan-100 overflow-auto max-h-80">
              {JSON.stringify(routeResult, null, 2)}
            </pre>
          </div>

          <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-emerald-200 font-bold">
              <span>POST /api/logistics/fleet-balance</span>
              <span className="text-[10px] text-emerald-300">LIVE</span>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 border border-white/10 text-[10px] text-emerald-100 overflow-auto max-h-80">
              {JSON.stringify(fleetResult?.fleetKpis || null, null, 2)}
            </pre>
          </div>

          <div className="p-4 rounded-2xl bg-black/75 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-fuchsia-200 font-bold">
              <span>POST /api/logistics/vrp-matrix</span>
              <span className="text-[10px] text-emerald-300">LIVE</span>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 border border-white/10 text-[10px] text-fuchsia-100 overflow-auto max-h-80">
              {JSON.stringify(vrpData ? { mode: vrpData.transportMode, nodes: vrpData.nodeIds, computedAt: vrpData.computedAt } : null, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
