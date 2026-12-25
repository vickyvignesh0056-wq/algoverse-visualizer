import { z } from 'zod';

export const SCHEMA_VERSION = '1.0.0' as const;

export const SupportedLanguageSchema = z.enum(['python', 'c', 'cpp', 'java', 'javascript']);
export type SupportedLanguage = z.infer<typeof SupportedLanguageSchema>;

export const SourceFileSchema = z.object({
  name: z.string().min(1).max(160),
  content: z.string().max(500_000),
});
export type SourceFile = z.infer<typeof SourceFileSchema>;

export const EventTypeSchema = z.enum([
  'LINE',
  'CALL',
  'RETURN',
  'EXCEPTION',
  'ALLOC',
  'FREE',
  'STDOUT',
  'STDERR',
  'STDIN_WAIT',
  'EXIT',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export const CallFrameSchema = z.object({
  frameId: z.string(),
  functionName: z.string(),
  file: z.string().optional(),
  line: z.number().int().nonnegative().optional(),
  isLibrary: z.boolean().optional(),
  args: z.record(z.string(), z.unknown()),
  locals: z.record(z.string(), z.unknown()),
  returnValue: z.unknown().optional(),
});
export type CallFrame = z.infer<typeof CallFrameSchema>;

export const HeapObjectSchema = z.object({
  type: z.string(),
  addressKind: z.enum(['REAL', 'LOGICAL']),
  address: z.string(),
  fields: z.record(z.string(), z.unknown()),
  elements: z.array(z.unknown()).optional(),
  refs: z.array(z.string()).optional(),
});
export type HeapObject = z.infer<typeof HeapObjectSchema>;

export const BranchInfoSchema = z.object({
  expression: z.string(),
  evaluatedValues: z.record(z.string(), z.unknown()),
  result: z.boolean(),
  branchTaken: z.string(),
});
export type BranchInfo = z.infer<typeof BranchInfoSchema>;

export const LoopInfoSchema = z.object({
  loopId: z.string(),
  iteration: z.number().int().positive(),
  condition: z.string(),
  continues: z.boolean(),
});
export type LoopInfo = z.infer<typeof LoopInfoSchema>;

export const ExecutionEventSchema = z.object({
  stepIndex: z.number().int().nonnegative(),
  file: z.string(),
  line: z.number().int().positive(),
  eventType: EventTypeSchema,
  isLibraryFrame: z.boolean().optional(),
  callStack: z.array(CallFrameSchema),
  heap: z.record(z.string(), HeapObjectSchema),
  stdoutDelta: z.string(),
  stderrDelta: z.string(),
  explanation: z.string(),
  branchInfo: BranchInfoSchema.optional(),
  loopInfo: LoopInfoSchema.optional(),
  stdinPrompt: z.string().optional(),
});
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;

export const DEFAULT_EXECUTION_LIMITS = {
  maxSteps: 5000,
  cpuTimeoutMs: 10_000,
  inputTimeoutMs: 120_000,
  memoryLimitMb: 256,
} as const;

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function sanitizeExecutionLimits(raw?: Partial<Record<keyof ExecutionLimits, unknown>> | null): ExecutionLimits {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    maxSteps: clampInt(obj.maxSteps, 10, 20_000, DEFAULT_EXECUTION_LIMITS.maxSteps),
    cpuTimeoutMs: clampInt(obj.cpuTimeoutMs, 1000, 30_000, DEFAULT_EXECUTION_LIMITS.cpuTimeoutMs),
    inputTimeoutMs: clampInt(obj.inputTimeoutMs, 5000, 300_000, DEFAULT_EXECUTION_LIMITS.inputTimeoutMs),
    memoryLimitMb: clampInt(obj.memoryLimitMb, 32, 512, DEFAULT_EXECUTION_LIMITS.memoryLimitMb),
  };
}

export const ExecutionLimitsSchema = z.object({
  maxSteps: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? DEFAULT_EXECUTION_LIMITS.maxSteps : clampInt(v, 10, 20_000, DEFAULT_EXECUTION_LIMITS.maxSteps)),
    z.number().int().min(10).max(20_000)
  ).default(DEFAULT_EXECUTION_LIMITS.maxSteps),
  cpuTimeoutMs: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? DEFAULT_EXECUTION_LIMITS.cpuTimeoutMs : clampInt(v, 1000, 30_000, DEFAULT_EXECUTION_LIMITS.cpuTimeoutMs)),
    z.number().int().min(1000).max(30_000)
  ).default(DEFAULT_EXECUTION_LIMITS.cpuTimeoutMs),
  inputTimeoutMs: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? DEFAULT_EXECUTION_LIMITS.inputTimeoutMs : clampInt(v, 5000, 300_000, DEFAULT_EXECUTION_LIMITS.inputTimeoutMs)),
    z.number().int().min(5000).max(300_000)
  ).default(DEFAULT_EXECUTION_LIMITS.inputTimeoutMs),
  memoryLimitMb: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? DEFAULT_EXECUTION_LIMITS.memoryLimitMb : clampInt(v, 32, 512, DEFAULT_EXECUTION_LIMITS.memoryLimitMb)),
    z.number().int().min(32).max(512)
  ).default(DEFAULT_EXECUTION_LIMITS.memoryLimitMb),
});
export type ExecutionLimits = z.infer<typeof ExecutionLimitsSchema>;

