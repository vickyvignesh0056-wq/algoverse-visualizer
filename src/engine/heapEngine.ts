/**
 * Pure, deterministic Heap Data Structure step engine with Tree + Zero-Based Array Synchronization.
 * Supports Min Heap, Max Heap, Insert (bubble-up), Delete Root (sink-down),
 * Bottom-Up Build Heap (Floyd's Heapify), Top-Down Construction, and Heap Sort.
 */

export type HeapKind = 'min' | 'max';

export interface HeapStep {
  stepNumber: number;
  array: number[];
  sortedTailStart: number; // Indices >= sortedTailStart are finalized during Heap Sort
  activeIndex: number | null;
  comparingIndices: number[];
  swappedIndices: number[];
  operation: string;
  explanation: string;
  formulaNote: string;
}

export function parentIndex(i: number): number {
  return i <= 0 ? -1 : Math.floor((i - 1) / 2);
}

export function leftChildIndex(i: number): number {
  return 2 * i + 1;
}

export function rightChildIndex(i: number): number {
  return 2 * i + 2;
}

function shouldParentWin(kind: HeapKind, parentVal: number, childVal: number): boolean {
  return kind === 'min' ? parentVal <= childVal : parentVal >= childVal;
}

function formulaHint(i: number, len: number): string {
  const p = parentIndex(i);
  const l = leftChildIndex(i);
  const r = rightChildIndex(i);
  return `Index i=${i} → Parent=floor((${i}-1)/2)=${p >= 0 ? p : 'none'}, Left=2(${i})+1=${l < len ? l : 'none'}, Right=2(${i})+2=${r < len ? r : 'none'}`;
}

export function generateHeapInsertSteps(
  currentHeap: number[],
  value: number,
  kind: HeapKind
): { steps: HeapStep[]; finalHeap: number[] } {
  const arr = [...currentHeap];
  const steps: HeapStep[] = [];

  arr.push(value);
  let i = arr.length - 1;
  steps.push({
    stepNumber: 1,
    array: [...arr],
    sortedTailStart: arr.length,
    activeIndex: i,
    comparingIndices: [],
    swappedIndices: [],
    operation: 'Append to end',
    explanation: `Inserted ${value} at the end of the array (index ${i}) and added as the next leaf in the Complete Binary Tree.`,
    formulaNote: formulaHint(i, arr.length),
  });

  while (i > 0) {
    const p = parentIndex(i);
    steps.push({
      stepNumber: steps.length + 1,
      array: [...arr],
      sortedTailStart: arr.length,
      activeIndex: i,
      comparingIndices: [p, i],
      swappedIndices: [],
      operation: 'Compare with parent',
      explanation: `Compare child arr[${i}]=${arr[i]} with parent arr[${p}]=${arr[p]} (${kind === 'min' ? 'Min Heap requires Parent ≤ Child' : 'Max Heap requires Parent ≥ Child'}).`,
      formulaNote: formulaHint(i, arr.length),
    });

    if (shouldParentWin(kind, arr[p], arr[i])) {
      steps.push({
        stepNumber: steps.length + 1,
        array: [...arr],
        sortedTailStart: arr.length,
        activeIndex: i,
        comparingIndices: [],
        swappedIndices: [],
        operation: 'Heap property satisfied',
        explanation: `arr[${p}]=${arr[p]} ${kind === 'min' ? '≤' : '≥'} arr[${i}]=${arr[i]} — no more swaps needed!`,
        formulaNote: formulaHint(i, arr.length),
      });
      break;
    }

    [arr[p], arr[i]] = [arr[i], arr[p]];
    steps.push({
      stepNumber: steps.length + 1,
      array: [...arr],
      sortedTailStart: arr.length,
      activeIndex: p,
      comparingIndices: [],
      swappedIndices: [p, i],
      operation: 'Swap up (Bubble-Up)',
      explanation: `Swapped arr[${i}] and arr[${p}] in both the Tree and Array. Continuing bubble-up from index ${p}.`,
      formulaNote: formulaHint(p, arr.length),
    });
    i = p;
  }

  return { steps, finalHeap: arr };
}

