import type { ExecutionEvent, HeapObject } from '../../shared/schema';
import type { RestoredStepState, VariableDiff } from './traceStore';

export type LinearVisualKind =
  | 'linked_list'
  | 'frames_objects'
  | 'array'
  | 'tree'
  | 'graph'
  | 'stack'
  | 'queue'
  | 'memory';

export interface DetectedLinearStructure {
  kind: LinearVisualKind;
  title: string;
  rootAddr?: string;
}

export interface HighlightedAssignment {
  name: string;
  scope: string;
  type: string;
  previousDisplay: string | null;
  currentDisplay: string;
  status: 'assigned' | 'updated' | 'unchanged' | 'removed';
  isFirstAssignment: boolean;
  refAddress?: string;
}

export interface StepVisualHighlights {
  /** Assignments ordered with newly assigned / updated variables FIRST so users immediately see what just changed */
  assignments: HighlightedAssignment[];
  /** Only the variables assigned or updated on THIS exact step */
  changedAssignments: HighlightedAssignment[];
  /** Heap object addresses allocated for the first time on this step */
  createdHeapAddrs: Set<string>;
  /** Heap object addresses whose fields or elements mutated on this step */
  updatedHeapAddrs: Set<string>;
  /** Array element indices that changed on this step, keyed by heap address */
  changedArrayIndices: Record<string, number[]>;
  /** Variable names (pointers/indices) that were created or reassigned on this step */
  activePointerNames: Set<string>;
}

/**
 * Returns true if the given heap entry is Java's empty boilerplate `main(String[] args)` array.
 * We filter it out of auto-detection when real user variables or structures exist so Step 1
 * never shows an empty `args` box instead of the user's assigned values.
 */
export function isBoilerplateMainArgs(
  varName: string | null,
  obj: HeapObject | undefined
): boolean {
  if (!obj) return false;
  if (!obj.elements || obj.elements.length > 0) return false;
  if (varName && varName !== 'args') return false;
  return obj.type === 'String[]' || obj.type === 'list' || obj.type === 'Array';
}

export function getVisibleUserFrames(
  event: ExecutionEvent | null,
  stepIntoLibrary: boolean
): ExecutionEvent['callStack'] {
  if (!event) return [];
  if (stepIntoLibrary) return event.callStack;
  const nonDriver = event.callStack.filter(
    (f) =>
      !(f.file ?? '').startsWith('__AutoExampleDriver') &&
      !f.functionName.startsWith('__AutoExampleDriver')
  );
  return nonDriver.length > 0 ? nonDriver : event.callStack;
}

/**
 * Collects all heap addresses referenced ONLY by an empty `args` parameter so auto-detection
 * doesn't let Java's empty `String[] args` hide real variables or newly assigned values.
 */
export function getBoilerplateArgsAddrs(event: ExecutionEvent): Set<string> {
  const argsAddrs = new Set<string>();
  const otherAddrs = new Set<string>();
  for (const frame of event.callStack) {
    for (const [k, v] of Object.entries(frame.locals)) {
      if (typeof v === 'string' && v.startsWith('ref:0x')) {
        const addr = v.slice(4);
        if (k === 'args' && isBoilerplateMainArgs(k, event.heap[addr])) {
          argsAddrs.add(addr);
        } else {
          otherAddrs.add(addr);
        }
      }
    }
  }
  const onlyArgs = new Set<string>();
  for (const addr of argsAddrs) {
    if (!otherAddrs.has(addr)) onlyArgs.add(addr);
  }
  return onlyArgs;
}

/**
 * Determines the best automatic visualization mode for the current step,
 * prioritizing real user data structures and ignoring empty boilerplate `String[] args`.
 */