export const StdinRecordSchema = z.object({
  index: z.number().int().nonnegative(),
  file: z.string(),
  line: z.number().int().positive(),
  prompt: z.string(),
  value: z.string(),
  source: z.enum(['prefill', 'interactive']),
});
export type StdinRecord = z.infer<typeof StdinRecordSchema>;

// WebSocket Client -> Server messages
export const StartExecutionMessageSchema = z.object({
  type: z.literal('START_EXECUTION'),
  programTitle: z.preprocess(
    (v) => (typeof v === 'string' ? v.slice(0, 120) : undefined),
    z.string().max(120).optional()
  ),
  language: SupportedLanguageSchema,
  files: z.array(SourceFileSchema).min(1).max(20),
  entryFile: z.string().min(1).max(160),
  prefilledInputs: z.preprocess(
    (v) => (Array.isArray(v) ? v.slice(0, 200).map((item) => String(item ?? '')) : []),
    z.array(z.string()).max(200)
  ).default([]),
  stepIntoLibrary: z.preprocess((v) => Boolean(v), z.boolean()).default(false),
  limits: z.preprocess(
    (v) => (v && typeof v === 'object' ? sanitizeExecutionLimits(v as Partial<ExecutionLimits>) : undefined),
    ExecutionLimitsSchema.partial().optional()
  ),
});
export type StartExecutionMessage = z.infer<typeof StartExecutionMessageSchema>;

export const StdinResponseMessageSchema = z.object({
  type: z.literal('STDIN_RESPONSE'),
  sessionId: z.string().min(1),
  requestId: z.string().optional(),
  value: z.preprocess((v) => String(v ?? '').slice(0, 20_000), z.string().max(20_000)),
});
export type StdinResponseMessage = z.infer<typeof StdinResponseMessageSchema>;

export const StdinCancelMessageSchema = z.object({
  type: z.literal('STDIN_CANCEL'),
  sessionId: z.string().min(1),
});

export const StopExecutionMessageSchema = z.object({
  type: z.literal('STOP_EXECUTION'),
  sessionId: z.string().min(1),
});

export const ClientWsMessageSchema = z.discriminatedUnion('type', [
  StartExecutionMessageSchema,
  StdinResponseMessageSchema,
  StdinCancelMessageSchema,
  StopExecutionMessageSchema,
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

/**
 * Shared client-side payload builder guaranteeing every START_EXECUTION message
 * strictly matches StartExecutionMessageSchema before ws.send(JSON.stringify(...)).
 */
export function buildStartExecutionMessage(input: {
  programTitle?: string;
  language: SupportedLanguage;
  files: SourceFile[];
  entryFile: string;
  prefilledInputs?: string[];
  stepIntoLibrary?: boolean;
  limits?: Partial<ExecutionLimits>;
}): StartExecutionMessage {
  const sanitizedFiles = input.files
    .slice(0, 20)
    .map((f, idx) => ({
      name: (f.name || `file_${idx + 1}`).trim().slice(0, 160) || `file_${idx + 1}`,
      content: String(f.content ?? '').slice(0, 500_000),
    }));

  const safeEntryFile =
    (input.entryFile || sanitizedFiles[0]?.name || 'Main.java').trim().slice(0, 160) ||
    sanitizedFiles[0]?.name ||
    'Main.java';

  return {
    type: 'START_EXECUTION',
    programTitle: (input.programTitle ?? '').slice(0, 120),
    language: input.language,
    files: sanitizedFiles,
    entryFile: safeEntryFile,
    prefilledInputs: (input.prefilledInputs ?? []).slice(0, 200).map((s) => String(s ?? '')),
    stepIntoLibrary: Boolean(input.stepIntoLibrary),
    limits: sanitizeExecutionLimits(input.limits),
  };
}

export type ParsedClientWsResult =
  | { ok: true; data: ClientWsMessage }
  | { ok: false; reason: 'invalid_json' | 'schema_mismatch'; message: string; issues?: string[] };

/**
 * Decodes and validates an incoming WebSocket message (string, Buffer, Buffer[], or ArrayBuffer)
 * against the shared ClientWsMessageSchema with defensive JSON parsing.
 */
export function parseClientWsMessage(raw: unknown): ParsedClientWsResult {
  let text: string;
  if (typeof raw === 'string') {
    text = raw;
  } else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) {
    text = raw.toString('utf-8');
  } else if (Array.isArray(raw) && typeof Buffer !== 'undefined') {
    text = Buffer.concat(raw.map((chunk) => (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))).toString('utf-8');
  } else if (raw instanceof ArrayBuffer && typeof Buffer !== 'undefined') {
    text = Buffer.from(raw).toString('utf-8');
  } else {
    text = String(raw ?? '');
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
    // Unwrap accidental double-stringified JSON payloads defensively
    if (typeof json === 'string') {
      const unwrapped = JSON.parse(json);
      if (unwrapped && typeof unwrapped === 'object') {
        json = unwrapped;
      }
    }
  } catch (err) {
    return {
      ok: false,
      reason: 'invalid_json',
      message: `Malformed WebSocket JSON payload: ${err instanceof Error ? err.message : 'parse error'}`,
    };
  }

  const parsed = ClientWsMessageSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => {
      const p = i.path.length > 0 ? i.path.join('.') : 'root';
      return `${p}: ${i.message}`;
    });
    return {
      ok: false,
      reason: 'schema_mismatch',
      message: `Invalid WebSocket message format (${issues.join('; ')})`,
      issues,
    };
  }

  return { ok: true, data: parsed.data };
}

