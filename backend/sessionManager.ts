import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  ExecutionEventSchema,
  ExecutionLimitsSchema,
  type ExecutionEvent,
  type ExecutionLimits,
  type ServerWsMessage,
  type SourceFile,
  type StartExecutionMessage,
  type StdinRecord,
  type SupportedLanguage,
} from '../shared/schema';
import { runJavaAstTracer } from '../runners/java/javaTracer';
import { runCCppTracer } from '../runners/cpp/cppTracer';
import { runJavaScriptTracer } from '../runners/js/jsTracer';
import { synthesizeAutoDriverIfNeeded } from '../shared/autoDriver';
import { compileCCppProject, createNativeRunEvent, findMainLineNumber } from './cRunner';

const EVENT_PREFIX = '__ALGOVERSE_EVT__:';
const STDIN_WAIT_PREFIX = '__ALGOVERSE_STDIN_WAIT__:';
const LIMIT_PREFIX = '__ALGOVERSE_LIMIT__:';
const CANCEL_SENTINEL = '__ALGOVERSE_STDIN_CANCEL__';

const TRACER_SCRIPT_PATH = path.resolve(process.cwd(), 'runners/python/tracer.py');

export interface RuntimeAvailability {
  python: { available: boolean; version: string; mode: string };
  c: { available: boolean; version: string; mode: string };
  cpp: { available: boolean; version: string; mode: string };
  java: { available: boolean; version: string; mode: string };
  javascript: { available: boolean; version: string; mode: string };
}

function probeCommand(cmd: string, args: string[]): { ok: boolean; output: string } {
  try {
    const res = spawnSync(cmd, args, { encoding: 'utf-8', timeout: 3000 });
    if (res.status === 0) {
      const out = (res.stdout || res.stderr || '').trim().split('\n')[0] || 'installed';
      return { ok: true, output: out };
    }
    return { ok: false, output: 'Not installed on host' };
  } catch {
    return { ok: false, output: 'Not installed on host' };
  }
}

export function detectRuntimeAvailability(): RuntimeAvailability {
  const py = probeCommand('python3', ['--version']);
  const gcc = probeCommand('gcc', ['--version']);
  const gpp = probeCommand('g++', ['--version']);
  const gdb = probeCommand('gdb', ['--version']);
  const javac = probeCommand('javac', ['-version']);

  return {
    python: {
      available: py.ok,
      version: py.output,
      mode: py.ok ? 'Real Python sys.settrace + AST + WebSocket STDIN' : 'Unavailable',
    },
    c: {
      available: gcc.ok,
      version: gcc.output,
      mode: gcc.ok
        ? gdb.ok
          ? 'GCC + GDB/MI'
          : 'GCC Native Compile & Run (GDB/MI not installed on host)'
        : 'Unavailable',
    },
    cpp: {
      available: gpp.ok,
      version: gpp.output,
      mode: gpp.ok
        ? gdb.ok
          ? 'G++ + GDB/MI'
          : 'G++ Native Compile & Run (GDB/MI not installed on host)'
        : 'Unavailable',
    },
    java: {
      available: true,
      version: javac.ok ? javac.output : 'Java 25 AST Tracer',
      mode: javac.ok
        ? 'javac -g + JDI'
        : 'Java AST Interpreter & Line-by-Line Tracer (live WebSocket STDIN supported)',
    },
    javascript: {
      available: true,
      version: `Node.js ${process.version} (ES2025)`,
      mode: 'Isolated V8 VM Line-by-Line Tracer + Heap Graph',
    },
  };
}

/**
 * Validates and confines a user-supplied filename strictly inside workdir.
 */
export function resolveSafeFilePath(workdir: string, fileName: string): string {
  if (!fileName || fileName.includes('\0') || path.isAbsolute(fileName)) {
    throw new Error(`Invalid filename: ${fileName}`);
  }
  const cleanRel = fileName.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(workdir, cleanRel);
  const realBase = path.resolve(workdir);
  if (!resolved.startsWith(realBase + path.sep)) {
    throw new Error(`Path traversal rejected for file: ${fileName}`);
  }
  return resolved;
}

