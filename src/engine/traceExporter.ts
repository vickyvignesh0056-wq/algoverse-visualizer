import {
  SCHEMA_VERSION,
  TraceExportFileSchema,
  type ExecutionEvent,
  type SourceFile,
  type StdinRecord,
  type SupportedLanguage,
  type TraceCheckpoint,
  type TraceExportFile,
} from '../../shared/schema';
import { computeVariableDiffs, formatRuntimeValue } from './traceStore';

export interface TraceTableRow {
  step: number;
  file: string;
  line: number;
  eventType: ExecutionEvent['eventType'];
  variables: string;
  diff: string;
  output: string;
  explanation: string;
}

export interface TraceTableExportInput {
  programTitle: string;
  language: SupportedLanguage;
  entryFile: string;
  stdinHistory: StdinRecord[];
  events: ExecutionEvent[];
  finalResult: string;
}

/**
 * Converts ACTUAL recorded ExecutionEvents into an educational dry-run trace table.
 * Never fabricates or estimates steps.
 */
export function buildTraceTableRows(events: ExecutionEvent[]): TraceTableRow[] {
  const rows: TraceTableRow[] = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const prev = i > 0 ? events[i - 1] : null;
    const diffs = computeVariableDiffs(prev, ev);

    const topFrame = ev.callStack[ev.callStack.length - 1];
    const varPairs = topFrame
      ? Object.entries(topFrame.locals).map(
          ([k, v]) => `${k}=${formatRuntimeValue(v, ev.heap)}`
        )
      : [];

    const changedParts = diffs
      .filter((d) => d.status === 'created' || d.status === 'changed' || d.status === 'deleted')
      .map((d) => {
        if (d.status === 'created') return `${d.name}: undefined → ${d.currentDisplay}`;
        if (d.status === 'deleted') return `${d.name}: ${d.previousDisplay} → out-of-scope`;
        return `${d.name}: ${d.previousDisplay} → ${d.currentDisplay}`;
      });

    const outParts: string[] = [];
    if (ev.stdoutDelta) outParts.push(ev.stdoutDelta.replace(/\n/g, ' ↵ ').trim());
    if (ev.stderrDelta) outParts.push(`[stderr] ${ev.stderrDelta.replace(/\n/g, ' ').trim()}`);

    rows.push({
      step: i + 1,
      file: ev.file,
      line: ev.line,
      eventType: ev.eventType,
      variables: varPairs.join(', '),
      diff: changedParts.join('; '),
      output: outParts.join(' '),
      explanation: ev.explanation,
    });
  }

  return rows;
}

function escapeMdCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function exportTraceTableMarkdown(input: TraceTableExportInput): string {
  const rows = buildTraceTableRows(input.events);
  const lines: string[] = [];

  lines.push(`# ${input.programTitle} — Execution Trace Table`);
  lines.push('');
  lines.push(`- **Language**: ${input.language.toUpperCase()}`);
  lines.push(`- **Entry Point**: \`${input.entryFile}\``);
  lines.push(`- **Recorded Steps**: ${rows.length}`);
  if (input.stdinHistory.length > 0) {
    const inputsStr = input.stdinHistory
      .map((s) => `${s.prompt ? `${s.prompt}: ` : ''}\`${s.value}\``)
      .join(', ');
    lines.push(`- **Input Values**: ${inputsStr}`);
  } else {
    lines.push(`- **Input Values**: None`);
  }
  lines.push(`- **Final Result**: ${input.finalResult}`);
  lines.push('');
  lines.push('| Step | File:Line | Event | Variables | Diff | Output |');
  lines.push('|---:|---:|---|---|---|---|');

  for (const r of rows) {
    lines.push(
      `| ${r.step} | ${escapeMdCell(r.file)}:${r.line} | ${r.eventType} | ${escapeMdCell(r.variables)} | ${escapeMdCell(r.diff)} | ${escapeMdCell(r.output)} |`
    );
  }

  lines.push('');
  return lines.join('\n');
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTraceTableCsv(input: TraceTableExportInput): string {
  const rows = buildTraceTableRows(input.events);
  const lines: string[] = [];

  lines.push(`# Program,${escapeCsvCell(input.programTitle)}`);
  lines.push(`# Language,${escapeCsvCell(input.language)}`);
  lines.push(`# Entry File,${escapeCsvCell(input.entryFile)}`);
  lines.push(
    `# Inputs,${escapeCsvCell(input.stdinHistory.map((s) => s.value).join(' | ') || 'None')}`
  );
  lines.push(`# Final Result,${escapeCsvCell(input.finalResult)}`);
  lines.push('Step,File,Line,Event,Variables,Diff,Output');

  for (const r of rows) {
    lines.push(
      [
        r.step,
        escapeCsvCell(r.file),
        r.line,
        r.eventType,
        escapeCsvCell(r.variables),
        escapeCsvCell(r.diff),
        escapeCsvCell(r.output),
      ].join(',')
    );
  }

  return lines.join('\n');
}

export function buildTraceExportJson(params: {
  programTitle: string;
  language: SupportedLanguage;
  entryFile: string;
  files: SourceFile[];
  stdinHistory: StdinRecord[];
  events: ExecutionEvent[];
  checkpoints: TraceCheckpoint[];
  exitStatus: string;
  runnerMode?: string;
  stepIntoLibrary?: boolean;
}): TraceExportFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    programTitle: params.programTitle,
    language: params.language,
    entryFile: params.entryFile,
    files: params.files,
    stdinHistory: params.stdinHistory,
    events: params.events,
    checkpoints: params.checkpoints,
    metadata: {
      exportedAt: new Date().toISOString(),
      totalSteps: params.events.length,
      exitStatus: params.exitStatus,
      runnerMode: params.runnerMode,
      stepIntoLibrary: params.stepIntoLibrary,
    },
  };
}

export function parseImportedTraceJson(
  rawJson: string
): { ok: true; trace: TraceExportFile } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson);
    const validated = TraceExportFileSchema.safeParse(parsed);
    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      return {
        ok: false,
        error: `Invalid trace schema (${firstIssue?.path.join('.') || 'root'}): ${firstIssue?.message || 'Incompatible trace file'}`,
      };
    }
    return { ok: true, trace: validated.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Malformed JSON: ${err.message}` : 'Malformed JSON file',
    };
  }
}
