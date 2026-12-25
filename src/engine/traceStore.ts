import type { CallFrame, ExecutionEvent, HeapObject, TraceCheckpoint } from '../../shared/schema';

export const KEYFRAME_INTERVAL = 50;

export interface HeapDelta {
  upserted: Record<string, HeapObject>;
  removed: string[];
}

export interface CompactTraceEntry {
  stepIndex: number;
  file: string;
  line: number;
  eventType: ExecutionEvent['eventType'];
  isLibraryFrame?: boolean;
  callStack: CallFrame[];
  heapDelta: HeapDelta;
  stdoutDelta: string;
  stderrDelta: string;
  explanation: string;
  branchInfo?: ExecutionEvent['branchInfo'];
  loopInfo?: ExecutionEvent['loopInfo'];
  stdinPrompt?: string;
}

export interface VariableDiff {
  name: string;
  scope: string;
  type: string;
  previousDisplay: string | null;
  currentDisplay: string;
  rawValue: unknown;
  status: 'created' | 'changed' | 'unchanged' | 'deleted';
  refAddress?: string;
}

export interface RestoredStepState {
  event: ExecutionEvent;
  cumulativeStdout: string;
  cumulativeStderr: string;
  variableDiffs: VariableDiff[];
  visitedLinesByFile: Record<string, number[]>;
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function computeHeapDelta(
  prevHeap: Record<string, HeapObject>,
  nextHeap: Record<string, HeapObject>
): HeapDelta {
  const upserted: Record<string, HeapObject> = {};
  const removed: string[] = [];

  for (const [addr, obj] of Object.entries(nextHeap)) {
    const prev = prevHeap[addr];
    if (!prev || !deepEqualJson(prev, obj)) {
      upserted[addr] = obj;
    }
  }
  for (const addr of Object.keys(prevHeap)) {
    if (!(addr in nextHeap)) {
      removed.push(addr);
    }
  }
  return { upserted, removed };
}

function applyHeapDelta(
  base: Record<string, HeapObject>,
  delta: HeapDelta
): Record<string, HeapObject> {
  const next = { ...base };
  for (const addr of delta.removed) {
    delete next[addr];
  }
  for (const [addr, obj] of Object.entries(delta.upserted)) {
    next[addr] = obj;
  }
  return next;
}

/**
 * Formats a runtime value for human display while resolving logical/real heap references.
 */
export function formatRuntimeValue(
  value: unknown,
  heap: Record<string, HeapObject>,
  depth = 0
): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    if (value.startsWith('ref:0x')) {
      const addr = value.slice(4);
      const obj = heap[addr];
      if (!obj) return `@${addr}`;
      if (depth > 1) return `${obj.type}@${addr}`;
      if (obj.elements) {
        const preview = obj.elements
          .slice(0, 8)
          .map((el) => formatRuntimeValue(el, heap, depth + 1))
          .join(', ');
        const suffix = obj.elements.length > 8 ? `, …(+${obj.elements.length - 8})` : '';
        return `[${preview}${suffix}]`;
      }
      if (obj.type === 'dict') {
        const entries = Object.entries(obj.fields)
          .slice(0, 5)
          .map(([k, v]) => `${k}: ${formatRuntimeValue(v, heap, depth + 1)}`)
          .join(', ');
        return `{${entries}}`;
      }
      const fieldStr = Object.entries(obj.fields)
        .slice(0, 4)
        .map(([k, v]) => `${k}=${formatRuntimeValue(v, heap, depth + 1)}`)
        .join(', ');
      return `${obj.type}(${fieldStr})`;
    }
    return JSON.stringify(value);
  }
  return String(value);
}

export function inferValueType(value: unknown, heap: Record<string, HeapObject>): string {
  if (value === null) return 'NoneType';
  if (value === undefined) return 'undefined';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number') return Number.isInteger(value) ? 'int' : 'float';
  if (typeof value === 'string') {
    if (value.startsWith('ref:0x')) {
      const obj = heap[value.slice(4)];
      return obj ? obj.type : 'ref';
    }
    return 'str';
  }
  return typeof value;
}

/**
 * Hybrid Keyframe & Delta Engine (Part 13 #17):
 * Stores full snapshots every 50 steps and compact heap deltas in between,
 * allowing exact O(<=50) restoration for time-travel debugging (Previous/Next/Jump/Scrub).
 */
export class HybridTraceEngine {
  private keyframes = new Map<number, TraceCheckpoint>();
  private entries: CompactTraceEntry[] = [];
  private lastHeap: Record<string, HeapObject> = {};
  private cumulativeStdout = '';
  private cumulativeStderr = '';

  public clear(): void {
    this.keyframes.clear();
    this.entries = [];
    this.lastHeap = {};
    this.cumulativeStdout = '';
    this.cumulativeStderr = '';
  }

  public get length(): number {
    return this.entries.length;
  }

  public getFullStdout(): string {
    return this.cumulativeStdout;
  }

