import { useEffect } from 'react';
import {
  Headphones,
  Mic,
  Minimize2,
  Radio,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SOUND_BANK_963HZ } from '../audio/fmAudioEngine';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { useModularPacking } from '../hooks/useModularPacking';
import type { CornerZone } from '../utils/modularPacking';

const CORNERS: { zone: CornerZone; label: string }[] = [
  { zone: 'top-left', label: 'TL' },
  { zone: 'top-right', label: 'TR' },
  { zone: 'bottom-left', label: 'BL' },
  { zone: 'bottom-right', label: 'BR' },
];

export function FmTransceiverOverlay() {
  const {
    audioActive,
    frequencyMHz,
    fineTuneKhz,
    soundBankHz,
    transmitting,
    txSource,
    loopback,
    sinkVolume,
    audioSinks,
    selectedSinkId,
    peers,
    matchedPeersCount,
    rtcChannelCount,
    activateAudio,
    setFrequencyMHz,
    setFineTuneKhz,
    setSoundBankBusHz,
    stepFrequency,
    toggleTransmit,
    setTxSource,
    toggleLoopback,
    setSinkVolume,
    selectAudioSink,
  } = useP2PAudioFM();

  const { getPanelLayout, togglePanel, doubleClickExpand, setPanelMode, setPanelCorner } =
    useModularPacking();

  const panelLayout = getPanelLayout('fm-transceiver');
  const isMinimized = panelLayout.mode === 'minimized';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === '[') {
        stepFrequency(-0.1);
      } else if (e.key === ']') {
        stepFrequency(0.1);
      } else if (e.key.toLowerCase() === 't') {
        void toggleTransmit();
      } else if (e.key.toLowerCase() === 'h') {
        togglePanel('fm-transceiver');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepFrequency, toggleTransmit, togglePanel]);

  if (isMinimized) {
    const { x, y, width, height } = panelLayout.iconRect;
    return (
      <button
        type="button"
        onClick={() => togglePanel('fm-transceiver')}
        onDoubleClick={() => doubleClickExpand('fm-transceiver')}
        style={{ left: x, top: y, width, height }}
        title={`FM P2P Transceiver · ${frequencyMHz.toFixed(1)} MHz (H to toggle)`}
        aria-label="Open FM P2P Transceiver"
        className={`fixed z-30 flex items-center justify-center rounded-xl bg-black/80 border transition-all duration-300 backdrop-blur-md cursor-pointer ${
          transmitting
            ? 'border-fuchsia-400/70 text-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.3)]'
            : 'border-cyan-500/40 text-cyan-300 hover:text-white hover:border-cyan-400 shadow-[0_0_14px_rgba(6,182,212,0.2)]'
        } ${
          panelLayout.iconDoorOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <Radio className="w-4 h-4" />
      </button>
    );
  }

  const { x, y, width } = panelLayout.rect;

  return (
    <div
      style={{ left: x, top: y, maxWidth: width }}
      onDoubleClick={() => doubleClickExpand('fm-transceiver')}
      className="fixed z-30 flex flex-wrap items-center gap-2 px-3 py-2 rounded-2xl bg-black/85 border border-white/15 backdrop-blur-xl shadow-[0_0_30px_rgba(0,0,0,0.9)] text-xs text-white/90 select-none transition-all duration-200"
    >
      {/* Audio Sink Power */}
      <button
        type="button"
        onClick={() => {
          void activateAudio();
        }}
        title="Activate Audio Sink"
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-colors whitespace-nowrap ${
          audioActive
            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
            : 'bg-white/5 border-white/10 text-white/70 hover:text-white hover:border-white/30'
        }`}
      >
        <Headphones className="w-3.5 h-3.5" />
        <span className="font-mono tracking-tight">SINK</span>
      </button>

      {/* FM Frequency Dial */}
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10">
        <button
          type="button"
          onClick={() => stepFrequency(-0.1)}
          className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/70 hover:text-white font-mono"
          title="Tune Down 0.1 MHz ([)"
        >
          -
        </button>
        <span className="font-mono text-sm font-semibold tabular-nums text-cyan-300 min-w-[68px] text-center">
          {frequencyMHz.toFixed(1)} MHz
        </span>
        <button
          type="button"
          onClick={() => stepFrequency(0.1)}
          className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/70 hover:text-white font-mono"
          title="Tune Up 0.1 MHz (])"
        >
          +
        </button>
        <input
          type="range"
          min={87.5}
          max={108.0}
          step={0.1}
          value={frequencyMHz}
          onChange={(e) => setFrequencyMHz(parseFloat(e.target.value))}
          aria-label="FM Carrier Frequency MHz"
          className="w-20 sm:w-28 accent-cyan-400 cursor-pointer"
        />
      </div>

      {/* FM Transmit Toggle */}
      <button
        type="button"
        onClick={() => {
          void toggleTransmit();
        }}
        title="Toggle FM Transmit (T)"
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-colors whitespace-nowrap ${
          transmitting
            ? 'bg-fuchsia-500/25 border-fuchsia-400/60 text-fuchsia-200'
            : 'bg-white/5 border-white/10 text-white/70 hover:text-white hover:border-white/30'
        }`}
      >
        <Radio className="w-3.5 h-3.5" />
        <span className="font-mono tracking-tight">TX</span>
      </button>

      {/* TX Source Selector: Nexus Synth vs Live Mic */}
      <div className="flex items-center rounded-xl bg-white/5 border border-white/10 p-0.5">
        <button
          type="button"
          onClick={() => {
            void setTxSource('synth');
          }}
          title="Nexus Quantum FM Synth Source"
          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
            txSource === 'synth'
              ? 'bg-white/15 text-cyan-200'
              : 'text-white/55 hover:text-white'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          <span className="font-mono">SYNTH</span>
        </button>
        <button
          type="button"
          onClick={() => {
            void setTxSource('mic');
          }}
          title="Live Microphone Input"
          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
            txSource === 'mic'
              ? 'bg-white/15 text-fuchsia-200'
              : 'text-white/55 hover:text-white'
          }`}
        >
          <Mic className="w-3 h-3" />
          <span className="font-mono">MIC</span>
        </button>
      </div>

      {/* Local FM Loopback Monitor */}
      <button
        type="button"
        onClick={() => {
          void toggleLoopback();
        }}
        title="Monitor Local FM TX in Sink"
        className={`p-1.5 rounded-xl border transition-colors ${
          loopback
            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            : 'bg-white/5 border-white/10 text-white/50 hover:text-white'
        }`}
      >
        {loopback ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
      </button>

      {/* Sink Volume */}
      <input
        type="range"
        min={0}
        max={1.2}
        step={0.05}
        value={sinkVolume}
        onChange={(e) => setSinkVolume(parseFloat(e.target.value))}
        aria-label="Audio Sink Gain"
        title="Audio Sink Gain"
        className="w-14 accent-emerald-400 cursor-pointer"
      />

      {/* Physical Audio Output Sink Picker */}
      {audioSinks.length > 0 && (
        <select
          value={selectedSinkId}
          onChange={(e) => {
            void selectAudioSink(e.target.value);
          }}
          aria-label="Audio Output Sink Device"
          className="max-w-[120px] bg-black/80 border border-white/15 rounded-xl px-2 py-1 text-[11px] text-white/80 focus:outline-none focus:border-cyan-400/50"
        >
          {audioSinks.map((sink) => (
            <option key={sink.deviceId} value={sink.deviceId}>
              {sink.label}
            </option>
          ))}
        </select>
      )}

      {/* FM Fine Tuning (-50..+50 kHz) & 963 Hz Sound Bank Channel Bus */}
      <div
        className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/5 border border-white/10"
        title="FM Fine Tuning (-50 to +50 kHz) & 963 Hz Sound Bank Bus"
      >
        <span className="font-mono text-[10px] text-amber-300 tabular-nums whitespace-nowrap">
          {fineTuneKhz >= 0 ? `+${fineTuneKhz}` : fineTuneKhz}kHz
        </span>
        <input
          type="range"
          min={-50}
          max={50}
          step={1}
          value={fineTuneKhz}
          onChange={(e) => setFineTuneKhz(parseInt(e.target.value, 10))}
          aria-label="FM Fine Tuning kHz"
          className="w-14 accent-amber-400 cursor-pointer"
        />
        <select
          value={soundBankHz}
          onChange={(e) => setSoundBankBusHz(parseFloat(e.target.value))}
          aria-label="963 Hz Sound Bank Channel Bus"
          className="bg-black/80 border border-amber-400/30 rounded-lg px-1.5 py-0.5 text-[10px] font-mono text-amber-200 focus:outline-none"
        >
          {SOUND_BANK_963HZ.map((hz, i) => (
            <option key={hz} value={hz}>
              B{i.toString().padStart(2, '0')} {hz}Hz
            </option>
          ))}
        </select>
      </div>

      {/* P2P Peers & STUN/TURN DataChannel Tunnel Count */}
      <div
        className="flex items-center gap-1 px-2 py-1 rounded-xl bg-white/5 border border-white/10 font-mono text-white/75"
        title="P2P Peers (Matched / Total · Active WebRTC STUN/TURN DataChannels)"
      >
        <Users className="w-3.5 h-3.5 text-cyan-300" />
        <span className="tabular-nums">
          {matchedPeersCount}/{peers.length}
        </span>
        <span className="text-[10px] text-emerald-300/90 tabular-nums">
          DC:{rtcChannelCount}
        </span>
      </div>

      {/* Corner Snap & Minimize Controls */}
      <div className="flex items-center gap-1 ml-auto">
        {CORNERS.map((c) => (
          <button
            key={c.zone}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPanelCorner('fm-transceiver', c.zone);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
              panelLayout.corner === c.zone
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                : 'border-white/10 text-white/50 hover:text-white'
            }`}
            title={`Snap to ${c.zone}`}
          >
            {c.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPanelMode('fm-transceiver', 'minimized')}
          title="Minimize FM Bar to Corner (H)"
          className="p-1.5 rounded-xl text-white/60 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
