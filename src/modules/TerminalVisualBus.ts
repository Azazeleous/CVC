export interface SentimentVisualState {
  emotion: string;
  valence: number; // -1..1
  arousal: number; // 0..1
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  motionSpeed: number; // 0.3..2.6
  shaderTurbulence: number; // 0.1..1.0
  aiVoiceTranscription: string;
  userInput: string;
  summary: string;
  isAnalyzing: boolean;
  error: string | null;
  updatedAt: number;
}

export interface FsEntryItem {
  name: string;
  kind: 'dir' | 'file';
  path: string;
}

export interface VisualTerminalOutput {
  id: string;
  kind: 'command' | 'dir' | 'file' | 'system' | 'ai-voice' | 'error';
  title: string;
  body: string;
  entries?: FsEntryItem[];
  emotionTag?: string;
  accentHex?: string;
  ts: number;
}

export type GselDockTabId = 'telemetry' | 'collision' | 'commodities';

export interface TerminalSystemHooks {
  setFrequencyMHz?: (freq: number) => void;
  setSoundBankBusHz?: (hz: number) => void;
  toggleOtaecoSonar?: (enabled?: boolean) => void;
  setSierpinskiEnabled?: (enabled: boolean) => void;
  setGselDockTab?: (tab: GselDockTabId) => void;
  setPanelMode?: (id: string, mode: 'minimized' | 'expanded' | 'dual-expanded' | 'footer-docked') => void;
  minimizeAllPanels?: () => void;
  setPocketDoorOpen?: (side: 'left' | 'right', open: boolean) => void;
}

type Listener = () => void;

function clampHex(hex: unknown, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

class TerminalVisualBus {
  private terminalOnlyMode = false;
  private cwd = '/';
  private visualOutputs: VisualTerminalOutput[] = [
    {
      id: 'init-boot',
      kind: 'system',
      title: 'Centralized Visual Terminal Ready',
      body: 'Type "ls", "cd src", "cat metadata.json", "sys", "mode terminal", or any natural sentence for live AI sentiment shaders & voice transcription.',
      ts: Date.now(),
    },
  ];
  private sentiment: SentimentVisualState = {
    emotion: 'calm',
    valence: 0.35,
    arousal: 0.32,
    primaryHex: '#041e2e',
    secondaryHex: '#081026',
    accentHex: '#22d3ee',
    motionSpeed: 0.85,
    shaderTurbulence: 0.35,
    aiVoiceTranscription: 'Awaiting voice or terminal prompt to attune spatial sentiment field.',
    userInput: '',
    summary: 'Neutral baseline harmonic field',
    isAnalyzing: false,
    error: null,
    updatedAt: Date.now(),
  };

  private systemHooks: TerminalSystemHooks = {};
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

  public registerSystemHooks(hooks: TerminalSystemHooks): void {
    this.systemHooks = { ...this.systemHooks, ...hooks };
  }

  public getSystemHooks(): TerminalSystemHooks {
    return this.systemHooks;
  }

  public isTerminalOnlyMode(): boolean {
    return this.terminalOnlyMode;
  }

  public setTerminalOnlyMode(enabled: boolean): void {
    if (this.terminalOnlyMode === enabled) return;
    this.terminalOnlyMode = enabled;
    this.emit();
  }

  public toggleTerminalOnlyMode(): boolean {
    this.terminalOnlyMode = !this.terminalOnlyMode;
    this.emit();
    return this.terminalOnlyMode;
  }

  public getCwd(): string {
    return this.cwd;
  }

  public setCwd(nextCwd: string): void {
    this.cwd = nextCwd || '/';
    this.emit();
  }

  public getVisualOutputs(): readonly VisualTerminalOutput[] {
    return this.visualOutputs;
  }

  public pushOutput(output: Omit<VisualTerminalOutput, 'id' | 'ts'>): void {
    const entry: VisualTerminalOutput = {
      ...output,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
    };
    this.visualOutputs = [...this.visualOutputs.slice(-17), entry];
    this.emit();
  }

  public clearOutputs(): void {
    this.visualOutputs = [];
    this.emit();
  }

  public getSentiment(): SentimentVisualState {
    return this.sentiment;
  }

  public setAnalyzing(isAnalyzing: boolean, userInput?: string): void {
    this.sentiment = {
      ...this.sentiment,
      isAnalyzing,
      error: isAnalyzing ? null : this.sentiment.error,
      userInput: userInput !== undefined ? userInput : this.sentiment.userInput,
    };
    this.emit();
  }

  public applySentimentResult(
    raw: Partial<SentimentVisualState>,
    userInput: string
  ): SentimentVisualState {
    const valence =
      typeof raw.valence === 'number' && Number.isFinite(raw.valence)
        ? Math.max(-1, Math.min(1, raw.valence))
        : 0;
    const arousal =
      typeof raw.arousal === 'number' && Number.isFinite(raw.arousal)
        ? Math.max(0, Math.min(1, raw.arousal))
        : 0.5;
    const motionSpeed =
      typeof raw.motionSpeed === 'number' && Number.isFinite(raw.motionSpeed)
        ? Math.max(0.3, Math.min(2.6, raw.motionSpeed))
        : 0.7 + arousal * 1.4;
    const shaderTurbulence =
      typeof raw.shaderTurbulence === 'number' && Number.isFinite(raw.shaderTurbulence)
        ? Math.max(0.1, Math.min(1.0, raw.shaderTurbulence))
        : 0.25 + arousal * 0.65;

    const next: SentimentVisualState = {
      emotion: typeof raw.emotion === 'string' && raw.emotion.trim() ? raw.emotion.trim() : 'reflective',
      valence,
      arousal,
      primaryHex: clampHex(raw.primaryHex, '#0c2340'),
      secondaryHex: clampHex(raw.secondaryHex, '#111827'),
      accentHex: clampHex(raw.accentHex, '#38bdf8'),
      motionSpeed,
      shaderTurbulence,
      aiVoiceTranscription:
        typeof raw.aiVoiceTranscription === 'string' && raw.aiVoiceTranscription.trim()
          ? raw.aiVoiceTranscription.trim()
          : 'Emotional state synchronized with background visual shader.',
      userInput,
      summary:
        typeof raw.summary === 'string' && raw.summary.trim()
          ? raw.summary.trim()
          : 'Dynamic emotional state active',
      isAnalyzing: false,
      error: null,
      updatedAt: Date.now(),
    };
    this.sentiment = next;
    this.emit();
    return next;
  }

  public setSentimentError(errorMsg: string): void {
    this.sentiment = {
      ...this.sentiment,
      isAnalyzing: false,
      error: errorMsg,
      updatedAt: Date.now(),
    };
    this.emit();
  }
}

export const terminalVisualBus = new TerminalVisualBus();