  public getFullStderr(): string {
    return this.cumulativeStderr;
  }

  public getKeyframes(): TraceCheckpoint[] {
    return Array.from(this.keyframes.values()).sort((a, b) => a.stepIndex - b.stepIndex);
  }

  public appendEvent(event: ExecutionEvent): void {
    const idx = this.entries.length;
    this.cumulativeStdout += event.stdoutDelta;
    this.cumulativeStderr += event.stderrDelta;

    const heapDelta = computeHeapDelta(this.lastHeap, event.heap);

    if (idx % KEYFRAME_INTERVAL === 0) {
      this.keyframes.set(idx, {
        stepIndex: idx,
        event: {
          ...event,
          stepIndex: idx,
          heap: structuredClone(event.heap),
          callStack: structuredClone(event.callStack),
        },
        cumulativeStdout: this.cumulativeStdout,
        cumulativeStderr: this.cumulativeStderr,
      });
    }

    this.entries.push({
      stepIndex: idx,
      file: event.file,
      line: event.line,
      eventType: event.eventType,
      isLibraryFrame: event.isLibraryFrame,
      callStack: event.callStack,
      heapDelta,
      stdoutDelta: event.stdoutDelta,
      stderrDelta: event.stderrDelta,
      explanation: event.explanation,
      branchInfo: event.branchInfo,
      loopInfo: event.loopInfo,
      stdinPrompt: event.stdinPrompt,
    });

    this.lastHeap = event.heap;
  }

  public appendEvents(events: ExecutionEvent[]): void {
    for (const ev of events) {
      this.appendEvent(ev);
    }
  }

  public getEntryMeta(index: number): CompactTraceEntry | null {
    if (index < 0 || index >= this.entries.length) return null;
    return this.entries[index];
  }

  public getAllMeta(): CompactTraceEntry[] {
    return this.entries;
  }

  /**
   * Restores the exact ExecutionEvent at `index` from the nearest preceding keyframe.
   */
  public restoreEvent(index: number): {
    event: ExecutionEvent;
    cumulativeStdout: string;
    cumulativeStderr: string;
  } | null {
    if (index < 0 || index >= this.entries.length) return null;

    const kfIndex = Math.floor(index / KEYFRAME_INTERVAL) * KEYFRAME_INTERVAL;
    const kf = this.keyframes.get(kfIndex);
    if (!kf) return null;

    let heap: Record<string, HeapObject> = { ...kf.event.heap };
    let stdout = kf.cumulativeStdout;
    let stderr = kf.cumulativeStderr;

    for (let i = kfIndex + 1; i <= index; i++) {
      const entry = this.entries[i];
      heap = applyHeapDelta(heap, entry.heapDelta);
      stdout += entry.stdoutDelta;
      stderr += entry.stderrDelta;
    }

    const target = this.entries[index];
    const event: ExecutionEvent = {
      stepIndex: target.stepIndex,
      file: target.file,
      line: target.line,
      eventType: target.eventType,
      isLibraryFrame: target.isLibraryFrame,
      callStack: target.callStack,
      heap,
      stdoutDelta: target.stdoutDelta,
      stderrDelta: target.stderrDelta,
      explanation: target.explanation,
      branchInfo: target.branchInfo,
      loopInfo: target.loopInfo,
      stdinPrompt: target.stdinPrompt,
    };

    return { event, cumulativeStdout: stdout, cumulativeStderr: stderr };
  }

  public restoreFullState(index: number): RestoredStepState | null {
    const curr = this.restoreEvent(index);
    if (!curr) return null;
    const prev = index > 0 ? this.restoreEvent(index - 1) : null;

    const variableDiffs = computeVariableDiffs(prev?.event ?? null, curr.event);

    const visitedSets: Record<string, Set<number>> = {};
    for (let i = 0; i <= index; i++) {
      const e = this.entries[i];
      if (!visitedSets[e.file]) visitedSets[e.file] = new Set();
      visitedSets[e.file].add(e.line);
    }
    const visitedLinesByFile: Record<string, number[]> = {};
    for (const [f, s] of Object.entries(visitedSets)) {
      visitedLinesByFile[f] = Array.from(s);
    }

    return {
      event: curr.event,
      cumulativeStdout: curr.cumulativeStdout,
      cumulativeStderr: curr.cumulativeStderr,
      variableDiffs,
      visitedLinesByFile,
    };
  }

  public exportAllEvents(): ExecutionEvent[] {
    const out: ExecutionEvent[] = [];
    let heap: Record<string, HeapObject> = {};
    for (let i = 0; i < this.entries.length; i++) {
      const kf = this.keyframes.get(i);
      if (kf) {
        heap = { ...kf.event.heap };
      } else {
        heap = applyHeapDelta(heap, this.entries[i].heapDelta);
      }
      const e = this.entries[i];
      out.push({
        stepIndex: e.stepIndex,
        file: e.file,
        line: e.line,
        eventType: e.eventType,
        isLibraryFrame: e.isLibraryFrame,
        callStack: e.callStack,
        heap: structuredClone(heap),
        stdoutDelta: e.stdoutDelta,
        stderrDelta: e.stderrDelta,
        explanation: e.explanation,
        branchInfo: e.branchInfo,
        loopInfo: e.loopInfo,
        stdinPrompt: e.stdinPrompt,
      });
    }
    return out;
  }
}

