import type { ExecutionEvent, HeapObject, SourceFile, SupportedLanguage } from '../../shared/schema';

export interface CalculationStep {
  stepNumber: number;
  title: string;
  formula: string;
  detail: string;
}

export interface LineCostItem {
  file: string;
  line: number;
  code: string;
  cost: string;
  reason: string;
}

export interface StackStorageEntry {
  frame: string;
  name: string;
  storageKind: 'Primitive (stored directly in Stack Frame)' | 'Object Reference (8-byte pointer → Heap)';
  valueOrTarget: string;
  estimatedBytes: number;
}

export interface HeapStorageEntry {
  address: string;
  addressKind: 'REAL' | 'LOGICAL';
  type: string;
  fieldsSummary: string;
  layoutBreakdown: string;
  referencedBy: string[];
  pointsTo: string[];
  estimatedBytes: number;
}

export interface ComplexityAnalysis {
  timeComplexity: {
    bigO: string;
    best: string;
    average: string;
    worst: string;
    recurrenceOrFormula: string;
    dominantPattern: string;
  };
  spaceComplexity: {
    bigO: string;
    stackSpace: string;
    heapSpace: string;
    explanation: string;
  };
  calculationSteps: CalculationStep[];
  lineBreakdown: LineCostItem[];
  runtimeMetrics: {
    hasTrace: boolean;
    totalStepsExecuted: number;
    loopIterations: number;
    branchChecks: number;
    functionCalls: number;
    maxCallStackDepth: number;
    peakHeapObjects: number;
    currentHeapObjects: number;
    estimatedStackBytes: number;
    estimatedHeapBytes: number;
  };
  heapStorageGuide: {
    summary: string;
    stackEntries: StackStorageEntry[];
    heapEntries: HeapStorageEntry[];
  };
}

interface LoopOccurrence {
  file: string;
  line: number;
  code: string;
  depth: number;
  isLogarithmic: boolean;
  isTriangular: boolean;
}

interface RecursionOccurrence {
  file: string;
  line: number;
  fnName: string;
  selfCalls: number;
  halvesInput: boolean;
  hasLoopInFn: boolean;
}

function stripComments(line: string, language: SupportedLanguage): string {
  if (language === 'python') {
    const idx = line.indexOf('#');
    return idx >= 0 ? line.slice(0, idx) : line;
  }
  const idx = line.indexOf('//');
  return idx >= 0 ? line.slice(0, idx) : line;
}

function estimateHeapObjectBytes(obj: HeapObject): { bytes: number; layout: string } {
  const headerBytes = 16; // Object/class metadata header
  if (obj.elements) {
    const elemBytes = obj.elements.length * 8;
    const total = headerBytes + 8 + elemBytes;
    return {
      bytes: total,
      layout: `Header (16B) + length (8B) + ${obj.elements.length} slot(s) × 8B = ${total}B`,
    };
  }
  const fields = Object.entries(obj.fields);
  let fieldBytes = 0;
  const parts: string[] = ['Header (16B)'];
  for (const [k, v] of fields) {
    if (typeof v === 'string' && v.startsWith('ref:0x')) {
      fieldBytes += 8;
      parts.push(`${k} ref (8B)`);
    } else if (typeof v === 'number') {
      fieldBytes += Number.isInteger(v) ? 4 : 8;
      parts.push(`${k} (${Number.isInteger(v) ? '4B' : '8B'})`);
    } else if (typeof v === 'boolean') {
      fieldBytes += 1;
      parts.push(`${k} (1B)`);
    } else if (typeof v === 'string') {
      const sb = 16 + v.length * 2;
      fieldBytes += sb;
      parts.push(`${k} str (${sb}B)`);
    } else {
      fieldBytes += 8;
      parts.push(`${k} (8B)`);
    }
  }
  const total = headerBytes + fieldBytes;
  return {
    bytes: total,
    layout: `${parts.slice(0, 4).join(' + ')}${parts.length > 4 ? ' + …' : ''} = ${total}B`,
  };
}

