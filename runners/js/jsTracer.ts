import vm from 'node:vm';
import type { CallFrame, ExecutionEvent, HeapObject, SourceFile } from '../../shared/schema';

export interface JsTracerCallbacks {
  onEvent: (event: ExecutionEvent) => void;
  onStdinWait: (info: {
    requestId: string;
    file: string;
    line: number;
    prompt: string;
  }) => Promise<string>;
  onLimit: (reason: 'STEP_LIMIT' | 'CPU_TIMEOUT' | 'INPUT_TIMEOUT' | 'MEMORY_LIMIT', message: string) => void;
  isStopped: () => boolean;
}

export interface JsTracerResult {
  status: 'completed' | 'error' | 'limit_reached' | 'stopped' | 'cancelled';
  exitCode: number;
  summary: string;
  totalSteps: number;
}

class StepLimitError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'StepLimitError';
  }
}

class ExecutionStoppedError extends Error {
  constructor() {
    super('EXECUTION_STOPPED');
    this.name = 'ExecutionStoppedError';
  }
}

/**
 * Extracts declared variable names in a JS block so each instrumented line
 * can safely snapshot currently-in-scope locals via try/catch getters.
 */
function extractDeclaredIdentifiers(code: string): string[] {
  const names = new Set<string>();
  const reserved = new Set([
    'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue',
    'return', 'function', 'class', 'constructor', 'extends', 'super', 'this', 'new',
    'const', 'let', 'var', 'true', 'false', 'null', 'undefined', 'typeof', 'instanceof',
    'in', 'of', 'try', 'catch', 'finally', 'throw', 'async', 'await', 'yield', 'void',
    'delete', 'import', 'export', 'from', 'as', 'static', 'get', 'set', 'console', 'Math',
    'Number', 'String', 'Boolean', 'Array', 'Object', 'Map', 'Set', 'JSON', 'Date', 'Error',
    'parseInt', 'parseFloat', 'isNaN', 'Infinity', 'NaN', 'prompt', 'readline',
  ]);

  // Match const/let/var declarations (including simple destructuring and for-loop headers)
  const declRe = /\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*|\{[^}]+\}|\[[^\]]+\])/g;
  let m: RegExpExecArray | null;
  while ((m = declRe.exec(code)) !== null) {
    const raw = m[1];
    if (raw.startsWith('{') || raw.startsWith('[')) {
      for (const idMatch of raw.matchAll(/[a-zA-Z_$][\w$]*/g)) {
        if (!reserved.has(idMatch[0])) names.add(idMatch[0]);
      }
    } else if (!reserved.has(raw)) {
      names.add(raw);
    }
  }

  // Match comma-separated declarations like `let head = null, tail = null;`
  const multiDeclRe = /\b(?:const|let|var)\s+([^;\n]+)/g;
  while ((m = multiDeclRe.exec(code)) !== null) {
    const stmt = m[1];
    for (const part of stmt.split(',')) {
      const lhs = part.trim().match(/^([a-zA-Z_$][\w$]*)\s*(?:=|$)/);
      if (lhs && !reserved.has(lhs[1])) names.add(lhs[1]);
    }
  }

  // Match function parameters
  const fnRe = /\bfunction\s+[a-zA-Z_$][\w$]*\s*\(([^)]*)\)/g;
  while ((m = fnRe.exec(code)) !== null) {
    for (const p of m[1].split(',')) {
      const id = p.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim();
      if (/^[a-zA-Z_$][\w$]*$/.test(id) && !reserved.has(id)) names.add(id);
    }
  }

  // Match method / constructor parameters
  const methodRe = /\b(?:constructor|[a-zA-Z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g;
  while ((m = methodRe.exec(code)) !== null) {
    for (const p of m[1].split(',')) {
      const id = p.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim();
      if (/^[a-zA-Z_$][\w$]*$/.test(id) && !reserved.has(id)) names.add(id);
    }
  }

  return Array.from(names).slice(0, 60);
}

/**
 * Instruments JavaScript source code line-by-line so V8 executes the real
 * user program while emitting a trace snapshot after every executable statement.
 */
function instrumentJavaScript(code: string, trackedVars: string[]): string {
  const lines = code.split(/\r?\n/);
  const snapshotExpr =
    '(() => { const __s = {}; ' +
    trackedVars
      .map((v) => `try { if (typeof ${v} !== 'undefined') __s[${JSON.stringify(v)}] = ${v}; } catch {}`)
      .join(' ') +
    ' return __s; })()';

  const out: string[] = [];
  let inBlockComment = false;
  let insideClassDepth = -1;
  let braceDepth = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const raw = lines[idx];
    const trimmed = raw.trim();

    // Handle block comment tracking
    if (inBlockComment) {
      out.push(raw);
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      out.push(raw);
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }

    // Rewrite prompt(...) / readline() to await __avStdin(lineNo, ...)
    let transformed = raw
      .replace(/\bprompt\s*\(/g, `await __avStdin(${lineNo}, `)
      .replace(/\breadline\s*\(\s*\)/g, `await __avStdin(${lineNo}, "Enter input")`);

    // Make user function declarations async so await __avStdin works anywhere if needed
    const fnDeclMatch = transformed.match(/^(\s*)function(\s+[a-zA-Z_$][\w$]*\s*\(([^)]*)\)\s*\{)(.*)$/);
    const classDeclMatch = transformed.match(/^(\s*)class\s+[a-zA-Z_$][\w$]*/);
    if (classDeclMatch) {
      insideClassDepth = braceDepth;
    }

    const openBraces = (raw.match(/\{/g) || []).length;
    const closeBraces = (raw.match(/\}/g) || []).length;

    if (fnDeclMatch && insideClassDepth === -1) {
      const [, indent, rest, params, tail] = fnDeclMatch;
      const fnNameMatch = rest.match(/^\s*([a-zA-Z_$][\w$]*)/);
      const fnName = fnNameMatch ? fnNameMatch[1] : 'fn';
      const paramNames = params
        .split(',')
        .map((p) => p.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim())
        .filter((p) => /^[a-zA-Z_$][\w$]*$/.test(p));
      const argsObj = `{ ${paramNames.map((p) => `${JSON.stringify(p)}: ${p}`).join(', ')} }`;
      out.push(
        `${indent}async function${rest} __avEnter(${JSON.stringify(fnName)}, ${lineNo}, ${argsObj}); /*__AV_FN_TRY__*/ try { ${tail}`
      );
      braceDepth += openBraces - closeBraces;
      continue;
    }

    // Check if this line is a safe statement to instrument
    const isEmptyOrComment = !trimmed || trimmed.startsWith('//');
    const isBraceOnly = trimmed === '{' || trimmed === '}' || trimmed === '};' || trimmed === '});';
    const isElseLine = /^\}?\s*else\b/.test(trimmed);
    const isClassBodyHeader =
      insideClassDepth !== -1 &&
      braceDepth === insideClassDepth + 1 &&
      !/^\s*return\b/.test(trimmed);
    const isControlHeader = /^(?:for|while|if|switch|try|catch|finally|class)\b/.test(trimmed);
    const isReturnLine = /^\s*return\b/.test(trimmed);
    const isBreakContinue = /^\s*(?:break|continue)\b/.test(trimmed);
    const isCaseLine = /^\s*(?:case\b|default\s*:)/.test(trimmed);

    // Handle `for (...) {` and `while (...) {` by inserting a loop-step trace right inside `{`
    if (/^\s*(?:for|while)\s*\(.*\)\s*\{$/.test(transformed)) {
      out.push(`${transformed} __avStep(${lineNo}, ${JSON.stringify(trimmed)}, ${snapshotExpr}, "LOOP");`);
      braceDepth += openBraces - closeBraces;
      continue;
    }

    // Handle `if (...) {` by inserting a branch trace right before the condition
    if (/^\s*if\s*\(/.test(transformed) && transformed.trimEnd().endsWith('{')) {
      out.push(`__avStep(${lineNo}, ${JSON.stringify(trimmed)}, ${snapshotExpr}, "LINE");`);
      out.push(transformed);
      braceDepth += openBraces - closeBraces;
      continue;
    }

    if (isReturnLine) {
      out.push(`__avStep(${lineNo}, ${JSON.stringify(trimmed)}, ${snapshotExpr}, "RETURN");`);
      out.push(transformed);
      braceDepth += openBraces - closeBraces;
      continue;
    }

    // Close async function wrapper try/finally when returning to top level?
    // To keep syntax 100% valid across nested braces, track function stack separately below.
    out.push(transformed);

    const endsStatement =
      !isEmptyOrComment &&
      !isBraceOnly &&
      !isElseLine &&
      !isControlHeader &&
      !isClassBodyHeader &&
      !isBreakContinue &&
      !isCaseLine &&
      (trimmed.endsWith(';') ||
        /^(?:const|let|var)\s+/.test(trimmed) ||
        /^[a-zA-Z_$][\w$.[\]]*\s*(?:\+=|-=|\*=|\/=|=(?!=)|\+\+|--)/.test(trimmed) ||
        /^console\.log\s*\(/.test(trimmed));

    if (endsStatement && openBraces === closeBraces) {
      out.push(`__avStep(${lineNo}, ${JSON.stringify(trimmed)}, ${snapshotExpr}, "LINE");`);
    }

    braceDepth += openBraces - closeBraces;
    if (insideClassDepth !== -1 && braceDepth <= insideClassDepth) {
      insideClassDepth = -1;
    }
  }

  // Close any `try {` opened by `async function` headers cleanly by rewriting function instrumentation via balanced brace matcher
  return balanceFunctionWrappers(out.join('\n'));
}

/**
 * Safely closes `try { ... } finally { __avExit(); }` for instrumented function declarations.
 */
function balanceFunctionWrappers(source: string): string {
  // Find every instrumented `async function ... { __avEnter(...); /*__AV_FN_TRY__*/ try {` and inject `} finally { __avExit(); }` before its matching closing `}`
  const marker = '/*__AV_FN_TRY__*/ try { ';
  let result = source;
  let searchFrom = 0;

  while (true) {
    const pos = result.indexOf(marker, searchFrom);
    if (pos === -1) break;
    // Find the `{` right before `__avEnter`
    const fnBracePos = result.lastIndexOf('{', pos);
    if (fnBracePos === -1) break;

    let depth = 1;
    let i = fnBracePos + 1;
    let inSingle = false;
    let inDouble = false;
    let inTemplate = false;
    let inLineComment = false;
    let inBlockComment = false;

    while (i < result.length && depth > 0) {
      const ch = result[i];
      const next = result[i + 1];
      if (inLineComment) {
        if (ch === '\n') inLineComment = false;
        i++;
        continue;
      }
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 2;
          continue;
        }
        i++;
        continue;
      }
      if (inSingle) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === "'") inSingle = false;
        i++;
        continue;
      }
      if (inDouble) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === '"') inDouble = false;
        i++;
        continue;
      }
      if (inTemplate) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === '`') inTemplate = false;
        i++;
        continue;
      }
      if (ch === '/' && next === '/') { inLineComment = true; i += 2; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; i += 2; continue; }
      if (ch === "'") { inSingle = true; i++; continue; }
      if (ch === '"') { inDouble = true; i++; continue; }
      if (ch === '`') { inTemplate = true; i++; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) break;
      }
      i++;
    }

    // Notice our `try {` added one extra `{` inside the function, so when `depth` reaches 1 we are at the function's own `}`!
    // Wait: let's count starting right after `try {` so `depth === 0` IS the function's closing `}`!
    let innerDepth = 1;
    let j = pos + marker.length;
    inSingle = false;
    inDouble = false;
    inTemplate = false;
    inLineComment = false;
    inBlockComment = false;
    while (j < result.length && innerDepth > 0) {
      const ch = result[j];
      const next = result[j + 1];
      if (inLineComment) { if (ch === '\n') inLineComment = false; j++; continue; }
      if (inBlockComment) { if (ch === '*' && next === '/') { inBlockComment = false; j += 2; continue; } j++; continue; }
      if (inSingle) { if (ch === '\\') { j += 2; continue; } if (ch === "'") inSingle = false; j++; continue; }
      if (inDouble) { if (ch === '\\') { j += 2; continue; } if (ch === '"') inDouble = false; j++; continue; }
      if (inTemplate) { if (ch === '\\') { j += 2; continue; } if (ch === '`') inTemplate = false; j++; continue; }
      if (ch === '/' && next === '/') { inLineComment = true; j += 2; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; j += 2; continue; }
      if (ch === "'") { inSingle = true; j++; continue; }
      if (ch === '"') { inDouble = true; j++; continue; }
      if (ch === '`') { inTemplate = true; j++; continue; }
      if (ch === '{') innerDepth++;
      else if (ch === '}') {
        innerDepth--;
        if (innerDepth === 0) break;
      }
      j++;
    }

    if (innerDepth === 0 && j < result.length) {
      result = result.slice(0, j) + ' } finally { __avExit(); } ' + result.slice(j);
    }
    searchFrom = pos + marker.length;
  }

  return result;
}