export function computeVariableDiffs(
  prevEvent: ExecutionEvent | null,
  currEvent: ExecutionEvent
): VariableDiff[] {
  const diffs: VariableDiff[] = [];
  const currStack = currEvent.callStack;
  if (currStack.length === 0) return diffs;

  const topFrame = currStack[currStack.length - 1];
  const prevTop =
    prevEvent && prevEvent.callStack.length > 0
      ? prevEvent.callStack[prevEvent.callStack.length - 1]
      : null;
  const sameFrame = prevTop && prevTop.frameId === topFrame.frameId;

  const seenNames = new Set<string>();

  for (const [name, rawVal] of Object.entries(topFrame.locals)) {
    seenNames.add(name);
    const currDisp = formatRuntimeValue(rawVal, currEvent.heap);
    const prevRaw = sameFrame ? prevTop.locals[name] : undefined;
    const prevDisp =
      sameFrame && name in prevTop.locals
        ? formatRuntimeValue(prevRaw, prevEvent!.heap)
        : null;

    let status: VariableDiff['status'] = 'unchanged';
    if (prevDisp === null) {
      status = 'created';
    } else if (prevDisp !== currDisp) {
      status = 'changed';
    }

    const scope = name in topFrame.args ? 'param' : topFrame.functionName === '<module>' ? 'global' : 'local';
    const refAddress =
      typeof rawVal === 'string' && rawVal.startsWith('ref:0x') ? rawVal.slice(4) : undefined;

    diffs.push({
      name,
      scope,
      type: inferValueType(rawVal, currEvent.heap),
      previousDisplay: prevDisp,
      currentDisplay: currDisp,
      rawValue: rawVal,
      status,
      refAddress,
    });
  }

  // Also detect deleted variables in the same frame
  if (sameFrame && prevTop) {
    for (const [name, prevRaw] of Object.entries(prevTop.locals)) {
      if (!seenNames.has(name)) {
        diffs.push({
          name,
          scope: topFrame.functionName === '<module>' ? 'global' : 'local',
          type: inferValueType(prevRaw, prevEvent!.heap),
          previousDisplay: formatRuntimeValue(prevRaw, prevEvent!.heap),
          currentDisplay: 'out-of-scope',
          rawValue: undefined,
          status: 'deleted',
        });
      }
    }
  }

  return diffs;
}

// Debugger Navigation Semantics (Part 5 & Part 27 #41)

export function computeStepInto(entries: CompactTraceEntry[], currentIndex: number): number {
  if (entries.length === 0) return -1;
  return Math.min(entries.length - 1, currentIndex + 1);
}

export function computeStepOver(entries: CompactTraceEntry[], currentIndex: number): number {
  if (entries.length === 0) return -1;
  if (currentIndex >= entries.length - 1) return entries.length - 1;
  const startDepth = entries[currentIndex].callStack.length;

  for (let i = currentIndex + 1; i < entries.length; i++) {
    const depth = entries[i].callStack.length;
    if (depth <= startDepth || entries[i].eventType === 'EXIT' || entries[i].eventType === 'EXCEPTION') {
      return i;
    }
  }
  return entries.length - 1;
}

export function computeStepOut(entries: CompactTraceEntry[], currentIndex: number): number {
  if (entries.length === 0) return -1;
  if (currentIndex >= entries.length - 1) return entries.length - 1;
  const startDepth = entries[currentIndex].callStack.length;

  if (startDepth <= 1) {
    return entries.length - 1;
  }

  for (let i = currentIndex + 1; i < entries.length; i++) {
    const depth = entries[i].callStack.length;
    if (depth < startDepth || entries[i].eventType === 'EXIT' || entries[i].eventType === 'EXCEPTION') {
      return i;
    }
  }
  return entries.length - 1;
}

export function computeContinue(
  entries: CompactTraceEntry[],
  currentIndex: number,
  breakpoints: Record<string, number[]>
): number {
  if (entries.length === 0) return -1;
  if (currentIndex >= entries.length - 1) return entries.length - 1;

  for (let i = currentIndex + 1; i < entries.length; i++) {
    const e = entries[i];
    const fileBps = breakpoints[e.file];
    if (fileBps && fileBps.includes(e.line) && e.eventType === 'LINE') {
      return i;
    }
    if (e.eventType === 'EXCEPTION' || e.eventType === 'STDIN_WAIT' || e.eventType === 'EXIT') {
      return i;
    }
  }
  return entries.length - 1;
}