export function detectLinearVisualizationKind(
  event: ExecutionEvent | null,
  preferLinear: boolean
): DetectedLinearStructure {
  if (!event) {
    return preferLinear
      ? { kind: 'linked_list', title: 'Linear Data Structure View' }
      : { kind: 'frames_objects', title: 'Frames & Heap Objects' };
  }

  const boilerplateAddrs = getBoilerplateArgsAddrs(event);
  const heapEntries = Object.entries(event.heap).filter(
    ([addr]) => !boilerplateAddrs.has(addr)
  );

  for (const [addr, obj] of heapEntries) {
    if ('left' in obj.fields && 'right' in obj.fields) {
      return { kind: 'tree', title: `${obj.type} Hierarchy`, rootAddr: addr };
    }
  }

  for (const [addr, obj] of heapEntries) {
    if ('next' in obj.fields) {
      return preferLinear
        ? { kind: 'linked_list', title: `Linear ${obj.type} Chain`, rootAddr: addr }
        : { kind: 'frames_objects', title: `Frames → ${obj.type} Heap Graph`, rootAddr: addr };
    }
  }

  for (const [addr, obj] of heapEntries) {
    if (obj.type === 'dict') {
      const vals = Object.values(obj.fields);
      if (
        vals.length >= 2 &&
        vals.some(
          (v) =>
            typeof v === 'string' &&
            v.startsWith('ref:0x') &&
            event.heap[v.slice(4)]?.elements
        )
      ) {
        return { kind: 'graph', title: 'Adjacency Graph', rootAddr: addr };
      }
    }
  }

  for (const [addr, obj] of heapEntries) {
    if (obj.elements) {
      return { kind: 'array', title: 'Linear Indexed Array', rootAddr: addr };
    }
  }

  if (heapEntries.length > 0) {
    return preferLinear
      ? { kind: 'memory', title: 'Linear Objects & Assignments' }
      : { kind: 'frames_objects', title: 'Frames & Heap Objects' };
  }

  return preferLinear
    ? { kind: 'memory', title: 'Linear Variable Assignments' }
    : { kind: 'frames_objects', title: 'Stack Frames & Heap Memory' };
}

function mapDiffStatus(status: VariableDiff['status']): HighlightedAssignment['status'] {
  if (status === 'created') return 'assigned';
  if (status === 'changed') return 'updated';
  if (status === 'deleted') return 'removed';
  return 'unchanged';
}

/**
 * Extracts and prioritizes live variable assignments, first-time assignments,
 * newly allocated / mutated heap objects, and changed array indices between steps.
 */
export function extractStepVisualHighlights(
  restoredState: RestoredStepState | null,
  prevEvent: ExecutionEvent | null
): StepVisualHighlights {
  const empty: StepVisualHighlights = {
    assignments: [],
    changedAssignments: [],
    createdHeapAddrs: new Set(),
    updatedHeapAddrs: new Set(),
    changedArrayIndices: {},
    activePointerNames: new Set(),
  };

  if (!restoredState) return empty;
  const currEvent = restoredState.event;
  const boilerplateAddrs = getBoilerplateArgsAddrs(currEvent);

  const rawAssignments: HighlightedAssignment[] = restoredState.variableDiffs
    .filter((d) => {
      // Hide boilerplate empty `args` when there are other variables, or keep it deprioritized
      if (d.name === 'args' && d.refAddress && boilerplateAddrs.has(d.refAddress)) {
        return restoredState.variableDiffs.length <= 1;
      }
      return true;
    })
    .map((d) => {
      const status = mapDiffStatus(d.status);
      return {
        name: d.name,
        scope: d.scope,
        type: d.type,
        previousDisplay: d.previousDisplay,
        currentDisplay: d.currentDisplay,
        status,
        isFirstAssignment: status === 'assigned',
        refAddress: d.refAddress,
      };
    });

  // Sort so newly assigned (first value!) and updated values appear FIRST
  const priorityRank = (s: HighlightedAssignment['status']): number => {
    if (s === 'assigned') return 0;
    if (s === 'updated') return 1;
    if (s === 'unchanged') return 2;
    return 3;
  };

  const assignments = [...rawAssignments].sort(
    (a, b) => priorityRank(a.status) - priorityRank(b.status)
  );
  const changedAssignments = assignments.filter(
    (a) => a.status === 'assigned' || a.status === 'updated'
  );

  const activePointerNames = new Set<string>();
  for (const a of changedAssignments) {
    activePointerNames.add(a.name);
  }

  const createdHeapAddrs = new Set<string>();
  const updatedHeapAddrs = new Set<string>();
  const changedArrayIndices: Record<string, number[]> = {};

  const prevHeap = prevEvent?.heap ?? {};
  for (const [addr, obj] of Object.entries(currEvent.heap)) {
    if (boilerplateAddrs.has(addr)) continue;
    const prevObj = prevHeap[addr];
    if (!prevObj) {
      createdHeapAddrs.add(addr);
      if (obj.elements && obj.elements.length > 0) {
        changedArrayIndices[addr] = obj.elements.map((_, i) => i);
      }
    } else if (JSON.stringify(prevObj) !== JSON.stringify(obj)) {
      updatedHeapAddrs.add(addr);
      if (obj.elements && prevObj.elements) {
        const changedIdx: number[] = [];
        for (let i = 0; i < obj.elements.length; i++) {
          if (JSON.stringify(obj.elements[i]) !== JSON.stringify(prevObj.elements[i])) {
            changedIdx.push(i);
          }
        }
        if (changedIdx.length > 0) {
          changedArrayIndices[addr] = changedIdx;
        }
      }
    }
  }

  return {
    assignments,
    changedAssignments,
    createdHeapAddrs,
    updatedHeapAddrs,
    changedArrayIndices,
    activePointerNames,
  };
}

