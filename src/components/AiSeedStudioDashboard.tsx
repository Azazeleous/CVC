import { GoogleGenAI } from '@google/genai';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Mic,
  MicOff,
  Play,
  Radio,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createProvenanceGoogleDoc,
  getWorkspaceAccessToken,
  initWorkspaceAuth,
  signInWithGoogleWorkspace,
  type WorkspaceAuthSnapshot,
} from '../modules/GoogleWorkspaceEngine';
import {
  spatialProjectionBus,
  type CameraViewMode,
  type MappedSpatialRenderObject,
  type SpatialPlacementConfig,
  type SpatialRenderObjectSeed,
} from '../modules/SpatialProjectionBus';

type LiveChannelMode = 'voice' | 'voice-thinking' | 'translate' | 'transcribe';

interface BudgetResponse {
  success: boolean;
  ledger?: {
    dateKey: string;
    totalDailyCalls: number;
    cacheHitsSaved: number;
    dailyBudgetCap: number;
    callsByLane: {
      decisions: number;
      embeddings: number;
      hydrogenCore: number;
      imageLite: number;
      ttsAndTranscribe: number;
      premiumGated: number;
      antigravityMcp: number;
    };
  };
  powStatus?: {
    activeScheme?: string;
    difficulty?: number;
    blocksMined?: number;
  };
}

const LANGUAGE_OPTIONS = [
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh', label: 'Chinese (zh)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'hi', label: 'Hindi (hi)' },
];

