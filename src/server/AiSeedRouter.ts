import express, { type Express, type Request, type Response } from 'express';
import path from 'path';
import { promises as fs } from 'fs';
import { createHash, randomUUID } from 'crypto';
import JSZip from 'jszip';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface SpatialPlacementConfig {
  radius: number;
  azimuthRad: number;
  elevationRad: number;
  scale: number;
  projectionFormat: 'skybox-360' | 'hologram-array' | 'first-person-hud' | 'third-person-stage' | 'docked-inspector';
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
  kind: 'image-hologram' | 'video-hologram' | 'mathematica-manifold' | 'research-dossier' | 'web-grounding' | 'document-brief' | 'genie-stream';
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

interface DailyBudgetLedger {
  dateKey: string;
  callsByLane: {
    decisions: number;
    embeddings: number;
    hydrogenCore: number;
    imageLite: number;
    ttsAndTranscribe: number;
    premiumGated: number;
    antigravityMcp: number;
  };
  cacheHitsSaved: number;
  dailyBudgetCap: number;
  recentSeeds: Array<{
    cacheKey: string;
    prompt: string;
    descriptor: SpatialRenderObjectSeed;
    ts: number;
  }>;
}

const ARCHETYPE_ANCHORS = [
  { label: 'Orbital Skybox & Atmospheric Panorama Sphere', azimuthRad: 0.0, elevationRad: 0.15, radius: 7.4 },
  { label: 'FinTech Arbitrage, Logistics Corridor & Market Manifold', azimuthRad: 1.05, elevationRad: 0.25, radius: 6.2 },
  { label: 'Proof-of-Work Cryptography, Prime Lattice & Merkle Tree', azimuthRad: 2.25, elevationRad: -0.1, radius: 6.0 },
  { label: 'Abstract Algebra, Differential Geometry & Mathematica Matrix', azimuthRad: 3.45, elevationRad: 0.35, radius: 6.4 },
  { label: 'Real-Time Acoustic FFT, Voice Telemetry & Communication Channel', azimuthRad: 4.55, elevationRad: -0.2, radius: 5.8 },
  { label: 'Enterprise Document Intelligence, Research & Compliance Audit', azimuthRad: 5.5, elevationRad: 0.1, radius: 6.6 },
];

function createStandardClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createBetaClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cosineSim(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / Math.max(1e-12, Math.sqrt(na) * Math.sqrt(nb));
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<w:p[^>]*>/g, '\n')
    .replace(/<a:p[^>]*>/g, '\n')
    .replace(/<row[^>]*>/g, '\n')
    .replace(/<\/t>|<\/v>|<\/a:t>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocumentContent(
  fileName: string,
  mimeType: string,
  base64Data: string
): Promise<{ mode: 'pdf-binary' | 'extracted-text'; textContent?: string; cleanMime: string }> {
  const lowerName = fileName.toLowerCase();
  if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return { mode: 'pdf-binary', cleanMime: 'application/pdf' };
  }

  const buffer = Buffer.from(base64Data, 'base64');

  if (lowerName.endsWith('.docx') || mimeType.includes('wordprocessingml')) {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) throw new Error('Invalid .docx archive: missing word/document.xml');
    return {
      mode: 'extracted-text',
      cleanMime: 'text/plain',
      textContent: stripXmlTags(docXml).slice(0, 48000),
    };
  }

  if (lowerName.endsWith('.pptx') || mimeType.includes('presentationml')) {
    const zip = await JSZip.loadAsync(buffer);
    const slideNames = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/\d+/)?.[0] || 0);
        const nb = Number(b.match(/\d+/)?.[0] || 0);
        return na - nb;
      });
    const parts: string[] = [];
    for (const slideName of slideNames.slice(0, 40)) {
      const xml = await zip.file(slideName)?.async('string');
      if (xml) {
        parts.push(`[${slideName}]\n${stripXmlTags(xml)}`);
      }
    }
    return {
      mode: 'extracted-text',
      cleanMime: 'text/plain',
      textContent: parts.join('\n\n').slice(0, 48000),
    };
  }

  if (lowerName.endsWith('.xlsx') || mimeType.includes('spreadsheetml')) {
    const zip = await JSZip.loadAsync(buffer);
    const sharedXml = await zip.file('xl/sharedStrings.xml')?.async('string');
    const sharedStrings: string[] = [];
    if (sharedXml) {
      const matches = sharedXml.match(/<si>[\s\S]*?<\/si>/g) || [];
      for (const m of matches) {
        sharedStrings.push(stripXmlTags(m));
      }
    }
    const sheetNames = Object.keys(zip.files)
      .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort();
    const out: string[] = [];
    for (const sName of sheetNames.slice(0, 12)) {
      const xml = await zip.file(sName)?.async('string');
      if (!xml) continue;
      const rows = xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || [];
      const rowLines = rows.slice(0, 200).map((row) => {
        const cells = row.match(/<c\b[\s\S]*?<\/c>/g) || [];
        return cells
          .map((cell) => {
            const isShared = /\bt="s"/.test(cell);
            const valMatch = cell.match(/<v>([^<]*)<\/v>/) || cell.match(/<t[^>]*>([^<]*)<\/t>/);
            const rawVal = valMatch?.[1] ?? '';
            if (isShared) {
              const idx = Number(rawVal);
              return Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal;
            }
            return rawVal;
          })
          .join(' | ');
      });
      out.push(`[${sName}]\n${rowLines.join('\n')}`);
    }
    return {
      mode: 'extracted-text',
      cleanMime: 'text/plain',
      textContent: out.join('\n\n').slice(0, 48000),
    };
  }

  // Fallback UTF-8 text (.txt, .csv, .json, .md)
  return {
    mode: 'extracted-text',
    cleanMime: 'text/plain',
    textContent: buffer.toString('utf8').slice(0, 48000),
  };
}

