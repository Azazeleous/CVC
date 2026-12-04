import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AudioSinkDevice,
  FmAudioEngine,
  TxSourceType,
} from '../audio/fmAudioEngine';

export interface PeerInfo {
  id: string;
  frequencyMHz: number;
  transmitting: boolean;
  source: TxSourceType;
}

export interface SatcomChatMessage {
  id: string;
  senderNode: string;
  satcomId: string;
  orbId?: number;
  beadId?: number;
  text: string;
  sha256: string;
  ts: number;
  via?: 'ws' | 'rtc-datachannel';
}

export interface NodeTunnelEvent {
  fromId: string;
  orbId?: number;
  beadId?: number;
  satcomId?: string;
  sha256: string;
  payload: unknown;
  ts: number;
}

interface PeerRtcEntry {
  pc: RTCPeerConnection;
  sender: RTCRtpSender | null;
  dataChannel: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  makingOffer: boolean;
}

interface P2PAudioFMContextValue {
  engine: FmAudioEngine;
  audioActive: boolean;
  frequencyMHz: number;
  fineTuneKhz: number;
  soundBankHz: number;
  transmitting: boolean;
  txSource: TxSourceType;
  loopback: boolean;
  sinkVolume: number;
  audioSinks: AudioSinkDevice[];
  selectedSinkId: string;
  peers: PeerInfo[];
  matchedPeersCount: number;
  rtcChannelCount: number;
  otaecoSonarEnabled: boolean;
  mappedCarrierMHz: number;
  satcomChatMessages: SatcomChatMessage[];
  lastTunnelEvent: NodeTunnelEvent | null;
  activateAudio: () => Promise<void>;
  setFrequencyMHz: (freq: number) => void;
  setFineTuneKhz: (khz: number) => void;
  setSoundBankBusHz: (hz: number) => void;
  stepFrequency: (delta: number) => void;
  toggleOtaecoSonar: () => Promise<void>;
  toggleTransmit: () => Promise<void>;
  setTxSource: (source: TxSourceType) => Promise<void>;
  toggleLoopback: () => Promise<void>;
  setSinkVolume: (vol: number) => void;
  selectAudioSink: (deviceId: string) => Promise<void>;
  refreshAudioSinks: () => Promise<void>;
  sendSatcomChat: (satcomId: string, orbId: number, beadId: number, text: string) => void;
  sendNodeTunnel: (orbId: number, beadId: number, satcomId: string, payload: unknown) => void;
}

const P2PAudioFMContext = createContext<P2PAudioFMContextValue | null>(null);

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  ...(import.meta.env.VITE_TURN_URL
    ? [
        {
          urls: import.meta.env.VITE_TURN_URL as string,
          username: (import.meta.env.VITE_TURN_USER as string) || 'nexus',
          credential: (import.meta.env.VITE_TURN_PASS as string) || 'nexus-p2p',
        },
      ]
    : []),
];

function clampFm(freq: number): number {
  return Math.round(Math.min(108.0, Math.max(87.5, freq)) * 10) / 10;
}

