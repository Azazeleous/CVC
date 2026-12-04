import { nexusNodeTunnelBus } from '../modules/NexusNodeTunnelBus';
import { quantumDecryptionEngine } from '../modules/QuantumDecryptionSyncEngine';
import { terminalVisualBus, type FsEntryItem } from '../modules/TerminalVisualBus';
import { quantumHashMonitorBus } from '../modules/QuantumHashMonitorBus';

export const TERMINAL_BUILTIN_COMMANDS = [
  'help',
  'pwd',
  'ls',
  'dir',
  'cd',
  'cat',
  'read',
  'tree',
  'clear',
  'cls',
  'sys',
  'status',
  'tune',
  'bus',
  'sonar',
  'shader',
  'qhm',
  'mine',
  'dock',
  'panel',
  'pocket',
  'save',
  'mode',
  'ai',
  'say',
] as const;

export interface ParsedTerminalCommand {
  raw: string;
  command: string;
  args: string[];
  flags: Record<string, string | boolean>;
  isExplicitCommand: boolean;
}

export function tokenizeCommandInput(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\') {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

export function parseTerminalCommand(rawInput: string): ParsedTerminalCommand {
  const trimmed = rawInput.trim();
  const tokens = tokenizeCommandInput(trimmed);
  if (tokens.length === 0) {
    return { raw: trimmed, command: '', args: [], flags: {}, isExplicitCommand: false };
  }

  const headRaw = tokens[0];
  const hasSlash = headRaw.startsWith('/');
  const head = (hasSlash ? headRaw.slice(1) : headRaw).toLowerCase();
  const knownSet = new Set<string>(TERMINAL_BUILTIN_COMMANDS);
  const isExplicit = hasSlash || knownSet.has(head);

  const args: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.startsWith('--')) {
      const eqIdx = tok.indexOf('=');
      if (eqIdx > 2) {
        flags[tok.slice(2, eqIdx)] = tok.slice(eqIdx + 1);
      } else {
        flags[tok.slice(2)] = true;
      }
    } else if (tok.startsWith('-') && tok.length > 1 && !/^-\d/.test(tok)) {
      for (const ch of tok.slice(1)) {
        flags[ch] = true;
      }
    } else {
      args.push(tok);
    }
  }

  return {
    raw: trimmed,
    command: isExplicit ? head : 'ai',
    args: isExplicit ? args : [trimmed],
    flags,
    isExplicitCommand: isExplicit,
  };
}

async function callTerminalFs(op: 'ls' | 'cd' | 'cat', cwd: string, target: string) {
  const res = await fetch('/api/terminal/fs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, cwd, target }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || `Filesystem ${op} failed (${res.status})`);
  }
  return data;
}