// WebSocket Server -> Client messages
export const StdinWaitMessageSchema = z.object({
  type: z.literal('STDIN_WAIT'),
  sessionId: z.string(),
  requestId: z.string(),
  file: z.string(),
  line: z.number().int().positive(),
  prompt: z.string(),
});
export type StdinWaitMessage = z.infer<typeof StdinWaitMessageSchema>;

export type ServerWsMessage =
  | {
      type: 'SESSION_STARTED';
      sessionId: string;
      language: SupportedLanguage;
      entryFile: string;
      runnerMode: string;
    }
  | {
      type: 'EXECUTION_EVENT';
      sessionId: string;
      event: ExecutionEvent;
    }
  | {
      type: 'EXECUTION_EVENTS_BATCH';
      sessionId: string;
      events: ExecutionEvent[];
    }
  | StdinWaitMessage
  | {
      type: 'STDIN_ACCEPTED';
      sessionId: string;
      requestId: string;
      value: string;
    }
  | {
      type: 'COMPILE_ERROR';
      sessionId: string;
      message: string;
      diagnostics: string;
    }
  | {
      type: 'EXECUTION_LIMIT';
      sessionId: string;
      reason: 'STEP_LIMIT' | 'CPU_TIMEOUT' | 'INPUT_TIMEOUT' | 'MEMORY_LIMIT';
      message: string;
    }
  | {
      type: 'SESSION_COMPLETE';
      sessionId: string;
      exitCode: number | null;
      status: 'completed' | 'error' | 'stopped' | 'limit_reached' | 'cancelled' | 'unsupported';
      summary: string;
      totalSteps: number;
      cpuTimeMs: number;
      stdinHistory: StdinRecord[];
    }
  | {
      type: 'ERROR';
      sessionId?: string;
      message: string;
      errorCategory?: 'protocol' | 'transport' | 'server' | 'runtime';
      details?: string[];
    };

// Offline Trace Export / Import contract (Part 15)
export const TraceCheckpointSchema = z.object({
  stepIndex: z.number().int().nonnegative(),
  event: ExecutionEventSchema,
  cumulativeStdout: z.string(),
  cumulativeStderr: z.string(),
});
export type TraceCheckpoint = z.infer<typeof TraceCheckpointSchema>;

export const TraceExportFileSchema = z.object({
  schemaVersion: z.string(),
  programTitle: z.string(),
  language: SupportedLanguageSchema,
  entryFile: z.string(),
  files: z.array(SourceFileSchema).min(1),
  stdinHistory: z.array(StdinRecordSchema),
  events: z.array(ExecutionEventSchema),
  checkpoints: z.array(TraceCheckpointSchema).optional(),
  metadata: z.object({
    exportedAt: z.string(),
    totalSteps: z.number().int().nonnegative(),
    exitStatus: z.string(),
    runnerMode: z.string().optional(),
    stepIntoLibrary: z.boolean().optional(),
  }),
});
export type TraceExportFile = z.infer<typeof TraceExportFileSchema>;

export interface EntryPointCandidate {
  file: string;
  line: number;
  signature: string;
  kind: 'explicit_main' | 'top_level_script';
  confidence: 'high' | 'medium';
}

export interface EntryPointAnalysis {
  language: SupportedLanguage;
  candidates: EntryPointCandidate[];
  autoSelected: string | null;
  status: 'single' | 'multiple' | 'none';
  associatedFiles: string[];
}

export interface DetectedInput {
  id: string;
  file: string;
  line: number;
  label: string;
  dataType: 'int' | 'float' | 'string' | 'array' | 'matrix' | 'unknown';
  promptText: string;
  statement: string;
  isDynamic: boolean;
}