export function generateHeapDeleteRootSteps(
  currentHeap: number[],
  kind: HeapKind
): { steps: HeapStep[]; finalHeap: number[]; extracted: number | null } {
  const arr = [...currentHeap];
  if (arr.length === 0) {
    return {
      steps: [
        {
          stepNumber: 1,
          array: [],
          sortedTailStart: 0,
          activeIndex: null,
          comparingIndices: [],
          swappedIndices: [],
          operation: 'Empty heap',
          explanation: 'Heap is empty — nothing to delete.',
          formulaNote: 'Insert elements first.',
        },
      ],
      finalHeap: [],
      extracted: null,
    };
  }

  const steps: HeapStep[] = [];
  const rootVal = arr[0];
  steps.push({
    stepNumber: 1,
    array: [...arr],
    sortedTailStart: arr.length,
    activeIndex: 0,
    comparingIndices: [],
    swappedIndices: [],
    operation: 'Highlight root',
    explanation: `Selected root element arr[0]=${rootVal} (${kind === 'min' ? 'minimum' : 'maximum'}) for extraction.`,
    formulaNote: formulaHint(0, arr.length),
  });

  if (arr.length === 1) {
    arr.pop();
    steps.push({
      stepNumber: 2,
      array: [],
      sortedTailStart: 0,
      activeIndex: null,
      comparingIndices: [],
      swappedIndices: [],
      operation: 'Remove root',
      explanation: `Removed sole element ${rootVal}. Heap is now empty.`,
      formulaNote: 'Array length is now 0.',
    });
    return { steps, finalHeap: [], extracted: rootVal };
  }

  const lastVal = arr.pop()!;
  arr[0] = lastVal;
  steps.push({
    stepNumber: steps.length + 1,
    array: [...arr],
    sortedTailStart: arr.length,
    activeIndex: 0,
    comparingIndices: [],
    swappedIndices: [0],
    operation: 'Move last to root',
    explanation: `Replaced root ${rootVal} with last leaf ${lastVal} and removed last array slot so Complete Binary Tree shape stays valid.`,
    formulaNote: formulaHint(0, arr.length),
  });

  siftDown(arr, arr.length, 0, kind, steps, arr.length);
  return { steps, finalHeap: arr, extracted: rootVal };
}

function siftDown(
  arr: number[],
  heapSize: number,
  startIdx: number,
  kind: HeapKind,
  steps: HeapStep[],
  sortedTailStart: number
) {
  let i = startIdx;
  while (true) {
    const l = leftChildIndex(i);
    const r = rightChildIndex(i);
    let best = i;

    if (l < heapSize) {
      steps.push({
        stepNumber: steps.length + 1,
        array: [...arr],
        sortedTailStart,
        activeIndex: i,
        comparingIndices: [best, l],
        swappedIndices: [],
        operation: 'Compare left child',
        explanation: `Compare arr[${best}]=${arr[best]} with left child arr[${l}]=${arr[l]}.`,
        formulaNote: formulaHint(i, heapSize),
      });
      if (!shouldParentWin(kind, arr[best], arr[l])) best = l;
    }

    if (r < heapSize) {
      steps.push({
        stepNumber: steps.length + 1,
        array: [...arr],
        sortedTailStart,
        activeIndex: i,
        comparingIndices: [best, r],
        swappedIndices: [],
        operation: 'Compare right child',
        explanation: `Compare arr[${best}]=${arr[best]} with right child arr[${r}]=${arr[r]}.`,
        formulaNote: formulaHint(i, heapSize),
      });
      if (!shouldParentWin(kind, arr[best], arr[r])) best = r;
    }

    if (best === i) {
      steps.push({
        stepNumber: steps.length + 1,
        array: [...arr],
        sortedTailStart,
        activeIndex: i,
        comparingIndices: [],
        swappedIndices: [],
        operation: 'Subtree heapified',
        explanation: `Node arr[${i}]=${arr[i]} satisfies the ${kind === 'min' ? 'Min' : 'Max'} Heap invariant.`,
        formulaNote: formulaHint(i, heapSize),
      });
      break;
    }

    [arr[i], arr[best]] = [arr[best], arr[i]];
    steps.push({
      stepNumber: steps.length + 1,
      array: [...arr],
      sortedTailStart,
      activeIndex: best,
      comparingIndices: [],
      swappedIndices: [i, best],
      operation: 'Swap down (Heapify)',
      explanation: `Swapped arr[${i}] ↔ arr[${best}] in Tree and Array; continuing heapify at index ${best}.`,
      formulaNote: formulaHint(best, heapSize),
    });
    i = best;
  }
}

