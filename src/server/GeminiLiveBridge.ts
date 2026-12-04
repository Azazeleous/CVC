import {
  Behavior,
  FunctionResponseScheduling,
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

type LiveMode = 'voice' | 'voice-thinking' | 'translate' | 'transcribe';

interface LiveInitPayload {
  type: 'init';
  mode?: LiveMode;
  targetLanguageCode?: string;
  voiceName?: string;
  seedContext?: string;
}

interface LiveClientPacket {
  type?: string;
  mode?: LiveMode;
  targetLanguageCode?: string;
  voiceName?: string;
  seedContext?: string;
  audio?: string; // 16kHz PCM base64
  text?: string;
  video?: string; // base64 jpeg <= 1 FPS
}

function createLiveClient(): GoogleGenAI {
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

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function createGeminiLiveWss(): WebSocketServer {
  const liveWss = new WebSocketServer({ noServer: true });

  liveWss.on('connection', (clientWs: WebSocket) => {
    let activeSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let activeMode: LiveMode = 'voice';
    let isClosing = false;

    const closeLiveSession = () => {
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // ignore close errors
        }
        activeSession = null;
      }
    };

    const startLiveSession = async (init: LiveInitPayload) => {
      closeLiveSession();
      activeMode = init.mode || 'voice';
      const voiceName = init.voiceName || 'Zephyr';
      const targetLanguageCode = init.targetLanguageCode || 'es';
      const seedContext = (init.seedContext || '').slice(0, 600);

      let ai: GoogleGenAI;
      try {
        ai = createLiveClient();
      } catch (err) {
        safeSend(clientWs, {
          type: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      const projectSpatialConcept: FunctionDeclaration = {
        name: 'projectSpatialConcept',
        description:
          'Creates or updates a holographic 3D renderObject node or skybox visual mood directly inside the Nexus viewport from the spoken conversation.',
        behavior: Behavior.NON_BLOCKING,
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short 3-6 word concept title' },
            summary: { type: Type.STRING, description: '1-2 sentence technical visual summary' },
            primaryHex: { type: Type.STRING, description: 'Hex color accent e.g. #06b6d4' },
            hideCore: {
              type: Type.BOOLEAN,
              description: 'Set true to hide central core meshes and showcase full 360 skybox stage',
            },
          },
          required: ['title', 'summary'],
        },
      };

      try {
        if (activeMode === 'translate') {
          // Dedicated interpreter pipeline: NO systemInstruction, NO tools, 16kHz audio only
          activeSession = await ai.live.connect({
            model: 'gemini-3.5-live-translate-preview',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              translationConfig: {
                targetLanguageCode,
                echoTargetLanguage: false,
              },
            } as unknown as Parameters<GoogleGenAI['live']['connect']>[0]['config'],
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, { type: 'audio', audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  safeSend(clientWs, { type: 'interrupted' });
                }
              },
              onerror: (e: unknown) => {
                safeSend(clientWs, { type: 'error', error: String(e) });
              },
            },
          });
        } else if (activeMode === 'transcribe') {
          activeSession = await ai.live.connect({
            model: 'gemini-3.5-transcribe-live',
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: [],
              },
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent as
                  | (NonNullable<LiveServerMessage['serverContent']> & {
                      interimInputTranscription?: { text?: string };
                    })
                  | undefined;
                if (content?.interimInputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'interimTranscript',
                    text: content.interimInputTranscription.text,
                  });
                }
                if (content?.inputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'transcript',
                    text: content.inputTranscription.text,
                  });
                }
              },
              onerror: (e: unknown) => {
                safeSend(clientWs, { type: 'error', error: String(e) });
              },
            },
          });
        } else if (activeMode === 'voice-thinking') {
          activeSession = await ai.live.connect({
            model: 'gemini-3.8-live-extended-thinking',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.HIGH,
              },
              tools: [{ functionDeclarations: [projectSpatialConcept] }],
              systemInstruction:
                `You are the Nexus 360° Spatial Director. Speak concisely. When the user describes concepts to visualize, call projectSpatialConcept asynchronously. Context: ${seedContext}`,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend(clientWs, { type: 'inputTranscript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  safeSend(clientWs, { type: 'outputTranscript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, { type: 'audio', audio: part.inlineData.data });
                  }
                }
                for (const call of message.toolCall?.functionCalls ?? []) {
                  safeSend(clientWs, {
                    type: 'spatialToolAction',
                    name: call.name,
                    args: call.args || {},
                  });
                  activeSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { result: 'Projected onto Nexus 360 spatial stage.' },
                        scheduling: FunctionResponseScheduling.WHEN_IDLE,
                      },
                    ],
                  });
                }
                if (content?.interactionStatus) {
                  safeSend(clientWs, {
                    type: 'interactionStatus',
                    status: content.interactionStatus,
                  });
                }
                if (content?.interrupted) {
                  safeSend(clientWs, { type: 'interrupted' });
                }
              },
              onerror: (e: unknown) => {
                safeSend(clientWs, { type: 'error', error: String(e) });
              },
            },
          });
        } else {
          // Standard low-latency Gemini 3.8 Live voice conversation (no thinkingConfig allowed here)
          activeSession = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction:
                `You are the Nexus 360° Skybox & Twin Voice Director. Answer crisply in natural spoken language and help direct visualizations. ${seedContext}`,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend(clientWs, { type: 'inputTranscript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  safeSend(clientWs, { type: 'outputTranscript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, { type: 'audio', audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  safeSend(clientWs, { type: 'interrupted' });
                }
              },
              onerror: (e: unknown) => {
                safeSend(clientWs, { type: 'error', error: String(e) });
              },
            },
          });
        }

        if (!isClosing) {
          safeSend(clientWs, {
            type: 'ready',
            mode: activeMode,
            targetLanguageCode,
          });
        }
      } catch (err) {
        safeSend(clientWs, {
          type: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };

    clientWs.on('message', async (rawData) => {
      let msg: LiveClientPacket;
      try {
        msg = JSON.parse(rawData.toString()) as LiveClientPacket;
      } catch {
        return;
      }

      if (msg.type === 'init') {
        await startLiveSession(msg as LiveInitPayload);
        return;
      }

      if (!activeSession) return;

      if (typeof msg.audio === 'string' && msg.audio.length > 0) {
        activeSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }

      if (typeof msg.video === 'string' && msg.video.length > 0 && activeMode !== 'translate' && activeMode !== 'transcribe') {
        activeSession.sendRealtimeInput({
          video: { data: msg.video, mimeType: 'image/jpeg' },
        });
      }

      if (typeof msg.text === 'string' && msg.text.trim() && activeMode !== 'translate' && activeMode !== 'transcribe') {
        activeSession.sendRealtimeInput({
          text: msg.text.trim().slice(0, 1200),
        });
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      closeLiveSession();
    });

    clientWs.on('error', () => {
      isClosing = true;
      closeLiveSession();
    });
  });

  return liveWss;
}
