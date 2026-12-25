/**
 * Pure, deterministic step-by-step algorithm generators for AlgoVerse visualizers.
 * Covers Sorting (9), Searching (4), Graph Algorithms (5), Tree Traversals (4), and Classic DP/Recursion.
 */

export interface SortStep {
  array: number[];
  comparing: number[];
  swapped: number[];
  sorted: number[];
  note: string;
}

export type SortAlgo =
  | 'bubble'
  | 'selection'
  | 'insertion'
  | 'merge'
  | 'quick'
  | 'heap'
  | 'shell'
  | 'counting'
  | 'radix';

export function generateSortSteps(initial: number[], algo: SortAlgo): SortStep[] {
  const arr = [...initial];
  const steps: SortStep[] = [
    { array: [...arr], comparing: [], swapped: [], sorted: [], note: 'Initial unsorted array' },
  ];
  const n = arr.length;

  if (algo === 'bubble') {
    const sorted: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < n - i - 1; j++) {
        steps.push({
          array: [...arr],
          comparing: [j, j + 1],
          swapped: [],
          sorted: [...sorted],
          note: `Compare arr[${j}]=${arr[j]} and arr[${j + 1}]=${arr[j + 1]}`,
        });
        if (arr[j] > arr[j + 1]) {
          [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
          steps.push({
            array: [...arr],
            comparing: [],
            swapped: [j, j + 1],
            sorted: [...sorted],
            note: `Swapped indices ${j} and ${j + 1}`,
          });
        }
      }
      sorted.push(n - 1 - i);
    }
  } else if (algo === 'selection') {
    const sorted: number[] = [];
    for (let i = 0; i < n; i++) {
      let minIdx = i;
      for (let j = i + 1; j < n; j++) {
        steps.push({
          array: [...arr],
          comparing: [minIdx, j],
          swapped: [],
          sorted: [...sorted],
          note: `Check arr[${j}]=${arr[j]} against current min arr[${minIdx}]=${arr[minIdx]}`,
        });
        if (arr[j] < arr[minIdx]) minIdx = j;
      }
      if (minIdx !== i) {
        [arr[i], arr[minIdx]] = [arr[minIdx], arr[i]];
        steps.push({
          array: [...arr],
          comparing: [],
          swapped: [i, minIdx],
          sorted: [...sorted],
          note: `Placed minimum ${arr[i]} at index ${i}`,
        });
      }
      sorted.push(i);
    }
  } else if (algo === 'insertion') {
    for (let i = 1; i < n; i++) {
      const key = arr[i];
      let j = i - 1;
      steps.push({
        array: [...arr],
        comparing: [i],
        swapped: [],
        sorted: Array.from({ length: i }, (_, k) => k),
        note: `Inserting key=${key} into sorted prefix [0..${i - 1}]`,
      });
      while (j >= 0 && arr[j] > key) {
        arr[j + 1] = arr[j];
        steps.push({
          array: [...arr],
          comparing: [j, j + 1],
          swapped: [j + 1],
          sorted: [],
          note: `Shift arr[${j}]=${arr[j]} right to index ${j + 1}`,
        });
        j--;
      }
      arr[j + 1] = key;
      steps.push({
        array: [...arr],
        comparing: [],
        swapped: [j + 1],
        sorted: Array.from({ length: i + 1 }, (_, k) => k),
        note: `Inserted key=${key} at index ${j + 1}`,
      });
    }
  } else if (algo === 'quick') {
    const qsort = (lo: number, hi: number) => {
      if (lo >= hi) return;
      const pivot = arr[hi];
      let i = lo;
      for (let j = lo; j < hi; j++) {
        steps.push({
          array: [...arr],
          comparing: [j, hi],
          swapped: [],
          sorted: [],
          note: `Partition [${lo}..${hi}], pivot=${pivot}: compare arr[${j}]=${arr[j]}`,
        });
        if (arr[j] <= pivot) {
          [arr[i], arr[j]] = [arr[j], arr[i]];
          if (i !== j) {
            steps.push({
              array: [...arr],
              comparing: [],
              swapped: [i, j],
              sorted: [],
              note: `Swapped arr[${i}] and arr[${j}]`,
            });
          }
          i++;
        }
      }
      [arr[i], arr[hi]] = [arr[hi], arr[i]];
      steps.push({
        array: [...arr],
        comparing: [],
        swapped: [i, hi],
        sorted: [i],
        note: `Pivot ${pivot} settled at index ${i}`,
      });
      qsort(lo, i - 1);
      qsort(i + 1, hi);
    };
    qsort(0, n - 1);
  } else if (algo === 'merge') {
    const mergeSort = (lo: number, hi: number) => {
      if (lo >= hi) return;
      const mid = Math.floor((lo + hi) / 2);
      mergeSort(lo, mid);
      mergeSort(mid + 1, hi);
      const merged: number[] = [];
      let i = lo;
      let j = mid + 1;
      while (i <= mid && j <= hi) {
        steps.push({
          array: [...arr],
          comparing: [i, j],
          swapped: [],
          sorted: [],
          note: `Merge [${lo}..${mid}] & [${mid + 1}..${hi}]: compare ${arr[i]} vs ${arr[j]}`,
        });
        if (arr[i] <= arr[j]) merged.push(arr[i++]);
        else merged.push(arr[j++]);
      }
      while (i <= mid) merged.push(arr[i++]);
      while (j <= hi) merged.push(arr[j++]);
      for (let k = 0; k < merged.length; k++) arr[lo + k] = merged[k];
      steps.push({
        array: [...arr],
        comparing: [],
        swapped: Array.from({ length: merged.length }, (_, k) => lo + k),
        sorted: [],
        note: `Merged segment [${lo}..${hi}] → [${merged.join(', ')}]`,
      });
    };
    mergeSort(0, n - 1);
  } else if (algo === 'heap') {
    const sorted: number[] = [];
    const heapify = (size: number, root: number) => {
      let largest = root;
      const left = 2 * root + 1;
      const right = 2 * root + 2;
      if (left < size) {
        steps.push({
          array: [...arr],
          comparing: [largest, left],
          swapped: [],
          sorted: [...sorted],
          note: `Heapify: compare root[${largest}]=${arr[largest]} with left[${left}]=${arr[left]}`,
        });
        if (arr[left] > arr[largest]) largest = left;
      }
      if (right < size) {
        steps.push({
          array: [...arr],
          comparing: [largest, right],
          swapped: [],
          sorted: [...sorted],
          note: `Heapify: compare largest[${largest}]=${arr[largest]} with right[${right}]=${arr[right]}`,
        });
        if (arr[right] > arr[largest]) largest = right;
      }
      if (largest !== root) {
        [arr[root], arr[largest]] = [arr[largest], arr[root]];
        steps.push({
          array: [...arr],
          comparing: [],
          swapped: [root, largest],
          sorted: [...sorted],
          note: `Heap swap arr[${root}] ↔ arr[${largest}]`,
        });
        heapify(size, largest);
      }
    };
    for (let i = Math.floor(n / 2) - 1; i >= 0; i--) heapify(n, i);
    for (let end = n - 1; end > 0; end--) {
      [arr[0], arr[end]] = [arr[end], arr[0]];
      sorted.push(end);
      steps.push({
        array: [...arr],
        comparing: [],
        swapped: [0, end],
        sorted: [...sorted],
        note: `Extract max ${arr[end]} to sorted position ${end}`,
      });
      heapify(end, 0);
    }
  } else if (algo === 'shell') {
    for (let gap = Math.floor(n / 2); gap > 0; gap = Math.floor(gap / 2)) {
      for (let i = gap; i < n; i++) {
        const temp = arr[i];
        let j = i;
        steps.push({
          array: [...arr],
          comparing: [i, i - gap],
          swapped: [],
          sorted: [],
          note: `Gap=${gap}: compare arr[${i}]=${temp} with arr[${i - gap}]=${arr[i - gap]}`,
        });
        while (j >= gap && arr[j - gap] > temp) {
          arr[j] = arr[j - gap];
          steps.push({
            array: [...arr],
            comparing: [],
            swapped: [j, j - gap],
            sorted: [],
            note: `Gap=${gap}: shift arr[${j - gap}] → arr[${j}]`,
          });
          j -= gap;
        }
        arr[j] = temp;
      }
    }
  } else if (algo === 'counting') {
    const minVal = Math.min(...arr);
    const maxVal = Math.max(...arr);
    const range = maxVal - minVal + 1;
    if (range <= 200) {
      const counts = new Array<number>(range).fill(0);
      for (let i = 0; i < n; i++) {
        counts[arr[i] - minVal]++;
        steps.push({
          array: [...arr],
          comparing: [i],
          swapped: [],
          sorted: [],
          note: `Count frequency of value ${arr[i]} (count=${counts[arr[i] - minVal]})`,
        });
      }
      let writeIdx = 0;
      for (let v = 0; v < range; v++) {
        while (counts[v] > 0) {
          arr[writeIdx] = v + minVal;
          steps.push({
            array: [...arr],
            comparing: [],
            swapped: [writeIdx],
            sorted: Array.from({ length: writeIdx + 1 }, (_, k) => k),
            note: `Place value ${v + minVal} at index ${writeIdx}`,
          });
          writeIdx++;
          counts[v]--;
        }
      }
    } else {
      arr.sort((a, b) => a - b);
    }
  } else if (algo === 'radix') {
    const offset = Math.min(0, ...arr);
    const shifted = arr.map((v) => v - offset);
    const maxVal = Math.max(...shifted, 0);
    for (let exp = 1; Math.floor(maxVal / exp) > 0; exp *= 10) {
      const buckets: number[][] = Array.from({ length: 10 }, () => []);
      for (let i = 0; i < n; i++) {
        const digit = Math.floor(shifted[i] / exp) % 10;
        buckets[digit].push(shifted[i]);
        steps.push({
          array: shifted.map((v) => v + offset),
          comparing: [i],
          swapped: [],
          sorted: [],
          note: `Pass exp=${exp}: element ${shifted[i] + offset} → bucket[${digit}]`,
        });
      }
      let idx = 0;
      for (let b = 0; b < 10; b++) {
        for (const val of buckets[b]) {
          shifted[idx] = val;
          arr[idx] = val + offset;
          idx++;
        }
      }
      steps.push({
        array: [...arr],
        comparing: [],
        swapped: arr.map((_, i) => i),
        sorted: [],
        note: `Collected buckets after digit pass (exp=${exp})`,
      });
    }
  }

  steps.push({
    array: [...arr],
    comparing: [],
    swapped: [],
    sorted: arr.map((_, idx) => idx),
    note: 'Array sorted completely.',
  });
  return steps;
}