export type PointerColorRole = 'purple' | 'emerald' | 'teal' | 'cyan' | 'amber';

export interface LinkedListPointerTag {
  name: string;
  isActive: boolean;
  isFromTopFrame: boolean;
  colorRole: PointerColorRole;
}

export interface LinkedListVisualNode {
  addr: string;
  index: number;
  dataVal: string;
  nextAddr: string | null;
  prevAddr: string | null;
  obj: HeapObject;
  pointers: LinkedListPointerTag[];
  activePointerName: string | null;
  isNew: boolean;
  isUpdated: boolean;
}

export interface DetachedLinkedListNode {
  addr: string;
  pointers: string[];
  dataVal: string;
  nextAddr: string | null;
  chainValues: string[];
  statusLabel: string;
  isActive: boolean;
}

export interface LinkedListScene {
  nodes: LinkedListVisualNode[];
  detachedNodes: DetachedLinkedListNode[];
  cycleTarget: string | null;
  executionInfo: {
    headline: string;
    sequence: string;
  };
  legendText: string;
}

function classifyPointerColor(name: string, isActive: boolean): PointerColorRole {
  if (isActive) return 'purple';
  const lower = name.toLowerCase();
  if (lower === 'slow' || lower === 'mid' || lower === 'prev') return 'emerald';
  if (lower === 'left' || lower === 'curr' || lower === 'current' || lower === 'i') return 'teal';
  if (lower === 'right' || lower === 'fast' || lower === 'second' || lower === 'j') return 'amber';
  return 'cyan';
}

function extractNodeValue(obj: HeapObject): string {
  const raw = obj.fields.data ?? obj.fields.val ?? obj.fields.value ?? obj.fields.key;
  return raw !== undefined && raw !== null ? String(raw) : '?';
}

/**
 * Extracts a complete linked-list visualization scene from real execution state:
 * - Primary linked-list chain (prioritizing active frame's `dummy` or longest reachable chain)
 * - Active/updated pointer tag (`CURRENT: <ptr>`) for glowing node emphasis
 * - Detached / pending heap nodes referenced by local variables (e.g. `right`, `second`, `temp`)
 * - Human-readable Execution Info callout & bottom Chain Legend
 */