function getImageFromInteraction(interaction: unknown): { data: string; mimeType: string } | null {
  const obj = interaction as {
    output_image?: { data?: string; mime_type?: string };
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };

  if (obj.output_image?.data) {
    return {
      data: obj.output_image.data,
      mimeType: obj.output_image.mime_type || 'image/png',
    };
  }

  for (const step of obj.steps ?? []) {
    if (step.type === 'model_output') {
      const img = step.content?.find((c) => c.type === 'image' && c.data);
      if (img?.data) {
        return {
          data: img.data,
          mimeType: img.mime_type || 'image/png',
        };
      }
    }
  }
  return null;
}

function extractInteractionText(interaction: unknown): string {
  const obj = interaction as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }
  let text = '';
  for (const step of obj.steps ?? []) {
    if (step.type === 'model_output') {
      for (const item of step.content ?? []) {
        if (item.type === 'text' && item.text) {
          text += item.text;
        }
      }
    }
  }
  return text.trim();
}

function extractInteractionImages(interaction: unknown): Array<{ data: string; mimeType: string }> {
  const out: Array<{ data: string; mimeType: string }> = [];
  const obj = interaction as {
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };
  for (const step of obj.steps ?? []) {
    if (step.type === 'model_output') {
      for (const item of step.content ?? []) {
        if (item.type === 'image' && item.data) {
          out.push({ data: item.data, mimeType: item.mime_type || 'image/png' });
        }
      }
    }
  }
  return out;
}

function formatApiError(err: unknown): { status: number; message: string; billingRequired: boolean } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const billingRequired =
    lower.includes('billing') ||
    lower.includes('freetier') ||
    lower.includes('paid') ||
    lower.includes('permission_denied') ||
    lower.includes('quota');
  if (lower.includes('gemini_api_key is not configured')) {
    return { status: 503, message: msg, billingRequired: false };
  }
  if (billingRequired) {
    return {
      status: 402,
      message: `${msg} (This endpoint requires billing-enabled GEMINI_API_KEY access.)`,
      billingRequired: true,
    };
  }
  return { status: 500, message: msg, billingRequired: false };
}

