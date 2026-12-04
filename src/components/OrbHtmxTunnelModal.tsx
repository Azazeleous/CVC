import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  ExternalLink,
  Layers,
  Radio,
  Satellite,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useP2PAudioFM } from '../hooks/useP2PAudioFM';
import { HashOrbRecord, nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';

export function OrbHtmxTunnelModal() {
  const {
    rtcChannelCount,
    peers,
    satcomChatMessages,
    lastTunnelEvent,
    sendSatcomChat,
    sendNodeTunnel,
  } = useP2PAudioFM();

  const [hoveredOrb, setHoveredOrb] = useState<HashOrbRecord | null>(() =>
    nexusNodeTunnelBus.getHoveredOrb()
  );
  const [selectedOrb, setSelectedOrb] = useState<HashOrbRecord | null>(() =>
    nexusNodeTunnelBus.getSelectedOrb()
  );
  const [chatText, setChatText] = useState('');
  const [activeTab, setActiveTab] = useState<'canvas' | 'chat'>('canvas');

  useEffect(() => {
    return nexusNodeTunnelBus.subscribe(() => {
      setHoveredOrb(nexusNodeTunnelBus.getHoveredOrb());
      setSelectedOrb(nexusNodeTunnelBus.getSelectedOrb());
    });
  }, []);

  // Receive HTMX 4.0 Canvas iframe postMessage triggers and bridge out to WebRTC STUN/TURN + WS SHA-256 Tunnel
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.type !== 'nexus:htmx-orb-tunnel') return;
      const orb = nexusNodeTunnelBus.getOrb(Number(d.orbId));
      if (!orb) return;
      sendNodeTunnel(orb.orbId, orb.beadIndex, orb.satcomId, {
        source: 'htmx4-canvas-iframe',
        action: d.action,
        soundBankHz: orb.soundBankHz,
        collisionGate: orb.collisionGate,
        fmAttunement: orb.fmAttunement,
      });
      sendSatcomChat(
        orb.satcomId,
        orb.orbId,
        orb.beadIndex,
        `[HTMX 4.0 TELE-TUNNEL] ${d.action} via ${orb.soundBankHz.toFixed(0)}Hz bus -> ${orb.satcomId}`
      );
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendNodeTunnel, sendSatcomChat]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedOrb) {
        nexusNodeTunnelBus.selectOrb(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedOrb]);

  const handleLaunchDataUrlRefresh = () => {
    nexusNodeTunnelBus.refreshSelectedOrbDataUrl();
    setActiveTab('canvas');
    if (selectedOrb) {
      sendNodeTunnel(selectedOrb.orbId, selectedOrb.beadIndex, selectedOrb.satcomId, {
        action: 'data-url-object-launch',
        hash: selectedOrb.hash,
      });
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrb || !chatText.trim()) return;
    sendSatcomChat(selectedOrb.satcomId, selectedOrb.orbId, selectedOrb.beadIndex, chatText);
    setChatText('');
  };

  return (
    <>
      {/* Hover Terminal Telemetry Equivalence HUD */}
      {hoveredOrb && !selectedOrb && (
        <div
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,540px)] pointer-events-none px-3.5 py-2.5 rounded-xl bg-black/90 border border-cyan-400/50 backdrop-blur-xl shadow-[0_0_24px_rgba(6,182,212,0.28)] font-mono text-[11px] text-slate-200"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/10">
            <span className="text-cyan-300 font-bold">
              ORB #{hoveredOrb.orbId} &larr; BEAD #{hoveredOrb.beadIndex} ({hoveredOrb.coaxialCluster.toUpperCase()} L{hoveredOrb.coaxialDepth})
            </span>
            <span className="text-amber-300">
              {hoveredOrb.soundBankHz.toFixed(2)}Hz · {hoveredOrb.satcomId}
            </span>
          </div>
          <div className="text-amber-300/90 truncate">BEFORE: {hoveredOrb.beforeDesc}</div>
          <div className="text-emerald-300/95 truncate">AFTER: {hoveredOrb.afterDesc}</div>
          <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
            <span>
              Gate {(hoveredOrb.collisionGate * 100).toFixed(0)}% · FM {(hoveredOrb.fmAttunement * 100).toFixed(0)}%
            </span>
            <span className="text-cyan-400">Click orb to launch HTMX 4.0 Data URL &amp; SATCOM Tunnel</span>
          </div>
        </div>
      )}

      {/* Selected Orb HTMX 4.0 Data URL Iframe + Bidirectional SATCOM Chat Modal */}
      {selectedOrb && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => nexusNodeTunnelBus.selectOrb(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#040811] border border-cyan-500/45 shadow-[0_0_48px_rgba(6,182,212,0.28)] overflow-hidden font-mono text-xs text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-slate-950/90 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <Satellite className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="font-bold text-cyan-200 truncate">
                  ORB #{selectedOrb.orbId} · BEAD #{selectedOrb.beadIndex} &harr; {selectedOrb.satcomId}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px]">
                  <ShieldCheck className="w-3 h-3" />
                  SHA-256 TLS + STUN/TURN ({rtcChannelCount} DC / {peers.length}P)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('canvas')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    activeTab === 'canvas'
                      ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  HTMX 4.0 Canvas
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    activeTab === 'chat'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  SATCOM Chat ({satcomChatMessages.length})
                </button>
                <button
                  type="button"
                  onClick={() => nexusNodeTunnelBus.selectOrb(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Close Orb HTMX Tunnel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Clickable Before / After Description Launcher Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-4 py-2.5 bg-slate-900/60 border-b border-white/10">
              <button
                type="button"
                onClick={handleLaunchDataUrlRefresh}
                className="text-left p-2 rounded-xl bg-amber-500/10 border border-amber-400/30 hover:border-amber-300 transition-colors cursor-pointer"
                title="Click description to render Data URL HTMX 4.0 object"
              >
                <div className="flex items-center justify-between text-[10px] text-amber-300 mb-0.5">
                  <span>BEFORE DESCRIPTION (CLICK TO RENDER DATA URL)</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
                <div className="text-amber-100/90 text-[11px] line-clamp-2">
                  {selectedOrb.beforeDesc}
                </div>
              </button>
              <button
                type="button"
                onClick={handleLaunchDataUrlRefresh}
                className="text-left p-2 rounded-xl bg-emerald-500/10 border border-emerald-400/30 hover:border-emerald-300 transition-colors cursor-pointer"
                title="Click description to refresh HTMX 4.0 Data URL canvas"
              >
                <div className="flex items-center justify-between text-[10px] text-emerald-300 mb-0.5">
                  <span>AFTER DESCRIPTION ({selectedOrb.soundBankHz.toFixed(2)} Hz BUS)</span>
                  <Layers className="w-3 h-3" />
                </div>
                <div className="text-emerald-100/90 text-[11px] line-clamp-2">
                  {selectedOrb.afterDesc}
                </div>
              </button>
            </div>

            {/* Body: HTMX 4.0 Data URL Iframe or Bidirectional SATCOM Chat */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
              {activeTab === 'canvas' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="truncate max-w-full">
                      data:text/html · Depth L{selectedOrb.coaxialDepth} ({selectedOrb.coaxialCluster}) · Topo {selectedOrb.topographyOpacityPercentile.toFixed(1)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        sendNodeTunnel(
                          selectedOrb.orbId,
                          selectedOrb.beadIndex,
                          selectedOrb.satcomId,
                          {
                            action: 'sha256-ws-stun-turn-redirect',
                            hash: selectedOrb.hash,
                          }
                        )
                      }
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Redirect Signal &rarr; {selectedOrb.satcomId}
                    </button>
                  </div>
                  <iframe
                    key={`${selectedOrb.orbId}-${selectedOrb.lastPayloadSeq}`}
                    src={selectedOrb.dataUrl}
                    sandbox="allow-scripts"
                    title={`Orb ${selectedOrb.orbId} HTMX 4.0 Canvas`}
                    className="w-full h-[360px] rounded-xl border border-cyan-500/35 bg-[#04070d]"
                  />
                  {lastTunnelEvent && (
                    <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-[10px] text-emerald-300 truncate">
                      LAST TUNNEL PACKET [{lastTunnelEvent.satcomId}] · SHA {lastTunnelEvent.sha256}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col h-[380px] rounded-xl bg-slate-950/80 border border-white/10 overflow-hidden">
                  <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between text-[11px] text-cyan-300">
                    <span className="flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5" />
                      Bidirectional SATCOM &harr; Node Relay Chat ({selectedOrb.satcomId})
                    </span>
                    <span className="text-[10px] text-slate-400">
                      WS /ws/p2p-fm + WebRTC DataChannel
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {satcomChatMessages.length === 0 ? (
                      <div className="text-slate-500 text-center py-8">
                        No SATCOM relay messages yet. Transmit a message from Orb #{selectedOrb.orbId} to {selectedOrb.satcomId}.
                      </div>
                    ) : (
                      satcomChatMessages.map((m) => (
                        <div
                          key={m.id}
                          className="p-2 rounded-lg bg-slate-900/90 border border-white/10 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] text-cyan-300 mb-0.5">
                            <span>{m.senderNode} &rarr; {m.satcomId}</span>
                            <span className="text-slate-500">
                              {m.via || 'ws'} · {m.sha256.slice(0, 12)}
                            </span>
                          </div>
                          <div className="text-slate-100">{m.text}</div>
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    onSubmit={handleSendChat}
                    className="p-2 border-t border-white/10 flex items-center gap-2 bg-slate-900/70"
                  >
                    <input
                      type="text"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder={`Transmit to ${selectedOrb.satcomId} via Orb #${selectedOrb.orbId}...`}
                      className="flex-1 bg-black/70 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/25 border border-cyan-400/60 text-cyan-100 hover:bg-cyan-500/35"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