/**
 * Executes JavaScript (ES2025) code inside an isolated Node VM sandbox with
 * line-by-line execution tracing, real Heap object graph capture, and live STDIN.
 */
export async function runJavaScriptTracer(
  files: SourceFile[],
  entryFile: string,
  maxSteps: number,
  callbacks: JsTracerCallbacks
): Promise<JsTracerResult> {
  const entryObj = files.find((f) => f.name === entryFile) ?? files[0];
  if (!entryObj) {
    return { status: 'error', exitCode: 1, summary: 'No JavaScript source file found.', totalSteps: 0 };
  }

  const combinedSource =
    files.length === 1
      ? entryObj.content
      : [
          ...files.filter((f) => f.name !== entryObj.name).map((f) => f.content),
          entryObj.content,
        ].join('\n');

  const trackedVars = extractDeclaredIdentifiers(combinedSource);
  const instrumented = instrumentJavaScript(combinedSource, trackedVars);
  const totalLines = Math.max(1, entryObj.content.split(/\r?\n/).length);

  let stepIndex = 0;
  let nextAddr = 0x3001;
  const objToAddr = new WeakMap<object, string>();
  const loopCounts = new Map<number, number>();
  let pendingStdout = '';
  let lastLine = 1;

  interface FrameRecord {
    frameId: string;
    functionName: string;
    line: number;
    args: Record<string, unknown>;
    locals: Record<string, unknown>;
  }

  const stack: FrameRecord[] = [
    {
      frameId: 'frame_global_0',
      functionName: 'global',
      line: 1,
      args: {},
      locals: {},
    },
  ];

  const getAddress = (obj: object): string => {
    let addr = objToAddr.get(obj);
    if (!addr) {
      addr = `0x${(nextAddr++).toString(16)}`;
      objToAddr.set(obj, addr);
    }
    return addr;
  };

  const serializeValue = (val: unknown, heap: Record<string, HeapObject>, depth = 0): unknown => {
    if (val === null) return null;
    if (val === undefined) return undefined;
    if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') return val;
    if (typeof val === 'bigint') return `${val.toString()}n`;
    if (typeof val === 'function') return `[Function ${val.name || 'anonymous'}]`;
    if (typeof val === 'object') {
      if (depth > 8) return '[Object]';
      const obj = val as Record<string, unknown>;
      const addr = getAddress(obj);
      if (!(addr in heap)) {
        if (Array.isArray(obj)) {
          const placeholder: HeapObject = {
            type: 'Array',
            addressKind: 'LOGICAL',
            address: addr,
            fields: { length: obj.length },
            elements: [],
            refs: [],
          };
          heap[addr] = placeholder;
          const refs: string[] = [];
          placeholder.elements = obj.slice(0, 80).map((item) => {
            const ser = serializeValue(item, heap, depth + 1);
            if (typeof ser === 'string' && ser.startsWith('ref:0x')) refs.push(ser.slice(4));
            return ser;
          });
          placeholder.refs = refs;
        } else {
          const ctorName =
            obj.constructor && typeof obj.constructor.name === 'string' && obj.constructor.name !== 'Object'
              ? obj.constructor.name
              : 'Object';
          const placeholder: HeapObject = {
            type: ctorName,
            addressKind: 'LOGICAL',
            address: addr,
            fields: {},
            refs: [],
          };
          heap[addr] = placeholder;
          const fields: Record<string, unknown> = {};
          const refs: string[] = [];
          for (const key of Object.keys(obj).slice(0, 24)) {
            const ser = serializeValue(obj[key], heap, depth + 1);
            fields[key] = ser;
            if (typeof ser === 'string' && ser.startsWith('ref:0x')) {
              refs.push(ser.slice(4));
            }
          }
          placeholder.fields = fields;
          placeholder.refs = refs;
        }
      }
      return `ref:${addr}`;
    }
    return String(val);
  };

  const buildSnapshot = (
    line: number,
    eventType: ExecutionEvent['eventType'],
    explanation: string,
    localsRaw: Record<string, unknown>,
    extra?: Partial<ExecutionEvent>
  ): ExecutionEvent => {
    const heap: Record<string, HeapObject> = {};
    const top = stack[stack.length - 1];
    if (top) {
      top.line = line;
      top.locals = localsRaw;
    }

    const callStack: CallFrame[] = stack.map((fr) => {
      const serializedArgs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fr.args)) {
        serializedArgs[k] = serializeValue(v, heap);
      }
      const serializedLocals: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fr.locals)) {
        if (typeof v === 'function') continue;
        serializedLocals[k] = serializeValue(v, heap);
      }
      return {
        frameId: fr.frameId,
        functionName: fr.functionName,
        file: entryObj.name,
        line: fr.line,
        args: serializedArgs,
        locals: serializedLocals,
      };
    });

    const stdoutDelta = pendingStdout;
    pendingStdout = '';

    return {
      stepIndex: stepIndex++,
      file: entryObj.name,
      line: Math.max(1, Math.min(totalLines, line)),
      eventType,
      callStack,
      heap,
      stdoutDelta,
      stderrDelta: '',
      explanation,
      ...extra,
    };
  };

  const checkGuards = () => {
    if (callbacks.isStopped()) throw new ExecutionStoppedError();
    if (stepIndex >= maxSteps) {
      const msg = `Step Limit Reached (${maxSteps} steps). Possible infinite loop detected.`;
      callbacks.onLimit('STEP_LIMIT', msg);
      throw new StepLimitError(msg);
    }
  };

  // Build isolated sandbox context
  const sandbox = {
    console: {
      log: (...args: unknown[]) => {
        const line = args
          .map((a) => (typeof a === 'object' && a !== null ? JSON.stringify(a) : String(a)))
          .join(' ');
        pendingStdout += `${line}\n`;
      },
      error: (...args: unknown[]) => {
        const line = args.map((a) => String(a)).join(' ');
        pendingStdout += `[stderr] ${line}\n`;
      },
    },
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Date,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    __avEnter: (fnName: string, line: number, args: Record<string, unknown>) => {
      checkGuards();
      lastLine = line;
      stack.push({
        frameId: `frame_${fnName}_${stack.length}_${stepIndex}`,
        functionName: fnName,
        line,
        args,
        locals: { ...args },
      });
      callbacks.onEvent(
        buildSnapshot(line, 'CALL', `Called ${fnName}() at ${entryObj.name}:${line}`, { ...args })
      );
    },
    __avExit: () => {
      if (stack.length > 1) {
        stack.pop();
      }
    },
    __avStep: (
      line: number,
      stmtText: string,
      localsObj: Record<string, unknown>,
      kind: 'LINE' | 'LOOP' | 'RETURN'
    ) => {
      checkGuards();
      lastLine = line;
      if (kind === 'LOOP') {
        const iter = (loopCounts.get(line) ?? 0) + 1;
        loopCounts.set(line, iter);
        callbacks.onEvent(
          buildSnapshot(line, 'LINE', `Loop iteration ${iter} at ${entryObj.name}:${line} — ${stmtText}`, localsObj, {
            loopInfo: {
              loopId: `loop_${line}`,
              iteration: iter,
              condition: stmtText,
              continues: true,
            },
          })
        );
      } else {
        callbacks.onEvent(
          buildSnapshot(
            line,
            kind === 'RETURN' ? 'RETURN' : 'LINE',
            `Executed ${entryObj.name}:${line} — ${stmtText}`,
            localsObj
          )
        );
      }
    },
    __avStdin: async (line: number, promptText = 'Enter input') => {
      checkGuards();
      lastLine = line;
      const reqId = `js_stdin_${Date.now()}_${stepIndex}`;
      callbacks.onEvent(
        buildSnapshot(line, 'STDIN_WAIT', `Waiting for user input at ${entryObj.name}:${line}`, stack[stack.length - 1]?.locals ?? {}, {
          stdinPrompt: String(promptText),
        })
      );
      return await callbacks.onStdinWait({
        requestId: reqId,
        file: entryObj.name,
        line,
        prompt: String(promptText),
      });
    },
  };

  // Emit initial program entry event
  callbacks.onEvent(
    buildSnapshot(1, 'CALL', `Started JavaScript (ES2025) execution of ${entryObj.name}`, {})
  );

  try {
    const wrapped = `(async () => {\n${instrumented}\n})()`;
    const context = vm.createContext(sandbox);
    const script = new vm.Script(wrapped, { filename: entryObj.name });
    const promise = script.runInContext(context, { timeout: 5000 }) as Promise<unknown>;
    await promise;

    callbacks.onEvent(
      buildSnapshot(
        Math.max(1, lastLine),
        'EXIT',
        `Program exited normally after ${stepIndex} step(s).`,
        stack[stack.length - 1]?.locals ?? {}
      )
    );

    return {
      status: 'completed',
      exitCode: 0,
      summary: `Executed ${stepIndex} JavaScript (ES2025) steps.`,
      totalSteps: stepIndex,
    };
  } catch (err) {
    if (err instanceof StepLimitError) {
      return {
        status: 'limit_reached',
        exitCode: 1,
        summary: err.message,
        totalSteps: stepIndex,
      };
    }
    if (err instanceof ExecutionStoppedError) {
      return {
        status: 'stopped',
        exitCode: 1,
        summary: 'Execution stopped by user.',
        totalSteps: stepIndex,
      };
    }
    const errMsg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    callbacks.onEvent(
      buildSnapshot(lastLine, 'EXCEPTION', errMsg, stack[stack.length - 1]?.locals ?? {}, {
        stderrDelta: errMsg + '\n',
      })
    );
    return {
      status: 'error',
      exitCode: 1,
      summary: errMsg,
      totalSteps: stepIndex,
    };
  }
}