export async function runSentimentAnalysis(inputText: string): Promise<void> {
  const clean = inputText.trim();
  if (!clean) return;
  terminalVisualBus.setAnalyzing(true, clean);

  try {
    const res = await fetch('/api/ai/sentiment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, cwd: terminalVisualBus.getCwd() }),
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.sentiment) {
      throw new Error(data.error || `Sentiment analysis failed (${res.status})`);
    }
    const applied = terminalVisualBus.applySentimentResult(data.sentiment, clean);
    terminalVisualBus.pushOutput({
      kind: 'ai-voice',
      title: `AI Voice Transcription · ${applied.emotion}`,
      body: applied.aiVoiceTranscription,
      emotionTag: `${applied.emotion} (${applied.summary})`,
      accentHex: applied.accentHex,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    terminalVisualBus.setSentimentError(msg);
    terminalVisualBus.pushOutput({
      kind: 'error',
      title: 'AI Sentiment Error',
      body: msg,
    });
  }
}

export async function runVoiceAudioTranscription(
  audioBase64: string,
  mimeType: string
): Promise<void> {
  terminalVisualBus.setAnalyzing(true, 'Voice input stream');
  try {
    const res = await fetch('/api/ai/transcribe-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType,
        cwd: terminalVisualBus.getCwd(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.sentiment) {
      throw new Error(data.error || `Voice transcription failed (${res.status})`);
    }
    const transcript = typeof data.transcript === 'string' ? data.transcript : '';
    if (transcript) {
      terminalVisualBus.pushOutput({
        kind: 'command',
        title: 'Voice Input Transcript',
        body: transcript,
      });
    }
    const applied = terminalVisualBus.applySentimentResult(data.sentiment, transcript);
    terminalVisualBus.pushOutput({
      kind: 'ai-voice',
      title: `AI Voice Transcription · ${applied.emotion}`,
      body: applied.aiVoiceTranscription,
      emotionTag: `${applied.emotion} (${applied.summary})`,
      accentHex: applied.accentHex,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    terminalVisualBus.setSentimentError(msg);
    terminalVisualBus.pushOutput({
      kind: 'error',
      title: 'Voice Transcription Error',
      body: msg,
    });
  }
}

export async function executeTerminalCommand(rawInput: string): Promise<void> {
  const parsed = parseTerminalCommand(rawInput);
  if (!parsed.raw) return;

  const cwd = terminalVisualBus.getCwd();
  const hooks = terminalVisualBus.getSystemHooks();

  if (parsed.isExplicitCommand) {
    terminalVisualBus.pushOutput({
      kind: 'command',
      title: `${cwd} $ ${parsed.raw}`,
      body: '',
    });
  }

  try {
    switch (parsed.command) {
      case 'help': {
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Terminal Command Reference',
          body: [
            'File Navigation:  pwd · ls [dir] · cd <dir> · cat <file> · tree [dir]',
            'System Functions: sys · tune <87.5..108> · bus <174..963> · sonar <on|off> · shader <on|off> · save [note]',
            'Quantum Mining:   qhm [on|off] · mine [status|prime|workers <1..8>|start|stop]',
            'Dock & Panels:    dock [open|close|telemetry|collision|commodities] · panel <id> <open|close> · pocket <left|right> <open|close>',
            'Viewport Control: mode <terminal|full> · clear',
            'AI Sentiment:     ai <text> (or type any natural sentence / record mic audio)',
          ].join('\n'),
        });
        return;
      }

      case 'clear':
      case 'cls': {
        terminalVisualBus.clearOutputs();
        return;
      }

      case 'pwd': {
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Working Directory',
          body: cwd,
        });
        return;
      }

      case 'ls':
      case 'dir':
      case 'tree': {
        const target = parsed.args[0] || '.';
        const data = await callTerminalFs('ls', cwd, target);
        const entries = (data.entries || []) as FsEntryItem[];
        terminalVisualBus.pushOutput({
          kind: 'dir',
          title: `Directory ${data.path} (${entries.length} items)`,
          body: entries
            .map((e) => (e.kind === 'dir' ? `[DIR]  ${e.name}/` : `[FILE] ${e.name}`))
            .join('\n'),
          entries,
        });
        return;
      }

      case 'cd': {
        const target = parsed.args[0] || '/';
        const data = await callTerminalFs('cd', cwd, target);
        terminalVisualBus.setCwd(data.cwd);
        const listing = await callTerminalFs('ls', data.cwd, '.');
        const entries = (listing.entries || []) as FsEntryItem[];
        terminalVisualBus.pushOutput({
          kind: 'dir',
          title: `Changed Directory -> ${data.cwd}`,
          body: `${entries.length} entries`,
          entries,
        });
        return;
      }

      case 'cat':
      case 'read': {
        const target = parsed.args[0];
        if (!target) {
          throw new Error('Usage: cat <filename>');
        }
        const data = await callTerminalFs('cat', cwd, target);
        terminalVisualBus.pushOutput({
          kind: 'file',
          title: `${data.path} (${data.size} bytes)`,
          body: String(data.content || ''),
        });
        return;
      }

      case 'sys':
      case 'status': {
        const beadStats = nexusNodeTunnelBus.getBeadChainStats();
        const snap = quantumDecryptionEngine.getSnapshot();
        const bands = quantumDecryptionEngine.getBands();
        const sent = terminalVisualBus.getSentiment();
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Nexus System Telemetry',
          body: [
            `CWD: ${cwd}  |  Mode: ${terminalVisualBus.isTerminalOnlyMode() ? 'terminal-only' : 'full-workspace'}`,
            `FM Carrier: ${snap.fmMHz.toFixed(3)} MHz (${snap.fineTuneKhz >= 0 ? '+' : ''}${snap.fineTuneKhz} kHz)  |  963Hz Bus: ${snap.soundBankHz.toFixed(0)} Hz`,
            `Infinity Chain: ${beadStats.activeBeadCount}/280 beads  |  35 Blood-Red Wedge: ${beadStats.bloodRedWedgeActive}/35`,
            `Sparsebundle Bands: ${bands.length}  |  Live Key: ${snap.decryptionKey}`,
            `Sentiment Field: ${sent.emotion} (valence ${sent.valence.toFixed(2)}, arousal ${sent.arousal.toFixed(2)})`,
          ].join('\n'),
        });
        return;
      }

      case 'tune': {
        const val = parseFloat(parsed.args[0] || '');
        if (!Number.isFinite(val)) {
          throw new Error('Usage: tune <frequency 87.5..108.0>');
        }
        hooks.setFrequencyMHz?.(val);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'FM Carrier Tuned',
          body: `Base carrier tuned to ${Math.min(108, Math.max(87.5, val)).toFixed(1)} MHz`,
        });
        return;
      }

      case 'bus': {
        const hz = parseFloat(parsed.args[0] || '');
        if (!Number.isFinite(hz)) {
          throw new Error('Usage: bus <frequency 174..963>');
        }
        hooks.setSoundBankBusHz?.(hz);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Sound Bank Bus Updated',
          body: `963 Hz Harmonic Bus set to ${Math.min(963, Math.max(174, hz)).toFixed(2)} Hz`,
        });
        return;
      }

      case 'sonar': {
        const arg = (parsed.args[0] || '').toLowerCase();
        const next = arg === 'on' ? true : arg === 'off' ? false : undefined;
        hooks.toggleOtaecoSonar?.(next);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Otaecosonar 963Hz Analyzer',
          body: `Otaecosonar analyzer ${next === undefined ? 'toggled' : next ? 'enabled' : 'disabled'}.`,
        });
        return;
      }

      case 'shader': {
        const arg = (parsed.args[0] || 'on').toLowerCase();
        const enabled = arg !== 'off';
        hooks.setSierpinskiEnabled?.(enabled);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: '4D Sierpinski Shader',
          body: `Equator Sierpinski shader ${enabled ? 'activated' : 'deactivated'}.`,
        });
        return;
      }

      case 'qhm':
      case 'mine': {
        await quantumHashMonitorBus.ensureStarted();
        const sub = (parsed.args[0] || 'status').toLowerCase();
        if (parsed.command === 'qhm' && (sub === 'on' || sub === 'off')) {
          quantumHashMonitorBus.setMonitorEnabled(sub === 'on');
        } else if (sub === 'prime') {
          const p39 = await quantumHashMonitorBus.regenerate39DigitPrime();
          terminalVisualBus.pushOutput({
            kind: 'system',
            title: '39-Digit Prime Entropy Regenerated',
            body: `P39: ${p39}`,
          });
          return;
        } else if (sub === 'workers' && parsed.args[1]) {
          const count = parseInt(parsed.args[1], 10);
          if (!Number.isFinite(count)) throw new Error('Usage: mine workers <1..8>');
          await quantumHashMonitorBus.setInstanceCount(count);
        } else if (sub === 'start') {
          quantumHashMonitorBus.setMiningActive(true);
        } else if (sub === 'stop') {
          quantumHashMonitorBus.setMiningActive(false);
        }

        const qs = quantumHashMonitorBus.getState();
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: `Quantum Hash Monitor · ${qs.monitorEnabled ? 'Visible' : 'Hidden'}`,
          body: [
            `39-Digit Prime: ${qs.dbMetrics.latestPrime39}`,
            `DB Exponential Scale: ${qs.dbMetrics.exponentialFactor.toFixed(4)}x  |  Poly Degree: ${qs.dbMetrics.polynomialDegree}  |  Workers: ${qs.dbMetrics.instanceCount}`,
            `Rate: ${qs.aggregateHashRateHps.toLocaleString()} H/s  |  Total Hashes: ${qs.dbMetrics.totalHashesComputed}  |  Blocks: ${qs.dbMetrics.verifiedBlocks}`,
            `Mathematica P(x) mod P39: ${qs.mathematicaEval.polynomialResidue}`,
            `Calculus ∫f(t)dt: ${qs.calculusField.totalIntegral.toFixed(4)}  |  Peak κ: ${qs.calculusField.peakCurvature.toFixed(3)}  |  String E: ${qs.calculusField.stringEnergy.toFixed(3)}`,
          ].join('\n'),
        });
        return;
      }

      case 'dock': {
        const arg = (parsed.args[0] || 'open').toLowerCase();
        if (arg === 'close' || arg === 'min' || arg === 'hide') {
          hooks.setPanelMode?.('gsel-dock', 'minimized');
          terminalVisualBus.pushOutput({
            kind: 'system',
            title: 'GSEL Terminal Dock',
            body: 'GSEL Terminal Dock minimized to side pocket door.',
          });
          return;
        }
        hooks.setPanelMode?.('gsel-dock', 'expanded');
        if (arg === 'telemetry' || arg === 'collision' || arg === 'commodities') {
          hooks.setGselDockTab?.(arg);
          terminalVisualBus.pushOutput({
            kind: 'system',
            title: `GSEL Dock · ${arg}`,
            body: `Opened GSEL Terminal Dock on "${arg}" tab.`,
          });
          return;
        }
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'GSEL Terminal Dock',
          body: 'GSEL Terminal Dock expanded.',
        });
        return;
      }

      case 'panel': {
        const target = (parsed.args[0] || '').toLowerCase();
        const action = (parsed.args[1] || 'open').toLowerCase();
        if (target === 'all' && (action === 'close' || action === 'min' || action === 'hide')) {
          hooks.minimizeAllPanels?.();
          terminalVisualBus.pushOutput({
            kind: 'system',
            title: 'Workspace Cleared',
            body: 'Minimized all active panels into side pocket doors.',
          });
          return;
        }
        if (!target) {
          throw new Error('Usage: panel <id|all> <open|close>');
        }
        const nextMode = action === 'close' || action === 'min' || action === 'hide' ? 'minimized' : 'expanded';
        hooks.setPanelMode?.(target, nextMode);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: `Panel ${target}`,
          body: `Set panel "${target}" mode to ${nextMode}.`,
        });
        return;
      }

      case 'pocket': {
        const side = (parsed.args[0] || 'left').toLowerCase() === 'right' ? 'right' : 'left';
        const action = (parsed.args[1] || 'open').toLowerCase();
        const open = action !== 'close' && action !== 'hide';
        hooks.setPocketDoorOpen?.(side, open);
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: `${side === 'left' ? 'Left' : 'Right'} Side Pocket Door`,
          body: `${side} pocket door ${open ? 'popped open' : 'recessed'}.`,
        });
        return;
      }

      case 'save': {
        const note = parsed.args.join(' ').trim();
        const saved = await quantumDecryptionEngine.saveSequentialBand(note || undefined);
        terminalVisualBus.pushOutput({
          kind: saved ? 'system' : 'error',
          title: saved ? `Sparsebundle Band #${saved.bandHex} Saved` : 'Sparsebundle Save Failed',
          body: saved
            ? `Key ${saved.decryptionKey} · SHA ${saved.bandSha256}`
            : 'Unable to append sequential Sparsebundle band.',
        });
        return;
      }

      case 'mode': {
        const target = (parsed.args[0] || '').toLowerCase();
        if (target === 'terminal' || target === 'only') {
          terminalVisualBus.setTerminalOnlyMode(true);
        } else if (target === 'full' || target === 'panels') {
          terminalVisualBus.setTerminalOnlyMode(false);
        } else {
          terminalVisualBus.toggleTerminalOnlyMode();
        }
        terminalVisualBus.pushOutput({
          kind: 'system',
          title: 'Viewport Mode Switched',
          body: terminalVisualBus.isTerminalOnlyMode()
            ? 'Terminal-Only Interface active inside centralized 100% visual background container.'
            : 'Full modular workspace restored.',
        });
        return;
      }

      case 'ai':
      case 'say':
      default: {
        const text = parsed.args.join(' ').trim();
        if (!text) {
          throw new Error('Provide text after "ai" or speak via microphone.');
        }
        await runSentimentAnalysis(text);
        return;
      }
    }
  } catch (err) {
    terminalVisualBus.pushOutput({
      kind: 'error',
      title: `Command Error (${parsed.command})`,
      body: err instanceof Error ? err.message : String(err),
    });
  }
}
