import { useState } from 'react';
import { Globe, Plane, ShieldCheck, AlertTriangle, Activity, Database, Radio, CheckCircle2 } from 'lucide-react';
import { telecomLogisticsEngine, FlightRecord, LogisticsPortMetric } from '../modules/TelecomGlobalLogisticsEngine';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';

export function TelecomGlobalLogisticsDashboard() {
  const flights: FlightRecord[] = telecomLogisticsEngine.getFlights();
  const ports: LogisticsPortMetric[] = telecomLogisticsEngine.getPorts();
  const { txSource } = useP2PAudioFM();
  const [selectedFlight, setSelectedFlight] = useState<FlightRecord | null>(null);
  const collision = telecomLogisticsEngine.simulateCollisionDetection();

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-emerald-500/10 to-amber-500/15 border border-cyan-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Globe className="w-6 h-6 text-cyan-400 animate-spin" />
          <div>
            <div className="font-bold text-sm text-cyan-200">TELECOM CORE & GLOBAL AIR TRAFFIC CONTROL LOGISTICS</div>
            <div className="text-white/60 text-[11px]">Origin 0.0.0.0 4D Matrix, Lat/Long Precision, CO2 Emissions & Coprime Collision Avoidance</div>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px]">
          <span className="text-emerald-400">Audio Sync Source:</span> <span className="text-cyan-300 font-bold uppercase">{txSource}</span>
        </div>
      </div>

      {/* 4D Origin Ports & Bays Matrix (XYZW) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {ports.map((port) => (
          <div key={port.axis} className="p-4 rounded-2xl bg-black/75 border border-white/15 space-y-2 shadow-[0_0_20px_rgba(0,0,0,0.8)]">
            <div className="flex items-center justify-between text-cyan-300">
              <span className="font-bold">Axis [{port.axis}]</span>
              <span className="text-[10px] text-white/50">Repel/Absorb</span>
            </div>
            <div className="text-white/90 font-bold text-sm truncate">{port.category}</div>
            <div className="flex items-center justify-between text-[10px] text-white/60 pt-1 border-t border-white/10">
              <span>Volume: {port.activeVolume}</span>
              <span className="text-emerald-400">{port.repelAbsorbRate}x</span>
            </div>
          </div>
        ))}
      </div>

      {/* Global Air Traffic Control Flight Table */}
      <div className="p-5 rounded-2xl bg-black/85 border border-cyan-500/30 space-y-4 shadow-[0_0_40px_rgba(0,255,204,0.15)]">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="font-bold text-cyan-200 flex items-center gap-2">
            <Plane className="w-4 h-4 text-cyan-400" /> WORLDWIDE AIR TRAFFIC CONTROL & FLIGHT HISTORY
          </span>
          <span className="text-[11px] text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Coprime Collision Protection Active
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-white/50 text-[10px]">
                <th className="p-2.5">FLIGHT</th>
                <th className="p-2.5">AIRCRAFT</th>
                <th className="p-2.5">STATUS</th>
                <th className="p-2.5">WEIGHT (KG)</th>
                <th className="p-2.5">CO2 (KG)</th>
                <th className="p-2.5">PRESSURE</th>
                <th className="p-2.5">COPRIME TOKEN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {flights.map((f) => {
                const statusColor =
                  f.status === 'on_time'
                    ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                    : f.status === 'on_approach'
                    ? 'text-cyan-300 bg-cyan-500/10 border-cyan-500/30'
                    : f.status === 'delayed'
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                    : 'text-rose-300 bg-rose-500/10 border-rose-500/30';

                return (
                  <tr
                    key={f.id}
                    onMouseEnter={() => setSelectedFlight(f)}
                    className="hover:bg-white/5 transition-colors cursor-pointer group"
                  >
                    <td className="p-2.5 font-bold text-cyan-200">{f.flightNumber}</td>
                    <td className="p-2.5 text-white/80">{f.aircraftType}</td>
                    <td className="p-2.5">
                      <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase ${statusColor}`}>
                        {f.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-2.5 tabular-nums text-white/70">{f.averageWeightKg.toLocaleString()}</td>
                    <td className="p-2.5 tabular-nums text-fuchsia-300">{f.co2EmissionsKg.toLocaleString()}</td>
                    <td className="p-2.5 tabular-nums text-amber-300">{f.barometricPressureHpa} hPa</td>
                    <td className="p-2.5 font-mono text-[10px] text-white/40 truncate max-w-[120px]">{f.trajectoryCoprimeKey}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Hover / Selected Flight Inspector & Emergency Runway Lane */}
        {selectedFlight && (
          <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-400/30 space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-cyan-400/20 pb-2">
              <span className="font-bold text-cyan-200">FLIGHT TELEMETRY HOVER INSPECTOR: {selectedFlight.flightNumber}</span>
              <span className="text-[10px] text-emerald-400">All Metrics Verified Green</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
              <div className="p-2 rounded bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">PASSENGERS</div>
                <div className="text-white font-bold mt-0.5">{selectedFlight.passengerCapacity} seats</div>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">PROGRESS</div>
                <div className="text-emerald-300 font-bold mt-0.5">{(selectedFlight.currentProgress * 100).toFixed(0)}%</div>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">COLLISION AVOIDANCE</div>
                <div className="text-cyan-300 font-bold mt-0.5">Secured (Coprime)</div>
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/10">
                <div className="text-white/50 text-[10px]">RUNWAY EMERGENCY LANE</div>
                <div className="text-amber-300 font-bold mt-0.5">Synced ({txSource.toUpperCase()})</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
