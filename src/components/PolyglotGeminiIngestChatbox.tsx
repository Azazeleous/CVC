import { useState } from 'react';
import { Upload, MessageSquare, Send, Sparkles, CheckCircle2, FileCode, Cpu, Loader2 } from 'lucide-react';
import { secureSyncManager } from '../modules/SecureSyncManager';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export function PolyglotGeminiIngestChatbox() {
  const [polyglotInput, setPolyglotInput] = useState<string>(
`# Example Python / JSON / YAML / Markdown Polyglot Ingestion
def compute_nexus_metric(x: float) -> float:
    return x * 3.14159 / 2.0

cluster_config = {
    "node_id": "nexus-alpha-99",
    "protocols": ["QC-L", "ARX-256", "Bellman-Dissipation"]
}
`
  );
  const [activeFormat, setActiveFormat] = useState<'python' | 'json' | 'yaml' | 'csv' | 'markdown' | 'raw'>('python');
  const [ingestedStatus, setIngestedStatus] = useState<string>('Ready for polyglot ingestion.');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Hello! I am your Gemini Polyglot AI Assistant. Ingest any code, JSON, Python, CSV, or markdown payload above, and ask me anything about its architecture, vulnerabilities, or optimization!' }
  ]);
  const [promptInput, setPromptInput] = useState<string>('Explain the core functions and cryptographic protocols defined in this payload.');
  const [loadingAI, setLoadingAI] = useState<boolean>(false);

  const handleIngestState = () => {
    try {
      // Secure sync ingestion
      secureSyncManager.encryptAndEncode({ format: activeFormat, content: polyglotInput });
      setIngestedStatus(`Successfully ingested [${activeFormat.toUpperCase()}] payload (${polyglotInput.length} chars) into secure state.`);
    } catch (err: any) {
      setIngestedStatus(`Ingestion error: ${err.message}`);
    }
  };

  const handleSendChat = async () => {
    if (!promptInput.trim() || loadingAI) return;
    const userMsg = promptInput.trim();
    setPromptInput('');
    setChatMessages((prev) => [...prev, { role: 'user', content: userMsg }, { role: 'assistant', content: '' }]);
    setLoadingAI(true);

    try {
      const res = await fetch('/api/gemini/chat-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: userMsg,
          contextData: polyglotInput,
        }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Streaming request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim()) as { text?: string; error?: string; done?: boolean };
          if (payload.error) throw new Error(payload.error);
          if (payload.text) {
            accumulated += payload.text;
            setChatMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = { role: 'assistant', content: accumulated };
              return copy;
            });
          }
        }
      }

      if (!accumulated) {
        setChatMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = { role: 'assistant', content: 'No response generated.' };
          return copy;
        });
      }
    } catch (err: any) {
      setChatMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: `Network/API Error: ${err.message}`,
        };
        return copy;
      });
    } finally {
      setLoadingAI(false);
    }
  };

  return (
    <div className="space-y-6 font-mono text-xs text-white">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-fuchsia-500/15 border border-emerald-400/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FileCode className="w-6 h-6 text-emerald-400" />
          <div>
            <div className="font-bold text-sm text-emerald-200">POLYGLOT STATE INGESTION &amp; GEMINI 4 STREAMING CHATBOX</div>
            <div className="text-white/60 text-[11px]">Accepts Python, JSON, YAML, CSV, Markdown, and Code payloads integrated with Gemini 4 Hydrogen SSE</div>
          </div>
        </div>
        <div className="bg-black/60 px-3 py-1.5 rounded-xl border border-white/15 text-[11px] text-emerald-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> Gemini 4 Stream
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Polyglot Ingestion Panel */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)] flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="font-bold text-cyan-200 flex items-center gap-2">
                <Upload className="w-4 h-4 text-cyan-400" /> POLYGLOT SOURCE INGESTION
              </span>
              <div className="flex bg-black/60 p-1 rounded-lg border border-white/15 text-[10px]">
                {(['python', 'json', 'yaml', 'csv', 'markdown', 'raw'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setActiveFormat(fmt)}
                    className={`px-2 py-0.5 rounded uppercase font-bold transition-colors ${
                      activeFormat === fmt ? 'bg-cyan-500/30 text-cyan-200' : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={12}
              value={polyglotInput}
              onChange={(e) => setPolyglotInput(e.target.value)}
              placeholder="Paste any polyglot file content (Python, JSON, CSV, YAML, Markdown, etc.) here..."
              className="w-full bg-black/80 border border-white/20 rounded-xl p-3 text-cyan-200 font-mono text-xs focus:outline-none focus:border-cyan-400 scrollbar-thin scrollbar-thumb-cyan-500/30"
            />
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={handleIngestState}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-black font-bold hover:brightness-110 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
            >
              <CheckCircle2 className="w-4 h-4" /> INGEST & SECURELY SYNC INTO STATE
            </button>
            <div className="text-[11px] text-emerald-400 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/30 text-center">
              {ingestedStatus}
            </div>
          </div>
        </div>

        {/* Gemini AI Chatbox Integration */}
        <div className="p-5 rounded-2xl bg-black/75 border border-white/15 space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.8)] flex flex-col justify-between h-[520px]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-bold text-fuchsia-200 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-fuchsia-400" /> GEMINI AI CHATBOX ASSISTANT
            </span>
            <span className="text-[10px] text-white/50">Context: {activeFormat.toUpperCase()} Ingested</span>
          </div>

          {/* Chat Messages Log */}
          <div className="flex-1 overflow-y-auto space-y-3 p-3 rounded-xl bg-black/90 border border-white/10 scrollbar-thin scrollbar-thumb-fuchsia-500/30 max-h-[340px]">
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border ${
                  msg.role === 'user'
                    ? 'bg-cyan-500/10 border-cyan-400/30 ml-6 text-cyan-200'
                    : 'bg-white/5 border-white/10 mr-6 text-white/90'
                }`}
              >
                <div className="text-[10px] font-bold text-white/40 mb-1">
                  {msg.role === 'user' ? 'YOU' : 'GEMINI AI ASSISTANT'}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
              </div>
            ))}
            {loadingAI && (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 mr-6 text-white/70 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-fuchsia-400" />
                <span>Gemini is analyzing your polyglot data context...</span>
              </div>
            )}
          </div>

          {/* Prompt Input */}
          <div className="flex gap-2 pt-2">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSendChat(); }}
              placeholder="Ask Gemini about your ingested code/data..."
              className="flex-1 bg-black/80 border border-white/20 rounded-xl p-2.5 text-white focus:outline-none focus:border-fuchsia-400"
            />
            <button
              type="button"
              onClick={() => void handleSendChat()}
              disabled={loadingAI}
              className="px-4 py-2.5 rounded-xl bg-fuchsia-500 text-black font-bold hover:brightness-110 transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(217,70,239,0.3)] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" /> ASK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