const SEED_PRESETS = [
  {
    label: 'FinTech Arbitrage Manifold',
    prompt:
      'Compute a 6D polynomial-exponential arbitrage & corridor risk manifold integrated with active PoW prime lattice hashes.',
  },
  {
    label: 'Panoramic 360 Ocean Cyberdome',
    prompt:
      'Panoramic 360 degree deep sea bio-luminescent orbital observatory beneath glowing aurora lattice waves, ultra wide spherical projection.',
  },
  {
    label: 'Live Supply Chain Search',
    prompt:
      'Search global maritime corridor disruptions, container freight rates, and semiconductor logistics resilience metrics for 2026.',
  },
  {
    label: 'Routhian Symplectic Invariant',
    prompt:
      'Model abstract algebra Lie commutator invariants and Poincare torus conservation across multi-cloud edge sync nodes.',
  },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function AiSeedStudioDashboard() {
  const [authSnap, setAuthSnap] = useState<WorkspaceAuthSnapshot>({
    user: null,
    hasToken: false,
    needsAuth: true,
    email: null,
    displayName: null,
    photoURL: null,
  });
  const [projSnap, setProjSnap] = useState(() => spatialProjectionBus.getState());
  const [budget, setBudget] = useState<BudgetResponse['ledger'] | null>(null);
  const [powStatus, setPowStatus] = useState<BudgetResponse['powStatus'] | null>(null);

  // Composer state
  const [seedPrompt, setSeedPrompt] = useState(SEED_PRESETS[0].prompt);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [projectionFormat, setProjectionFormat] =
    useState<SpatialPlacementConfig['projectionFormat']>('skybox-360');
  const [lanePreference, setLanePreference] = useState<
    'auto-saver' | 'force-image' | 'force-search' | 'force-math'
  >('auto-saver');
  const [imageTier, setImageTier] = useState<'lite' | 'nano-banana-2.1'>('lite');
  const [bypassCache, setBypassCache] = useState(false);

  // Attached file (document, audio clip, or reference image)
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    isImage: boolean;
    isAudio: boolean;
  } | null>(null);

  // Live API Voice / Translate / Transcribe state
  const [liveMode, setLiveMode] = useState<LiveChannelMode>('voice');
  const [targetLang, setTargetLang] = useState('es');
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string>('Disconnected');
  const [autoProjectVoice, setAutoProjectVoice] = useState(true);
  const [interimAsr, setInterimAsr] = useState('');

  // Deep Research & Antigravity MCP & Genie 4
  const [mcpServerUrl, setMcpServerUrl] = useState('');
  const [mcpAuthToken, setMcpAuthToken] = useState('');
  const [researchInteractionId, setResearchInteractionId] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<string | null>(null);

  const [genieActive, setGenieActive] = useState(false);
  const genieVideoRef = useRef<HTMLVideoElement | null>(null);
  const genieStopRef = useRef<(() => Promise<void>) | null>(null);

  // Busy & Error feedback + Workspace Confirm Modal
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [pendingDocExport, setPendingDocExport] = useState<MappedSpatialRenderObject | null>(null);

  // Live WS + AudioContext Refs (never use stale React state inside audio callbacks)
  const liveWsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const autoProjectRef = useRef(autoProjectVoice);
  autoProjectRef.current = autoProjectVoice;

  const refreshBudget = useCallback(async () => {
    try {
      const res = await fetch('/api/ai/seed-budget');
      const data = (await res.json()) as BudgetResponse;
      if (data.success) {
        if (data.ledger) setBudget(data.ledger);
        if (data.powStatus) setPowStatus(data.powStatus);
      }
    } catch {
      // ignore initial budget fetch hiccup
    }
  }, []);

  useEffect(() => {
    const unsubAuth = initWorkspaceAuth((snap) => setAuthSnap(snap));
    const unsubProj = spatialProjectionBus.subscribe(() =>
      setProjSnap(spatialProjectionBus.getState())
    );
    void refreshBudget();
    return () => {
      unsubAuth();
      unsubProj();
    };
  }, [refreshBudget]);

  // Poll Deep Research interaction if active
  useEffect(() => {
    if (!researchInteractionId) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/ai/deep-research/${encodeURIComponent(researchInteractionId)}`);
        const data = await res.json();
        if (!active) return;
        setResearchStatus(data.status || 'in_progress');
        if (data.status === 'completed' && data.descriptor) {
          spatialProjectionBus.ingestSeeds([data.descriptor], false);
          setNoticeMsg(`Deep Research complete and mapped as 3D node: ${data.descriptor.title}`);
          setResearchInteractionId(null);
          void refreshBudget();
        } else if (data.status === 'failed') {
          setErrorMsg(`Deep Research failed: ${String(data.error || 'Unknown error')}`);
          setResearchInteractionId(null);
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setResearchInteractionId(null);
      }
    }, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [researchInteractionId, refreshBudget]);

  const stopLiveAudio = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getTracks()) t.stop();
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    nextStartTimeRef.current = 0;
    setLiveConnected(false);
    setLiveStatus('Disconnected');
    setInterimAsr('');
  }, []);

  // Cleanup Live & Genie WebRTC on unmount
  useEffect(() => {
    return () => {
      stopLiveAudio();
      if (genieStopRef.current) {
        void genieStopRef.current();
        genieStopRef.current = null;
      }
    };
  }, [stopLiveAudio]);

  const buildAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getWorkspaceAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (authSnap.email) {
      headers['X-Workspace-Email'] = authSnap.email;
    }
    return headers;
  };

  const handleFileAttach = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const isVideo = file.type.startsWith('video/');
    if (isVideo) {
      const objUrl = URL.createObjectURL(file);
      spatialProjectionBus.projectVideoUrlToSkybox(objUrl, file.name);
      spatialProjectionBus.ingestSeeds(
        [
          {
            id: `local-video-${Date.now()}`,
            laneUsed: 'local-math',
            tokenCostTier: 'zero-token',
            kind: 'video-hologram',
            title: file.name.slice(0, 60),
            summary: 'Local video projected onto 360° Skybox dome and spatial hologram frame (0 tokens).',
            placement: {
              radius: 6.2,
              azimuthRad: 0.4,
              elevationRad: 0.1,
              scale: 1.2,
              projectionFormat: 'skybox-360',
              aspectRatio,
            },
            assetData: { videoUrl: objUrl },
            semanticScore: 1,
            cachedHit: false,
            createdAt: Date.now(),
          },
        ],
        true
      );
      setNoticeMsg(`Projected local video "${file.name}" directly to 360° Skybox.`);
      return;
    }

    if (file.size > 16 * 1024 * 1024) {
      setErrorMsg('File size must be under 16 MB.');
      return;
    }

    const buf = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    const isImage = file.type.startsWith('image/');
    const isAudio = file.type.startsWith('audio/');
    setAttachedFile({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      base64,
      isImage,
      isAudio,
    });
    setNoticeMsg(
      `Attached "${file.name}" (${isImage ? 'Reference Image' : isAudio ? 'Audio Clip' : 'Document Payload'}).`
    );
  };

  const startLiveAudio = async () => {
    setErrorMsg(null);
    stopLiveAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws/gemini-live`);
      liveWsRef.current = ws;
      setLiveStatus('Connecting...');

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            mode: liveMode,
            targetLanguageCode: targetLang,
            voiceName: 'Zephyr',
            seedContext: seedPrompt.slice(0, 400),
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          setLiveConnected(true);
          setLiveStatus(`Streaming (${String(msg.mode)})`);
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          source.connect(processor);
          processor.connect(inputCtx.destination);
          processor.onaudioprocess = (e) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const b64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
            ws.send(JSON.stringify({ audio: b64 }));
          };
        } else if (msg.type === 'audio' && typeof msg.audio === 'string') {
          const pcm = pcm16Base64ToFloat32(msg.audio);
          const buffer = outputCtx.createBuffer(1, pcm.length, 24000);
          buffer.copyToChannel(pcm, 0);
          const node = outputCtx.createBufferSource();
          node.buffer = buffer;
          node.connect(outputCtx.destination);
          const startAt = Math.max(outputCtx.currentTime + 0.02, nextStartTimeRef.current);
          node.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;
          activeSourcesRef.current.add(node);
          node.onended = () => activeSourcesRef.current.delete(node);
        } else if (msg.type === 'interrupted') {
          for (const src of activeSourcesRef.current) {
            try {
              src.stop();
            } catch {
              // ignore
            }
          }
          activeSourcesRef.current.clear();
          nextStartTimeRef.current = outputCtx.currentTime;
        } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
          spatialProjectionBus.pushLiveTranscript('user', msg.text);
        } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
          spatialProjectionBus.pushLiveTranscript(
            liveMode === 'translate' ? 'translate' : 'ai',
            msg.text
          );
        } else if (msg.type === 'interimTranscript' && typeof msg.text === 'string') {
          setInterimAsr(msg.text);
        } else if (msg.type === 'transcript' && typeof msg.text === 'string') {
          setInterimAsr('');
          spatialProjectionBus.pushLiveTranscript('asr', msg.text);
          if (autoProjectRef.current && msg.text.trim().length > 18) {
            spatialProjectionBus.ingestSeeds(
              [
                {
                  id: `voice-asr-${Date.now()}`,
                  laneUsed: 'local-math',
                  tokenCostTier: 'zero-token',
                  kind: 'mathematica-manifold',
                  title: `Live Voice Concept`,
                  summary: msg.text.trim(),
                  placement: {
                    radius: 5.8,
                    azimuthRad: (Date.now() % 628) / 100,
                    elevationRad: 0.12,
                    scale: 1.0,
                    projectionFormat: 'hologram-array',
                    aspectRatio: '16:9',
                  },
                  assetData: {
                    matrixCoeffs: [1.3, -0.9, 1.5, 0.8, -1.1, 1.0],
                    voiceSummary: msg.text.trim(),
                  },
                  semanticScore: 0.9,
                  cachedHit: false,
                  createdAt: Date.now(),
                },
              ],
              false
            );
          }
        } else if (msg.type === 'spatialToolAction') {
          const args = (msg.args || {}) as {
            title?: string;
            summary?: string;
            hideCore?: boolean;
          };
          if (typeof args.hideCore === 'boolean') {
            spatialProjectionBus.setHideCentralGeometry(args.hideCore);
          }
          if (args.title || args.summary) {
            spatialProjectionBus.pushLiveTranscript('tool', `3D Tool: ${args.title || 'Projection'}`);
            spatialProjectionBus.ingestSeeds(
              [
                {
                  id: `live-tool-${Date.now()}`,
                  laneUsed: 'decision-routed-core',
                  tokenCostTier: 'low-cost-core',
                  kind: 'mathematica-manifold',
                  title: args.title || 'Voice Tool Projection',
                  summary: args.summary || 'Projected live from spoken tool call.',
                  placement: {
                    radius: 5.6,
                    azimuthRad: (Date.now() % 628) / 100,
                    elevationRad: 0.2,
                    scale: 1.15,
                    projectionFormat: 'hologram-array',
                    aspectRatio: '16:9',
                  },
                  assetData: {
                    matrixCoeffs: [1.5, 0.9, -1.2, 1.1, 0.6, -0.8],
                    voiceSummary: args.summary,
                  },
                  semanticScore: 0.95,
                  cachedHit: false,
                  createdAt: Date.now(),
                },
              ],
              false
            );
          }
        } else if (msg.type === 'error') {
          setErrorMsg(String(msg.error || 'Live WebSocket error'));
          stopLiveAudio();
        }
      };

      ws.onerror = () => {
        setErrorMsg('WebSocket connection error on /ws/gemini-live.');
        stopLiveAudio();
      };
      ws.onclose = () => {
        setLiveConnected(false);
        setLiveStatus('Disconnected');
      };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      stopLiveAudio();
    }
  };

  const runFetchSeed = async () => {
    if (!seedPrompt.trim()) {
      setErrorMsg('Enter a seed prompt before executing.');
      return;
    }
    setBusyLabel('Running Decision-1 + Embedding-2 + Seed Pipeline...');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/seed-orchestrate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          seedPrompt: seedPrompt.trim(),
          aspectRatio,
          projectionFormat,
          lanePreference,
          bypassCache,
          ...(attachedFile?.isImage
            ? { referenceImageBase64: attachedFile.base64, referenceImageMime: attachedFile.mimeType }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      spatialProjectionBus.ingestSeeds(
        data.descriptors || [],
        projectionFormat === 'skybox-360'
      );
      setNoticeMsg(
        data.cachedHit
          ? 'Seed matched Merkle cache (0 generation tokens consumed) and mapped to 3D space.'
          : `Seed routed & mapped via ${data.matchedAnchor || 'spatial cluster'}.`
      );
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runImageForge = async () => {
    setBusyLabel(`Forging ${aspectRatio} texture (${imageTier})...`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/image-forge', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: seedPrompt.trim(),
          aspectRatio,
          modelTier: imageTier,
          ...(attachedFile?.isImage
            ? { referenceImageBase64: attachedFile.base64, referenceImageMime: attachedFile.mimeType }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      spatialProjectionBus.ingestSeeds([data.descriptor], true);
      setNoticeMsg(`Image forged via ${data.model} and projected to 360° Skybox + 3D node.`);
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runDocumentAnalysis = async () => {
    if (!attachedFile || attachedFile.isImage) {
      setErrorMsg('Attach a PDF, DOCX, XLSX, PPTX, TXT, CSV, or Audio file first.');
      return;
    }
    if (attachedFile.isAudio) {
      setBusyLabel(`Transcribing ${attachedFile.name} with Gemini 3.5 Transcribe...`);
      setErrorMsg(null);
      setNoticeMsg(null);
      try {
        const res = await fetch('/api/ai/transcribe-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: attachedFile.base64,
            mimeType: attachedFile.mimeType,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const transcript = String(data.transcript || '').trim();
        spatialProjectionBus.pushLiveTranscript('asr', transcript);
        spatialProjectionBus.ingestSeeds(
          [
            {
              id: `audio-clip-${Date.now()}`,
              laneUsed: 'decision-routed-core',
              tokenCostTier: 'low-cost-core',
              kind: 'document-brief',
              title: attachedFile.name.slice(0, 60),
              summary: transcript.slice(0, 220),
              placement: {
                radius: 6.1,
                azimuthRad: 1.5,
                elevationRad: 0.14,
                scale: 1.12,
                projectionFormat: 'hologram-array',
                aspectRatio,
              },
              assetData: {
                markdown: transcript,
                voiceSummary: transcript.slice(0, 220),
              },
              semanticScore: 0.96,
              cachedHit: false,
              createdAt: Date.now(),
            },
          ],
          false
        );
        setNoticeMsg(`Audio "${attachedFile.name}" transcribed and placed in 3D space.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyLabel(null);
      }
      return;
    }

    setBusyLabel(`Analyzing ${attachedFile.name} with Gemini 4 Hydrogen...`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: attachedFile.name,
          mimeType: attachedFile.mimeType,
          fileBase64: attachedFile.base64,
          prompt: seedPrompt.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      spatialProjectionBus.ingestSeeds([data.descriptor], false);
      setNoticeMsg(`Document "${attachedFile.name}" analyzed (${data.extractedMode}) and placed in 3D space.`);
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runSearchGrounding = async () => {
    setBusyLabel('Running Live Google Search Grounding...');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch('/api/gemini/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: seedPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const desc: SpatialRenderObjectSeed = {
        id: `search-${Date.now()}`,
        laneUsed: 'decision-routed-core',
        tokenCostTier: 'low-cost-core',
        kind: 'web-grounding',
        title: seedPrompt.trim().slice(0, 56),
        summary: String(data.text || '').slice(0, 220),
        placement: {
          radius: 6.2,
          azimuthRad: 2.1,
          elevationRad: 0.15,
          scale: 1.15,
          projectionFormat: 'hologram-array',
          aspectRatio,
        },
        assetData: {
          markdown: data.text,
          sources: Array.isArray(data.sources) ? data.sources : [],
          voiceSummary: String(data.text || '').slice(0, 200),
        },
        semanticScore: 0.95,
        cachedHit: false,
        createdAt: Date.now(),
      };
      spatialProjectionBus.ingestSeeds([desc], false);
      setNoticeMsg(`Search grounded with ${(data.sources || []).length} sources and mapped to 3D node.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runVideoForge = async () => {
    setBusyLabel(`Generating ${aspectRatio} video via Omni 1.2 Flash...`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/video-forge', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: seedPrompt.trim(),
          aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: '6s',
          resolution: '720p',
          ...(attachedFile?.isImage
            ? { referenceImageBase64: attachedFile.base64, referenceImageMime: attachedFile.mimeType }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      spatialProjectionBus.ingestSeeds([data.descriptor], true);
      setNoticeMsg('Omni 1.2 Flash video generated and projected onto 360° Skybox.');
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runDeepResearch = async () => {
    setBusyLabel('Starting Deep Research Agent background task...');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/deep-research', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: seedPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setResearchInteractionId(data.interactionId);
      setResearchStatus(data.status || 'in_progress');
      setNoticeMsg(`Deep Research started (ID: ${String(data.interactionId).slice(0, 10)}). Polling automatically...`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const runAntigravityMcp = async () => {
    setBusyLabel('Executing Antigravity Remote Sandbox + MCP Task...');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/antigravity-mcp', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: seedPrompt.trim(),
          mcpServerUrl: mcpServerUrl.trim(),
          mcpAuthToken: mcpAuthToken.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      spatialProjectionBus.ingestSeeds([data.descriptor], false);
      setNoticeMsg('Antigravity sandbox execution finished and mapped as 3D dossier node.');
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const startOrStopGenieWorld = async () => {
    if (genieActive && genieStopRef.current) {
      await genieStopRef.current();
      genieStopRef.current = null;
      setGenieActive(false);
      setNoticeMsg('Genie 4 WebRTC session completed and billing closed cleanly.');
      return;
    }

    setBusyLabel('Minting Ephemeral Token & Connecting Genie 4 WebRTC...');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/genie-token', { method: 'POST', headers });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const clientAi = new GoogleGenAI({
        apiKey: data.authToken,
        apiVersion: 'v1beta',
      } as unknown as ConstructorParameters<typeof GoogleGenAI>[0]);

      const interactionsAny = clientAi.interactions as unknown as {
        connect: (
          id: string,
          opts: { transport: string }
        ) => Promise<{
          transport: { setVideoElement: (el: HTMLVideoElement) => void };
          receive: () => AsyncIterable<{ event_type?: string; error?: { message?: string } }>;
          send: (payload: unknown) => Promise<void>;
          complete: () => Promise<void>;
          detach: () => void;
        }>;
      };

      const session = await interactionsAny.connect(data.interactionId, { transport: 'webrtc' });
      const videoEl = genieVideoRef.current || document.createElement('video');
      videoEl.autoplay = true;
      videoEl.playsInline = true;
      session.transport.setVideoElement(videoEl);
      spatialProjectionBus.projectVideoElementToSkybox(videoEl, 'Genie 4 Live 360° Stream');
      setGenieActive(true);

      const ended = (async () => {
        try {
          for await (const ev of session.receive()) {
            if (ev.event_type === 'error') {
              setErrorMsg(ev.error?.message || 'Genie 4 WebRTC error.');
            } else if (ev.event_type === 'interaction.completed') {
              setGenieActive(false);
            }
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      })();

      await session.send({
        event_type: 'world_setup',
        world_prompt: { text: seedPrompt.trim() },
      });

      genieStopRef.current = async () => {
        try {
          await session.complete();
          await ended;
        } catch {
          session.detach();
        }
      };
      setNoticeMsg('Genie 4 Live World WebRTC streaming directly onto 360° Skybox.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setGenieActive(false);
    } finally {
      setBusyLabel(null);
    }
  };

  const speakSelectedTts = async (textToSpeak: string) => {
    if (!textToSpeak.trim()) return;
    setBusyLabel('Synthesizing 24kHz TTS Audio...');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToSpeak.slice(0, 1200) }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      await audio.play();
      void refreshBudget();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const confirmExportToDocs = async () => {
    if (!pendingDocExport) return;
    const item = pendingDocExport;
    setPendingDocExport(null);
    setBusyLabel(`Exporting "${item.title}" to Google Docs...`);
    setErrorMsg(null);
    try {
      const body = [
        `Nexus AI Seed Spatial Node Report`,
        `Kind: ${item.kind} | Lane: ${item.laneUsed} | Semantic Match: ${(item.semanticScore * 100).toFixed(1)}%`,
        `Coordinates: [${item.worldPosition.join(', ')}]`,
        '',
        item.assetData.markdown || item.summary,
        '',
        ...(item.assetData.sources || []).map((s) => `Source: ${s.title} (${s.uri})`),
      ].join('\n');
      const created = await createProvenanceGoogleDoc(`Nexus Seed · ${item.title}`, body);
      setNoticeMsg(`Created Google Doc: ${created.url}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLabel(null);
    }
  };

  const capture360CanvasVideo = () => {
    const canvas = document.querySelector('canvas');
    if (!canvas || typeof canvas.captureStream !== 'function') {
      setErrorMsg('Canvas captureStream is unavailable in this browser.');
      return;
    }
    setErrorMsg(null);
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      spatialProjectionBus.ingestSeeds(
        [
          {
            id: `canvas-capture-${Date.now()}`,
            laneUsed: 'local-math',
            tokenCostTier: 'zero-token',
            kind: 'video-hologram',
            title: `360 Canvas Loop (${aspectRatio})`,
            summary: '4-second real-time WebGL canvas recording projected back as looping hologram.',
            placement: {
              radius: 6.0,
              azimuthRad: 2.8,
              elevationRad: 0.1,
              scale: 1.15,
              projectionFormat: 'hologram-array',
              aspectRatio,
            },
            assetData: { videoUrl: url },
            semanticScore: 1,
            cachedHit: false,
            createdAt: Date.now(),
          },
        ],
        false
      );
      setNoticeMsg('Captured 4s WebGL video loop as spatial 3D node (0 tokens).');
      setBusyLabel(null);
    };
    setBusyLabel('Recording 4s WebGL Scene Loop...');
    recorder.start();
    window.setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 4000);
  };

  const selectedObj =
    projSnap.renderObjects.find((o) => o.id === projSnap.selectedObjectId) ||
    projSnap.renderObjects[0] ||
    null;

  return (
    <div className="space-y-5 text-slate-100">
      {/* Hidden video element for WebRTC Genie stream binding */}
      <video ref={genieVideoRef} className="hidden" muted playsInline />

      {/* Top Auth, Stage & Token Budget Bar */}
      <div className="p-4 rounded-xl bg-slate-950/90 border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-white">
            AI Seed Orchestrator &amp; 360° Skybox Stage
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-2">
            <span>
              {authSnap.hasToken
                ? `Signed in: ${authSnap.email || authSnap.displayName}`
                : 'Workspace Guest (Sign in to unlock gated lanes)'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Daily Calls: {budget?.totalDailyCalls ?? 0}/{budget?.dailyBudgetCap ?? 250}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-300">Cache Saved: {budget?.cacheHitsSaved ?? 0}</span>
            <span aria-hidden="true">·</span>
            <span className="text-cyan-300">
              PoW Diff {powStatus?.difficulty ?? 2} ({powStatus?.activeScheme || 'totient-prime'})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!authSnap.hasToken && (
            <button
              type="button"
              onClick={() => void signInWithGoogleWorkspace().catch((e) => setErrorMsg(String(e)))}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-white text-slate-950 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign in with Google
            </button>
          )}
          <button
            type="button"
            onClick={() => spatialProjectionBus.toggleHideCentralGeometry()}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              projSnap.hideCentralGeometry
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-white/15 bg-black/50 text-slate-200 hover:border-cyan-400/50'
            }`}
          >
            {projSnap.hideCentralGeometry ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{projSnap.hideCentralGeometry ? 'Show Central Core' : 'Hide Core (360° Stage)'}</span>
          </button>
          <select
            value={projSnap.cameraViewMode}
            onChange={(e) => spatialProjectionBus.setCameraViewMode(e.target.value as CameraViewMode)}
            aria-label="Camera Perspective Mode"
            className="px-3 py-2 rounded-lg text-xs font-mono bg-black/70 border border-white/15 text-cyan-200 focus:border-cyan-400 focus:outline-none cursor-pointer"
          >
            <option value="default-stage">Camera: Default Stage</option>
            <option value="first-person-gimbal">Camera: 1st-Person Gimbal POV</option>
            <option value="third-person-gimbal">Camera: 3rd-Person Orbital</option>
          </select>
          <button
            type="button"
            onClick={() => spatialProjectionBus.setFftDrivenProjection(!projSnap.fftDrivenProjection)}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              projSnap.fftDrivenProjection
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-white/15 bg-black/50 text-slate-400'
            }`}
          >
            FFT Projection {projSnap.fftDrivenProjection ? 'On' : 'Off'}
          </button>
          {projSnap.skyboxMode !== 'shader-ambient' && (
            <button
              type="button"
              onClick={() => spatialProjectionBus.resetSkyboxToAmbient()}
              className="px-3 py-2 rounded-lg text-xs font-medium border border-rose-400/40 text-rose-200 hover:bg-rose-500/15 cursor-pointer whitespace-nowrap shrink-0"
            >
              Reset Skybox
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {busyLabel && (
        <div className="px-4 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/40 text-xs font-mono text-cyan-200">
          {busyLabel}
        </div>
      )}
      {researchInteractionId && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-xs font-mono text-amber-200 tabular-nums">
          Deep Research Background Job {researchInteractionId.slice(0, 12)} · Status: {researchStatus}
        </div>
      )}
      {noticeMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/40 text-xs text-emerald-200">
          {noticeMsg}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/50 text-xs text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Multi-Channel Real-Time Voice, Translation & Transcription Strip */}
      <div className="p-4 rounded-xl bg-slate-950/90 border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Radio className="w-4 h-4 text-cyan-400" />
            <span>Multi-Channel Live Audio, Translate &amp; Stenography</span>
            <span className="font-mono text-[11px] text-slate-400">· {liveStatus}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['voice', 'Gemini 3.8 Live'],
                ['voice-thinking', 'Live + Thinking'],
                ['translate', 'Live Translate'],
                ['transcribe', 'Live Transcribe'],
              ] as const
            ).map(([mId, label]) => (
              <button
                key={mId}
                type="button"
                onClick={() => setLiveMode(mId)}
                disabled={liveConnected}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  liveMode === mId
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'bg-black/50 text-slate-400 border border-white/10 hover:text-white'
                } disabled:opacity-60`}
              >
                {label}
              </button>
            ))}

            {liveMode === 'translate' && (
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                disabled={liveConnected}
                className="px-2.5 py-1.5 rounded-lg text-xs font-mono bg-black/70 border border-white/15 text-amber-200"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setAutoProjectVoice((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoProjectVoice
                  ? 'border-emerald-400/50 text-emerald-200 bg-emerald-500/10'
                  : 'border-white/10 text-slate-400 bg-black/50'
              }`}
            >
              Auto-Project Concepts {autoProjectVoice ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => (liveConnected ? stopLiveAudio() : void startLiveAudio())}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                liveConnected
                  ? 'bg-rose-500 text-white hover:bg-rose-600'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              }`}
            >
              {liveConnected ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{liveConnected ? 'Disconnect Mic' : 'Connect Live Audio'}</span>
            </button>
          </div>
        </div>

        {(projSnap.liveTranscripts.length > 0 || interimAsr) && (
          <div className="max-h-28 overflow-y-auto rounded-lg bg-black/60 border border-white/10 p-2.5 space-y-1 text-xs font-mono">
            {projSnap.liveTranscripts.slice(-6).map((t) => (
              <div key={t.id} className="text-slate-300">
                <span className="text-cyan-400 uppercase mr-2">[{t.speaker}]</span>
                <span>{t.text}</span>
              </div>
            ))}
            {interimAsr && <div className="text-amber-300/80 italic">{interimAsr}...</div>}
          </div>
        )}
      </div>

      {/* Main Two-Column Grid: Unified Fetch Seed Composer (Left) + Mapped RenderObject Array (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Seed Composer & Endpoint Matrix */}
        <div className="lg:col-span-7 p-4 rounded-xl bg-slate-950/90 border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Fetch Seed Composer &amp; Model Router
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SEED_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSeedPrompt(preset.prompt)}
                  className="px-2.5 py-1 rounded text-[11px] bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={seedPrompt}
            onChange={(e) => setSeedPrompt(e.target.value)}
            rows={3}
            placeholder="Describe a mathematical manifold, 360° skybox world, live market research query, or document question..."
            className="w-full rounded-xl bg-black/70 border border-white/15 p-3 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div>
              <label className="block text-slate-400 mb-1">Aspect Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16' | '1:1')}
                className="w-full rounded-lg bg-black/70 border border-white/15 p-2 text-white"
              >
                <option value="16:9">16:9 Panoramic</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Placement Target</label>
              <select
                value={projectionFormat}
                onChange={(e) =>
                  setProjectionFormat(e.target.value as SpatialPlacementConfig['projectionFormat'])
                }
                className="w-full rounded-lg bg-black/70 border border-white/15 p-2 text-white"
              >
                <option value="skybox-360">360° Skybox + Array</option>
                <option value="hologram-array">3D Hologram Array</option>
                <option value="first-person-hud">1st-Person HUD Ring</option>
                <option value="docked-inspector">Docked Inspector</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Routing Policy</label>
              <select
                value={lanePreference}
                onChange={(e) =>
                  setLanePreference(
                    e.target.value as 'auto-saver' | 'force-image' | 'force-search' | 'force-math'
                  )
                }
                className="w-full rounded-lg bg-black/70 border border-white/15 p-2 text-white"
              >
                <option value="auto-saver">Auto Decision-1</option>
                <option value="force-image">Force Image Forge</option>
                <option value="force-search">Force Search Brief</option>
                <option value="force-math">Force Mathematica</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Image Engine</label>
              <select
                value={imageTier}
                onChange={(e) => setImageTier(e.target.value as 'lite' | 'nano-banana-2.1')}
                className="w-full rounded-lg bg-black/70 border border-white/15 p-2 text-white"
              >
                <option value="lite">3.1 Flash Lite Image</option>
                <option value="nano-banana-2.1">Nano Banana 2.1 (Gated)</option>
              </select>
            </div>
          </div>

          {/* File & Media Input + Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {attachedFile
                  ? `Attached: ${attachedFile.name}`
                  : 'Attach PDF / DOCX / XLSX / PPTX / Image / MP4'}
              </span>
              <input
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.json,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mp3,.wav,.m4a,.ogg"
                onChange={(e) => void handleFileAttach(e.target.files?.[0])}
                className="hidden"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={bypassCache}
                onChange={(e) => setBypassCache(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Bypass Merkle Seed Cache</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => void runFetchSeed()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Execute Fetch Seed</span>
            </button>

            <button
              type="button"
              onClick={() => void runImageForge()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5 text-cyan-300" />
              <span>Forge / Edit Image</span>
            </button>

            <button
              type="button"
              onClick={() => void runSearchGrounding()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-emerald-300" />
              <span>Google Search Ground</span>
            </button>

            <button
              type="button"
              onClick={() => void runDocumentAnalysis()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-amber-300" />
              <span>{attachedFile?.isAudio ? 'Transcribe Audio' : 'Analyze Document'}</span>
            </button>

            <button
              type="button"
              onClick={capture360CanvasVideo}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 text-cyan-300" />
              <span>Capture 4s 3D Loop</span>
            </button>

            <button
              type="button"
              onClick={() => void runAntigravityMcp()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-violet-300" />
              <span>Antigravity + MCP</span>
            </button>
          </div>

          {/* Gated Workspace Premium & MCP Extensions Row */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="text-[11px] font-mono text-slate-400">
              Workspace-Signed Gated Lanes (Requires Signed-In Account + Server Billing Access) &amp; MCP Connector
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <input
                type="url"
                value={mcpServerUrl}
                onChange={(e) => setMcpServerUrl(e.target.value)}
                placeholder="Optional HTTPS MCP Server URL (e.g. https://mcp.example.com/mcp)"
                className="rounded-lg bg-black/70 border border-white/15 px-3 py-2 text-white font-mono text-xs"
              />
              <input
                type="password"
                value={mcpAuthToken}
                onChange={(e) => setMcpAuthToken(e.target.value)}
                placeholder="Optional MCP Bearer Token"
                className="rounded-lg bg-black/70 border border-white/15 px-3 py-2 text-white font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runVideoForge()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-black/60 hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5 text-amber-300" />
                <span>Omni 1.2 Flash Video</span>
              </button>

              <button
                type="button"
                onClick={() => void runDeepResearch()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-black/60 hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-cyan-300" />
                <span>Deep Research Agent</span>
              </button>

              <button
                type="button"
                onClick={() => void startOrStopGenieWorld()}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs cursor-pointer whitespace-nowrap ${
                  genieActive
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-black/60 hover:bg-white/10 border-white/15 text-slate-200'
                }`}
              >
                {genieActive ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-300" />}
                <span>{genieActive ? 'Stop Genie 4 World' : 'Genie 4 Live World (WebRTC)'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Mapped Spatial RenderObject Array Inspector */}
        <div className="lg:col-span-5 p-4 rounded-xl bg-slate-950/90 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <span>Mapped renderObject Array ({projSnap.renderObjects.length})</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              Skybox: {projSnap.skyboxMode}
            </span>
          </div>

          {projSnap.renderObjects.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
              Execute a Fetch Seed, Image Forge, Search Query, or Document Analysis to populate 3D spatial renderObject nodes.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {projSnap.renderObjects.map((obj) => {
                const isSel = selectedObj?.id === obj.id;
                return (
                  <div
                    key={obj.id}
                    onClick={() => spatialProjectionBus.selectObject(obj.id)}
                    className={`p-3 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                      isSel
                        ? 'bg-cyan-500/10 border-cyan-400/50'
                        : 'bg-black/50 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{obj.title}</span>
                      <span className="font-mono text-[10px] text-cyan-300 whitespace-nowrap tabular-nums">
                        [{obj.arrayIndex}] · {(obj.semanticScore * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {obj.kind} · {obj.laneUsed} · pos [{obj.worldPosition.join(', ')}]
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedObj && (
            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="text-xs font-semibold text-cyan-200">{selectedObj.title}</div>
              {selectedObj.assetData.imageUrl && (
                <img
                  src={selectedObj.assetData.imageUrl}
                  alt={selectedObj.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-40 object-cover rounded-lg border border-white/10"
                />
              )}
              {selectedObj.assetData.videoUrl && (
                <video
                  src={selectedObj.assetData.videoUrl}
                  controls
                  loop
                  muted
                  className="w-full max-h-40 rounded-lg border border-white/10 bg-black"
                />
              )}
              <div className="text-xs text-slate-300 whitespace-pre-wrap max-h-32 overflow-y-auto bg-black/50 p-2.5 rounded-lg border border-white/10">
                {selectedObj.assetData.markdown || selectedObj.summary}
              </div>

              {selectedObj.assetData.sources && selectedObj.assetData.sources.length > 0 && (
                <div className="space-y-1 text-[11px]">
                  <div className="font-mono text-slate-400">Grounded Web Sources:</div>
                  {selectedObj.assetData.sources.slice(0, 4).map((s, idx) => (
                    <a
                      key={idx}
                      href={s.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-cyan-300 hover:underline"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {(selectedObj.assetData.imageUrl || selectedObj.assetData.videoUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedObj.assetData.imageUrl) {
                        spatialProjectionBus.projectImageToSkybox(
                          selectedObj.assetData.imageUrl,
                          selectedObj.title
                        );
                      } else if (selectedObj.assetData.videoUrl) {
                        spatialProjectionBus.projectVideoUrlToSkybox(
                          selectedObj.assetData.videoUrl,
                          selectedObj.title
                        );
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Project 360° Skybox</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => spatialProjectionBus.focusOnObject(selectedObj.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-200 text-xs cursor-pointer"
                >
                  Focus Camera
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void speakSelectedTts(selectedObj.assetData.voiceSummary || selectedObj.summary)
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-200 text-xs cursor-pointer"
                >
                  <Volume2 className="w-3 h-3 text-emerald-300" />
                  <span>Speak TTS</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPendingDocExport(selectedObj)}
                  disabled={!authSnap.hasToken}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-200 text-xs cursor-pointer disabled:opacity-40"
                >
                  Export to Docs
                </button>

                <button
                  type="button"
                  onClick={() => spatialProjectionBus.removeObject(selectedObj.id)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal Before Writing to Google Docs */}
      {pendingDocExport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="max-w-md w-full p-5 rounded-2xl bg-slate-950 border border-cyan-400/50 space-y-4">
            <div className="text-sm font-semibold text-white">Confirm Google Docs Export</div>
            <div className="text-xs text-slate-300">
              Create a new Google Doc titled &ldquo;Nexus Seed · {pendingDocExport.title}&rdquo; in your signed-in Google Workspace account ({authSnap.email})?
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDocExport(null)}
                className="px-4 py-2 rounded-lg bg-white/10 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmExportToDocs()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm Export</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