export function registerAiSeedRoutes(
  app: Express,
  deps: {
    getPowStatus: () => unknown;
    setPowDifficulty?: (diff: number) => void;
    getTwinSummary: () => { twinName: string; epoch: number; merkleRoot: string };
    getLatticeState: () => { latticeStateHash: string; merkleRoot: string; cellsCount: number };
  }
): void {
  // Large JSON limit for inline PDF/office/audio/image uploads
  app.use('/api/ai', express.json({ limit: '28mb' }));

  const sparsebundleRoot = path.resolve(process.cwd(), '.nexus-sparsebundle');
  const budgetFilePath = path.join(sparsebundleRoot, 'ai-seed-budget.json');

  function todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  async function loadBudgetLedger(): Promise<DailyBudgetLedger> {
    await fs.mkdir(sparsebundleRoot, { recursive: true });
    const today = todayKey();
    try {
      const raw = await fs.readFile(budgetFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DailyBudgetLedger>;
      if (parsed.dateKey !== today) {
        const rolled: DailyBudgetLedger = {
          dateKey: today,
          callsByLane: {
            decisions: 0,
            embeddings: 0,
            hydrogenCore: 0,
            imageLite: 0,
            ttsAndTranscribe: 0,
            premiumGated: 0,
            antigravityMcp: 0,
          },
          cacheHitsSaved: 0,
          dailyBudgetCap: typeof parsed.dailyBudgetCap === 'number' ? parsed.dailyBudgetCap : 250,
          recentSeeds: Array.isArray(parsed.recentSeeds) ? parsed.recentSeeds.slice(-16) : [],
        };
        await fs.writeFile(budgetFilePath, JSON.stringify(rolled, null, 2), 'utf8');
        return rolled;
      }
      return {
        dateKey: today,
        callsByLane: {
          decisions: parsed.callsByLane?.decisions ?? 0,
          embeddings: parsed.callsByLane?.embeddings ?? 0,
          hydrogenCore: parsed.callsByLane?.hydrogenCore ?? 0,
          imageLite: parsed.callsByLane?.imageLite ?? 0,
          ttsAndTranscribe: parsed.callsByLane?.ttsAndTranscribe ?? 0,
          premiumGated: parsed.callsByLane?.premiumGated ?? 0,
          antigravityMcp: parsed.callsByLane?.antigravityMcp ?? 0,
        },
        cacheHitsSaved: parsed.cacheHitsSaved ?? 0,
        dailyBudgetCap: typeof parsed.dailyBudgetCap === 'number' ? parsed.dailyBudgetCap : 250,
        recentSeeds: Array.isArray(parsed.recentSeeds) ? parsed.recentSeeds.slice(-16) : [],
      };
    } catch {
      const fresh: DailyBudgetLedger = {
        dateKey: today,
        callsByLane: {
          decisions: 0,
          embeddings: 0,
          hydrogenCore: 0,
          imageLite: 0,
          ttsAndTranscribe: 0,
          premiumGated: 0,
          antigravityMcp: 0,
        },
        cacheHitsSaved: 0,
        dailyBudgetCap: 250,
        recentSeeds: [],
      };
      await fs.writeFile(budgetFilePath, JSON.stringify(fresh, null, 2), 'utf8');
      return fresh;
    }
  }

  async function saveBudgetLedger(ledger: DailyBudgetLedger): Promise<void> {
    await fs.mkdir(sparsebundleRoot, { recursive: true });
    await fs.writeFile(budgetFilePath, JSON.stringify(ledger, null, 2), 'utf8');
  }

  function hasWorkspaceSession(req: Request): { signedIn: boolean; email: string | null } {
    const auth = req.headers.authorization;
    const emailHeader = req.headers['x-workspace-email'];
    const signedIn = Boolean(auth && auth.startsWith('Bearer ') && auth.slice(7).trim().length >= 12);
    const email = typeof emailHeader === 'string' && emailHeader.trim() ? emailHeader.trim() : null;
    return { signedIn, email };
  }

  function totalDailyCalls(ledger: DailyBudgetLedger): number {
    const c = ledger.callsByLane;
    return (
      c.decisions +
      c.embeddings +
      c.hydrogenCore +
      c.imageLite +
      c.ttsAndTranscribe +
      c.premiumGated +
      c.antigravityMcp
    );
  }

  // Budget & Seed Cache Telemetry Endpoint
  app.get('/api/ai/seed-budget', async (_req: Request, res: Response) => {
    try {
      const ledger = await loadBudgetLedger();
      res.json({
        success: true,
        ledger: {
          ...ledger,
          totalDailyCalls: totalDailyCalls(ledger),
          recentSeeds: ledger.recentSeeds.map((s) => ({
            cacheKey: s.cacheKey,
            prompt: s.prompt,
            title: s.descriptor.title,
            kind: s.descriptor.kind,
            laneUsed: s.descriptor.laneUsed,
            ts: s.ts,
          })),
        },
        powStatus: deps.getPowStatus(),
        twin: deps.getTwinSummary(),
        lattice: deps.getLatticeState(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  app.post('/api/ai/seed-budget/cap', async (req: Request, res: Response) => {
    try {
      const cap = Number(req.body?.dailyBudgetCap);
      if (!Number.isFinite(cap) || cap < 10 || cap > 5000) {
        return res.status(400).json({ success: false, error: 'dailyBudgetCap must be between 10 and 5000.' });
      }
      const ledger = await loadBudgetLedger();
      ledger.dailyBudgetCap = Math.floor(cap);
      await saveBudgetLedger(ledger);
      res.json({ success: true, dailyBudgetCap: ledger.dailyBudgetCap });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  // Unified Fetch Seed Orchestrator: Decision-1 (0 output tokens) -> Embedding-2 Clustering -> Target Model Execution -> Spatial Descriptor Array
  app.post('/api/ai/seed-orchestrate', async (req: Request, res: Response) => {
    try {
      const {
        seedPrompt,
        aspectRatio = '16:9',
        projectionFormat = 'skybox-360',
        lanePreference = 'auto-saver',
        bypassCache = false,
        customPlacement,
        referenceImageBase64,
        referenceImageMime,
      } = req.body || {};

      const cleanPrompt = typeof seedPrompt === 'string' ? seedPrompt.trim().slice(0, 3500) : '';
      if (!cleanPrompt) {
        return res.status(400).json({ success: false, error: 'seedPrompt is required.' });
      }

      const ledger = await loadBudgetLedger();
      if (totalDailyCalls(ledger) >= ledger.dailyBudgetCap) {
        return res.status(429).json({
          success: false,
          error: `Daily runtime budget cap reached (${ledger.dailyBudgetCap} calls). Increase cap or wait until UTC midnight.`,
        });
      }

      const safeAspect: '16:9' | '9:16' | '1:1' =
        aspectRatio === '9:16' || aspectRatio === '1:1' ? aspectRatio : '16:9';
      const safeFormat: SpatialPlacementConfig['projectionFormat'] =
        projectionFormat === 'hologram-array' ||
        projectionFormat === 'first-person-hud' ||
        projectionFormat === 'third-person-stage' ||
        projectionFormat === 'docked-inspector'
          ? projectionFormat
          : 'skybox-360';

      const cacheKey = createHash('sha256')
        .update(`${cleanPrompt}:${safeAspect}:${safeFormat}:${lanePreference}`)
        .digest('hex')
        .slice(0, 20);

      if (!bypassCache && !referenceImageBase64) {
        const hit = ledger.recentSeeds.find((s) => s.cacheKey === cacheKey);
        if (hit) {
          ledger.cacheHitsSaved += 1;
          await saveBudgetLedger(ledger);
          const cloned: SpatialRenderObjectSeed = {
            ...hit.descriptor,
            id: randomUUID(),
            cachedHit: true,
            createdAt: Date.now(),
          };
          return res.json({
            success: true,
            cachedHit: true,
            descriptors: [cloned],
            decisionRouting: hit.descriptor.assetData.decisionScores || null,
            ledger: { totalDailyCalls: totalDailyCalls(ledger), cacheHitsSaved: ledger.cacheHitsSaved, callsByLane: ledger.callsByLane },
          });
        }
      }

      const ai = createStandardClient();
      const betaAi = createBetaClient();
      const workspace = hasWorkspaceSession(req);
      const powState = deps.getPowStatus() as { activeScheme?: string; difficulty?: number; blocksMined?: number };
      const twinState = deps.getTwinSummary();
      const latticeState = deps.getLatticeState();

      // Step 1: Zero-Output-Token Decision API Routing
      const systemContext = JSON.stringify({
        seedPrompt: cleanPrompt,
        powScheme: powState.activeScheme || 'totient-prime',
        powDifficulty: powState.difficulty ?? 2,
        twinEpoch: twinState.epoch,
        latticeCells: latticeState.cellsCount,
        workspaceSignedIn: workspace.signedIn,
      });

      const decisionRes = await betaAi.decisions.create({
        model: 'gemini-decision-1',
        input: systemContext,
        questions: {
          should_search_ground: {
            type: 'noul',
            instructions: 'Does this fetch seed request require live external web search facts via Google Search?',
            criteria: {
              true_description: 'Requires live news, financial prices, standards, laws, current research, or external web facts.',
              false_description: 'Purely generative artwork, local math, abstract geometry, or internal concept synthesis.',
            },
          },
          primary_render_lane: {
            type: 'choice',
            instructions: 'Choose the best rendering synthesis lane for this fetch seed.',
            criteria: {
              image_skybox_forge: 'Visual scene, skybox landscape, 3D holographic artwork, texture, or illustration.',
              mathematica_manifold: 'Abstract algebra, calculus matrix, prime lattice, PoW hash math, or quantitative model.',
              web_grounded_brief: 'Live research briefing, market arbitrage synthesis, or verified external knowledge.',
            },
          },
          computational_intensity: {
            type: 'score',
            instructions: 'Rate required computational intensity and spatial density from lightweight to high complexity.',
            criteria: [
              'Minimal quick HUD note',
              'Standard single spatial hologram',
              'Synchronized multi-node cluster',
              'Dense high-dimensional manifold & PoW boost',
            ],
          },
        },
      });
      ledger.callsByLane.decisions += 1;

      const answers = decisionRes.answers ?? {};
      const searchAns = answers.should_search_ground;
      const laneAns = answers.primary_render_lane;
      const intensityAns = answers.computational_intensity;

      const useSearch = searchAns?.type === 'noul' ? searchAns.noul > 0.55 : false;
      let chosenLane = laneAns?.type === 'choice' ? laneAns.choice : 'web_grounded_brief';
      if (lanePreference === 'force-image') chosenLane = 'image_skybox_forge';
      if (lanePreference === 'force-search') chosenLane = 'web_grounded_brief';
      if (lanePreference === 'force-math') chosenLane = 'mathematica_manifold';

      const intensityScore = intensityAns?.type === 'score' ? intensityAns.score : 1.5;
      if (deps.setPowDifficulty && intensityScore >= 2.3 && (powState.difficulty ?? 2) < 3) {
        deps.setPowDifficulty(3);
      }

      // Step 2: Semantic Clustering via gemini-embedding-2
      const embContents = [cleanPrompt, ...ARCHETYPE_ANCHORS.map((a) => a.label)];
      const embRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: embContents,
      });
      ledger.callsByLane.embeddings += 1;

      const embList = embRes.embeddings || [];
      const seedVec = embList[0]?.values || [];
      let bestAnchorIdx = 0;
      let bestSim = 0.5;
      if (seedVec.length > 0) {
        for (let i = 0; i < ARCHETYPE_ANCHORS.length; i++) {
          const anchorVec = embList[i + 1]?.values || [];
          if (anchorVec.length === 0) continue;
          const sim = cosineSim(seedVec, anchorVec);
          if (sim > bestSim) {
            bestSim = sim;
            bestAnchorIdx = i;
          }
        }
      }

      const matchedAnchor = ARCHETYPE_ANCHORS[bestAnchorIdx];
      const placement: SpatialPlacementConfig = {
        radius:
          typeof customPlacement?.radius === 'number'
            ? Math.max(2.5, Math.min(18, customPlacement.radius))
            : matchedAnchor.radius,
        azimuthRad:
          typeof customPlacement?.azimuthRad === 'number'
            ? customPlacement.azimuthRad
            : matchedAnchor.azimuthRad + ((ledger.recentSeeds.length % 5) - 2) * 0.22,
        elevationRad:
          typeof customPlacement?.elevationRad === 'number'
            ? customPlacement.elevationRad
            : matchedAnchor.elevationRad,
        scale: 1.0 + Math.min(0.45, intensityScore * 0.12),
        projectionFormat: safeFormat,
        aspectRatio: safeAspect,
      };

      const descriptors: SpatialRenderObjectSeed[] = [];

      // Step 3: Execute Target Generation
      if (chosenLane === 'image_skybox_forge') {
        const inputPayload =
          typeof referenceImageBase64 === 'string' && referenceImageBase64.length > 16
            ? [
                {
                  type: 'image' as const,
                  data: referenceImageBase64,
                  mime_type: typeof referenceImageMime === 'string' ? referenceImageMime : 'image/png',
                },
                {
                  type: 'text' as const,
                  text: cleanPrompt,
                },
              ]
            : `${cleanPrompt}. Ultra-crisp panoramic visual projection suitable for 360 spatial backdrop.`;

        const interaction = await ai.interactions.create({
          model: 'gemini-3.1-flash-lite-image',
          input: inputPayload,
          response_modalities: ['image', 'text'],
          generation_config: {
            image_config: {
              aspect_ratio: safeAspect,
              image_size: '1K',
            },
          },
        });
        ledger.callsByLane.imageLite += 1;

        const imgOut = getImageFromInteraction(interaction);
        if (!imgOut) {
          throw new Error('Image model returned no image output.');
        }

        descriptors.push({
          id: randomUUID(),
          laneUsed: 'image-lite',
          tokenCostTier: 'low-cost-core',
          kind: 'image-hologram',
          title: cleanPrompt.slice(0, 64),
          summary: extractInteractionText(interaction) || `Synthesized ${safeAspect} holographic texture projected at azimuth ${matchedAnchor.azimuthRad.toFixed(2)} rad.`,
          placement,
          assetData: {
            imageUrl: `data:${imgOut.mimeType};base64,${imgOut.data}`,
            decisionScores: answers,
            voiceSummary: `Generated and projected spatial visual for ${cleanPrompt.slice(0, 80)}.`,
          },
          semanticScore: Number(bestSim.toFixed(4)),
          cachedHit: false,
          createdAt: Date.now(),
        });
      } else if (chosenLane === 'mathematica_manifold') {
        const mathResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Formulate a Mathematica-grade abstract algebra / differential matrix model and compact spatial summary for this seed:\n\nSeed: ${cleanPrompt}\nActive Twin Merkle: ${twinState.merkleRoot}\nSpherical Lattice Hash: ${latticeState.latticeStateHash}\nPoW Difficulty: ${powState.difficulty ?? 2}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                matrixCoeffs: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                  description: '6 real spectral coefficients between -2.5 and 2.5 driving 3D manifold modulation',
                },
                markdownReport: { type: Type.STRING },
                voiceSummary: { type: Type.STRING },
              },
              required: ['title', 'summary', 'matrixCoeffs', 'markdownReport', 'voiceSummary'],
            },
          },
        });
        ledger.callsByLane.hydrogenCore += 1;

        const parsed = JSON.parse((mathResp.text || '{}').trim()) as {
          title?: string;
          summary?: string;
          matrixCoeffs?: number[];
          markdownReport?: string;
          voiceSummary?: string;
        };

        descriptors.push({
          id: randomUUID(),
          laneUsed: 'decision-routed-core',
          tokenCostTier: 'low-cost-core',
          kind: 'mathematica-manifold',
          title: (parsed.title || cleanPrompt).slice(0, 64),
          summary: parsed.summary || 'Abstract algebra & spectral manifold tensor computed.',
          placement,
          assetData: {
            markdown: parsed.markdownReport || parsed.summary || '',
            matrixCoeffs: Array.isArray(parsed.matrixCoeffs) && parsed.matrixCoeffs.length > 0
              ? parsed.matrixCoeffs.slice(0, 6)
              : [1.1, -0.7, 1.4, 0.85, -1.2, 0.95],
            decisionScores: answers,
            voiceSummary: parsed.voiceSummary || parsed.summary,
          },
          semanticScore: Number(bestSim.toFixed(4)),
          cachedHit: false,
          createdAt: Date.now(),
        });
      } else {
        // web_grounded_brief (with optional googleSearch)
        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Synthesize a clear, concise, actionable technical brief for this live Nexus seed (PoW difficulty ${powState.difficulty ?? 2}, Twin epoch ${twinState.epoch}):\n\n${cleanPrompt}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
          },
        });
        ledger.callsByLane.hydrogenCore += 1;

        const chunks =
          (resp.candidates?.[0] as { groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } } | undefined)
            ?.groundingMetadata?.groundingChunks ?? [];
        const sources = chunks
          .filter((c) => c.web?.uri)
          .map((c) => ({ title: c.web?.title || c.web!.uri!, uri: c.web!.uri! }));

        const fullText = (resp.text || '').trim();
        descriptors.push({
          id: randomUUID(),
          laneUsed: 'decision-routed-core',
          tokenCostTier: 'low-cost-core',
          kind: 'web-grounding',
          title: cleanPrompt.slice(0, 64),
          summary: fullText.split('\n').slice(0, 3).join(' ').slice(0, 240),
          placement,
          assetData: {
            markdown: fullText,
            sources,
            decisionScores: answers,
            voiceSummary: fullText.slice(0, 220),
          },
          semanticScore: Number(bestSim.toFixed(4)),
          cachedHit: false,
          createdAt: Date.now(),
        });
      }

      if (descriptors[0]) {
        ledger.recentSeeds = [
          ...ledger.recentSeeds.slice(-15),
          {
            cacheKey,
            prompt: cleanPrompt,
            descriptor: descriptors[0],
            ts: Date.now(),
          },
        ];
        await saveBudgetLedger(ledger);
      }

      res.json({
        success: true,
        cachedHit: false,
        descriptors,
        decisionRouting: answers,
        matchedAnchor: matchedAnchor.label,
        ledger: {
          totalDailyCalls: totalDailyCalls(ledger),
          cacheHitsSaved: ledger.cacheHitsSaved,
          callsByLane: ledger.callsByLane,
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  // Image Creation & Editing Route (defaults to gemini-3.1-flash-lite-image; optionally allows nano-banana-2.1)
  app.post('/api/ai/image-forge', async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        aspectRatio = '16:9',
        modelTier = 'lite',
        referenceImageBase64,
        referenceImageMime = 'image/png',
      } = req.body || {};
      const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 2500) : '';
      if (!cleanPrompt) {
        return res.status(400).json({ success: false, error: 'prompt is required.' });
      }

      const workspace = hasWorkspaceSession(req);
      if (modelTier === 'nano-banana-2.1' && !workspace.signedIn) {
        return res.status(401).json({
          success: false,
          error: 'Sign in with Google Workspace to access gated Nano Banana 2.1 generation.',
        });
      }

      const ledger = await loadBudgetLedger();
      const targetModel =
        modelTier === 'nano-banana-2.1' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';
      const safeAspect = aspectRatio === '9:16' || aspectRatio === '1:1' ? aspectRatio : '16:9';

      const ai = createStandardClient();
      const inputPayload =
        typeof referenceImageBase64 === 'string' && referenceImageBase64.length > 16
          ? [
              {
                type: 'image' as const,
                data: referenceImageBase64,
                mime_type: String(referenceImageMime),
              },
              {
                type: 'text' as const,
                text: cleanPrompt,
              },
            ]
          : cleanPrompt;

      const interaction = await ai.interactions.create({
        model: targetModel,
        input: inputPayload,
        response_modalities: ['image', 'text'],
        generation_config: {
          image_config: {
            aspect_ratio: safeAspect,
            image_size: '1K',
          },
        },
      });

      if (modelTier === 'nano-banana-2.1') {
        ledger.callsByLane.premiumGated += 1;
      } else {
        ledger.callsByLane.imageLite += 1;
      }
      await saveBudgetLedger(ledger);

      const img = getImageFromInteraction(interaction);
      if (!img) {
        return res.status(502).json({ success: false, error: 'No image generated by model.' });
      }

      const descriptor: SpatialRenderObjectSeed = {
        id: randomUUID(),
        laneUsed: modelTier === 'nano-banana-2.1' ? 'image-nano-banana' : 'image-lite',
        tokenCostTier: modelTier === 'nano-banana-2.1' ? 'premium-gated' : 'low-cost-core',
        kind: 'image-hologram',
        title: cleanPrompt.slice(0, 64),
        summary: extractInteractionText(interaction) || `Generated ${safeAspect} image via ${targetModel}.`,
        placement: {
          radius: 6.4,
          azimuthRad: (ledger.callsByLane.imageLite * 0.7) % (Math.PI * 2),
          elevationRad: 0.15,
          scale: 1.15,
          projectionFormat: 'skybox-360',
          aspectRatio: safeAspect,
        },
        assetData: {
          imageUrl: `data:${img.mimeType};base64,${img.data}`,
          voiceSummary: `Projected ${safeAspect} visual for ${cleanPrompt.slice(0, 70)}.`,
        },
        semanticScore: 0.92,
        cachedHit: false,
        createdAt: Date.now(),
      };

      res.json({ success: true, model: targetModel, descriptor });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  // Document & Office File Intelligence (PDF, DOCX, XLSX, PPTX, TXT, CSV) via gemini-4-hydrogen
  app.post('/api/ai/analyze-doc', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, fileBase64, prompt } = req.body || {};
      if (typeof fileName !== 'string' || typeof fileBase64 !== 'string' || fileBase64.length < 4) {
        return res.status(400).json({ success: false, error: 'fileName and fileBase64 are required.' });
      }
      if (fileBase64.length > 22_000_000) {
        return res.status(413).json({ success: false, error: 'Uploaded document exceeds 16MB raw cap.' });
      }

      const extracted = await extractDocumentContent(
        fileName,
        typeof mimeType === 'string' ? mimeType : 'application/octet-stream',
        fileBase64
      );
      const userQuestion =
        typeof prompt === 'string' && prompt.trim()
          ? prompt.trim().slice(0, 1500)
          : 'Analyze this document thoroughly: summarize key findings, metrics, risks, and spatial node recommendations.';

      const ledger = await loadBudgetLedger();
      const ai = createStandardClient();

      const parts =
        extracted.mode === 'pdf-binary'
          ? [
              { inlineData: { data: fileBase64, mimeType: 'application/pdf' } },
              { text: `Document filename: ${fileName}\n\n${userQuestion}` },
            ]
          : [
              {
                text: `Document filename: ${fileName}\n\nExtracted Document Contents:\n${extracted.textContent || ''}\n\nTask: ${userQuestion}`,
              },
            ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              keyMetricsAndEntities: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
              voiceNarration: { type: Type.STRING },
            },
            required: ['title', 'executiveSummary', 'keyMetricsAndEntities', 'recommendedActions', 'voiceNarration'],
          },
        },
      });

      ledger.callsByLane.hydrogenCore += 1;
      await saveBudgetLedger(ledger);

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        title?: string;
        executiveSummary?: string;
        keyMetricsAndEntities?: string[];
        recommendedActions?: string[];
        voiceNarration?: string;
      };

      const markdown = [
        `### ${parsed.title || fileName}`,
        parsed.executiveSummary || '',
        '',
        '**Key Metrics & Entities**',
        ...(parsed.keyMetricsAndEntities || []).map((m) => `- ${m}`),
        '',
        '**Recommended Actions**',
        ...(parsed.recommendedActions || []).map((a) => `- ${a}`),
      ].join('\n');

      const descriptor: SpatialRenderObjectSeed = {
        id: randomUUID(),
        laneUsed: 'decision-routed-core',
        tokenCostTier: 'low-cost-core',
        kind: 'document-brief',
        title: (parsed.title || fileName).slice(0, 64),
        summary: parsed.executiveSummary || 'Document intelligence extraction complete.',
        placement: {
          radius: 5.9,
          azimuthRad: 5.15,
          elevationRad: 0.2,
          scale: 1.1,
          projectionFormat: 'hologram-array',
          aspectRatio: '16:9',
        },
        assetData: {
          markdown,
          voiceSummary: parsed.voiceNarration || parsed.executiveSummary,
        },
        semanticScore: 0.94,
        cachedHit: false,
        createdAt: Date.now(),
      };

      res.json({ success: true, extractedMode: extracted.mode, descriptor });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  // TTS Endpoint (gemini-3.8-flash-lite-tts, requires apiVersion: 'v1beta')
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    try {
      const { text, voiceName = 'Zephyr', style = 'Clear, analytical spatial director' } = req.body || {};
      const cleanText = typeof text === 'string' ? text.trim().slice(0, 1800) : '';
      if (!cleanText) {
        return res.status(400).json({ success: false, error: 'text is required.' });
      }
      const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const safeVoice = allowedVoices.has(voiceName) ? voiceName : 'Zephyr';

      const ttsAi = createBetaClient();
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: { style: String(style).slice(0, 120) },
              } as unknown as { text: string },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ success: false, error: 'TTS model returned no audio.' });
      }

      const ledger = await loadBudgetLedger();
      ledger.callsByLane.ttsAndTranscribe += 1;
      await saveBudgetLedger(ledger);

      res.json({
        success: true,
        mimeType: 'audio/wav',
        audioBase64: base64Audio,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  // Workspace-Gated Premium Omni 1.2 Flash Video Endpoint (requires billing-enabled key)
  app.post('/api/ai/video-forge', async (req: Request, res: Response) => {
    try {
      const workspace = hasWorkspaceSession(req);
      if (!workspace.signedIn) {
        return res.status(401).json({
          success: false,
          error: 'Sign in with Google Workspace to unlock the gated Omni 1.2 Flash video pipeline.',
        });
      }
      const {
        prompt,
        aspectRatio = '16:9',
        duration = '6s',
        resolution = '720p',
        referenceImageBase64,
        referenceImageMime = 'image/png',
        previousInteractionId,
      } = req.body || {};

      const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 2000) : '';
      if (!cleanPrompt) {
        return res.status(400).json({ success: false, error: 'prompt is required.' });
      }

      const safeAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
      const ai = createStandardClient();
      const inputPayload =
        typeof referenceImageBase64 === 'string' && referenceImageBase64.length > 16
          ? [
              { type: 'image' as const, mime_type: String(referenceImageMime), data: referenceImageBase64 },
              { type: 'text' as const, text: cleanPrompt },
            ]
          : cleanPrompt;

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          ...(typeof previousInteractionId === 'string' && previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
          input: inputPayload,
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: safeAspect,
            duration: typeof duration === 'string' ? duration : '6s',
            resolution: typeof resolution === 'string' ? resolution : '720p',
          },
        } as unknown as Parameters<typeof ai.interactions.create>[0],
        { timeout: 300000 }
      );

      const ledger = await loadBudgetLedger();
      ledger.callsByLane.premiumGated += 1;
      await saveBudgetLedger(ledger);

      const videoPart = (interaction as { output_video?: { data?: string; mime_type?: string } }).output_video;
      if (!videoPart?.data) {
        return res.status(502).json({ success: false, error: 'Omni 1.2 Flash did not return video bytes.' });
      }

      const mime = videoPart.mime_type || 'video/mp4';
      const descriptor: SpatialRenderObjectSeed = {
        id: randomUUID(),
        laneUsed: 'omni-video',
        tokenCostTier: 'premium-gated',
        kind: 'video-hologram',
        title: cleanPrompt.slice(0, 64),
        summary: `Synthesized ${safeAspect} video clip (${resolution}) via gemini-omni-1.2-flash.`,
        placement: {
          radius: 6.2,
          azimuthRad: 1.57,
          elevationRad: 0.1,
          scale: 1.25,
          projectionFormat: 'skybox-360',
          aspectRatio: safeAspect,
        },
        assetData: {
          videoUrl: `data:${mime};base64,${videoPart.data}`,
          interactionId: (interaction as { id?: string }).id,
          voiceSummary: `Video synthesis complete for ${cleanPrompt.slice(0, 60)}.`,
        },
        semanticScore: 0.96,
        cachedHit: false,
        createdAt: Date.now(),
      };

      res.json({ success: true, descriptor });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  // Workspace-Gated Deep Research Agent (Start + Poll)
  app.post('/api/ai/deep-research', async (req: Request, res: Response) => {
    try {
      const workspace = hasWorkspaceSession(req);
      if (!workspace.signedIn) {
        return res.status(401).json({
          success: false,
          error: 'Sign in with Google Workspace to launch Deep Research background synthesis.',
        });
      }
      const { query, collaborativePlanning = false, previousInteractionId, visualization = 'auto' } = req.body || {};
      const cleanQuery = typeof query === 'string' ? query.trim().slice(0, 3000) : '';
      if (!cleanQuery) {
        return res.status(400).json({ success: false, error: 'query is required.' });
      }

      const ai = createStandardClient();
      const interaction = await ai.interactions.create({
        agent: 'deep-research-preview-04-2026',
        input: cleanQuery,
        ...(typeof previousInteractionId === 'string' && previousInteractionId
          ? { previous_interaction_id: previousInteractionId }
          : {}),
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
          visualization: visualization === 'off' ? 'off' : 'auto',
          ...(collaborativePlanning ? { collaborative_planning: true } : {}),
        },
        background: true,
      } as unknown as Parameters<typeof ai.interactions.create>[0]);

      const ledger = await loadBudgetLedger();
      ledger.callsByLane.premiumGated += 1;
      await saveBudgetLedger(ledger);

      res.json({
        success: true,
        interactionId: (interaction as { id?: string }).id,
        status: (interaction as { status?: string }).status || 'in_progress',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  app.get('/api/ai/deep-research/:id', async (req: Request, res: Response) => {
    try {
      const interactionId = String(req.params.id || '').trim();
      if (!interactionId) {
        return res.status(400).json({ success: false, error: 'Missing interaction ID.' });
      }
      const ai = createStandardClient();
      const result = await ai.interactions.get(interactionId);
      const status = (result as { status?: string }).status || 'in_progress';
      if (status !== 'completed') {
        return res.json({
          success: true,
          interactionId,
          status,
          error: (result as { error?: unknown }).error ?? null,
        });
      }

      const text = extractInteractionText(result);
      const images = extractInteractionImages(result);
      const descriptor: SpatialRenderObjectSeed = {
        id: randomUUID(),
        laneUsed: 'deep-research',
        tokenCostTier: 'premium-gated',
        kind: 'research-dossier',
        title: `Deep Research Report (${interactionId.slice(0, 8)})`,
        summary: text.slice(0, 220),
        placement: {
          radius: 6.5,
          azimuthRad: 3.14,
          elevationRad: 0.25,
          scale: 1.2,
          projectionFormat: 'hologram-array',
          aspectRatio: '16:9',
        },
        assetData: {
          markdown: text,
          imageUrl: images[0] ? `data:${images[0].mimeType};base64,${images[0].data}` : undefined,
          interactionId,
          voiceSummary: text.slice(0, 220),
        },
        semanticScore: 0.98,
        cachedHit: false,
        createdAt: Date.now(),
      };

      res.json({ success: true, interactionId, status, descriptor });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  // Antigravity Sandbox Agent + MCP Server Connector Route
  app.post('/api/ai/antigravity-mcp', async (req: Request, res: Response) => {
    try {
      const { prompt, mcpServerUrl, mcpServerName = 'Nexus MCP Extension', mcpAuthToken } = req.body || {};
      const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 3000) : '';
      if (!cleanPrompt) {
        return res.status(400).json({ success: false, error: 'prompt is required.' });
      }

      const ai = createStandardClient();
      const tools: Array<Record<string, unknown>> = [
        { type: 'google_search' },
        { type: 'url_context' },
        { type: 'code_execution' },
      ];
      if (typeof mcpServerUrl === 'string' && mcpServerUrl.startsWith('https://')) {
        tools.push({
          type: 'mcp_server',
          name: String(mcpServerName).slice(0, 64),
          url: mcpServerUrl,
          ...(typeof mcpAuthToken === 'string' && mcpAuthToken.trim()
            ? { headers: { Authorization: `Bearer ${mcpAuthToken.trim()}` } }
            : {}),
        });
      }

      const interaction = await ai.interactions.create(
        {
          agent: 'antigravity-preview-09-2026',
          input: cleanPrompt,
          environment: 'remote',
          agent_config: {
            type: 'antigravity',
            model: 'gemini-4-hydrogen',
          },
          tools,
        } as unknown as Parameters<typeof ai.interactions.create>[0],
        { timeout: 300000 }
      );

      const ledger = await loadBudgetLedger();
      ledger.callsByLane.antigravityMcp += 1;
      await saveBudgetLedger(ledger);

      const outText = extractInteractionText(interaction);
      const descriptor: SpatialRenderObjectSeed = {
        id: randomUUID(),
        laneUsed: 'antigravity-mcp',
        tokenCostTier: 'low-cost-core',
        kind: 'research-dossier',
        title: `Antigravity Sandbox: ${cleanPrompt.slice(0, 42)}`,
        summary: outText.slice(0, 220),
        placement: {
          radius: 6.1,
          azimuthRad: 4.1,
          elevationRad: 0.12,
          scale: 1.15,
          projectionFormat: 'hologram-array',
          aspectRatio: '16:9',
        },
        assetData: {
          markdown: outText,
          interactionId: (interaction as { id?: string }).id,
          voiceSummary: outText.slice(0, 200),
        },
        semanticScore: 0.91,
        cachedHit: false,
        createdAt: Date.now(),
      };

      res.json({ success: true, descriptor });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });

  // Workspace-Gated Genie 4 Ephemeral Runtime Auth Token Minting (v1beta WebRTC World)
  app.post('/api/ai/genie-token', async (req: Request, res: Response) => {
    try {
      const workspace = hasWorkspaceSession(req);
      if (!workspace.signedIn) {
        return res.status(401).json({
          success: false,
          error: 'Sign in with Google Workspace to mint an ephemeral Genie 4 runtime token.',
        });
      }

      const betaAi = createBetaClient();
      const interaction = await betaAi.interactions.create({
        model: 'models/genie-4',
        api_version: 'v1beta',
      } as unknown as Parameters<typeof betaAi.interactions.create>[0]);

      const tokenResp = await (
        betaAi.interactions as unknown as {
          authTokens: { create: (id: string, opts: { api_version: string }) => Promise<{ auth_token: string }> };
        }
      ).authTokens.create((interaction as { id: string }).id, { api_version: 'v1beta' });

      const ledger = await loadBudgetLedger();
      ledger.callsByLane.premiumGated += 1;
      await saveBudgetLedger(ledger);

      res.json({
        success: true,
        interactionId: (interaction as { id: string }).id,
        authToken: tokenResp.auth_token,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
        billingRequired: formatted.billingRequired,
      });
    }
  });
}