// ---------------------------------------------------------------------------
// Searching Algorithms (Linear, Binary, Jump, Interpolation)
// ---------------------------------------------------------------------------

export type SearchAlgo = 'linear' | 'binary' | 'jump' | 'interpolation';

export interface SearchStep {
  array: number[];
  low: number;
  high: number;
  probe: number;
  checked: number[];
  foundIndex: number | null;
  note: string;
}

export function generateSearchSteps(
  initial: number[],
  target: number,
  algo: SearchAlgo
): SearchStep[] {
  const arr = algo === 'linear' ? [...initial] : [...initial].sort((a, b) => a - b);
  const n = arr.length;
  const checked: number[] = [];
  const steps: SearchStep[] = [
    {
      array: [...arr],
      low: 0,
      high: n - 1,
      probe: -1,
      checked: [],
      foundIndex: null,
      note:
        algo === 'linear'
          ? `Searching for target=${target} sequentially`
          : `Sorted input for ${algo} search; looking for target=${target}`,
    },
  ];

  if (algo === 'linear') {
    for (let i = 0; i < n; i++) {
      checked.push(i);
      if (arr[i] === target) {
        steps.push({
          array: [...arr],
          low: 0,
          high: n - 1,
          probe: i,
          checked: [...checked],
          foundIndex: i,
          note: `Match! arr[${i}] == ${target}`,
        });
        return steps;
      }
      steps.push({
        array: [...arr],
        low: i,
        high: n - 1,
        probe: i,
        checked: [...checked],
        foundIndex: null,
        note: `Compare arr[${i}]=${arr[i]} != ${target}`,
      });
    }
  } else if (algo === 'binary') {
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      checked.push(mid);
      if (arr[mid] === target) {
        steps.push({
          array: [...arr],
          low: lo,
          high: hi,
          probe: mid,
          checked: [...checked],
          foundIndex: mid,
          note: `Found target ${target} at mid=${mid}`,
        });
        return steps;
      }
      steps.push({
        array: [...arr],
        low: lo,
        high: hi,
        probe: mid,
        checked: [...checked],
        foundIndex: null,
        note:
          arr[mid] < target
            ? `arr[${mid}]=${arr[mid]} < ${target} → narrow to [${mid + 1}..${hi}]`
            : `arr[${mid}]=${arr[mid]} > ${target} → narrow to [${lo}..${mid - 1}]`,
      });
      if (arr[mid] < target) lo = mid + 1;
      else hi = mid - 1;
    }
  } else if (algo === 'jump') {
    const stepSize = Math.max(1, Math.floor(Math.sqrt(n)));
    let prev = 0;
    let blockEnd = Math.min(stepSize, n) - 1;
    while (prev < n && arr[blockEnd] < target) {
      checked.push(blockEnd);
      steps.push({
        array: [...arr],
        low: prev,
        high: blockEnd,
        probe: blockEnd,
        checked: [...checked],
        foundIndex: null,
        note: `Jump block [${prev}..${blockEnd}]: arr[${blockEnd}]=${arr[blockEnd]} < ${target}`,
      });
      prev += stepSize;
      blockEnd = Math.min(prev + stepSize, n) - 1;
    }
    for (let i = prev; i <= Math.min(blockEnd, n - 1); i++) {
      checked.push(i);
      if (arr[i] === target) {
        steps.push({
          array: [...arr],
          low: prev,
          high: Math.min(blockEnd, n - 1),
          probe: i,
          checked: [...checked],
          foundIndex: i,
          note: `Linear scan within block found ${target} at index ${i}`,
        });
        return steps;
      }
      steps.push({
        array: [...arr],
        low: prev,
        high: Math.min(blockEnd, n - 1),
        probe: i,
        checked: [...checked],
        foundIndex: null,
        note: `Scan block index ${i}: arr[${i}]=${arr[i]} != ${target}`,
      });
    }
  } else if (algo === 'interpolation') {
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi && target >= arr[lo] && target <= arr[hi]) {
      const pos =
        arr[hi] === arr[lo]
          ? lo
          : lo + Math.floor(((target - arr[lo]) * (hi - lo)) / (arr[hi] - arr[lo]));
      checked.push(pos);
      if (arr[pos] === target) {
        steps.push({
          array: [...arr],
          low: lo,
          high: hi,
          probe: pos,
          checked: [...checked],
          foundIndex: pos,
          note: `Interpolation probe hit target ${target} at index ${pos}`,
        });
        return steps;
      }
      steps.push({
        array: [...arr],
        low: lo,
        high: hi,
        probe: pos,
        checked: [...checked],
        foundIndex: null,
        note: `Estimated probe pos=${pos}, arr[${pos}]=${arr[pos]} vs target=${target}`,
      });
      if (arr[pos] < target) lo = pos + 1;
      else hi = pos - 1;
    }
  }

  steps.push({
    array: [...arr],
    low: -1,
    high: -1,
    probe: -1,
    checked: [...checked],
    foundIndex: null,
    note: `Target ${target} not found in array.`,
  });
  return steps;
}