interface ActiveSession {
  sessionId: string;
  language: SupportedLanguage;
  child: ChildProcess | null;
  workdir: string;
  limits: ExecutionLimits;
  prefilledQueue: string[];
  stdinHistory: StdinRecord[];
  isWaitingForStdin: boolean;
  pendingStdinRequestId: string | null;
  pendingStdinMeta: { file: string; line: number; prompt: string } | null;
  pendingStdinResolver: ((val: string) => void) | null;
  pendingStdinRejecter: ((err: Error) => void) | null;
  cpuElapsedMs: number;
  cpuTicker: NodeJS.Timeout | null;
  inputTimer: NodeJS.Timeout | null;
  totalSteps: number;
  terminated: boolean;
  status: 'running' | 'completed' | 'error' | 'stopped' | 'limit_reached' | 'cancelled';
  limitReason: string | null;
}

export class ExecutionSessionManager {
  private sessions = new Map<string, ActiveSession>();

  private send(ws: WebSocket, msg: ServerWsMessage) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  public async startSession(ws: WebSocket, req: StartExecutionMessage): Promise<string> {
    // Stop any previous active session for cleanliness if needed
    const sessionId = `sess_${crypto.randomBytes(8).toString('hex')}`;
    const limits = ExecutionLimitsSchema.parse(req.limits ?? {});

    const workdir = await fs.mkdtemp(path.join(os.tmpdir(), 'algoverse-'));
    const session: ActiveSession = {
      sessionId,
      language: req.language,
      child: null,
      workdir,
      limits,
      prefilledQueue: [...req.prefilledInputs],
      stdinHistory: [],
      isWaitingForStdin: false,
      pendingStdinRequestId: null,
      pendingStdinMeta: null,
      pendingStdinResolver: null,
      pendingStdinRejecter: null,
      cpuElapsedMs: 0,
      cpuTicker: null,
      inputTimer: null,
      totalSteps: 0,
      terminated: false,
      status: 'running',
      limitReason: null,
    };
    this.sessions.set(sessionId, session);

    try {
      // Automatically synthesize an example driver if code has no main() / top-level entry
      const autoDriver = synthesizeAutoDriverIfNeeded(req.files, req.language, req.entryFile);
      const effectiveReq: StartExecutionMessage = autoDriver.applied
        ? {
            ...req,
            files: autoDriver.files,
            entryFile: autoDriver.entryFile,
          }
        : req;

      // Write all user + auto-driver files strictly confined inside workdir
      for (const f of effectiveReq.files) {
        const dest = resolveSafeFilePath(workdir, f.name);
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.writeFile(dest, f.content, 'utf-8');
      }

      // Ensure entryFile exists
      resolveSafeFilePath(workdir, effectiveReq.entryFile);

      if (effectiveReq.language === 'python') {
        await this.launchPythonRunner(ws, session, effectiveReq);
      } else if (effectiveReq.language === 'c' || effectiveReq.language === 'cpp') {
        await this.launchCCppRunner(ws, session, effectiveReq);
      } else if (effectiveReq.language === 'java') {
        void this.launchJavaAstRunner(ws, session, effectiveReq);
      } else if (effectiveReq.language === 'javascript') {
        void this.launchJavaScriptRunner(ws, session, effectiveReq);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.send(ws, { type: 'ERROR', sessionId, message: msg });
      await this.cleanupSession(sessionId);
    }

    return sessionId;
  }

  private startCpuAccounting(ws: WebSocket, session: ActiveSession) {
    const TICK_MS = 100;
    session.cpuTicker = setInterval(() => {
      if (session.terminated) return;
      // Pause CPU time accounting while waiting for user STDIN (Part 27 #40)
      if (session.isWaitingForStdin) return;

      session.cpuElapsedMs += TICK_MS;
      if (session.cpuElapsedMs >= session.limits.cpuTimeoutMs) {
        session.status = 'limit_reached';
        session.limitReason = 'CPU_TIMEOUT';
        this.send(ws, {
          type: 'EXECUTION_LIMIT',
          sessionId: session.sessionId,
          reason: 'CPU_TIMEOUT',
          message: `CPU execution timeout reached (${Math.round(session.limits.cpuTimeoutMs / 1000)}s). Process terminated cleanly.`,
        });
        this.terminateChild(session);
      }
    }, TICK_MS);
  }

  private async launchPythonRunner(
    ws: WebSocket,
    session: ActiveSession,
    req: StartExecutionMessage
  ) {
    const configPath = path.join(session.workdir, '_algoverse_config.json');
    await fs.writeFile(
      configPath,
      JSON.stringify({
        workdir: session.workdir,
        entryFile: req.entryFile,
        userFiles: req.files.map((f) => f.name),
        maxSteps: session.limits.maxSteps,
        stepIntoLibrary: req.stepIntoLibrary,
        memoryLimitMb: session.limits.memoryLimitMb,
      }),
      'utf-8'
    );

    this.send(ws, {
      type: 'SESSION_STARTED',
      sessionId: session.sessionId,
      language: 'python',
      entryFile: req.entryFile,
      runnerMode: 'Python 3 sys.settrace (live execution)',
    });

    const child = spawn('python3', ['-u', TRACER_SCRIPT_PATH, configPath], {
      cwd: session.workdir,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      env: {
        PATH: process.env.PATH || '/usr/bin:/bin',
        PYTHONUNBUFFERED: '1',
        PYTHONDONTWRITEBYTECODE: '1',
      },
    });
    session.child = child;
    this.startCpuAccounting(ws, session);

    let lineBuffer = '';
    let rawStderr = '';
    let eventBatch: ExecutionEvent[] = [];
    let batchTimer: NodeJS.Timeout | null = null;

    const flushBatch = () => {
      if (batchTimer) {
        clearTimeout(batchTimer);
        batchTimer = null;
      }
      if (eventBatch.length > 0) {
        this.send(ws, {
          type: 'EXECUTION_EVENTS_BATCH',
          sessionId: session.sessionId,
          events: eventBatch,
        });
        eventBatch = [];
      }
    };

    const enqueueEvent = (evt: ExecutionEvent) => {
      eventBatch.push(evt);
      if (eventBatch.length >= 25 || evt.eventType === 'STDIN_WAIT' || evt.eventType === 'EXIT') {
        flushBatch();
      } else if (!batchTimer) {
        batchTimer = setTimeout(flushBatch, 30);
      }
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      lineBuffer += chunk.toString('utf-8');
      let nlIdx = lineBuffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = lineBuffer.slice(0, nlIdx).replace(/\r$/, '');
        lineBuffer = lineBuffer.slice(nlIdx + 1);
        nlIdx = lineBuffer.indexOf('\n');

        if (line.startsWith(EVENT_PREFIX)) {
          const jsonStr = line.slice(EVENT_PREFIX.length);
          try {
            const parsed = ExecutionEventSchema.safeParse(JSON.parse(jsonStr));
            if (parsed.success) {
              session.totalSteps++;
              enqueueEvent(parsed.data);
            }
          } catch {
            // Ignore malformed protocol fragment
          }
        } else if (line.startsWith(STDIN_WAIT_PREFIX)) {
          flushBatch();
          const jsonStr = line.slice(STDIN_WAIT_PREFIX.length);
          try {
            const info = JSON.parse(jsonStr) as {
              requestId: string;
              file: string;
              line: number;
              prompt: string;
            };
            this.handleRunnerStdinWait(ws, session, info);
          } catch {
            // Ignore
          }
        } else if (line.startsWith(LIMIT_PREFIX)) {
          flushBatch();
          try {
            const info = JSON.parse(line.slice(LIMIT_PREFIX.length)) as {
              reason: 'STEP_LIMIT' | 'CPU_TIMEOUT' | 'INPUT_TIMEOUT' | 'MEMORY_LIMIT';
              message: string;
            };
            session.status = 'limit_reached';
            session.limitReason = info.reason;
            this.send(ws, {
              type: 'EXECUTION_LIMIT',
              sessionId: session.sessionId,
              reason: info.reason,
              message: info.message,
            });
          } catch {
            // Ignore
          }
        }
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      rawStderr += chunk.toString('utf-8');
    });

    child.on('error', (err) => {
      flushBatch();
      this.send(ws, {
        type: 'ERROR',
        sessionId: session.sessionId,
        message: `Python runner error: ${err.message}`,
      });
    });

    child.on('close', async (code) => {
      flushBatch();
      const wasTerminated = session.terminated;
      const finalStatus =
        session.status === 'limit_reached'
          ? 'limit_reached'
          : session.status === 'stopped'
            ? 'stopped'
            : session.status === 'cancelled'
              ? 'cancelled'
              : code === 0
                ? 'completed'
                : 'error';

      if (rawStderr.trim() && session.totalSteps === 0) {
        this.send(ws, {
          type: 'COMPILE_ERROR',
          sessionId: session.sessionId,
          message: 'Python syntax or startup error',
          diagnostics: rawStderr.trim(),
        });
      }

      if (!wasTerminated) {
        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: code,
          status: finalStatus,
          summary:
            finalStatus === 'completed'
              ? `Executed ${session.totalSteps} real steps in ${session.cpuElapsedMs}ms CPU time.`
              : finalStatus === 'limit_reached'
                ? session.limitReason === 'STEP_LIMIT'
                  ? `Step Limit Reached (${session.limits.maxSteps} steps).`
                  : 'Execution stopped by resource limit.'
                : finalStatus === 'cancelled'
                  ? 'Execution cancelled during STDIN input wait.'
                  : finalStatus === 'stopped'
                    ? 'Execution stopped by user.'
                    : rawStderr.trim() || `Process exited with code ${code}.`,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
      await this.cleanupSession(session.sessionId);
    });
  }

  private async launchCCppRunner(
    ws: WebSocket,
    session: ActiveSession,
    req: StartExecutionMessage
  ) {
    const label = req.language === 'cpp' ? 'G++' : 'GCC';
    this.send(ws, {
      type: 'SESSION_STARTED',
      sessionId: session.sessionId,
      language: req.language,
      entryFile: req.entryFile,
      runnerMode: `${label} Native Execution (GDB/MI not installed on host — real compile & run)`,
    });

    const compiled = await compileCCppProject(
      req.language as 'c' | 'cpp',
      session.workdir,
      req.files,
      req.entryFile
    );

    if (!compiled.ok || !compiled.binaryPath) {
      this.send(ws, {
        type: 'COMPILE_ERROR',
        sessionId: session.sessionId,
        message: `${label} compilation failed`,
        diagnostics: compiled.diagnostics,
      });
      this.send(ws, {
        type: 'SESSION_COMPLETE',
        sessionId: session.sessionId,
        exitCode: 1,
        status: 'error',
        summary: `${label} compilation failed. Inspect diagnostics in console.`,
        totalSteps: 0,
        cpuTimeMs: 0,
        stdinHistory: [],
      });
      await this.cleanupSession(session.sessionId);
      return;
    }

    const entryContent =
      req.files.find((f) => f.name === req.entryFile)?.content ?? '';
    const mainLine = findMainLineNumber(entryContent, req.language);

    // Try line-by-line C/C++ execution tracer first so pressing Next steps from first line to end of code
    let tracedEventsCount = 0;
    let traceSucceeded = false;
    let traceBatch: ExecutionEvent[] = [];
    const flushCppBatch = () => {
      if (traceBatch.length > 0) {
        this.send(ws, {
          type: 'EXECUTION_EVENTS_BATCH',
          sessionId: session.sessionId,
          events: traceBatch,
        });
        traceBatch = [];
      }
    };

    try {
      this.startCpuAccounting(ws, session);
      const traceResult = await runCCppTracer(
        req.files,
        req.entryFile,
        req.language as 'c' | 'cpp',
        session.limits.maxSteps,
        {
          onEvent: (evt) => {
            const parsed = ExecutionEventSchema.safeParse(evt);
            if (parsed.success) {
              tracedEventsCount++;
              session.totalSteps = tracedEventsCount;
              traceBatch.push(parsed.data);
              if (
                traceBatch.length >= 25 ||
                parsed.data.eventType === 'STDIN_WAIT' ||
                parsed.data.eventType === 'EXIT'
              ) {
                flushCppBatch();
              }
            }
          },
          onStdinWait: (info) => {
            flushCppBatch();
            if (session.terminated) return Promise.reject(new Error('EXECUTION_STOPPED'));
            if (session.prefilledQueue.length > 0) {
              const nextVal = session.prefilledQueue.shift()!;
              session.stdinHistory.push({
                index: session.stdinHistory.length,
                file: info.file,
                line: info.line,
                prompt: info.prompt,
                value: nextVal,
                source: 'prefill',
              });
              this.send(ws, {
                type: 'STDIN_ACCEPTED',
                sessionId: session.sessionId,
                requestId: info.requestId,
                value: nextVal,
              });
              return Promise.resolve(nextVal);
            }
            session.isWaitingForStdin = true;
            session.pendingStdinRequestId = info.requestId;
            session.pendingStdinMeta = { file: info.file, line: info.line, prompt: info.prompt };
            return new Promise<string>((resolve, reject) => {
              session.pendingStdinResolver = resolve;
              session.pendingStdinRejecter = reject;
              this.send(ws, {
                type: 'STDIN_WAIT',
                sessionId: session.sessionId,
                requestId: info.requestId,
                file: info.file,
                line: info.line,
                prompt: info.prompt,
              });
            });
          },
          onLimit: (reason, message) => {
            flushCppBatch();
            session.status = 'limit_reached';
            session.limitReason = reason;
            this.send(ws, {
              type: 'EXECUTION_LIMIT',
              sessionId: session.sessionId,
              reason,
              message,
            });
          },
          isStopped: () =>
            session.terminated || session.status === 'stopped' || session.status === 'limit_reached',
        }
      );

      flushCppBatch();
      if (traceResult.status !== 'error' && tracedEventsCount > 0) {
        traceSucceeded = true;
        if (!session.terminated) {
          this.send(ws, {
            type: 'SESSION_COMPLETE',
            sessionId: session.sessionId,
            exitCode: traceResult.exitCode,
            status:
              session.status === 'limit_reached'
                ? 'limit_reached'
                : session.status === 'stopped'
                  ? 'stopped'
                  : session.status === 'cancelled'
                    ? 'cancelled'
                    : traceResult.status,
            summary: traceResult.summary,
            totalSteps: session.totalSteps,
            cpuTimeMs: session.cpuElapsedMs,
            stdinHistory: session.stdinHistory,
          });
        }
      }
    } catch {
      // Fall back cleanly to native compiled binary for complex STL constructs
      traceBatch = [];
    }

    if (traceSucceeded) {
      await this.cleanupSession(session.sessionId);
      return;
    }

    let step = 0;
    this.send(ws, {
      type: 'EXECUTION_EVENT',
      sessionId: session.sessionId,
      event: createNativeRunEvent(
        step++,
        req.entryFile,
        mainLine,
        'CALL',
        `Compiled with ${label} -g -O0 and entered main() in ${req.entryFile}:${mainLine}.`
      ),
    });
    session.totalSteps = step;

    const child = spawn(compiled.binaryPath, [], {
      cwd: session.workdir,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });
    session.child = child;
    this.startCpuAccounting(ws, session);

    // Feed prefilled inputs if provided
    if (session.prefilledQueue.length > 0 && child.stdin) {
      for (const val of session.prefilledQueue) {
        session.stdinHistory.push({
          index: session.stdinHistory.length,
          file: req.entryFile,
          line: mainLine,
          prompt: 'Prefilled STDIN',
          value: val,
          source: 'prefill',
        });
        child.stdin.write(val + '\n');
      }
      child.stdin.end();
    } else if (child.stdin) {
      child.stdin.end();
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      this.send(ws, {
        type: 'EXECUTION_EVENT',
        sessionId: session.sessionId,
        event: createNativeRunEvent(
          step++,
          req.entryFile,
          mainLine,
          'STDOUT',
          `Native binary wrote to stdout.`,
          text,
          ''
        ),
      });
      session.totalSteps = step;
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      this.send(ws, {
        type: 'EXECUTION_EVENT',
        sessionId: session.sessionId,
        event: createNativeRunEvent(
          step++,
          req.entryFile,
          mainLine,
          'STDERR',
          `Native binary wrote to stderr.`,
          '',
          text
        ),
      });
      session.totalSteps = step;
    });

    child.on('close', async (code) => {
      this.send(ws, {
        type: 'EXECUTION_EVENT',
        sessionId: session.sessionId,
        event: createNativeRunEvent(
          step++,
          req.entryFile,
          mainLine,
          'EXIT',
          `Native ${label} process exited with code ${code}.`
        ),
      });
      session.totalSteps = step;

      if (!session.terminated) {
        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: code,
          status: code === 0 ? 'completed' : 'error',
          summary: `${label} native program exited with code ${code} in ${session.cpuElapsedMs}ms.`,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
      await this.cleanupSession(session.sessionId);
    });
  }

  private async launchJavaAstRunner(
    ws: WebSocket,
    session: ActiveSession,
    req: StartExecutionMessage
  ) {
    this.send(ws, {
      type: 'SESSION_STARTED',
      sessionId: session.sessionId,
      language: 'java',
      entryFile: req.entryFile,
      runnerMode: 'Java AST Interpreter & Line-by-Line Tracer (native JDK/JDI unavailable on host)',
    });

    this.startCpuAccounting(ws, session);

    let eventBatch: ExecutionEvent[] = [];
    let batchTimer: NodeJS.Timeout | null = null;

    const flushBatch = () => {
      if (batchTimer) {
        clearTimeout(batchTimer);
        batchTimer = null;
      }
      if (eventBatch.length > 0) {
        this.send(ws, {
          type: 'EXECUTION_EVENTS_BATCH',
          sessionId: session.sessionId,
          events: eventBatch,
        });
        eventBatch = [];
      }
    };

    const enqueueEvent = (evt: ExecutionEvent) => {
      session.totalSteps++;
      eventBatch.push(evt);
      if (
        eventBatch.length >= 25 ||
        evt.eventType === 'STDIN_WAIT' ||
        evt.eventType === 'EXIT' ||
        evt.eventType === 'EXCEPTION'
      ) {
        flushBatch();
      } else if (!batchTimer) {
        batchTimer = setTimeout(flushBatch, 30);
      }
    };

    try {
      const result = await runJavaAstTracer(req.files, req.entryFile, session.limits.maxSteps, {
        onEvent: (evt) => {
          const parsed = ExecutionEventSchema.safeParse(evt);
          if (parsed.success) {
            enqueueEvent(parsed.data);
          }
        },
        onStdinWait: (info) => {
          flushBatch();
          if (session.terminated) {
            return Promise.reject(new Error('EXECUTION_STOPPED'));
          }
          if (session.prefilledQueue.length > 0) {
            const nextVal = session.prefilledQueue.shift()!;
            session.stdinHistory.push({
              index: session.stdinHistory.length,
              file: info.file,
              line: info.line,
              prompt: info.prompt,
              value: nextVal,
              source: 'prefill',
            });
            this.send(ws, {
              type: 'STDIN_ACCEPTED',
              sessionId: session.sessionId,
              requestId: info.requestId,
              value: nextVal,
            });
            return Promise.resolve(nextVal);
          }

          session.isWaitingForStdin = true;
          session.pendingStdinRequestId = info.requestId;
          session.pendingStdinMeta = { file: info.file, line: info.line, prompt: info.prompt };

          return new Promise<string>((resolve, reject) => {
            session.pendingStdinResolver = resolve;
            session.pendingStdinRejecter = reject;

            if (session.inputTimer) clearTimeout(session.inputTimer);
            session.inputTimer = setTimeout(() => {
              if (!session.isWaitingForStdin || session.terminated) return;
              session.isWaitingForStdin = false;
              session.status = 'limit_reached';
              session.limitReason = 'INPUT_TIMEOUT';
              this.send(ws, {
                type: 'EXECUTION_LIMIT',
                sessionId: session.sessionId,
                reason: 'INPUT_TIMEOUT',
                message: `Input wait timeout reached (${Math.round(session.limits.inputTimeoutMs / 1000)}s).`,
              });
              const rej = session.pendingStdinRejecter;
              session.pendingStdinResolver = null;
              session.pendingStdinRejecter = null;
              rej?.(new Error('EXECUTION_STOPPED'));
            }, session.limits.inputTimeoutMs);

            this.send(ws, {
              type: 'STDIN_WAIT',
              sessionId: session.sessionId,
              requestId: info.requestId,
              file: info.file,
              line: info.line,
              prompt: info.prompt,
            });
          });
        },
        onLimit: (reason, message) => {
          flushBatch();
          session.status = 'limit_reached';
          session.limitReason = reason;
          this.send(ws, {
            type: 'EXECUTION_LIMIT',
            sessionId: session.sessionId,
            reason,
            message,
          });
        },
        isStopped: () => session.terminated || session.status === 'stopped' || session.status === 'limit_reached',
      });

      flushBatch();
      if (!session.terminated) {
        const finalStatus =
          session.status === 'limit_reached'
            ? 'limit_reached'
            : session.status === 'stopped'
              ? 'stopped'
              : session.status === 'cancelled'
                ? 'cancelled'
                : result.status;

        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: result.exitCode,
          status: finalStatus,
          summary: result.summary,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
    } catch (err) {
      flushBatch();
      const msg = err instanceof Error ? err.message : String(err);
      if (!session.terminated) {
        this.send(ws, {
          type: 'COMPILE_ERROR',
          sessionId: session.sessionId,
          message: 'Java syntax or entry-point error',
          diagnostics: msg,
        });
        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: 1,
          status: 'error',
          summary: msg,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
    } finally {
      await this.cleanupSession(session.sessionId);
    }
  }

  private async launchJavaScriptRunner(
    ws: WebSocket,
    session: ActiveSession,
    req: StartExecutionMessage
  ) {
    this.send(ws, {
      type: 'SESSION_STARTED',
      sessionId: session.sessionId,
      language: 'javascript',
      entryFile: req.entryFile,
      runnerMode: `JavaScript (ES2025) V8 Sandbox Line-by-Line Tracer`,
    });

    this.startCpuAccounting(ws, session);

    let eventBatch: ExecutionEvent[] = [];
    const flushBatch = () => {
      if (eventBatch.length > 0) {
        this.send(ws, {
          type: 'EXECUTION_EVENTS_BATCH',
          sessionId: session.sessionId,
          events: eventBatch,
        });
        eventBatch = [];
      }
    };

    try {
      const result = await runJavaScriptTracer(req.files, req.entryFile, session.limits.maxSteps, {
        onEvent: (evt) => {
          const parsed = ExecutionEventSchema.safeParse(evt);
          if (parsed.success) {
            session.totalSteps++;
            eventBatch.push(parsed.data);
            if (
              eventBatch.length >= 25 ||
              parsed.data.eventType === 'STDIN_WAIT' ||
              parsed.data.eventType === 'EXIT' ||
              parsed.data.eventType === 'EXCEPTION'
            ) {
              flushBatch();
            }
          }
        },
        onStdinWait: (info) => {
          flushBatch();
          if (session.terminated) return Promise.reject(new Error('EXECUTION_STOPPED'));
          if (session.prefilledQueue.length > 0) {
            const nextVal = session.prefilledQueue.shift()!;
            session.stdinHistory.push({
              index: session.stdinHistory.length,
              file: info.file,
              line: info.line,
              prompt: info.prompt,
              value: nextVal,
              source: 'prefill',
            });
            this.send(ws, {
              type: 'STDIN_ACCEPTED',
              sessionId: session.sessionId,
              requestId: info.requestId,
              value: nextVal,
            });
            return Promise.resolve(nextVal);
          }
          session.isWaitingForStdin = true;
          session.pendingStdinRequestId = info.requestId;
          session.pendingStdinMeta = { file: info.file, line: info.line, prompt: info.prompt };
          return new Promise<string>((resolve, reject) => {
            session.pendingStdinResolver = resolve;
            session.pendingStdinRejecter = reject;
            this.send(ws, {
              type: 'STDIN_WAIT',
              sessionId: session.sessionId,
              requestId: info.requestId,
              file: info.file,
              line: info.line,
              prompt: info.prompt,
            });
          });
        },
        onLimit: (reason, message) => {
          flushBatch();
          session.status = 'limit_reached';
          session.limitReason = reason;
          this.send(ws, {
            type: 'EXECUTION_LIMIT',
            sessionId: session.sessionId,
            reason,
            message,
          });
        },
        isStopped: () =>
          session.terminated || session.status === 'stopped' || session.status === 'limit_reached',
      });

      flushBatch();
      if (!session.terminated) {
        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: result.exitCode,
          status:
            session.status === 'limit_reached'
              ? 'limit_reached'
              : session.status === 'stopped'
                ? 'stopped'
                : session.status === 'cancelled'
                  ? 'cancelled'
                  : result.status,
          summary: result.summary,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
    } catch (err) {
      flushBatch();
      const msg = err instanceof Error ? err.message : String(err);
      if (!session.terminated) {
        this.send(ws, {
          type: 'COMPILE_ERROR',
          sessionId: session.sessionId,
          message: 'JavaScript syntax or runtime error',
          diagnostics: msg,
        });
        this.send(ws, {
          type: 'SESSION_COMPLETE',
          sessionId: session.sessionId,
          exitCode: 1,
          status: 'error',
          summary: msg,
          totalSteps: session.totalSteps,
          cpuTimeMs: session.cpuElapsedMs,
          stdinHistory: session.stdinHistory,
        });
      }
    } finally {
      await this.cleanupSession(session.sessionId);
    }
  }

  private handleRunnerStdinWait(
    ws: WebSocket,
    session: ActiveSession,
    info: { requestId: string; file: string; line: number; prompt: string }
  ) {
    if (session.terminated) return;

    // If user pre-filled STDIN values upfront, deliver immediately without pausing
    if (session.prefilledQueue.length > 0 && session.child?.stdin?.writable) {
      const nextVal = session.prefilledQueue.shift()!;
      session.stdinHistory.push({
        index: session.stdinHistory.length,
        file: info.file,
        line: info.line,
        prompt: info.prompt,
        value: nextVal,
        source: 'prefill',
      });
      session.child.stdin.write(nextVal.replace(/\r?\n/g, ' ') + '\n');
      this.send(ws, {
        type: 'STDIN_ACCEPTED',
        sessionId: session.sessionId,
        requestId: info.requestId,
        value: nextVal,
      });
      return;
    }

    // Pause CPU accounting and start separate INPUT timeout (Part 27 #40)
    session.isWaitingForStdin = true;
    session.pendingStdinRequestId = info.requestId;
    session.pendingStdinMeta = { file: info.file, line: info.line, prompt: info.prompt };

    if (session.inputTimer) clearTimeout(session.inputTimer);
    session.inputTimer = setTimeout(() => {
      if (!session.isWaitingForStdin || session.terminated) return;
      session.isWaitingForStdin = false;
      session.status = 'limit_reached';
      session.limitReason = 'INPUT_TIMEOUT';
      this.send(ws, {
        type: 'EXECUTION_LIMIT',
        sessionId: session.sessionId,
        reason: 'INPUT_TIMEOUT',
        message: `Input wait timeout reached (${Math.round(session.limits.inputTimeoutMs / 1000)}s).`,
      });
      this.terminateChild(session);
    }, session.limits.inputTimeoutMs);

    this.send(ws, {
      type: 'STDIN_WAIT',
      sessionId: session.sessionId,
      requestId: info.requestId,
      file: info.file,
      line: info.line,
      prompt: info.prompt,
    });
  }

  public submitStdin(
    ws: WebSocket,
    sessionId: string,
    value: string,
    requestId?: string
  ): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.terminated || !session.isWaitingForStdin) {
      return false;
    }
    // Prevent accidental double submission
    if (requestId && session.pendingStdinRequestId && requestId !== session.pendingStdinRequestId) {
      return false;
    }

    const acceptedRequestId = session.pendingStdinRequestId || requestId || 'stdin';
    const meta = session.pendingStdinMeta || { file: '', line: 1, prompt: '' };

    session.isWaitingForStdin = false;
    session.pendingStdinRequestId = null;
    session.pendingStdinMeta = null;

    if (session.inputTimer) {
      clearTimeout(session.inputTimer);
      session.inputTimer = null;
    }

    const sanitizedLine = value.replace(/\r?\n/g, ' ');
    session.stdinHistory.push({
      index: session.stdinHistory.length,
      file: meta.file,
      line: meta.line,
      prompt: meta.prompt,
      value: sanitizedLine,
      source: 'interactive',
    });

    if (session.pendingStdinResolver) {
      const resolve = session.pendingStdinResolver;
      session.pendingStdinResolver = null;
      session.pendingStdinRejecter = null;
      this.send(ws, {
        type: 'STDIN_ACCEPTED',
        sessionId,
        requestId: acceptedRequestId,
        value: sanitizedLine,
      });
      resolve(sanitizedLine);
      return true;
    }

    if (session.child?.stdin?.writable) {
      session.child.stdin.write(sanitizedLine + '\n');
      this.send(ws, {
        type: 'STDIN_ACCEPTED',
        sessionId,
        requestId: acceptedRequestId,
        value: sanitizedLine,
      });
      return true;
    }

    return false;
  }

  public cancelStdin(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.terminated) return;
    session.isWaitingForStdin = false;
    session.pendingStdinRequestId = null;
    session.status = 'cancelled';
    if (session.inputTimer) {
      clearTimeout(session.inputTimer);
      session.inputTimer = null;
    }
    if (session.pendingStdinRejecter) {
      const rej = session.pendingStdinRejecter;
      session.pendingStdinResolver = null;
      session.pendingStdinRejecter = null;
      rej(new Error('STDIN_CANCELLED'));
      return;
    }
    if (session.child?.stdin?.writable) {
      session.child.stdin.write(CANCEL_SENTINEL + '\n');
    } else {
      this.terminateChild(session);
    }
  }

  public stopSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.status = 'stopped';
    this.terminateChild(session);
  }

  public handleDisconnect(sessionIds: Set<string>): void {
    for (const id of sessionIds) {
      const session = this.sessions.get(id);
      if (session) {
        session.terminated = true;
        session.status = 'stopped';
        this.terminateChild(session);
      }
    }
  }

  private terminateChild(session: ActiveSession) {
    if (session.cpuTicker) {
      clearInterval(session.cpuTicker);
      session.cpuTicker = null;
    }
    if (session.inputTimer) {
      clearTimeout(session.inputTimer);
      session.inputTimer = null;
    }
    if (session.pendingStdinRejecter) {
      const rej = session.pendingStdinRejecter;
      session.pendingStdinResolver = null;
      session.pendingStdinRejecter = null;
      rej(new Error('EXECUTION_STOPPED'));
    }
    if (session.child && !session.child.killed) {
      try {
        session.child.kill('SIGKILL');
      } catch {
        // Ignore already exited
      }
    }
  }

  private async cleanupSession(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.terminated = true;
    this.terminateChild(session);
    this.sessions.delete(sessionId);
    try {
      await fs.rm(session.workdir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
