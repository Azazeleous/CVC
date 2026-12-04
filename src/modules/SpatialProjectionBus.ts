export interface SpatialPlacementConfig {
  radius: number;
  azimuthRad: number;
  elevationRad: number;
  scale: number;
  projectionFormat:
    | 'skybox-360'
    | 'hologram-array'
    | 'first-person-hud'
    | 'third-person-stage'
    | 'docked-inspector';
  aspectRatio: '16:9' | '9:16' | '1:1';
}

export interface SpatialRenderObjectSeed {
  id: string;
  laneUsed:
    | 'local-math'
    | 'decision-routed-core'
    | 'image-lite'
    | 'image-nano-banana'
    | 'omni-video'
    | 'deep-research'
    | 'antigravity-mcp'
    | 'genie-world';
  tokenCostTier: 'zero-token' | 'low-cost-core' | 'premium-gated';
  kind:
    | 'image-hologram'
    | 'video-hologram'
    | 'mathematica-manifold'
    | 'research-dossier'
    | 'web-grounding'
    | 'document-brief'
    | 'genie-stream';
  title: string;
  summary: string;
  placement: SpatialPlacementConfig;
  assetData: {
    imageUrl?: string;
    videoUrl?: string;
    markdown?: string;
    sources?: Array<{ title: string; uri: string }>;
    matrixCoeffs?: number[];
    decisionScores?: Record<string, unknown>;
    interactiveWorld?: { interactionId: string; authToken: string };
    interactionId?: string;
    voiceSummary?: string;
  };
  semanticScore: number;
  cachedHit: boolean;
  createdAt: number;
}

export interface MappedSpatialRenderObject extends SpatialRenderObjectSeed {
  arrayIndex: number;
  worldPosition: [number, number, number];
  lookAtOrigin: [number, number, number];
  panelDimensions: [number, number];
  fftBandIndex: number;
}

export type CameraViewMode = 'default-stage' | 'first-person-gimbal' | 'third-person-gimbal';
export type SkyboxMode = 'shader-ambient' | 'image-360' | 'video-360';

export interface LiveTranscriptItem {
  id: string;
  speaker: 'user' | 'ai' | 'translate' | 'asr' | 'tool';
  text: string;
  ts: number;
}

export interface SkyboxProjectionState {
  skyboxMode: SkyboxMode;
  activeMediaUrl: string | null;
  activeVideoElement: HTMLVideoElement | null;
  skyboxMediaTitle: string | null;
  skyboxBlend: number;
  hideCentralGeometry: boolean;
  cameraViewMode: CameraViewMode;
  cameraRequestNonce: number;
  focusPosition: [number, number, number] | null;
  fftDrivenProjection: boolean;
  renderObjects: MappedSpatialRenderObject[];
  selectedObjectId: string | null;
  liveTranscripts: LiveTranscriptItem[];
}

/**
 * Deterministic `renderObject` mapper invoked via `descriptors.map(renderObject)`
 * Converts a normalized seed descriptor + array index into spatial 3D coordinates,
 * aspect dimensions, and FFT frequency bin binding.
 */
export function renderObject(
  seed: SpatialRenderObjectSeed,
  index: number,
  allSeeds: readonly SpatialRenderObjectSeed[]
): MappedSpatialRenderObject {
  const count = Math.max(1, allSeeds.length);
  const azimuth =
    Number.isFinite(seed.placement.azimuthRad)
      ? seed.placement.azimuthRad
      : (index / count) * Math.PI * 2;
  const elevation = Number.isFinite(seed.placement.elevationRad)
    ? Math.max(-0.9, Math.min(0.9, seed.placement.elevationRad))
    : ((index % 3) - 1) * 0.28;

  const baseRadius =
    seed.placement.projectionFormat === 'first-person-hud'
      ? Math.min(seed.placement.radius || 5.2, 5.5)
      : Math.max(4.4, Math.min(16, seed.placement.radius || 6.4));

  const cosEl = Math.cos(elevation);
  const x = baseRadius * cosEl * Math.cos(azimuth);
  const y = baseRadius * Math.sin(elevation) + 0.65;
  const z = baseRadius * cosEl * Math.sin(azimuth);

  let panelDimensions: [number, number] = [3.2, 1.8];
  if (seed.placement.aspectRatio === '9:16') {
    panelDimensions = [1.8, 3.2];
  } else if (seed.placement.aspectRatio === '1:1') {
    panelDimensions = [2.4, 2.4];
  }

  return {
    ...seed,
    arrayIndex: index,
    worldPosition: [Number(x.toFixed(3)), Number(y.toFixed(3)), Number(z.toFixed(3))],
    lookAtOrigin: [0, 0.4, 0],
    panelDimensions,
    fftBandIndex: (index * 11 + 5) % 64,
  };
}

type Listener = () => void;

class SpatialProjectionBus {
  private seeds: SpatialRenderObjectSeed[] = [];
  private state: SkyboxProjectionState = {
    skyboxMode: 'shader-ambient',
    activeMediaUrl: null,
    activeVideoElement: null,
    skyboxMediaTitle: null,
    skyboxBlend: 0.78,
    hideCentralGeometry: false,
    cameraViewMode: 'default-stage',
    cameraRequestNonce: 0,
    focusPosition: null,
    fftDrivenProjection: true,
    renderObjects: [],
    selectedObjectId: null,
    liveTranscripts: [],
  };

  private listeners = new Set<Listener>();

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public getState(): SkyboxProjectionState {
    return this.state;
  }

  private rebuildMappedArray(): void {
    const mapped = this.seeds.map((item, idx, arr) => renderObject(item, idx, arr));
    this.state = {
      ...this.state,
      renderObjects: mapped,
    };
  }