// ---------------------------------------------------------------------------
// Graph Algorithms (BFS, DFS, Dijkstra, Prim MST, Topological Sort)
// ---------------------------------------------------------------------------

export interface GraphNodeDef {
  id: string;
  x: number;
  y: number;
}

export interface GraphEdgeDef {
  from: string;
  to: string;
  weight: number;
}

export type GraphAlgo = 'bfs' | 'dfs' | 'dijkstra' | 'prim' | 'toposort';

export interface GraphStep {
  activeNode: string | null;
  visited: string[];
  frontier: string[];
  highlightedEdges: Array<{ from: string; to: string }>;
  distances: Record<string, number | string>;
  order: string[];
  note: string;
}

export const SAMPLE_GRAPH_NODES: GraphNodeDef[] = [
  { id: 'A', x: 90, y: 120 },
  { id: 'B', x: 220, y: 50 },
  { id: 'C', x: 220, y: 195 },
  { id: 'D', x: 370, y: 50 },
  { id: 'E', x: 370, y: 195 },
  { id: 'F', x: 500, y: 120 },
];

export const SAMPLE_GRAPH_EDGES: GraphEdgeDef[] = [
  { from: 'A', to: 'B', weight: 4 },
  { from: 'A', to: 'C', weight: 2 },
  { from: 'B', to: 'C', weight: 1 },
  { from: 'B', to: 'D', weight: 5 },
  { from: 'C', to: 'E', weight: 8 },
  { from: 'C', to: 'D', weight: 3 },
  { from: 'D', to: 'F', weight: 6 },
  { from: 'E', to: 'F', weight: 2 },
  { from: 'D', to: 'E', weight: 2 },
];