export function P2PAudioFMProvider({ children }: { children: React.ReactNode }) {
  const engine = useMemo(() => new FmAudioEngine(), []);

  const [audioActive, setAudioActive] = useState(false);
  const [frequencyMHz, setFrequencyState] = useState(97.1);
  const [fineTuneKhz, setFineTuneKhzState] = useState(0);
  const [soundBankHz, setSoundBankHzState] = useState(963);
  const [transmitting, setTransmitting] = useState(false);
  const [txSource, setTxSourceState] = useState<TxSourceType>('synth');
  const [loopback, setLoopback] = useState(true);
  const [sinkVolume, setSinkVolumeState] = useState(0.85);
  const [audioSinks, setAudioSinks] = useState<AudioSinkDevice[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState('default');
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [rtcChannelCount, setRtcChannelCount] = useState(0);
  const [otaecoSonarEnabled, setOtaecoSonarEnabledState] = useState(true);
  const [mappedCarrierMHz, setMappedCarrierMHz] = useState(97.1);
  const [satcomChatMessages, setSatcomChatMessages] = useState<SatcomChatMessage[]>([]);
  const [lastTunnelEvent, setLastTunnelEvent] = useState<NodeTunnelEvent | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const myPeerIdRef = useRef<string | null>(null);
  const peersMapRef = useRef<Map<string, PeerInfo>>(new Map());
  const rtcMapRef = useRef<Map<string, PeerRtcEntry>>(new Map());
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);

  const freqRef = useRef(frequencyMHz);
  freqRef.current = frequencyMHz;
  const txRef = useRef(transmitting);
  txRef.current = transmitting;
  const txSourceRef = useRef(txSource);
  txSourceRef.current = txSource;

  const syncPeersList = useCallback(() => {
    setPeers(Array.from(peersMapRef.current.values()));
  }, []);

  const syncOpenChannelsCount = useCallback(() => {
    let open = 0;
    for (const entry of rtcMapRef.current.values()) {
      if (entry.dataChannel && entry.dataChannel.readyState === 'open') {
        open++;
      }
    }
    setRtcChannelCount(open);
  }, []);

  const sendSignal = useCallback((msg: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const refreshAudioSinks = useCallback(async () => {
    try {
      const list = await engine.enumerateAudioSinks();
      setAudioSinks(list);
    } catch {
      // ignore device enumeration errors
    }
  }, [engine]);

  const activateAudio = useCallback(async () => {
    await engine.initialize();
    engine.setFrequencyMHz(freqRef.current);
    engine.setLoopback(loopback);
    engine.setSinkVolume(sinkVolume);
    setAudioActive(true);
    await refreshAudioSinks();
  }, [engine, loopback, sinkVolume, refreshAudioSinks]);

  const teardownPeerRtc = useCallback(
    (peerId: string) => {
      const entry = rtcMapRef.current.get(peerId);
      if (entry) {
        try {
          if (entry.dataChannel) {
            entry.dataChannel.onopen = null;
            entry.dataChannel.onclose = null;
            entry.dataChannel.onmessage = null;
            entry.dataChannel.close();
          }
          entry.pc.onicecandidate = null;
          entry.pc.ontrack = null;
          entry.pc.ondatachannel = null;
          entry.pc.onnegotiationneeded = null;
          entry.pc.close();
        } catch {
          // ignore
        }
        rtcMapRef.current.delete(peerId);
        syncOpenChannelsCount();
      }
      engine.detachRemotePeerStream(peerId);
    },
    [engine, syncOpenChannelsCount]
  );

  const wireDataChannel = useCallback(
    (entry: PeerRtcEntry, channel: RTCDataChannel) => {
      entry.dataChannel = channel;
      channel.onopen = () => syncOpenChannelsCount();
      channel.onclose = () => syncOpenChannelsCount();
      channel.onmessage = (ev) => {
        try {
          const pkt = JSON.parse(ev.data);
          if (pkt?.type === 'satcom:chat' && pkt.entry) {
            setSatcomChatMessages((prev) => {
              if (prev.some((m) => m.id === pkt.entry.id)) return prev;
              return [...prev.slice(-79), { ...pkt.entry, via: 'rtc-datachannel' }];
            });
          } else if (pkt?.type === 'node:tunnel') {
            setLastTunnelEvent(pkt);
          }
        } catch {
          // ignore malformed data channel payload
        }
      };
      syncOpenChannelsCount();
    },
    [syncOpenChannelsCount]
  );

  const createOfferForPeer = useCallback(
    async (remoteId: string) => {
      const entry = rtcMapRef.current.get(remoteId);
      if (!entry) return;
      try {
        entry.makingOffer = true;
        const offer = await entry.pc.createOffer();
        if (entry.pc.signalingState !== 'stable') return;
        await entry.pc.setLocalDescription(offer);
        sendSignal({
          type: 'webrtc:offer',
          targetId: remoteId,
          payload: entry.pc.localDescription,
        });
      } catch {
        // ignore transient negotiation errors
      } finally {
        entry.makingOffer = false;
      }
    },
    [sendSignal]
  );

  const ensurePeerRtc = useCallback(
    (remoteId: string): PeerRtcEntry => {
      const existing = rtcMapRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceTransportPolicy: 'all',
        iceCandidatePoolSize: 2,
      });
      const entry: PeerRtcEntry = {
        pc,
        sender: null,
        dataChannel: null,
        pendingIce: [],
        remoteDescSet: false,
        makingOffer: false,
      };

      const txTrack = engine.getTxAudioTrack();
      const txStream = engine.getTxMediaStream();
      if (txTrack && txStream) {
        entry.sender = pc.addTrack(txTrack, txStream);
      } else {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      }

      pc.ondatachannel = (ev) => {
        if (ev.channel.label === 'nexus-satcom-tunnel') {
          wireDataChannel(entry, ev.channel);
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal({
            type: 'webrtc:ice',
            targetId: remoteId,
            payload: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        const pInfo = peersMapRef.current.get(remoteId);
        engine.attachRemotePeerStream(
          remoteId,
          stream,
          pInfo?.frequencyMHz ?? 97.1,
          pInfo?.transmitting ?? false
        );
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          engine.detachRemotePeerStream(remoteId);
        }
      };

      rtcMapRef.current.set(remoteId, entry);

      const myId = myPeerIdRef.current;
      if (myId && myId < remoteId) {
        const dc = pc.createDataChannel('nexus-satcom-tunnel', { ordered: true });
        wireDataChannel(entry, dc);
        void createOfferForPeer(remoteId);
      }

      return entry;
    },
    [createOfferForPeer, engine, sendSignal, wireDataChannel]
  );

  const attachLocalTrackToAllPeers = useCallback(async () => {
    const txTrack = engine.getTxAudioTrack();
    const txStream = engine.getTxMediaStream();
    if (!txTrack || !txStream) return;

    for (const [remoteId, entry] of rtcMapRef.current.entries()) {
      try {
        if (entry.sender) {
          await entry.sender.replaceTrack(txTrack);
        } else {
          const audioTransceiver = entry.pc
            .getTransceivers()
            .find((t) => t.receiver.track?.kind === 'audio');
          if (audioTransceiver && audioTransceiver.sender) {
            await audioTransceiver.sender.replaceTrack(txTrack);
            entry.sender = audioTransceiver.sender;
          } else {
            entry.sender = entry.pc.addTrack(txTrack, txStream);
            await createOfferForPeer(remoteId);
          }
        }
      } catch {
        // ignore replaceTrack error
      }
    }
  }, [createOfferForPeer, engine]);

  useEffect(() => {
    let unmounted = false;

    const connectWs = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/p2p-fm`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        sendSignal({ type: 'peer:tune', frequencyMHz: freqRef.current });
        sendSignal({
          type: 'peer:tx',
          transmitting: txRef.current,
          source: txSourceRef.current,
        });
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          sendSignal({ type: 'ping' });
        }, 20000);
      };

      ws.onmessage = async (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (msg.type) {
          case 'session:init': {
            myPeerIdRef.current = msg.peerId;
            peersMapRef.current.clear();
            const list: PeerInfo[] = Array.isArray(msg.peers) ? msg.peers : [];
            for (const p of list) {
              peersMapRef.current.set(p.id, p);
              ensurePeerRtc(p.id);
            }
            if (Array.isArray(msg.chatHistory)) {
              setSatcomChatMessages(
                msg.chatHistory.map((m: SatcomChatMessage) => ({ ...m, via: 'ws' }))
              );
            }
            syncPeersList();
            break;
          }
          case 'satcom:chat': {
            if (msg.entry) {
              setSatcomChatMessages((prev) => {
                if (prev.some((m) => m.id === msg.entry.id)) return prev;
                return [...prev.slice(-79), { ...msg.entry, via: 'ws' }];
              });
            }
            break;
          }
          case 'node:tunnel': {
            setLastTunnelEvent(msg as NodeTunnelEvent);
            break;
          }
          case 'peer:joined': {
            const p: PeerInfo = msg.peer;
            if (!p || p.id === myPeerIdRef.current) return;
            if (!peersMapRef.current.has(p.id)) {
              peersMapRef.current.set(p.id, p);
              syncPeersList();
            }
            ensurePeerRtc(p.id);
            break;
          }
          case 'peer:updated': {
            const p: PeerInfo = msg.peer;
            if (!p || p.id === myPeerIdRef.current) return;
            peersMapRef.current.set(p.id, p);
            engine.updateRemotePeerState(p.id, p.frequencyMHz, p.transmitting);
            syncPeersList();
            break;
          }
          case 'peer:left': {
            const id: string = msg.peerId;
            if (!id) return;
            peersMapRef.current.delete(id);
            teardownPeerRtc(id);
            syncPeersList();
            break;
          }
          case 'webrtc:offer': {
            const fromId: string = msg.fromId;
            if (!fromId || !msg.payload) return;
            const entry = ensurePeerRtc(fromId);
            const myId = myPeerIdRef.current || '';
            const polite = myId > fromId;
            const offerCollision =
              entry.makingOffer || entry.pc.signalingState !== 'stable';
            if (offerCollision && !polite) return;

            try {
              await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
              entry.remoteDescSet = true;
              while (entry.pendingIce.length > 0) {
                const c = entry.pendingIce.shift();
                if (c) await entry.pc.addIceCandidate(new RTCIceCandidate(c));
              }
              const answer = await entry.pc.createAnswer();
              await entry.pc.setLocalDescription(answer);
              sendSignal({
                type: 'webrtc:answer',
                targetId: fromId,
                payload: entry.pc.localDescription,
              });
            } catch {
              // ignore transient offer error
            }
            break;
          }
          case 'webrtc:answer': {
            const fromId: string = msg.fromId;
            const entry = rtcMapRef.current.get(fromId);
            if (!entry || !msg.payload) return;
            try {
              await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
              entry.remoteDescSet = true;
              while (entry.pendingIce.length > 0) {
                const c = entry.pendingIce.shift();
                if (c) await entry.pc.addIceCandidate(new RTCIceCandidate(c));
              }
            } catch {
              // ignore transient answer error
            }
            break;
          }
          case 'webrtc:ice': {
            const fromId: string = msg.fromId;
            const entry = rtcMapRef.current.get(fromId);
            if (!entry || !msg.payload) return;
            try {
              if (entry.remoteDescSet) {
                await entry.pc.addIceCandidate(new RTCIceCandidate(msg.payload));
              } else {
                entry.pendingIce.push(msg.payload);
              }
            } catch {
              // ignore invalid candidate
            }
            break;
          }
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        for (const id of Array.from(rtcMapRef.current.keys())) {
          teardownPeerRtc(id);
        }
        peersMapRef.current.clear();
        syncPeersList();

        if (!unmounted) {
          reconnectTimerRef.current = window.setTimeout(connectWs, 2000);
        }
      };
    };

    connectWs();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      for (const id of Array.from(rtcMapRef.current.keys())) {
        teardownPeerRtc(id);
      }
      engine.dispose();
    };
  }, [engine, ensurePeerRtc, sendSignal, syncPeersList, teardownPeerRtc]);

  const setFrequencyMHz = useCallback(
    (freq: number) => {
      const clamped = clampFm(freq);
      setFrequencyState(clamped);
      engine.setFrequencyMHz(clamped);
      sendSignal({ type: 'peer:tune', frequencyMHz: clamped });
    },
    [engine, sendSignal]
  );

  const setFineTuneKhz = useCallback(
    (khz: number) => {
      const clamped = Math.max(-50, Math.min(50, Math.round(khz)));
      setFineTuneKhzState(clamped);
      engine.setFineTuneKhz(clamped);
      setSoundBankHzState(engine.getSoundBankBusHz());
    },
    [engine]
  );

  const setSoundBankBusHz = useCallback(
    (hz: number) => {
      const clamped = Math.max(174, Math.min(963, hz));
      setSoundBankHzState(clamped);
      engine.setSoundBankBusHz(clamped);
    },
    [engine]
  );

  const stepFrequency = useCallback(
    (delta: number) => {
      setFrequencyMHz(freqRef.current + delta);
    },
    [setFrequencyMHz]
  );

  const toggleOtaecoSonar = useCallback(async () => {
    const next = !engine.isOtaecoSonarEnabled();
    if (next && !engine.isInitialized()) {
      await activateAudio();
    }
    engine.setOtaecoSonarEnabled(next);
    setOtaecoSonarEnabledState(next);
  }, [activateAudio, engine]);

  useEffect(() => {
    if (!otaecoSonarEnabled) {
      setMappedCarrierMHz(frequencyMHz);
      return;
    }
    const timer = window.setInterval(() => {
      const snap = engine.getOtaecoSonarSnapshot();
      setMappedCarrierMHz(snap.mappedCarrierMHz);
    }, 220);
    return () => window.clearInterval(timer);
  }, [engine, frequencyMHz, otaecoSonarEnabled]);

  const toggleTransmit = useCallback(async () => {
    const next = !txRef.current;
    await engine.setTransmitting(next);
    setAudioActive(true);
    setTransmitting(next);
    await attachLocalTrackToAllPeers();
    await refreshAudioSinks();
    sendSignal({ type: 'peer:tx', transmitting: next, source: txSourceRef.current });
  }, [attachLocalTrackToAllPeers, engine, refreshAudioSinks, sendSignal]);

  const setTxSource = useCallback(
    async (source: TxSourceType) => {
      await engine.initialize();
      await engine.setTxSource(source);
      setAudioActive(true);
      setTxSourceState(source);
      await attachLocalTrackToAllPeers();
      sendSignal({ type: 'peer:tx', transmitting: txRef.current, source });
    },
    [attachLocalTrackToAllPeers, engine, sendSignal]
  );

  const toggleLoopback = useCallback(async () => {
    await engine.initialize();
    setAudioActive(true);
    setLoopback((prev) => {
      const next = !prev;
      engine.setLoopback(next);
      return next;
    });
  }, [engine]);

  const setSinkVolume = useCallback(
    (vol: number) => {
      setSinkVolumeState(vol);
      engine.setSinkVolume(vol);
    },
    [engine]
  );

  const selectAudioSink = useCallback(
    async (deviceId: string) => {
      await engine.setAudioSinkDevice(deviceId);
      setSelectedSinkId(deviceId);
      setAudioActive(true);
    },
    [engine]
  );

  const sendSatcomChat = useCallback(
    (satcomId: string, orbId: number, beadId: number, text: string) => {
      const clean = text.trim().slice(0, 500);
      if (!clean) return;
      const myPeer = myPeerIdRef.current || 'local-node';
      const senderNode = `Orb#${orbId}/Bead#${beadId}@${myPeer.slice(0, 6)}`;
      sendSignal({
        type: 'satcom:chat',
        satcomId,
        orbId,
        beadId,
        senderNode,
        text: clean,
      });

      const directPacket = JSON.stringify({
        type: 'satcom:chat',
        entry: {
          id: `rtc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          senderNode,
          satcomId,
          orbId,
          beadId,
          text: clean,
          sha256: `rtc-stun-turn-${orbId}-${Date.now().toString(16)}`,
          ts: Date.now(),
        },
      });
      for (const entry of rtcMapRef.current.values()) {
        if (entry.dataChannel && entry.dataChannel.readyState === 'open') {
          try {
            entry.dataChannel.send(directPacket);
          } catch {
            // ignore peer send error
          }
        }
      }
    },
    [sendSignal]
  );

  const sendNodeTunnel = useCallback(
    (orbId: number, beadId: number, satcomId: string, payload: unknown) => {
      sendSignal({
        type: 'node:tunnel',
        orbId,
        beadId,
        satcomId,
        payload,
      });
      const directPacket = JSON.stringify({
        type: 'node:tunnel',
        fromId: myPeerIdRef.current || 'local-node',
        orbId,
        beadId,
        satcomId,
        sha256: `rtc-datachannel-${orbId}-${Date.now().toString(16)}`,
        payload,
        ts: Date.now(),
      });
      for (const entry of rtcMapRef.current.values()) {
        if (entry.dataChannel && entry.dataChannel.readyState === 'open') {
          try {
            entry.dataChannel.send(directPacket);
          } catch {
            // ignore
          }
        }
      }
    },
    [sendSignal]
  );

  const matchedPeersCount = useMemo(() => {
    return peers.filter(
      (p) => p.transmitting && Math.abs(p.frequencyMHz - frequencyMHz) <= 0.3
    ).length;
  }, [peers, frequencyMHz]);

  const value: P2PAudioFMContextValue = {
    engine,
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
    otaecoSonarEnabled,
    mappedCarrierMHz,
    satcomChatMessages,
    lastTunnelEvent,
    activateAudio,
    setFrequencyMHz,
    setFineTuneKhz,
    setSoundBankBusHz,
    stepFrequency,
    toggleOtaecoSonar,
    toggleTransmit,
    setTxSource,
    toggleLoopback,
    setSinkVolume,
    selectAudioSink,
    refreshAudioSinks,
    sendSatcomChat,
    sendNodeTunnel,
  };

  return (
    <P2PAudioFMContext.Provider value={value}>{children}</P2PAudioFMContext.Provider>
  );
}

export function useP2PAudioFM(): P2PAudioFMContextValue {
  const ctx = useContext(P2PAudioFMContext);
  if (!ctx) {
    throw new Error('useP2PAudioFM must be used inside P2PAudioFMProvider');
  }
  return ctx;
}