  public ingestSeeds(
    incoming: SpatialRenderObjectSeed[],
    autoProjectToSkybox = true
  ): MappedSpatialRenderObject[] {
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return this.state.renderObjects;
    }

    const next = [...this.seeds];
    for (const item of incoming) {
      const existingIdx = next.findIndex((x) => x.id === item.id);
      if (existingIdx >= 0) {
        next[existingIdx] = item;
      } else {
        next.push(item);
      }
    }
    this.seeds = next.slice(-16);
    this.rebuildMappedArray();

    const newest = incoming[incoming.length - 1];
    this.state = {
      ...this.state,
      selectedObjectId: newest.id,
    };

    if (autoProjectToSkybox) {
      if (newest.assetData.imageUrl) {
        this.projectImageToSkybox(newest.assetData.imageUrl, newest.title);
        return this.state.renderObjects;
      }
      if (newest.assetData.videoUrl) {
        this.projectVideoUrlToSkybox(newest.assetData.videoUrl, newest.title);
        return this.state.renderObjects;
      }
    }

    this.emit();
    return this.state.renderObjects;
  }

  public projectImageToSkybox(imageUrl: string, title?: string): void {
    if (this.state.activeVideoElement) {
      try {
        this.state.activeVideoElement.pause();
        this.state.activeVideoElement.src = '';
      } catch {
        // ignore cleanup error
      }
    }
    this.state = {
      ...this.state,
      skyboxMode: 'image-360',
      activeMediaUrl: imageUrl,
      activeVideoElement: null,
      skyboxMediaTitle: title || 'Projected 360° Image Texture',
    };
    this.emit();
  }

  public projectVideoElementToSkybox(videoEl: HTMLVideoElement, title?: string): void {
    this.state = {
      ...this.state,
      skyboxMode: 'video-360',
      activeMediaUrl: videoEl.src || null,
      activeVideoElement: videoEl,
      skyboxMediaTitle: title || 'Projected 360° Video Stream',
    };
    this.emit();
  }

  public projectVideoUrlToSkybox(videoUrl: string, title?: string): HTMLVideoElement {
    if (this.state.activeVideoElement) {
      try {
        this.state.activeVideoElement.pause();
        this.state.activeVideoElement.src = '';
      } catch {
        // ignore cleanup error
      }
    }
    const video = document.createElement('video');
    video.src = videoUrl;
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    void video.play().catch(() => {
      // autoplay handled when user interacts
    });

    this.projectVideoElementToSkybox(video, title);
    return video;
  }

  public resetSkyboxToAmbient(): void {
    if (this.state.activeVideoElement) {
      try {
        this.state.activeVideoElement.pause();
        this.state.activeVideoElement.src = '';
      } catch {
        // ignore
      }
    }
    this.state = {
      ...this.state,
      skyboxMode: 'shader-ambient',
      activeMediaUrl: null,
      activeVideoElement: null,
      skyboxMediaTitle: null,
    };
    this.emit();
  }

  public setSkyboxBlend(blend: number): void {
    const safe = Math.max(0.1, Math.min(1, blend));
    this.state = { ...this.state, skyboxBlend: safe };
    this.emit();
  }

  public setHideCentralGeometry(hidden: boolean): void {
    if (this.state.hideCentralGeometry === hidden) return;
    this.state = { ...this.state, hideCentralGeometry: hidden };
    this.emit();
  }

  public toggleHideCentralGeometry(): boolean {
    const next = !this.state.hideCentralGeometry;
    this.setHideCentralGeometry(next);
    return next;
  }

  public setCameraViewMode(mode: CameraViewMode): void {
    this.state = {
      ...this.state,
      cameraViewMode: mode,
      focusPosition: null,
      cameraRequestNonce: this.state.cameraRequestNonce + 1,
    };
    this.emit();
  }

  public focusOnObject(id: string): void {
    const target = this.state.renderObjects.find((o) => o.id === id);
    if (!target) return;
    this.state = {
      ...this.state,
      selectedObjectId: id,
      focusPosition: target.worldPosition,
      cameraRequestNonce: this.state.cameraRequestNonce + 1,
    };
    this.emit();
  }

  public selectObject(id: string | null): void {
    this.state = { ...this.state, selectedObjectId: id };
    this.emit();
  }

  public updateObjectPlacement(
    id: string,
    patch: Partial<SpatialPlacementConfig>
  ): void {
    this.seeds = this.seeds.map((s) =>
      s.id === id
        ? { ...s, placement: { ...s.placement, ...patch } }
        : s
    );
    this.rebuildMappedArray();
    this.emit();
  }

  public removeObject(id: string): void {
    this.seeds = this.seeds.filter((s) => s.id !== id);
    this.rebuildMappedArray();
    if (this.state.selectedObjectId === id) {
      this.state = { ...this.state, selectedObjectId: this.seeds[0]?.id ?? null };
    } else {
      this.state = { ...this.state };
    }
    this.emit();
  }

  public setFftDrivenProjection(enabled: boolean): void {
    this.state = { ...this.state, fftDrivenProjection: enabled };
    this.emit();
  }

  public pushLiveTranscript(speaker: LiveTranscriptItem['speaker'], text: string): void {
    const clean = text.trim();
    if (!clean) return;
    const entry: LiveTranscriptItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      speaker,
      text: clean,
      ts: Date.now(),
    };
    this.state = {
      ...this.state,
      liveTranscripts: [...this.state.liveTranscripts.slice(-29), entry],
    };
    this.emit();
  }

  public clearLiveTranscripts(): void {
    this.state = { ...this.state, liveTranscripts: [] };
    this.emit();
  }
}

export const spatialProjectionBus = new SpatialProjectionBus();