export function generateGraphSteps(
  algo: GraphAlgo,
  startNode = 'A',
  nodes: GraphNodeDef[] = SAMPLE_GRAPH_NODES,
  edges: GraphEdgeDef[] = SAMPLE_GRAPH_EDGES
): GraphStep[] {
  const steps: GraphStep[] = [];
  const adj = new Map<string, Array<{ to: string; weight: number }>>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.from)?.push({ to: e.to, weight: e.weight });
    if (algo !== 'toposort') {
      adj.get(e.to)?.push({ to: e.from, weight: e.weight });
    }
  }

  if (algo === 'bfs') {
    const visited = new Set<string>([startNode]);
    const queue: string[] = [startNode];
    const order: string[] = [];
    const treeEdges: Array<{ from: string; to: string }> = [];

    steps.push({
      activeNode: startNode,
      visited: [startNode],
      frontier: [...queue],
      highlightedEdges: [],
      distances: {},
      order: [],
      note: `Initialize BFS queue with start node ${startNode}`,
    });

    while (queue.length > 0) {
      const curr = queue.shift()!;
      order.push(curr);
      steps.push({
        activeNode: curr,
        visited: [...visited],
        frontier: [...queue],
        highlightedEdges: [...treeEdges],
        distances: {},
        order: [...order],
        note: `Dequeue ${curr} and explore neighbors`,
      });
      for (const nb of adj.get(curr) ?? []) {
        if (!visited.has(nb.to)) {
          visited.add(nb.to);
          queue.push(nb.to);
          treeEdges.push({ from: curr, to: nb.to });
          steps.push({
            activeNode: curr,
            visited: [...visited],
            frontier: [...queue],
            highlightedEdges: [...treeEdges],
            distances: {},
            order: [...order],
            note: `Discover ${nb.to} via edge ${curr}→${nb.to}; enqueue ${nb.to}`,
          });
        }
      }
    }
  } else if (algo === 'dfs') {
    const visited = new Set<string>();
    const order: string[] = [];
    const treeEdges: Array<{ from: string; to: string }> = [];
    const stack: string[] = [startNode];

    const dfs = (u: string, parent: string | null) => {
      visited.add(u);
      order.push(u);
      if (parent) treeEdges.push({ from: parent, to: u });
      steps.push({
        activeNode: u,
        visited: [...visited],
        frontier: [...stack],
        highlightedEdges: [...treeEdges],
        distances: {},
        order: [...order],
        note: `Visit ${u} (DFS depth step)`,
      });
      for (const nb of adj.get(u) ?? []) {
        if (!visited.has(nb.to)) {
          stack.push(nb.to);
          dfs(nb.to, u);
          stack.pop();
        }
      }
    };
    dfs(startNode, null);
  } else if (algo === 'dijkstra') {
    const dist: Record<string, number> = {};
    const parent: Record<string, string | null> = {};
    for (const n of nodes) {
      dist[n.id] = n.id === startNode ? 0 : Infinity;
      parent[n.id] = null;
    }
    const visited = new Set<string>();
    const order: string[] = [];

    const fmtDist = (): Record<string, number | string> =>
      Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, v === Infinity ? '∞' : v]));

    steps.push({
      activeNode: startNode,
      visited: [],
      frontier: [startNode],
      highlightedEdges: [],
      distances: fmtDist(),
      order: [],
      note: `Initialize distances: dist[${startNode}]=0, others=∞`,
    });

    while (visited.size < nodes.length) {
      let best: string | null = null;
      let bestVal = Infinity;
      for (const n of nodes) {
        if (!visited.has(n.id) && dist[n.id] < bestVal) {
          bestVal = dist[n.id];
          best = n.id;
        }
      }
      if (!best) break;
      visited.add(best);
      order.push(best);
      const spEdges = Object.entries(parent)
        .filter(([, p]) => p !== null)
        .map(([to, from]) => ({ from: from!, to }));

      steps.push({
        activeNode: best,
        visited: [...visited],
        frontier: nodes.filter((n) => !visited.has(n.id) && dist[n.id] < Infinity).map((n) => n.id),
        highlightedEdges: spEdges,
        distances: fmtDist(),
        order: [...order],
        note: `Settle minimum-distance node ${best} (dist=${dist[best]})`,
      });

      for (const nb of adj.get(best) ?? []) {
        if (!visited.has(nb.to) && dist[best] + nb.weight < dist[nb.to]) {
          dist[nb.to] = dist[best] + nb.weight;
          parent[nb.to] = best;
          const updatedEdges = Object.entries(parent)
            .filter(([, p]) => p !== null)
            .map(([to, from]) => ({ from: from!, to }));
          steps.push({
            activeNode: best,
            visited: [...visited],
            frontier: nodes
              .filter((n) => !visited.has(n.id) && dist[n.id] < Infinity)
              .map((n) => n.id),
            highlightedEdges: updatedEdges,
            distances: fmtDist(),
            order: [...order],
            note: `Relax edge ${best}→${nb.to} (w=${nb.weight}): dist[${nb.to}] = ${dist[nb.to]}`,
          });
        }
      }
    }
  } else if (algo === 'prim') {
    const inMst = new Set<string>([startNode]);
    const mstEdges: Array<{ from: string; to: string }> = [];
    let totalWeight = 0;

    steps.push({
      activeNode: startNode,
      visited: [startNode],
      frontier: [],
      highlightedEdges: [],
      distances: { MST_Weight: 0 },
      order: [startNode],
      note: `Start Prim's MST from node ${startNode}`,
    });

    while (inMst.size < nodes.length) {
      let bestEdge: { from: string; to: string; weight: number } | null = null;
      for (const u of inMst) {
        for (const nb of adj.get(u) ?? []) {
          if (!inMst.has(nb.to)) {
            if (!bestEdge || nb.weight < bestEdge.weight) {
              bestEdge = { from: u, to: nb.to, weight: nb.weight };
            }
          }
        }
      }
      if (!bestEdge) break;
      inMst.add(bestEdge.to);
      mstEdges.push({ from: bestEdge.from, to: bestEdge.to });
      totalWeight += bestEdge.weight;
      steps.push({
        activeNode: bestEdge.to,
        visited: [...inMst],
        frontier: [],
        highlightedEdges: [...mstEdges],
        distances: { MST_Weight: totalWeight },
        order: [...inMst],
        note: `Add lightest crossing edge ${bestEdge.from}—${bestEdge.to} (weight ${bestEdge.weight}), total=${totalWeight}`,
      });
    }
  } else {
    // Topological Sort (Kahn's Algorithm on DAG orientation)
    const indegree: Record<string, number> = {};
    for (const n of nodes) indegree[n.id] = 0;
    for (const e of edges) indegree[e.to] = (indegree[e.to] ?? 0) + 1;
    const queue = nodes.filter((n) => indegree[n.id] === 0).map((n) => n.id);
    const order: string[] = [];
    const usedEdges: Array<{ from: string; to: string }> = [];

    steps.push({
      activeNode: queue[0] ?? null,
      visited: [],
      frontier: [...queue],
      highlightedEdges: [],
      distances: { ...indegree },
      order: [],
      note: `Kahn's Topological Sort: zero in-degree queue = [${queue.join(', ')}]`,
    });

    while (queue.length > 0) {
      const u = queue.shift()!;
      order.push(u);
      for (const nb of adj.get(u) ?? []) {
        indegree[nb.to]--;
        usedEdges.push({ from: u, to: nb.to });
        if (indegree[nb.to] === 0) queue.push(nb.to);
      }
      steps.push({
        activeNode: u,
        visited: [...order],
        frontier: [...queue],
        highlightedEdges: [...usedEdges],
        distances: { ...indegree },
        order: [...order],
        note: `Output ${u}; decremented neighbor in-degrees`,
      });
    }
  }

  return steps;
}