export function generateBottomUpBuildSteps(
  input: number[],
  kind: HeapKind
): { steps: HeapStep[]; finalHeap: number[] } {
  const arr = [...input];
  const steps: HeapStep[] = [
    {
      stepNumber: 1,
      array: [...arr],
      sortedTailStart: arr.length,
      activeIndex: null,
      comparingIndices: [],
      swappedIndices: [],
      operation: 'Bottom-Up Build (O(n))',
      explanation: `Start Floyd's Bottom-Up Heapify from last non-leaf index floor(n/2)-1 = ${Math.floor(arr.length / 2) - 1} down to 0.`,
      formulaNote: `Non-leaf range: 0..${Math.max(0, Math.floor(arr.length / 2) - 1)}`,
    },
  ];
  for (let i = Math.floor(arr.length / 2) - 1; i >= 0; i--) {
    siftDown(arr, arr.length, i, kind, steps, arr.length);
  }
  return { steps, finalHeap: arr };
}

export function generateTopDownBuildSteps(
  input: number[],
  kind: HeapKind
): { steps: HeapStep[]; finalHeap: number[] } {
  let heap: number[] = [];
  const allSteps: HeapStep[] = [];
  for (const val of input) {
    const res = generateHeapInsertSteps(heap, val, kind);
    for (const st of res.steps) {
      allSteps.push({ ...st, stepNumber: allSteps.length + 1 });
    }
    heap = res.finalHeap;
  }
  return { steps: allSteps, finalHeap: heap };
}

export function generateHeapSortSteps(
  input: number[],
  kind: HeapKind
): { steps: HeapStep[]; finalArray: number[] } {
  const build = generateBottomUpBuildSteps(input, kind);
  const arr = [...build.finalHeap];
  const steps = [...build.steps];

  for (let end = arr.length - 1; end > 0; end--) {
    [arr[0], arr[end]] = [arr[end], arr[0]];
    steps.push({
      stepNumber: steps.length + 1,
      array: [...arr],
      sortedTailStart: end,
      activeIndex: 0,
      comparingIndices: [],
      swappedIndices: [0, end],
      operation: 'Extract root to sorted suffix',
      explanation: `Swapped root ${arr[end]} into finalized position [${end}], shrinking active heap to [0..${end - 1}].`,
      formulaNote: formulaHint(0, end),
    });
    siftDown(arr, end, 0, kind, steps, end);
  }

  steps.push({
    stepNumber: steps.length + 1,
    array: [...arr],
    sortedTailStart: 0,
    activeIndex: null,
    comparingIndices: [],
    swappedIndices: [],
    operation: 'Heap Sort Complete',
    explanation: `Heap Sort finished (${kind === 'max' ? 'ascending' : 'descending'}): [${arr.join(', ')}].`,
    formulaNote: 'Time: O(n log n), Auxiliary Space: O(1)',
  });

  return { steps, finalArray: arr };
}