function analyzeStaticCode(files: SourceFile[], language: SupportedLanguage) {
  const loops: LoopOccurrence[] = [];
  const recursions: RecursionOccurrence[] = [];
  const lineBreakdown: LineCostItem[] = [];

  let allocatesInLoop = false;
  let allocatesArrayOrCollection = false;
  let hasSortCall = false;

  for (const file of files) {
    const rawLines = file.content.split(/\r?\n/);

    // 1. Loop nesting & logarithmic loop analysis
    const pythonLoopIndentStack: Array<{ indent: number; line: number; isLog: boolean }> = [];
    const braceLoopDepthStack: Array<{ braceDepth: number; line: number; isLog: boolean }> = [];
    let braceDepth = 0;

    for (let i = 0; i < rawLines.length; i++) {
      const lineNo = i + 1;
      const clean = stripComments(rawLines[i], language);
      const trimmed = clean.trim();
      if (!trimmed) continue;

      if (/\b(?:Arrays\.sort|Collections\.sort|std::sort|sort\s*\(|sorted\s*\()/.test(trimmed)) {
        hasSortCall = true;
        lineBreakdown.push({
          file: file.name,
          line: lineNo,
          code: trimmed.slice(0, 68),
          cost: 'O(n log n)',
          reason: 'Built-in comparison sort (Timsort / Introsort / Quicksort)',
        });
      }

      if (language === 'python') {
        const indent = clean.length - clean.trimStart().length;
        while (
          pythonLoopIndentStack.length > 0 &&
          indent <= pythonLoopIndentStack[pythonLoopIndentStack.length - 1].indent
        ) {
          pythonLoopIndentStack.pop();
        }
        const isLoop = /^(?:for|while)\s+.*:/.test(trimmed);
        if (isLoop) {
          // Peek next 8 lines inside loop body for halving / doubling / binary-search pattern
          const bodySlice = rawLines.slice(i, Math.min(rawLines.length, i + 12)).join('\n');
          const isLog =
            /\bmid\s*=\s*\(?.*\b(?:low|left|l)\b.*\+\s*\b(?:high|right|r)\b.*(?:\/\/|\/)\s*2/.test(bodySlice) ||
            /(\/\/=\s*2|\/=\s*2|\*=\s*2|>>=\s*1|<<=\s*1)/.test(bodySlice);
          const isTriangular = /range\s*\(\s*[a-zA-Z_]\w*\s*(?:\+\s*1)?\s*,/.test(trimmed);
          const depth = pythonLoopIndentStack.length + 1;
          pythonLoopIndentStack.push({ indent, line: lineNo, isLog });
          loops.push({ file: file.name, line: lineNo, code: trimmed.slice(0, 68), depth, isLogarithmic: isLog, isTriangular });
          lineBreakdown.push({
            file: file.name,
            line: lineNo,
            code: trimmed.slice(0, 68),
            cost: isLog ? 'O(log n)' : depth === 1 ? 'O(n)' : `O(n^${depth})`,
            reason: isLog
              ? 'Search space halves/doubles each iteration (logarithmic)'
              : depth > 1
                ? `Nested loop at depth ${depth}`
                : 'Linear loop over input elements / nodes',
          });
        }
        if (pythonLoopIndentStack.length > 0 && (/\bNode\s*\(|\bTreeNode\s*\(|\.append\s*\(/.test(trimmed))) {
          allocatesInLoop = true;
        }
        if (/=\s*\[.*\]|\bNode\s*\(|\bTreeNode\s*\(/.test(trimmed)) {
          allocatesArrayOrCollection = true;
        }
      } else {
        const isLoop = /^\s*(?:for|while)\s*\(/.test(trimmed) || /^\s*do\s*\{/.test(trimmed);
        if (isLoop) {
          const bodySlice = rawLines.slice(i, Math.min(rawLines.length, i + 12)).join('\n');
          const isLog =
            /\bmid\s*=.*(?:\/\s*2|>>\s*1)/.test(bodySlice) ||
            /(\*=\s*2|\/=\s*2|>>=\s*1|<<=\s*1)/.test(trimmed + '\n' + bodySlice);
          const isTriangular = /for\s*\([^;]*=\s*[a-zA-Z_]\w*\s*(?:\+\s*1)?\s*;/.test(trimmed);
          const depth = braceLoopDepthStack.length + 1;
          braceLoopDepthStack.push({ braceDepth, line: lineNo, isLog });
          loops.push({ file: file.name, line: lineNo, code: trimmed.slice(0, 68), depth, isLogarithmic: isLog, isTriangular });
          lineBreakdown.push({
            file: file.name,
            line: lineNo,
            code: trimmed.slice(0, 68),
            cost: isLog ? 'O(log n)' : depth === 1 ? 'O(n)' : `O(n^${depth})`,
            reason: isLog
              ? 'Loop variable halves or doubles each step (logarithmic)'
              : depth > 1
                ? `Nested loop at depth ${depth}`
                : 'Linear iteration over elements or linked nodes',
          });
        }
        if (
          braceLoopDepthStack.length > 0 &&
          (/\bnew\s+[A-Za-z_]\w*|\bmalloc\s*\(|\.push_back\s*\(|\.push\s*\(/.test(trimmed))
        ) {
          allocatesInLoop = true;
        }
        if (/\bnew\s+[A-Za-z_]\w*(?:\s*\[|\s*\()|\bmalloc\s*\(|\bvector\s*<|=\s*\[/.test(trimmed)) {
          allocatesArrayOrCollection = true;
        }

        const opens = (clean.match(/\{/g) || []).length;
        const closes = (clean.match(/\}/g) || []).length;
        braceDepth = Math.max(0, braceDepth + opens - closes);
        while (
          braceLoopDepthStack.length > 0 &&
          braceDepth <= braceLoopDepthStack[braceLoopDepthStack.length - 1].braceDepth
        ) {
          braceLoopDepthStack.pop();
        }
      }
    }

    // 2. Recursion detection
    const fnPatterns =
      language === 'python'
        ? /^\s*def\s+([a-zA-Z_]\w*)\s*\(/
        : /^\s*(?:public|private|protected|static|async|\s)*(?:[a-zA-Z_][\w<>[\]*&\s]+)?\b(?:function\s+)?([a-zA-Z_]\w*)\s*\([^;]*\)\s*\{/;

    for (let i = 0; i < rawLines.length; i++) {
      const trimmed = stripComments(rawLines[i], language).trim();
      const match = trimmed.match(fnPatterns);
      if (!match) continue;
      const fnName = match[1];
      if (['if', 'for', 'while', 'switch', 'catch', 'main', 'constructor', '__init__'].includes(fnName)) {
        continue;
      }
      // Scan body (~30 lines or until next top-level def)
      const bodyLines: string[] = [];
      for (let j = i + 1; j < Math.min(rawLines.length, i + 35); j++) {
        const t = stripComments(rawLines[j], language);
        if (language === 'python' && t.trim() && !/^\s/.test(t)) break;
        bodyLines.push(t);
      }
      const bodyText = bodyLines.join('\n');
      const callRe = new RegExp(`\\b${fnName}\\s*\\(`, 'g');
      const selfCalls = (bodyText.match(callRe) || []).length;
      if (selfCalls > 0) {
        const halvesInput = /\/\s*2|\/\/\s*2|>>\s*1|\bmid\b|\.\s*(?:left|right)\b/.test(bodyText);
        const hasLoopInFn = /\b(?:for|while)\b/.test(bodyText);
        recursions.push({
          file: file.name,
          line: i + 1,
          fnName,
          selfCalls,
          halvesInput,
          hasLoopInFn,
        });
        lineBreakdown.push({
          file: file.name,
          line: i + 1,
          code: trimmed.slice(0, 68),
          cost:
            selfCalls >= 2 && !halvesInput
              ? 'O(2^n)'
              : selfCalls >= 2 && halvesInput && hasLoopInFn
                ? 'O(n log n)'
                : selfCalls >= 2 && halvesInput
                  ? 'O(n)'
                  : halvesInput
                    ? 'O(log n)'
                    : 'O(n)',
          reason: `Recursive function ${fnName}() makes ${selfCalls} self-call(s)${halvesInput ? ' on sub-halves / tree branches' : ''}`,
        });
      }
    }
  }

  return {
    loops,
    recursions,
    lineBreakdown: lineBreakdown.slice(0, 12),
    allocatesInLoop,
    allocatesArrayOrCollection,
    hasSortCall,
  };
}

/**
 * Analyzes source code AND real execution trace events to compute Time & Space
 * Complexity, a step-by-step mathematical derivation ("how it is calculated"),
 * actual measured operation counts, and a Stack-vs-Heap storage breakdown.
 */
export function analyzeProgramComplexity(params: {
  files: SourceFile[];
  language: SupportedLanguage;
  events: ExecutionEvent[];
  currentEvent?: ExecutionEvent | null;
}): ComplexityAnalysis {
  const { files, language, events, currentEvent } = params;
  const staticInfo = analyzeStaticCode(files, language);

  // Measure real runtime execution metrics from the actual trace
  let loopIterations = 0;
  let branchChecks = 0;
  let functionCalls = 0;
  let maxCallStackDepth = 0;
  let peakHeapObjects = 0;

  for (const evt of events) {
    if (evt.loopInfo) loopIterations++;
    if (evt.branchInfo) branchChecks++;
    if (evt.eventType === 'CALL') functionCalls++;
    if (evt.callStack.length > maxCallStackDepth) maxCallStackDepth = evt.callStack.length;
    const hCount = Object.keys(evt.heap).length;
    if (hCount > peakHeapObjects) peakHeapObjects = hCount;
  }

  const activeEvt = currentEvent ?? (events.length > 0 ? events[events.length - 1] : null);
  const currentHeapEntries = activeEvt ? Object.entries(activeEvt.heap) : [];

  // Build Stack & Heap Storage Guide from the active step
  const stackEntries: StackStorageEntry[] = [];
  const incomingRefMap = new Map<string, string[]>();

  if (activeEvt) {
    for (const frame of activeEvt.callStack) {
      for (const [varName, val] of Object.entries(frame.locals)) {
        const isRef = typeof val === 'string' && val.startsWith('ref:0x');
        if (isRef) {
          const targetAddr = val.slice(4);
          const list = incomingRefMap.get(targetAddr) ?? [];
          list.push(`${frame.functionName}.${varName}`);
          incomingRefMap.set(targetAddr, list);
          stackEntries.push({
            frame: frame.functionName,
            name: varName,
            storageKind: 'Object Reference (8-byte pointer → Heap)',
            valueOrTarget: `→ ${targetAddr}`,
            estimatedBytes: 8,
          });
        } else {
          stackEntries.push({
            frame: frame.functionName,
            name: varName,
            storageKind: 'Primitive (stored directly in Stack Frame)',
            valueOrTarget: val === null ? 'null' : val === undefined ? 'undefined' : String(val),
            estimatedBytes: typeof val === 'number' ? 4 : typeof val === 'boolean' ? 1 : 8,
          });
        }
      }
    }

    for (const [addr, obj] of currentHeapEntries) {
      for (const [fk, fv] of Object.entries(obj.fields)) {
        if (typeof fv === 'string' && fv.startsWith('ref:0x')) {
          const target = fv.slice(4);
          const list = incomingRefMap.get(target) ?? [];
          list.push(`${obj.type}@${addr}.${fk}`);
          incomingRefMap.set(target, list);
        }
      }
    }
  }

  const heapEntries: HeapStorageEntry[] = currentHeapEntries.map(([addr, obj]) => {
    const { bytes, layout } = estimateHeapObjectBytes(obj);
    const pointsTo: string[] = [];
    for (const [fk, fv] of Object.entries(obj.fields)) {
      if (typeof fv === 'string' && fv.startsWith('ref:0x')) {
        pointsTo.push(`${fk} → ${fv.slice(4)}`);
      }
    }
    const fieldsSummary = obj.elements
      ? `[${obj.elements.slice(0, 6).map(String).join(', ')}${obj.elements.length > 6 ? ', …' : ''}] (len=${obj.elements.length})`
      : Object.entries(obj.fields)
          .map(([k, v]) => `${k}: ${typeof v === 'string' && v.startsWith('ref:0x') ? `→ ${v.slice(4)}` : String(v)}`)
          .join(', ');

    return {
      address: addr,
      addressKind: obj.addressKind,
      type: obj.type,
      fieldsSummary: fieldsSummary || '{}',
      layoutBreakdown: layout,
      referencedBy: incomingRefMap.get(addr) ?? [],
      pointsTo,
      estimatedBytes: bytes,
    };
  });

  const estimatedStackBytes =
    stackEntries.reduce((acc, s) => acc + s.estimatedBytes, 0) +
    (activeEvt ? activeEvt.callStack.length * 32 : 0);
  const estimatedHeapBytes = heapEntries.reduce((acc, h) => acc + h.estimatedBytes, 0);

  // Determine Time Complexity + Step-by-Step Mathematical Derivation
  const maxLoopDepth = staticInfo.loops.reduce((m, l) => Math.max(m, l.depth), 0);
  const hasLogLoop = staticInfo.loops.some((l) => l.isLogarithmic);
  const hasLinearLoop = staticInfo.loops.some((l) => !l.isLogarithmic && l.depth === 1);
  const nestedLoops = staticInfo.loops.filter((l) => l.depth >= 2);
  const primaryRec = staticInfo.recursions[0];

  let bigO = 'O(1)';
  let best = 'O(1)';
  let average = 'O(1)';
  let worst = 'O(1)';
  let recurrenceOrFormula = 'T(n) = c (constant number of statements)';
  let dominantPattern = 'Constant-Time Sequential Statements';
  let calculationSteps: CalculationStep[] = [];

  if (primaryRec && primaryRec.selfCalls >= 2 && !primaryRec.halvesInput) {
    bigO = 'O(2^n)';
    best = 'O(2^n)';
    average = 'O(2^n)';
    worst = 'O(2^n)';
    recurrenceOrFormula = 'T(n) = 2·T(n - 1) + O(1)';
    dominantPattern = `Exponential Branching Recursion in ${primaryRec.fnName}()`;
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Identify Recursive Branching',
        formula: `${primaryRec.fnName}() at ${primaryRec.file}:${primaryRec.line} invokes itself ${primaryRec.selfCalls} times per call`,
        detail: 'Each call splits into multiple subproblems of size (n - 1), creating a full recursion tree of height n.',
      },
      {
        stepNumber: 2,
        title: 'Write Recurrence Relation',
        formula: 'T(n) = 2·T(n - 1) + c,   T(0) = c₀',
        detail: 'Work per node is constant c, while the number of recursive calls doubles at every level.',
      },
      {
        stepNumber: 3,
        title: 'Expand the Recurrence Tree',
        formula: 'T(n) = c·(1 + 2 + 4 + … + 2^(n-1)) = c·(2^n - 1)',
        detail: 'Summing the geometric series across n levels yields 2^n - 1 total calls.',
      },
      {
        stepNumber: 4,
        title: 'Simplify to Big-O',
        formula: 'O(c·(2^n - 1)) = O(2^n)',
        detail: 'Drop constant multiplier c and lower-order constant -1 to get exponential time complexity O(2^n).',
      },
    ];
  } else if (maxLoopDepth >= 2) {
    const outerLoop = staticInfo.loops.find((l) => l.depth === 1) ?? staticInfo.loops[0];
    const innerLoop = nestedLoops[0];
    const outerLog = outerLoop.isLogarithmic;
    const innerLog = innerLoop.isLogarithmic;

    if ((outerLog && !innerLog) || (!outerLog && innerLog)) {
      bigO = 'O(n log n)';
      best = 'O(n log n)';
      average = 'O(n log n)';
      worst = 'O(n log n)';
      recurrenceOrFormula = 'T(n) = n · (c · log₂ n) + c₀';
      dominantPattern = 'Linear × Logarithmic Nested Loops';
      calculationSteps = [
        {
          stepNumber: 1,
          title: 'Identify Nested Loop Bounds',
          formula: `Outer loop (L${outerLoop.line}) × Inner loop (L${innerLoop.line})`,
          detail: 'One loop runs linearly O(n) times while the nested loop halves/doubles O(log n) times.',
        },
        {
          stepNumber: 2,
          title: 'Multiply Loop Iteration Counts',
          formula: 'Total operations = n × log₂(n) × c',
          detail: 'Because the inner loop executes completely for each iteration of the outer loop, multiply their costs.',
        },
        {
          stepNumber: 3,
          title: 'Drop Constants → Big-O',
          formula: 'T(n) = c·n·log₂(n) + c₀  ⇒  O(n log n)',
          detail: 'Remove constant factors and additive terms to obtain O(n log n).',
        },
      ];
    } else {
      const exp = maxLoopDepth;
      bigO = exp === 2 ? 'O(n²)' : `O(n^${exp})`;
      best = bigO;
      average = bigO;
      worst = bigO;
      const isTri = innerLoop.isTriangular;
      recurrenceOrFormula =
        exp === 2
          ? isTri
            ? 'T(n) = Σ(i=0..n-1) (n - i) · c = c · n(n + 1)/2'
            : 'T(n) = Σ(i=0..n-1) Σ(j=0..n-1) c = c · n²'
          : `T(n) = c · n^${exp}`;
      dominantPattern = `Nested Loops (Depth ${exp})`;
      calculationSteps = [
        {
          stepNumber: 1,
          title: 'Identify Nested Loop Structure',
          formula: `Outer loop at ${outerLoop.file}:${outerLoop.line} contains inner loop at ${innerLoop.file}:${innerLoop.line}`,
          detail: `Detected nesting depth of ${exp}. The inner body executes repeatedly for every outer iteration.`,
        },
        {
          stepNumber: 2,
          title: 'Set Up Summation Equation',
          formula: recurrenceOrFormula,
          detail: isTri
            ? 'Inner loop starts from i (triangular summation: n + (n-1) + … + 1 = n(n+1)/2).'
            : `Each of the ${exp} nested loops iterates up to n times, multiplying iterations: n × n${exp > 2 ? ' × …' : ''}.`,
        },
        {
          stepNumber: 3,
          title: 'Expand & Keep Highest-Order Term',
          formula: isTri ? 'c·(n²/2 + n/2)  →  dominant term n²' : `c·n^${exp} + lower-order terms  →  dominant term n^${exp}`,
          detail: 'For large n, the highest power dominates all smaller polynomial and constant terms.',
        },
        {
          stepNumber: 4,
          title: 'Final Big-O Complexity',
          formula: `Time Complexity = ${bigO}`,
          detail: `Dropping constant coefficient${isTri ? ' (1/2)' : ''} gives ${bigO}.`,
        },
      ];
    }
  } else if (
    staticInfo.hasSortCall ||
    (primaryRec && primaryRec.selfCalls >= 2 && primaryRec.halvesInput && primaryRec.hasLoopInFn)
  ) {
    bigO = 'O(n log n)';
    best = 'O(n log n)';
    average = 'O(n log n)';
    worst = 'O(n log n)';
    recurrenceOrFormula = 'T(n) = 2·T(n/2) + O(n)';
    dominantPattern = staticInfo.hasSortCall
      ? 'Built-in Comparison Sort'
      : `Divide & Conquer Recursion (${primaryRec?.fnName})`;
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Identify Divide-and-Conquer / Sort',
        formula: staticInfo.hasSortCall
          ? 'Standard library sort() partitions/merges n elements'
          : `${primaryRec?.fnName}() splits input in half (b = 2) with a = 2 recursive calls + O(n) merge/loop work`,
        detail: 'Each recursion level processes all n elements across O(log₂ n) levels.',
      },
      {
        stepNumber: 2,
        title: 'Apply Master Theorem',
        formula: 'T(n) = a·T(n/b) + f(n)   with a = 2, b = 2, f(n) = n',
        detail: 'Compute n^(log_b a) = n^(log₂ 2) = n¹. Since f(n) = Θ(n¹), Master Theorem Case 2 applies.',
      },
      {
        stepNumber: 3,
        title: 'Solve for Big-O',
        formula: 'T(n) = Θ(n^(log₂ 2) · log n) = O(n log n)',
        detail: 'Total work across log₂ n levels × n work per level equals O(n log n).',
      },
    ];
  } else if (primaryRec && primaryRec.halvesInput && primaryRec.selfCalls >= 2) {
    // e.g. Binary Tree traversal visiting every node once: T(n) = T(left) + T(right) + O(1) = O(n)
    bigO = 'O(n)';
    best = 'O(n)';
    average = 'O(n)';
    worst = 'O(n)';
    recurrenceOrFormula = 'T(n) = T(k) + T(n - 1 - k) + c = c · n';
    dominantPattern = `Binary Tree Recursive Traversal (${primaryRec.fnName})`;
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Identify Tree Recursion',
        formula: `${primaryRec.fnName}() visits left and right subtrees at ${primaryRec.file}:${primaryRec.line}`,
        detail: 'Every node in the tree is visited exactly once with constant O(1) work per node.',
      },
      {
        stepNumber: 2,
        title: 'Write Tree Recurrence',
        formula: 'T(n) = T(left_size) + T(right_size) + c',
        detail: 'Since left_size + right_size = n - 1, each of the n nodes contributes exactly c work.',
      },
      {
        stepNumber: 3,
        title: 'Solve to Big-O',
        formula: 'T(n) = n · c  ⇒  O(n)',
        detail: 'Total runtime grows linearly with the number of tree nodes n.',
      },
    ];
  } else if ((hasLogLoop && !hasLinearLoop) || (primaryRec && primaryRec.halvesInput && primaryRec.selfCalls === 1)) {
    const logLoop = staticInfo.loops.find((l) => l.isLogarithmic);
    bigO = 'O(log n)';
    best = 'O(1)';
    average = 'O(log n)';
    worst = 'O(log n)';
    recurrenceOrFormula = 'T(n) = T(n / 2) + c';
    dominantPattern = logLoop
      ? `Logarithmic Halving Loop (Line ${logLoop.line})`
      : `Logarithmic Recursion (${primaryRec?.fnName})`;
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Identify Halving / Doubling Step',
        formula: logLoop
          ? `${logLoop.file}:${logLoop.line} cuts the remaining search range in half every iteration`
          : `${primaryRec?.fnName}() recurses on half the remaining problem size`,
        detail: 'After 1 step size is n/2; after 2 steps n/4; after k steps n / 2^k.',
      },
      {
        stepNumber: 2,
        title: 'Set Stopping Condition',
        formula: 'n / 2^k = 1   ⇒   2^k = n',
        detail: 'The algorithm stops when the remaining search interval reaches 1 element.',
      },
      {
        stepNumber: 3,
        title: 'Solve for Number of Steps k',
        formula: 'k = log₂(n)',
        detail: 'Taking base-2 logarithm of both sides isolates the total number of iterations k.',
      },
      {
        stepNumber: 4,
        title: 'Final Big-O Complexity',
        formula: 'T(n) = c · log₂(n) + c₀  ⇒  O(log n)',
        detail: 'Best case is O(1) if found on the first probe; worst/average case is O(log n).',
      },
    ];
  } else if (hasLinearLoop || primaryRec) {
    const firstLoop = staticInfo.loops[0];
    bigO = 'O(n)';
    best = 'O(1) / O(n)';
    average = 'O(n)';
    worst = 'O(n)';
    const loopCount = staticInfo.loops.length;
    recurrenceOrFormula =
      loopCount > 1
        ? `T(n) = c₀ + ${loopCount} · (c · n)`
        : primaryRec
          ? 'T(n) = T(n - 1) + c'
          : 'T(n) = c₁ (setup) + n · c₂ (loop body) + c₃ (exit)';
    dominantPattern = firstLoop
      ? loopCount > 1
        ? `${loopCount} Sequential Linear Loops (Non-Nested)`
        : `Single Linear Loop (${firstLoop.file}:${firstLoop.line})`
      : `Linear Recursion (${primaryRec?.fnName})`;
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Count Loop / Recursion Passes',
        formula: firstLoop
          ? loopCount > 1
            ? `${loopCount} sequential (non-nested) loops — add their costs: O(n) + O(n)`
            : `Loop at ${firstLoop.file}:${firstLoop.line} executes once per element/node (n times)`
          : `${primaryRec?.fnName}() calls itself once per step down to base case (n calls)`,
        detail: 'Every iteration performs a fixed constant number of O(1) assignments, pointer updates, or prints.',
      },
      {
        stepNumber: 2,
        title: 'Write Exact Cost Equation',
        formula: recurrenceOrFormula,
        detail: 'Sequential blocks add together rather than multiply.',
      },
      {
        stepNumber: 3,
        title: 'Drop Constant Multipliers & Lower Terms',
        formula: loopCount > 1 ? `O(${loopCount}n + c₀) = O(n)` : 'O(c₂·n + c₁ + c₃) = O(n)',
        detail: 'In asymptotic Big-O notation, constant coefficients and fixed setup/teardown costs are dropped.',
      },
      {
        stepNumber: 4,
        title: 'Verify Against Live Execution Trace',
        formula:
          events.length > 0
            ? `Measured: ${events.length} trace steps, ${loopIterations} loop step(s), ${peakHeapObjects} peak heap object(s)`
            : 'Run Start Visualization to overlay live measured step & iteration counts.',
        detail: 'Measured runtime operations scale linearly with your input size n.',
      },
    ];
  } else {
    calculationSteps = [
      {
        stepNumber: 1,
        title: 'Inspect Control Flow',
        formula: '0 loops and 0 recursive calls detected',
        detail: 'Every statement executes at most once regardless of input size.',
      },
      {
        stepNumber: 2,
        title: 'Sum Fixed Statement Costs',
        formula: 'T(n) = c₁ + c₂ + … + cₖ = c',
        detail: 'A fixed finite number of O(1) operations sums to a constant c.',
      },
      {
        stepNumber: 3,
        title: 'Final Big-O Complexity',
        formula: 'T(n) = O(1)',
        detail: 'Execution time does not grow with input size n.',
      },
    ];
  }

  // Determine Space Complexity (Stack + Heap breakdown)
  let stackSpace = 'O(1)';
  let heapSpace = 'O(1)';
  let spaceBigO = 'O(1)';
  let spaceExplanation =
    'Uses only a fixed number of primitive/pointer local variables in the call stack frame.';

  if (primaryRec) {
    stackSpace = primaryRec.halvesInput && primaryRec.selfCalls === 1 ? 'O(log n)' : 'O(n) (or O(h) tree height)';
  }
  if (staticInfo.allocatesInLoop || peakHeapObjects >= 3) {
    heapSpace = 'O(n)';
  } else if (staticInfo.allocatesArrayOrCollection || peakHeapObjects >= 1) {
    heapSpace = 'O(n) input storage / O(1) aux';
  }

  if (heapSpace === 'O(n)' || stackSpace.startsWith('O(n)')) {
    spaceBigO = 'O(n)';
    spaceExplanation =
      heapSpace === 'O(n)' && stackSpace.startsWith('O(n)')
        ? 'Allocates O(n) dynamic objects on the Heap AND uses O(n) Stack Frames for recursion.'
        : heapSpace === 'O(n)'
          ? 'Allocates dynamic nodes/elements on the Heap proportional to input size n (Stack uses only O(1) pointer variables like head, tail, curr).'
          : 'Recursive calls push up to n (or tree height h) Stack Frames onto Call Stack memory.';
  } else if (stackSpace === 'O(log n)') {
    spaceBigO = 'O(log n)';
    spaceExplanation = 'Logarithmic recursion depth pushes O(log n) Stack Frames onto the Call Stack.';
  }

  // Tailored Heap Storage Summary
  const heapSummary =
    heapEntries.length > 0
      ? `Your program currently stores ${stackEntries.length} local variable(s) inside ${activeEvt?.callStack.length ?? 0} Stack Frame(s) (~${estimatedStackBytes}B) and ${heapEntries.length} dynamically allocated object(s) in Heap Memory (~${estimatedHeapBytes}B). Primitives (int, bool) live directly inside Stack Frames; objects & arrays live on the Heap and are accessed through 8-byte memory reference pointers (0x…) stored in the Stack or in another Heap object's fields (like node.next).`
      : `Primitives (numbers, booleans, index counters) are stored directly inside the active Call Stack frame. Whenever your program creates an object, class instance (new Node(...)), or array/list, the runtime allocates a block in Heap Memory with a unique address (0x…) and stores a pointer reference to that Heap block inside the Stack Frame.`;

  return {
    timeComplexity: {
      bigO,
      best,
      average,
      worst,
      recurrenceOrFormula,
      dominantPattern,
    },
    spaceComplexity: {
      bigO: spaceBigO,
      stackSpace,
      heapSpace,
      explanation: spaceExplanation,
    },
    calculationSteps,
    lineBreakdown: staticInfo.lineBreakdown,
    runtimeMetrics: {
      hasTrace: events.length > 0,
      totalStepsExecuted: events.length,
      loopIterations,
      branchChecks,
      functionCalls,
      maxCallStackDepth,
      peakHeapObjects,
      currentHeapObjects: heapEntries.length,
      estimatedStackBytes,
      estimatedHeapBytes,
    },
    heapStorageGuide: {
      summary: heapSummary,
      stackEntries,
      heapEntries,
    },
  };
}