// ---------------------------------------------------------------------------
// Tree Traversals (Inorder, Preorder, Postorder, Level Order)
// ---------------------------------------------------------------------------

export interface BinaryTreeNode {
  val: number;
  left?: BinaryTreeNode;
  right?: BinaryTreeNode;
}

export type TreeTraversalType = 'inorder' | 'preorder' | 'postorder' | 'levelorder';

export interface TreeStep {
  activeVal: number | null;
  visited: number[];
  note: string;
}

export function buildBstFromValues(values: number[]): BinaryTreeNode | undefined {
  let root: BinaryTreeNode | undefined;
  const insert = (node: BinaryTreeNode | undefined, val: number): BinaryTreeNode => {
    if (!node) return { val };
    if (val < node.val) node.left = insert(node.left, val);
    else if (val > node.val) node.right = insert(node.right, val);
    return node;
  };
  for (const v of values) root = insert(root, v);
  return root;
}

export function generateTreeTraversalSteps(
  root: BinaryTreeNode | undefined,
  mode: TreeTraversalType
): TreeStep[] {
  const steps: TreeStep[] = [{ activeVal: null, visited: [], note: `Start ${mode} traversal` }];
  if (!root) return steps;
  const visited: number[] = [];

  if (mode === 'levelorder') {
    const q: BinaryTreeNode[] = [root];
    while (q.length > 0) {
      const curr = q.shift()!;
      visited.push(curr.val);
      steps.push({
        activeVal: curr.val,
        visited: [...visited],
        note: `Dequeue & visit node ${curr.val}`,
      });
      if (curr.left) q.push(curr.left);
      if (curr.right) q.push(curr.right);
    }
    return steps;
  }

  const walk = (node: BinaryTreeNode | undefined) => {
    if (!node) return;
    if (mode === 'preorder') {
      visited.push(node.val);
      steps.push({ activeVal: node.val, visited: [...visited], note: `Preorder visit ${node.val}` });
    }
    walk(node.left);
    if (mode === 'inorder') {
      visited.push(node.val);
      steps.push({ activeVal: node.val, visited: [...visited], note: `Inorder visit ${node.val}` });
    }
    walk(node.right);
    if (mode === 'postorder') {
      visited.push(node.val);
      steps.push({ activeVal: node.val, visited: [...visited], note: `Postorder visit ${node.val}` });
    }
  };
  walk(root);
  return steps;
}

