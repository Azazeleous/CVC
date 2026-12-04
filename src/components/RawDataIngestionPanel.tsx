import { useState } from 'react';
import { FileText, CheckCircle2, AlertCircle, Upload, Database } from 'lucide-react';
import { secureSyncManager } from '../modules/SecureSyncManager';

export function RawDataIngestionPanel() {
  const [inputText, setInputText] = useState<string>('{\n  "clusterId": "nexus-alpha-node",\n  "telemetryNodes": 12,\n  "status": "active"\n}');
  const [parseMode, setParseMode] = useState<'json' | 'text'>('json');
  const [ingestionResult, setIngestionResult] = useState<{
    success: boolean;
    summary: string;
    parsedData?: any;
  } | null>(null);

  const handleIngest = () => {
    try {
      let parsed: any;
      if (parseMode === 'json') {
        parsed = JSON.parse(inputText);
      } else {
        parsed = { rawText: inputText, lines: inputText.split('\n').length };
      }

      // Securely sync and store ingested data
      const packet = secureSyncManager.encryptAndEncode(parsed);

      setIngestionResult({
        success: true,
        summary: `Successfully parsed and integrated ${parseMode === 'json' ? 'JSON object with ' + Object.keys(parsed).length + ' keys' : 'raw text (' + parsed.lines + ' lines)'}. Encrypted and secured via QC-L sync manager.`,
        parsedData: parsed,
      });
    } catch (err: any) {
      setIngestionResult({
        success: false,
        summary: `Ingestion Error: ${err.message || 'Invalid format'}`,
      });
    }
  };

  return (
    <div className="space-y-4 font-mono text-xs">
      <div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/10">
        <div className="flex items-center gap-2 text-cyan-300 font-bold">
          <Upload className="w-4 h-4" />
          <span>RAW TEXT & JSON DATA INGESTION UTILITY</span>
        </div>
        <div className="flex items-center gap-1 bg-black/60 p-1 rounded-xl border border-white/15">
          <button
            type="button"
            onClick={() => setParseMode('json')}
            className={`px-3 py-1 rounded-lg transition-colors ${
              parseMode === 'json' ? 'bg-cyan-500/20 text-cyan-200' : 'text-white/50 hover:text-white'
            }`}
          >
            JSON
          </button>
          <button
            type="button"
            onClick={() => setParseMode('text')}
            className={`px-3 py-1 rounded-lg transition-colors ${
              parseMode === 'text' ? 'bg-cyan-500/20 text-cyan-200' : 'text-white/50 hover:text-white'
            }`}
          >
            RAW TEXT
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4 rounded-2xl bg-black/80 border border-cyan-500/30">
        <label className="block text-white/70">Paste File Contents (JSON or Text)</label>
        <textarea
          rows={8}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Paste raw text or JSON data here..."
          className="w-full bg-black/70 border border-white/20 rounded-xl p-3 text-white/90 font-mono text-xs focus:outline-none focus:border-cyan-400"
        />

        <button
          type="button"
          onClick={handleIngest}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-black font-bold hover:brightness-110 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,204,0.3)]"
        >
          <Database className="w-4 h-4" /> INGEST & INTEGRATE INTO STATE
        </button>
      </div>

      {ingestionResult && (
        <div
          className={`p-4 rounded-2xl border space-y-2 animate-fadeIn ${
            ingestionResult.success
              ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-200'
              : 'bg-rose-500/10 border-rose-400/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {ingestionResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{ingestionResult.success ? 'INGESTION SUCCESSFUL' : 'INGESTION FAILED'}</span>
          </div>
          <p className="text-white/80">{ingestionResult.summary}</p>

          {ingestionResult.parsedData && (
            <div className="mt-3 p-3 rounded-xl bg-black/60 border border-white/10 font-mono text-[11px] text-cyan-300 max-h-40 overflow-y-auto">
              <pre>{JSON.stringify(ingestionResult.parsedData, null, 2)}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