export function extractLinkedListScene(
  event: ExecutionEvent | null,
  visibleFrames: ExecutionEvent['callStack'],
  highlights: StepVisualHighlights
): LinkedListScene {
  const empty: LinkedListScene = {
    nodes: [],
    detachedNodes: [],
    cycleTarget: null,
    executionInfo: { headline: '', sequence: '' },
    legendText: '',
  };
  if (!event) return empty;

  const topFrame = visibleFrames[visibleFrames.length - 1] ?? null;
  const rootFrame = visibleFrames[0] ?? null;

  const pointerEntriesByAddr: Record<
    string,
    Array<{ name: string; isFromTopFrame: boolean }>
  > = {};
  const candidates: Array<{ addr: string; priority: number; isTopDummy: boolean }> = [];

  for (let fIdx = visibleFrames.length - 1; fIdx >= 0; fIdx--) {
    const frame = visibleFrames[fIdx];
    const isTop = frame === topFrame;
    for (const [k, v] of Object.entries(frame.locals)) {
      if (typeof v === 'string' && v.startsWith('ref:0x')) {
        const addr = v.slice(4);
        const obj = event.heap[addr];
        if (obj && 'next' in obj.fields) {
          if (!pointerEntriesByAddr[addr]) pointerEntriesByAddr[addr] = [];
          if (!pointerEntriesByAddr[addr].some((p) => p.name === k)) {
            pointerEntriesByAddr[addr].push({ name: k, isFromTopFrame: isTop });
          }

          const lower = k.toLowerCase();
          const isTopDummy = isTop && (lower === 'dummy' || lower === 'dummpy' || lower === 'sentinel');
          const prio =
            (isTopDummy ? 10 : 0) +
            (lower === 'head' ? 4 : lower === 'newhead' || lower === 'result' ? 3 : lower === 'prev' ? 2 : 1) +
            (isTop ? 2 : 0) +
            (frame === rootFrame ? 1 : 0);

          const existing = candidates.find((c) => c.addr === addr);
          if (!existing) {
            candidates.push({ addr, priority: prio, isTopDummy });
          } else {
            existing.priority = Math.max(existing.priority, prio);
            existing.isTopDummy = existing.isTopDummy || isTopDummy;
          }
        }
      }
    }
  }

  const measureChainLen = (addr: string): number => {
    const seen = new Set<string>();
    let cur: string | null = addr;
    while (cur && !seen.has(cur) && seen.size < 200) {
      seen.add(cur);
      const obj: HeapObject | undefined = event.heap[cur];
      if (!obj) break;
      const nv: unknown = obj.fields.next;
      cur = typeof nv === 'string' && nv.startsWith('ref:0x') ? nv.slice(4) : null;
    }
    return seen.size;
  };

  let startAddr: string | null = null;
  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      // If active frame has a sentinel/dummy list being assembled (e.g. merge()), show it as primary chain
      if (a.isTopDummy !== b.isTopDummy) return a.isTopDummy ? -1 : 1;
      const lenDiff = measureChainLen(b.addr) - measureChainLen(a.addr);
      return lenDiff !== 0 ? lenDiff : b.priority - a.priority;
    });
    startAddr = candidates[0].addr;
  }

  if (!startAddr) {
    const fallback = Object.entries(event.heap).find(([, o]) => 'next' in o.fields);
    startAddr = fallback ? fallback[0] : null;
  }
  if (!startAddr) return empty;

  const nodes: LinkedListVisualNode[] = [];
  const visited = new Set<string>();
  let curr: string | null = startAddr;
  let cycleTarget: string | null = null;

  while (curr && nodes.length < 200) {
    if (visited.has(curr)) {
      cycleTarget = curr;
      break;
    }
    visited.add(curr);
    const obj: HeapObject | undefined = event.heap[curr];
    if (!obj) break;
    const nextVal: unknown = obj.fields.next;
    const prevVal: unknown = obj.fields.prev;
    const nextAddr: string | null =
      typeof nextVal === 'string' && nextVal.startsWith('ref:0x') ? nextVal.slice(4) : null;
    const prevAddr: string | null =
      typeof prevVal === 'string' && prevVal.startsWith('ref:0x') ? prevVal.slice(4) : null;

    const rawPtrs = pointerEntriesByAddr[curr] ?? [];
    const pointers: LinkedListPointerTag[] = rawPtrs.map((p) => {
      const isActive = highlights.activePointerNames.has(p.name);
      return {
        name: p.name,
        isActive,
        isFromTopFrame: p.isFromTopFrame,
        colorRole: classifyPointerColor(p.name, isActive),
      };
    });
    // Sort active pointer first, then top-frame pointers
    pointers.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (a.isFromTopFrame !== b.isFromTopFrame) return a.isFromTopFrame ? -1 : 1;
      return 0;
    });

    const activePtr = pointers.find((p) => p.isActive)?.name ?? null;

    nodes.push({
      addr: curr,
      index: nodes.length,
      dataVal: extractNodeValue(obj),
      nextAddr,
      prevAddr,
      obj,
      pointers,
      activePointerName: activePtr,
      isNew: highlights.createdHeapAddrs.has(curr),
      isUpdated: highlights.updatedHeapAddrs.has(curr),
    });

    curr = nextAddr;
  }

  // Extract detached / pending nodes referenced by local variables NOT inside primary chain
  const detachedNodes: DetachedLinkedListNode[] = [];
  const detachedSeen = new Set<string>();
  const fnNameLower = (topFrame?.functionName ?? '').toLowerCase();

  const collectDetachedFromFrame = (frame: ExecutionEvent['callStack'][number] | null) => {
    if (!frame) return;
    for (const [k, v] of Object.entries(frame.locals)) {
      if (typeof v !== 'string' || !v.startsWith('ref:0x')) continue;
      const addr = v.slice(4);
      if (visited.has(addr)) continue;
      const obj = event.heap[addr];
      if (!obj || !('next' in obj.fields)) continue;

      const existing = detachedNodes.find((d) => d.addr === addr);
      if (existing) {
        if (!existing.pointers.includes(k)) existing.pointers.push(k);
        if (highlights.activePointerNames.has(k)) existing.isActive = true;
        continue;
      }
      if (detachedSeen.has(addr)) continue;
      detachedSeen.add(addr);

      // Walk short sub-chain for display
      const chainValues: string[] = [];
      const subSeen = new Set<string>();
      let subCur: string | null = addr;
      while (subCur && !subSeen.has(subCur) && !visited.has(subCur) && chainValues.length < 6) {
        subSeen.add(subCur);
        const subObj: HeapObject | undefined = event.heap[subCur];
        if (!subObj) break;
        chainValues.push(extractNodeValue(subObj));
        const nv: unknown = subObj.fields.next;
        subCur = typeof nv === 'string' && nv.startsWith('ref:0x') ? nv.slice(4) : null;
      }

      const nv: unknown = obj.fields.next;
      const nextAddr = typeof nv === 'string' && nv.startsWith('ref:0x') ? nv.slice(4) : null;
      const statusLabel = fnNameLower.includes('merge')
        ? 'Pending Merge'
        : k.toLowerCase() === 'right' || k.toLowerCase() === 'second'
          ? 'Right Sublist'
          : 'Detached Node';

      detachedNodes.push({
        addr,
        pointers: [k],
        dataVal: extractNodeValue(obj),
        nextAddr,
        chainValues,
        statusLabel,
        isActive: highlights.activePointerNames.has(k) || highlights.createdHeapAddrs.has(addr),
      });
    }
  };

  // Prioritize active top frame's detached pointers (e.g., `right` during merge, `second` during split)
  collectDetachedFromFrame(topFrame);

  // Build Execution Info headline + sequence summary
  const activeNode = nodes.find((n) => n.activePointerName !== null);
  let headline = event.explanation;
  if (activeNode && activeNode.activePointerName) {
    const matchedAssignment = highlights.changedAssignments.find(
      (a) => a.name === activeNode.activePointerName
    );
    const verb =
      matchedAssignment?.status === 'assigned'
        ? 'initialized at'
        : 'advanced to';
    headline = `\`${activeNode.activePointerName}\` pointer ${verb} node data=${activeNode.dataVal} (${activeNode.addr}).`;
  } else if (highlights.changedAssignments.length > 0) {
    const primary = highlights.changedAssignments[0];
    headline =
      primary.status === 'updated' && primary.previousDisplay !== null
        ? `\`${primary.name}\` updated from ${primary.previousDisplay} to ${primary.currentDisplay}.`
        : `\`${primary.name}\` assigned ${primary.currentDisplay}.`;
  }

  const seqParts = nodes.slice(0, 8).map((n, idx) => {
    const isDummy =
      idx === 0 &&
      n.pointers.some((p) => {
        const l = p.name.toLowerCase();
        return l === 'dummy' || l === 'dummpy' || l === 'sentinel';
      });
    return isDummy ? `dummy (${n.dataVal})` : n.dataVal;
  });
  const seqPrefix = fnNameLower.includes('merge') ? 'Merged sequence' : 'Chain sequence';
  const sequence = `${seqPrefix}: ${seqParts.join(' → ')}${nodes.length > 8 ? ' → …' : ''}`;

  // Build bottom legend: 0x10009 (dummy) → 0x10003 (tail) → 0x10002 (left, head)
  const legendParts = nodes.slice(0, 7).map((n) => {
    const ptrNames = n.pointers.slice(0, 2).map((p) => p.name);
    const label = ptrNames.length > 0 ? ptrNames.join(', ') : `data=${n.dataVal}`;
    return `${n.addr} (${label})`;
  });
  const legendText = `${legendParts.join(' → ')}${nodes.length > 7 ? ' → …' : ''}`;

  return {
    nodes,
    detachedNodes,
    cycleTarget,
    executionInfo: { headline, sequence },
    legendText,
  };
}