// ---------------------------------------------------------------------------
// Classic Algorithms: Tower of Hanoi & 0/1 Knapsack DP
// ---------------------------------------------------------------------------

export interface HanoiStep {
  pegs: [number[], number[], number[]];
  movedDisk: number | null;
  note: string;
}

export function generateHanoiSteps(disks: number): HanoiStep[] {
  const count = Math.max(1, Math.min(5, disks));
  const pegs: [number[], number[], number[]] = [
    Array.from({ length: count }, (_, i) => count - i),
    [],
    [],
  ];
  const names = ['A', 'B', 'C'];
  const steps: HanoiStep[] = [
    {
      pegs: [[...pegs[0]], [...pegs[1]], [...pegs[2]]],
      movedDisk: null,
      note: `Start with ${count} disks on Peg A`,
    },
  ];

  const move = (n: number, from: number, to: number, aux: number) => {
    if (n === 0) return;
    move(n - 1, from, aux, to);
    const disk = pegs[from].pop()!;
    pegs[to].push(disk);
    steps.push({
      pegs: [[...pegs[0]], [...pegs[1]], [...pegs[2]]],
      movedDisk: disk,
      note: `Move disk ${disk} from Peg ${names[from]} → Peg ${names[to]}`,
    });
    move(n - 1, aux, to, from);
  };
  move(count, 0, 2, 1);
  return steps;
}

