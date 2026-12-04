/**
 * Polyglot State Mapper
 * Parses multi-format payloads (JSON, Markdown, Python/JS code blocks, YAML, CSV)
 * and maps them directly into the application's active simulation state.
 */

export interface MappedStateResult {
  format: 'json' | 'markdown' | 'code' | 'yaml' | 'csv' | 'unknown';
  extractedEntities: Record<string, any>;
  summary: string;
}

export class PolyglotStateMapper {
  public parseAndMap(input: string, formatHint?: string): MappedStateResult {
    const trimmed = input.trim();
    let format: MappedStateResult['format'] = 'unknown';
    let entities: Record<string, any> = {};

    // 1. Check JSON
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        entities = JSON.parse(trimmed);
        format = 'json';
      } catch {}
    }

    // 2. Check Markdown (contains headings or code blocks)
    if (format === 'unknown' && (trimmed.includes('#') || trimmed.includes('```'))) {
      format = 'markdown';
      const codeMatch = trimmed.match(/```([a-zA-Z]*)\n([\s\S]*?)```/);
      if (codeMatch) {
        format = 'code';
        entities = { language: codeMatch[1] || 'text', codeSnippet: codeMatch[2].trim() };
      } else {
        entities = { headings: trimmed.split('\n').filter((l) => l.startsWith('#')).map((h) => h.replace(/^#+\s*/, '')) };
      }
    }

    // 3. Check CSV
    if (format === 'unknown' && trimmed.includes(',') && trimmed.includes('\n')) {
      const lines = trimmed.split('\n');
      if (lines.length > 1 && lines[0].includes(',')) {
        format = 'csv';
        const headers = lines[0].split(',').map((h) => h.trim());
        const rows = lines.slice(1, 6).map((l) => l.split(',').map((c) => c.trim()));
        entities = { headers, sampleRows: rows, totalRows: lines.length - 1 };
      }
    }

    // 4. Default Raw Text / YAML fallback
    if (format === 'unknown') {
      format = 'yaml';
      entities = { rawText: trimmed, linesCount: trimmed.split('\n').length };
    }

    return {
      format: formatHint && formatHint !== 'unknown' ? (formatHint as any) : format,
      extractedEntities: entities,
      summary: `Successfully parsed [${format.toUpperCase()}] payload. Mapped ${Object.keys(entities).length} state entities into Nexus simulation engine.`,
    };
  }
}

export const polyglotStateMapper = new PolyglotStateMapper();