export interface KnapsackStep {
  table: number[][];
  row: number;
  col: number;
  note: string;
}

export function generateKnapsackSteps(
  weights: number[],
  values: number[],
  capacity: number
): KnapsackStep[] {
  const n = weights.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(capacity + 1).fill(0));
  const steps: KnapsackStep[] = [
    {
      table: dp.map((r) => [...r]),
      row: 0,
      col: 0,
      note: `Initialize (${n + 1} × ${capacity + 1}) 0/1 Knapsack DP table with 0s`,
    },
  ];

  for (let i = 1; i <= n; i++) {
    const w = weights[i - 1];
    const v = values[i - 1];
    for (let cap = 1; cap <= capacity; cap++) {
      if (w <= cap) {
        const take = v + dp[i - 1][cap - w];
        const skip = dp[i - 1][cap];
        dp[i][cap] = Math.max(take, skip);
        steps.push({
          table: dp.map((r) => [...r]),
          row: i,
          col: cap,
          note: `Item ${i} (w=${w}, v=${v}) at cap=${cap}: max(take=${take}, skip=${skip}) = ${dp[i][cap]}`,
        });
      } else {
        dp[i][cap] = dp[i - 1][cap];
        steps.push({
          table: dp.map((r) => [...r]),
          row: i,
          col: cap,
          note: `Item ${i} (w=${w} > cap=${cap}): carry forward dp[${i - 1}][${cap}] = ${dp[i][cap]}`,
        });
      }
    }
  }

  return steps;
}
