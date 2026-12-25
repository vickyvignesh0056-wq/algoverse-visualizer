import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Code2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  SAMPLE_GRAPH_EDGES,
  SAMPLE_GRAPH_NODES,
  buildBstFromValues,
  generateGraphSteps,
  generateHanoiSteps,
  generateKnapsackSteps,
  generateTreeTraversalSteps,
  type BinaryTreeNode,
  type GraphAlgo,
  type TreeTraversalType,
} from '../engine/algorithmGenerators';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

interface PositionedTreeNode {
  val: number;
  x: number;
  y: number;
  bf?: number;
  parentX?: number;
  parentY?: number;
}

interface AvlNode {
  val: number;
  left?: AvlNode;
  right?: AvlNode;
  bf: number;
}

interface AvlDemo {
  id: 'LL' | 'RR' | 'LR' | 'RL';
  label: string;
  insertedKeys: number[];
  imbalanceDesc: string;
  rotationDesc: string;
  before: AvlNode;
  after: AvlNode;
}

const AVL_DEMOS: AvlDemo[] = [
  {
    id: 'LL',
    label: 'LL Rotation (Right Rotate)',
    insertedKeys: [30, 20, 10],
    imbalanceDesc: 'Inserted 10 into Left-Left subtree of 30 → Node 30 has Balance Factor +2 (Left-heavy).',
    rotationDesc: 'Single Right Rotation around 30 lifts 20 to the root; all Balance Factors become 0.',
    before: {
      val: 30,
      bf: 2,
      left: { val: 20, bf: 1, left: { val: 10, bf: 0 } },
    },
    after: {
      val: 20,
      bf: 0,
      left: { val: 10, bf: 0 },
      right: { val: 30, bf: 0 },
    },
  },
  {
    id: 'RR',
    label: 'RR Rotation (Left Rotate)',
    insertedKeys: [10, 20, 30],
    imbalanceDesc: 'Inserted 30 into Right-Right subtree of 10 → Node 10 has Balance Factor -2 (Right-heavy).',
    rotationDesc: 'Single Left Rotation around 10 lifts 20 to the root; all Balance Factors become 0.',
    before: {
      val: 10,
      bf: -2,
      right: { val: 20, bf: -1, right: { val: 30, bf: 0 } },
    },
    after: {
      val: 20,
      bf: 0,
      left: { val: 10, bf: 0 },
      right: { val: 30, bf: 0 },
    },
  },
  {
    id: 'LR',
    label: 'LR Rotation (Left then Right)',
    insertedKeys: [30, 10, 20],
    imbalanceDesc: 'Inserted 20 into Left-Right subtree of 30 → Node 30 has BF +2 while child 10 has BF -1.',
    rotationDesc: 'Left Rotate child (10) → transforms into LL case, then Right Rotate root (30) → 20 becomes root.',
    before: {
      val: 30,
      bf: 2,
      left: { val: 10, bf: -1, right: { val: 20, bf: 0 } },
    },
    after: {
      val: 20,
      bf: 0,
      left: { val: 10, bf: 0 },
      right: { val: 30, bf: 0 },
    },
  },
  {
    id: 'RL',
    label: 'RL Rotation (Right then Left)',
    insertedKeys: [10, 30, 20],
    imbalanceDesc: 'Inserted 20 into Right-Left subtree of 10 → Node 10 has BF -2 while child 30 has BF +1.',
    rotationDesc: 'Right Rotate child (30) → transforms into RR case, then Left Rotate root (10) → 20 becomes root.',
    before: {
      val: 10,
      bf: -2,
      right: { val: 30, bf: 1, left: { val: 20, bf: 0 } },
    },
    after: {
      val: 20,
      bf: 0,
      left: { val: 10, bf: 0 },
      right: { val: 30, bf: 0 },
    },
  },
];

function layoutBinaryTree(
  node: BinaryTreeNode | undefined,
  x: number,
  y: number,
  spread: number,
  out: PositionedTreeNode[],
  parentX?: number,
  parentY?: number
) {
  if (!node) return;
  out.push({ val: node.val, x, y, parentX, parentY });
  layoutBinaryTree(node.left, x - spread, y + 62, Math.max(36, spread * 0.55), out, x, y);
  layoutBinaryTree(node.right, x + spread, y + 62, Math.max(36, spread * 0.55), out, x, y);
}

function layoutAvlTree(
  node: AvlNode | undefined,
  x: number,
  y: number,
  spread: number,
  out: PositionedTreeNode[],
  parentX?: number,
  parentY?: number
) {
  if (!node) return;
  out.push({ val: node.val, bf: node.bf, x, y, parentX, parentY });
  layoutAvlTree(node.left, x - spread, y + 66, Math.max(44, spread * 0.6), out, x, y);
  layoutAvlTree(node.right, x + spread, y + 66, Math.max(44, spread * 0.6), out, x, y);
}

type SectionId = 'stack' | 'queue' | 'graph' | 'tree' | 'avl' | 'hanoi' | 'knapsack';

const TRACE_PRESETS: Record<SectionId, { title: string; watches: string[]; code: string }> = {
  stack: {
    title: 'Stack Push / Pop / Peek (Python)',
    watches: ['stack', 'top'],
    code: `class ArrayStack:
    def __init__(self, capacity=5):
        self.capacity = capacity
        self.stack = []

    def push(self, val):
        if len(self.stack) >= self.capacity:
            print("Stack Overflow!")
            return
        self.stack.append(val)
        print(f"Pushed {val} -> {self.stack}")

    def pop(self):
        if not self.stack:
            print("Stack Underflow!")
            return None
        val = self.stack.pop()
        print(f"Popped {val} -> {self.stack}")
        return val

if __name__ == "__main__":
    s = ArrayStack(3)
    for x in [10, 20, 30, 40]:
        s.push(x)
    s.pop()
    s.pop()
`,
  },
  queue: {
    title: 'Circular Queue Enqueue & Dequeue (Python)',
    watches: ['front', 'rear', 'buf'],
    code: `class CircularQueue:
    def __init__(self, cap=5):
        self.cap = cap
        self.buf = [None] * cap
        self.front = 0
        self.rear = -1
        self.size = 0

    def enqueue(self, x):
        if self.size == self.cap:
            print("Queue Overflow!")
            return
        self.rear = (self.rear + 1) % self.cap
        self.buf[self.rear] = x
        self.size += 1
        print(f"Enqueue {x} at idx {self.rear}: {self.buf}")

    def dequeue(self):
        if self.size == 0:
            print("Queue Underflow!")
            return None
        val = self.buf[self.front]
        self.buf[self.front] = None
        self.front = (self.front + 1) % self.cap
        self.size -= 1
        print(f"Dequeue {val}: front={self.front}, buf={self.buf}")
        return val

if __name__ == "__main__":
    q = CircularQueue(4)
    for v in [10, 20, 30]:
        q.enqueue(v)
    q.dequeue()
    q.enqueue(40)
    q.enqueue(50)
`,
  },
  graph: {
    title: 'Dijkstra Shortest Path (Python)',
    watches: ['dist', 'curr'],
    code: `def dijkstra(graph, start):
    dist = {node: 999 for node in graph}
    dist[start] = 0
    visited = []
    while len(visited) < len(graph):
        curr = min((n for n in graph if n not in visited), key=lambda n: dist[n])
        visited.append(curr)
        for nb, w in graph[curr]:
            if dist[curr] + w < dist[nb]:
                dist[nb] = dist[curr] + w
    return dist

if __name__ == "__main__":
    g = {
        "A": [("B", 4), ("C", 2)],
        "B": [("C", 1), ("D", 5)],
        "C": [("D", 3), ("E", 8)],
        "D": [("E", 2), ("F", 6)],
        "E": [("F", 2)],
        "F": [],
    }
    print("Shortest Paths:", dijkstra(g, "A"))
`,
  },
  tree: {
    title: 'BST Insertion & Inorder Traversal',
    watches: ['node.val', 'order'],
    code: `class TreeNode:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None

def insert(root, val):
    if root is None:
        return TreeNode(val)
    if val < root.val:
        root.left = insert(root.left, val)
    else:
        root.right = insert(root.right, val)
    return root

def inorder(node, order):
    if node is None:
        return
    inorder(node.left, order)
    order.append(node.val)
    inorder(node.right, order)

if __name__ == "__main__":
    root = None
    for v in [40, 20, 60, 10, 30, 50, 70]:
        root = insert(root, v)
    order = []
    inorder(root, order)
    print("Inorder:", order)
`,
  },
  avl: {
    title: 'AVL Tree Right Rotation (Python)',
    watches: ['root.val', 'bf'],
    code: `class AVLNode:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None
        self.height = 1

def height(n):
    return n.height if n else 0

def right_rotate(y):
    x = y.left
    t2 = x.right
    x.right = y
    y.left = t2
    y.height = 1 + max(height(y.left), height(y.right))
    x.height = 1 + max(height(x.left), height(x.right))
    return x

if __name__ == "__main__":
    root = AVLNode(30)
    root.left = AVLNode(20)
    root.left.left = AVLNode(10)
    root.left.height = 2
    root.height = 3
    bf = height(root.left) - height(root.right)
    print(f"Before rotation: root={root.val}, BF={bf}")
    root = right_rotate(root)
    print(f"After LL Right Rotation: root={root.val}, left={root.left.val}, right={root.right.val}")
`,
  },
  hanoi: {
    title: 'Tower of Hanoi Recursion',
    watches: ['n', 'src', 'dst'],
    code: `def hanoi(n, src, dst, aux, moves):
    if n == 0:
        return
    hanoi(n - 1, src, aux, dst, moves)
    moves.append(f"Disk {n}: {src} -> {dst}")
    hanoi(n - 1, aux, dst, src, moves)

if __name__ == "__main__":
    moves = []
    hanoi(3, "A", "C", "B", moves)
    for m in moves:
        print(m)
`,
  },
  knapsack: {
    title: '0/1 Knapsack Dynamic Programming',
    watches: ['i', 'cap', 'dp[i][cap]'],
    code: `def knapsack(weights, values, capacity):
    n = len(weights)
    dp = [[0] * (capacity + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        for cap in range(1, capacity + 1):
            if weights[i - 1] <= cap:
                dp[i][cap] = max(values[i - 1] + dp[i - 1][cap - weights[i - 1]], dp[i - 1][cap])
            else:
                dp[i][cap] = dp[i - 1][cap]
    return dp[n][capacity]

if __name__ == "__main__":
    print("Max Value:", knapsack([1, 3, 4, 5], [1, 4, 5, 7], 7))
`,
  },
};

export const GraphTreeDpLab: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);
  const [section, setSection] = useState<SectionId>('stack');

  // Interactive Stack state
  const stackCapacity = 6;
  const [stackItems, setStackItems] = useState<number[]>([10, 20, 30]);
  const [stackInput, setStackInput] = useState('40');
  const [stackNotice, setStackNotice] = useState<{ kind: 'info' | 'error'; text: string }>({
    kind: 'info',
    text: 'Stack initialized with 3 elements (LIFO — Last In, First Out).',
  });

  // Interactive Queue / Circular Queue state
  const queueCapacity = 6;
  const [queueMode, setQueueMode] = useState<'linear' | 'circular'>('circular');
  const [queueBuf, setQueueBuf] = useState<(number | null)[]>([10, 20, 30, null, null, null]);
  const [qFront, setQFront] = useState(0);
  const [qRear, setQRear] = useState(2);
  const [qCount, setQCount] = useState(3);
  const [queueInput, setQueueInput] = useState('40');
  const [queueNotice, setQueueNotice] = useState<{ kind: 'info' | 'error'; text: string }>({
    kind: 'info',
    text: 'Circular Queue ready (FIFO — First In, First Out).',
  });

  // Graph state (+ Directed / Undirected toggle & Adjacency view)
  const [graphAlgo, setGraphAlgo] = useState<GraphAlgo>('dijkstra');
  const [graphStep, setGraphStep] = useState(0);
  const [graphDirected, setGraphDirected] = useState(false);

  // Tree state
  const [bstInput, setBstInput] = useState('40, 20, 60, 10, 30, 50, 70');
  const [treeMode, setTreeMode] = useState<TreeTraversalType>('inorder');
  const [treeStep, setTreeStep] = useState(0);

  // AVL Rotation state
  const [avlDemoId, setAvlDemoId] = useState<'LL' | 'RR' | 'LR' | 'RL'>('LL');
  const [avlRotated, setAvlRotated] = useState(false);

  // Hanoi state
  const [hanoiDisks, setHanoiDisks] = useState(3);
  const [hanoiStep, setHanoiStep] = useState(0);

  // Knapsack state
  const [knapStep, setKnapStep] = useState(0);
  const weights = [1, 3, 4, 5];
  const values = [1, 4, 5, 7];
  const capacity = 7;

  const graphSteps = useMemo(() => generateGraphSteps(graphAlgo, 'A'), [graphAlgo]);
  const curGraph = graphSteps[Math.min(graphStep, graphSteps.length - 1)] ?? graphSteps[0];

  const adjacencyData = useMemo(() => {
    const ids = SAMPLE_GRAPH_NODES.map((n) => n.id);
    const list: Record<string, string[]> = {};
    for (const id of ids) list[id] = [];
    const matrix: number[][] = ids.map(() => ids.map(() => 0));
    for (const e of SAMPLE_GRAPH_EDGES) {
      const ui = ids.indexOf(e.from);
      const vi = ids.indexOf(e.to);
      if (ui >= 0 && vi >= 0) {
        matrix[ui][vi] = e.weight;
        list[e.from].push(`${e.to}(${e.weight})`);
        if (!graphDirected) {
          matrix[vi][ui] = e.weight;
          list[e.to].push(`${e.from}(${e.weight})`);
        }
      }
    }
    return { ids, list, matrix };
  }, [graphDirected]);

  const bstNums = useMemo(() => {
    const nums = bstInput
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n))
      .slice(0, 11);
    return nums.length ? nums : [40, 20, 60, 10, 30, 50, 70];
  }, [bstInput]);
  const bstRoot = useMemo(() => buildBstFromValues(bstNums), [bstNums]);
  const positionedTree = useMemo(() => {
    const out: PositionedTreeNode[] = [];
    layoutBinaryTree(bstRoot, 300, 36, 125, out);
    return out;
  }, [bstRoot]);
  const treeSteps = useMemo(() => generateTreeTraversalSteps(bstRoot, treeMode), [bstRoot, treeMode]);
  const curTree = treeSteps[Math.min(treeStep, treeSteps.length - 1)] ?? treeSteps[0];

  const activeAvlDemo = AVL_DEMOS.find((d) => d.id === avlDemoId) ?? AVL_DEMOS[0];
  const positionedAvl = useMemo(() => {
    const out: PositionedTreeNode[] = [];
    layoutAvlTree(avlRotated ? activeAvlDemo.after : activeAvlDemo.before, 260, 40, 105, out);
    return out;
  }, [activeAvlDemo, avlRotated]);

  const hanoiSteps = useMemo(() => generateHanoiSteps(hanoiDisks), [hanoiDisks]);
  const curHanoi = hanoiSteps[Math.min(hanoiStep, hanoiSteps.length - 1)] ?? hanoiSteps[0];

  const knapSteps = useMemo(() => generateKnapsackSteps(weights, values, capacity), []);
  const curKnap = knapSteps[Math.min(knapStep, knapSteps.length - 1)] ?? knapSteps[0];

  const preset = TRACE_PRESETS[section];

  // Stack handlers
  const handleStackPush = () => {
    const v = Number(stackInput);
    if (!Number.isFinite(v)) return;
    if (stackItems.length >= stackCapacity) {
      setStackNotice({
        kind: 'error',
        text: `Stack Overflow! Capacity (${stackCapacity}) reached — cannot push ${v}.`,
      });
      return;
    }
    setStackItems((prev) => [...prev, v]);
    setStackInput(String(v + 10));
    setStackNotice({ kind: 'info', text: `PUSH(${v}) succeeded. TOP moved to index ${stackItems.length}.` });
  };

  const handleStackPop = () => {
    if (stackItems.length === 0) {
      setStackNotice({ kind: 'error', text: 'Stack Underflow! Cannot pop from an empty stack.' });
      return;
    }
    const popped = stackItems[stackItems.length - 1];
    setStackItems((prev) => prev.slice(0, -1));
    setStackNotice({
      kind: 'info',
      text: `POP() removed ${popped}. New TOP index is ${stackItems.length - 2}.`,
    });
  };

  const handleStackPeek = () => {
    if (stackItems.length === 0) {
      setStackNotice({ kind: 'error', text: 'Stack is empty — PEEK returns NULL.' });
      return;
    }
    setStackNotice({
      kind: 'info',
      text: `PEEK() = ${stackItems[stackItems.length - 1]} at TOP index ${stackItems.length - 1}.`,
    });
  };

  // Queue handlers
  const handleQueueEnqueue = () => {
    const v = Number(queueInput);
    if (!Number.isFinite(v)) return;
    if (queueMode === 'linear') {
      if (qRear >= queueCapacity - 1) {
        setQueueNotice({
          kind: 'error',
          text: `Linear Queue Overflow! Rear reached index ${queueCapacity - 1} (switch to Circular Queue to reuse freed front slots!).`,
        });
        return;
      }
      const nextRear = qCount === 0 ? 0 : qRear + 1;
      const nextBuf = [...queueBuf];
      nextBuf[nextRear] = v;
      setQueueBuf(nextBuf);
      if (qCount === 0) setQFront(0);
      setQRear(nextRear);
      setQCount((c) => c + 1);
      setQueueInput(String(v + 10));
      setQueueNotice({ kind: 'info', text: `ENQUEUE(${v}) inserted at REAR index ${nextRear}.` });
    } else {
      if (qCount >= queueCapacity) {
        setQueueNotice({
          kind: 'error',
          text: `Circular Queue Overflow! All ${queueCapacity} slots are occupied.`,
        });
        return;
      }
      const nextRear = qCount === 0 ? qFront : (qRear + 1) % queueCapacity;
      const nextBuf = [...queueBuf];
      nextBuf[nextRear] = v;
      setQueueBuf(nextBuf);
      setQRear(nextRear);
      setQCount((c) => c + 1);
      setQueueInput(String(v + 10));
      setQueueNotice({
        kind: 'info',
        text: `ENQUEUE(${v}) placed at REAR = (${qRear} + 1) % ${queueCapacity} = ${nextRear}.`,
      });
    }
  };

  const handleQueueDequeue = () => {
    if (qCount === 0) {
      setQueueNotice({ kind: 'error', text: 'Queue Underflow! Cannot dequeue from an empty queue.' });
      return;
    }
    const removed = queueBuf[qFront];
    const nextBuf = [...queueBuf];
    nextBuf[qFront] = null;
    const nextCount = qCount - 1;
    const nextFront =
      queueMode === 'circular'
        ? (qFront + 1) % queueCapacity
        : nextCount === 0
          ? 0
          : qFront + 1;
    setQueueBuf(nextBuf);
    setQFront(nextFront);
    if (nextCount === 0 && queueMode === 'linear') setQRear(-1);
    setQCount(nextCount);
    setQueueNotice({
      kind: 'info',
      text: `DEQUEUE() removed ${removed}. FRONT advanced to index ${nextFront}.`,
    });
  };

  const handleResetQueue = (mode: 'linear' | 'circular') => {
    setQueueMode(mode);
    setQueueBuf([10, 20, 30, null, null, null]);
    setQFront(0);
    setQRear(2);
    setQCount(3);
    setQueueNotice({
      kind: 'info',
      text: `${mode === 'circular' ? 'Circular' : 'Linear'} Queue reset with [10, 20, 30].`,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Data Structures, AVL Trees, Graphs &amp; DP Explorer
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Interactive Stack (Overflow/Underflow), Circular Queue, Graphs (Matrix/List), BST, AVL Rotations (LL/RR/LR/RL), Tower of Hanoi, and 0/1 Knapsack DP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#111827]">
            {(
              [
                ['stack', 'Stack'],
                ['queue', 'Queue / Circular'],
                ['graph', 'Graphs'],
                ['tree', 'Trees & BST'],
                ['avl', 'AVL Rotations'],
                ['hanoi', 'Tower of Hanoi'],
                ['knapsack', '0/1 Knapsack DP'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                  section === id
                    ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              loadCustomCode(
                preset.title,
                'python',
                [{ name: 'main.py', content: preset.code }],
                preset.watches
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Trace in Code Visualizer</span>
          </button>
        </div>
      </div>

      {/* INTERACTIVE STACK VISUALIZER */}
      {section === 'stack' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                aria-label="Stack Push Value"
                value={stackInput}
                onChange={(e) => setStackInput(e.target.value)}
                className="w-24 px-2.5 py-1.5 rounded-md font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
              <button
                type="button"
                onClick={handleStackPush}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Push</span>
              </button>
              <button
                type="button"
                onClick={handleStackPop}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Pop</span>
              </button>
              <button
                type="button"
                onClick={handleStackPeek}
                className="px-3 py-1.5 rounded-md text-xs font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300"
              >
                Peek
              </button>
              <button
                type="button"
                onClick={() => {
                  setStackItems([10, 20, 30]);
                  setStackNotice({ kind: 'info', text: 'Stack reset to [10, 20, 30].' });
                }}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
                aria-label="Reset Stack"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-xs font-mono text-slate-500">
              Size: <strong className="text-slate-900 dark:text-slate-100">{stackItems.length} / {stackCapacity}</strong> · TOP:{' '}
              <strong className="text-cyan-600 dark:text-cyan-400">{stackItems.length - 1}</strong>
            </div>
          </div>

          <div
            className={`px-3 py-2 rounded-md text-xs font-mono border ${
              stackNotice.kind === 'error'
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold'
                : 'bg-slate-50 dark:bg-[#0B0F19] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {stackNotice.text}
          </div>

          <div className="flex flex-col items-center justify-center p-6 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
            <div className="w-64 border-x-2 border-b-2 border-slate-400 dark:border-slate-600 rounded-b-lg p-2 flex flex-col-reverse gap-1.5 min-h-[260px]">
              {Array.from({ length: stackCapacity }, (_, idx) => {
                const val = stackItems[idx];
                const isTop = idx === stackItems.length - 1;
                return (
                  <div
                    key={idx}
                    className={`h-9 rounded px-3 flex items-center justify-between font-mono text-xs transition-all ${
                      val !== undefined
                        ? isTop
                          ? 'bg-violet-600 text-white font-bold ring-2 ring-cyan-400'
                          : 'bg-[#131B2E] text-slate-100 border border-slate-700'
                        : 'border border-dashed border-slate-300 dark:border-slate-800 text-slate-400'
                    }`}
                  >
                    <span>[{idx}]</span>
                    <span>{val !== undefined ? val : 'empty'}</span>
                    <span className="text-[10px] text-cyan-300">{isTop ? '← TOP' : ''}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE QUEUE & CIRCULAR QUEUE */}
      {section === 'queue' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#111827]">
                <button
                  type="button"
                  onClick={() => handleResetQueue('linear')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    queueMode === 'linear' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Linear Queue
                </button>
                <button
                  type="button"
                  onClick={() => handleResetQueue('circular')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    queueMode === 'circular' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Circular Queue
                </button>
              </div>

              <input
                type="number"
                aria-label="Queue Enqueue Value"
                value={queueInput}
                onChange={(e) => setQueueInput(e.target.value)}
                className="w-24 px-2.5 py-1.5 rounded-md font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
              <button
                type="button"
                onClick={handleQueueEnqueue}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Enqueue</span>
              </button>
              <button
                type="button"
                onClick={handleQueueDequeue}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Dequeue</span>
              </button>
            </div>

            <div className="text-xs font-mono text-slate-500">
              FRONT: <strong className="text-cyan-600 dark:text-cyan-400">{qCount > 0 ? qFront : '—'}</strong> · REAR:{' '}
              <strong className="text-violet-600 dark:text-violet-400">{qCount > 0 ? qRear : '—'}</strong> · Count:{' '}
              <strong>{qCount}/{queueCapacity}</strong>
            </div>
          </div>

          <div
            className={`px-3 py-2 rounded-md text-xs font-mono border ${
              queueNotice.kind === 'error'
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold'
                : 'bg-slate-50 dark:bg-[#0B0F19] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {queueNotice.text}
          </div>

          <div className="p-6 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-center gap-3">
            {queueBuf.map((val, idx) => {
              const isFront = qCount > 0 && idx === qFront;
              const isRear = qCount > 0 && idx === qRear;
              return (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <div className="h-4 text-[10px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                    {isFront && isRear ? 'FRONT & REAR' : isFront ? 'FRONT ↓' : isRear ? 'REAR ↓' : ''}
                  </div>
                  <div
                    className={`w-20 h-16 rounded-lg border-2 flex flex-col items-center justify-center font-mono ${
                      val !== null
                        ? isFront
                          ? 'bg-cyan-600/20 border-cyan-400 text-slate-900 dark:text-white'
                          : isRear
                            ? 'bg-violet-600/25 border-violet-500 text-slate-900 dark:text-white'
                            : 'bg-white dark:bg-[#131B2E] border-slate-600 text-slate-900 dark:text-slate-100'
                        : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400'
                    }`}
                  >
                    <span className="text-[10px] text-slate-500">idx {idx}</span>
                    <span className="text-base font-bold">{val !== null ? val : '—'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* INTERACTIVE GRAPH VISUALIZER (+ Directed/Undirected & Adjacency Matrix/List) */}
      {section === 'graph' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['bfs', 'BFS'],
                  ['dfs', 'DFS'],
                  ['dijkstra', 'Dijkstra'],
                  ['prim', "Prim's MST"],
                  ['toposort', 'Topological Sort'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setGraphAlgo(id);
                    setGraphStep(0);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                    graphAlgo === id
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setGraphDirected((d) => !d)}
                className="px-2.5 py-1 rounded-md text-xs font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200"
              >
                Mode: <strong className="text-cyan-600 dark:text-cyan-400">{graphDirected ? 'Directed' : 'Undirected'}</strong>
              </button>
              <div className="text-xs font-mono text-slate-500">
                Order: <strong className="text-cyan-600 dark:text-cyan-400">{curGraph.order.join(' → ') || '—'}</strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-slate-50 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center">
              <svg viewBox="0 0 590 250" className="w-full max-w-[590px] h-64">
                <defs>
                  <marker id="g-dir-arrow" markerWidth="8" markerHeight="8" refX="26" refY="3.5" orient="auto">
                    <path d="M0,0 L7,3.5 L0,7 Z" fill="#22d3ee" />
                  </marker>
                </defs>
                {SAMPLE_GRAPH_EDGES.map((e, idx) => {
                  const u = SAMPLE_GRAPH_NODES.find((n) => n.id === e.from)!;
                  const v = SAMPLE_GRAPH_NODES.find((n) => n.id === e.to)!;
                  const isHi = curGraph.highlightedEdges.some(
                    (he) =>
                      (he.from === e.from && he.to === e.to) ||
                      (!graphDirected && graphAlgo !== 'toposort' && he.from === e.to && he.to === e.from)
                  );
                  const mx = (u.x + v.x) / 2;
                  const my = (u.y + v.y) / 2;
                  return (
                    <g key={idx}>
                      <line
                        x1={u.x}
                        y1={u.y}
                        x2={v.x}
                        y2={v.y}
                        stroke={isHi ? '#22d3ee' : '#475569'}
                        strokeWidth={isHi ? 3.5 : 1.75}
                        opacity={isHi ? 1 : 0.65}
                        markerEnd={graphDirected || graphAlgo === 'toposort' ? 'url(#g-dir-arrow)' : undefined}
                      />
                      <rect
                        x={mx - 11}
                        y={my - 9}
                        width={22}
                        height={18}
                        rx={4}
                        fill="#0F1524"
                        stroke={isHi ? '#22d3ee' : '#334155'}
                      />
                      <text
                        x={mx}
                        y={my + 4}
                        textAnchor="middle"
                        fontSize={11}
                        fontFamily="JetBrains Mono, monospace"
                        fill={isHi ? '#67e8f9' : '#cbd5e1'}
                      >
                        {e.weight}
                      </text>
                    </g>
                  );
                })}
                {SAMPLE_GRAPH_NODES.map((n) => {
                  const isActive = curGraph.activeNode === n.id;
                  const isVisited = curGraph.visited.includes(n.id);
                  const isFrontier = curGraph.frontier.includes(n.id);
                  return (
                    <g key={n.id}>
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={22}
                        fill={
                          isActive
                            ? '#7c3aed'
                            : isVisited
                              ? '#0f766e'
                              : isFrontier
                                ? '#1d4ed8'
                                : '#1e293b'
                        }
                        stroke={isActive ? '#c4b5fd' : isVisited ? '#2dd4bf' : '#64748b'}
                        strokeWidth={isActive ? 3 : 2}
                      />
                      <text
                        x={n.x}
                        y={n.y + 5}
                        textAnchor="middle"
                        fontSize={14}
                        fontWeight="bold"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#ffffff"
                      >
                        {n.id}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="space-y-3 text-xs font-mono">
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="font-sans font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Visited / Frontier
                </div>
                <div className="text-emerald-600 dark:text-emerald-400">
                  Visited: [{curGraph.visited.join(', ') || 'none'}]
                </div>
                <div className="text-violet-600 dark:text-violet-300 mt-1">
                  Frontier: [{curGraph.frontier.join(', ') || 'empty'}]
                </div>
              </div>

              {/* Adjacency List */}
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="font-sans font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Adjacency List ({graphDirected ? 'Directed' : 'Undirected'})
                </div>
                <div className="space-y-0.5 text-[11px]">
                  {adjacencyData.ids.map((id) => (
                    <div key={id}>
                      <strong className="text-cyan-600 dark:text-cyan-400">{id}</strong>:{' '}
                      [{adjacencyData.list[id].join(', ') || '∅'}]
                    </div>
                  ))}
                </div>
              </div>

              {/* Adjacency Matrix */}
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] overflow-x-auto">
                <div className="font-sans font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Adjacency Matrix (Weights)
                </div>
                <table className="w-full text-center text-[10px] border-collapse">
                  <thead>
                    <tr className="text-slate-500">
                      <th />
                      {adjacencyData.ids.map((id) => (
                        <th key={id} className="px-1">{id}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {adjacencyData.matrix.map((row, ri) => (
                      <tr key={adjacencyData.ids[ri]}>
                        <td className="font-bold text-slate-500 pr-1">{adjacencyData.ids[ri]}</td>
                        {row.map((w, ci) => (
                          <td
                            key={ci}
                            className={`px-1 py-0.5 ${w > 0 ? 'text-cyan-600 dark:text-cyan-300 font-bold' : 'text-slate-500/50'}`}
                          >
                            {w}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
              <span className="font-semibold text-violet-600 dark:text-cyan-400 mr-2 tabular-nums">
                Step {Math.min(graphStep, graphSteps.length - 1) + 1} / {graphSteps.length}
              </span>
              {curGraph.note}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGraphStep((s) => Math.max(0, s - 1))}
                disabled={graphStep === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setGraphStep((s) => Math.min(graphSteps.length - 1, s + 1))}
                disabled={graphStep >= graphSteps.length - 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setGraphStep(0)}
                aria-label="Reset graph traversal"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE BST & TREE TRAVERSAL VISUALIZER */}
      {section === 'tree' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['inorder', 'Inorder (L-N-R)'],
                  ['preorder', 'Preorder (N-L-R)'],
                  ['postorder', 'Postorder (L-R-N)'],
                  ['levelorder', 'Level Order (BFS)'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTreeMode(id);
                    setTreeStep(0);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                    treeMode === id
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>BST Values:</span>
              <input
                type="text"
                value={bstInput}
                onChange={(e) => {
                  setBstInput(e.target.value);
                  setTreeStep(0);
                }}
                className="w-52 px-2.5 py-1.5 rounded font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center">
            <svg viewBox="0 0 600 240" className="w-full max-w-[600px] h-60">
              {positionedTree.map((n, idx) =>
                n.parentX !== undefined && n.parentY !== undefined ? (
                  <line
                    key={`e-${idx}`}
                    x1={n.parentX}
                    y1={n.parentY}
                    x2={n.x}
                    y2={n.y}
                    stroke="#475569"
                    strokeWidth={2}
                  />
                ) : null
              )}
              {positionedTree.map((n, idx) => {
                const isActive = curTree.activeVal === n.val;
                const isVisited = curTree.visited.includes(n.val);
                return (
                  <g key={`n-${idx}`}>
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={20}
                      fill={isActive ? '#7c3aed' : isVisited ? '#0e7490' : '#1e293b'}
                      stroke={isActive ? '#c4b5fd' : isVisited ? '#22d3ee' : '#64748b'}
                      strokeWidth={isActive ? 3 : 2}
                    />
                    <text
                      x={n.x}
                      y={n.y + 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#ffffff"
                    >
                      {n.val}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
              <span className="font-semibold text-violet-600 dark:text-cyan-400 mr-2">
                Visited: [{curTree.visited.join(', ') || '—'}]
              </span>
              · {curTree.note}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTreeStep((s) => Math.max(0, s - 1))}
                disabled={treeStep === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setTreeStep((s) => Math.min(treeSteps.length - 1, s + 1))}
                disabled={treeStep >= treeSteps.length - 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTreeStep(0)}
                aria-label="Reset tree traversal"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AVL TREE ROTATIONS (LL, RR, LR, RL) */}
      {section === 'avl' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {AVL_DEMOS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setAvlDemoId(d.id);
                    setAvlRotated(false);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                    avlDemoId === d.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAvlRotated((r) => !r)}
              className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
            >
              {avlRotated ? 'Show Unbalanced Tree (Before)' : `Apply ${activeAvlDemo.id} Rotation`}
            </button>
          </div>

          <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 text-xs font-mono">
            <span className="text-violet-600 dark:text-cyan-400 font-bold mr-2">
              Inserted Sequence: [{activeAvlDemo.insertedKeys.join(' → ')}]
            </span>
            <span>{avlRotated ? activeAvlDemo.rotationDesc : activeAvlDemo.imbalanceDesc}</span>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center">
            <svg viewBox="0 0 520 220" className="w-full max-w-[520px] h-56">
              {positionedAvl.map((n, idx) =>
                n.parentX !== undefined && n.parentY !== undefined ? (
                  <line
                    key={`ae-${idx}`}
                    x1={n.parentX}
                    y1={n.parentY}
                    x2={n.x}
                    y2={n.y}
                    stroke="#475569"
                    strokeWidth={2}
                  />
                ) : null
              )}
              {positionedAvl.map((n, idx) => {
                const unbalanced = Math.abs(n.bf ?? 0) > 1;
                return (
                  <g key={`an-${idx}`}>
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={22}
                      fill={unbalanced ? '#991b1b' : avlRotated ? '#065f46' : '#1e293b'}
                      stroke={unbalanced ? '#f87171' : avlRotated ? '#34d399' : '#64748b'}
                      strokeWidth={2.5}
                    />
                    <text
                      x={n.x}
                      y={n.y + 4}
                      textAnchor="middle"
                      fontSize={13}
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#ffffff"
                    >
                      {n.val}
                    </text>
                    <text
                      x={n.x + 30}
                      y={n.y - 10}
                      fontSize={10.5}
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                      fill={unbalanced ? '#fb7185' : '#22d3ee'}
                    >
                      BF={n.bf! > 0 ? `+${n.bf}` : n.bf}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* TOWER OF HANOI */}
      {section === 'hanoi' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex items-center justify-between text-xs">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Tower of Hanoi — Recursive Peg Moves (2ⁿ − 1 = {Math.pow(2, hanoiDisks) - 1} moves)
            </div>
            <label className="inline-flex items-center gap-2 font-mono">
              <span>Disks:</span>
              <select
                value={hanoiDisks}
                onChange={(e) => {
                  setHanoiDisks(Number(e.target.value));
                  setHanoiStep(0);
                }}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} Disks
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-6 p-6 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
            {(['A', 'B', 'C'] as const).map((pegLabel, pegIdx) => (
              <div key={pegLabel} className="flex flex-col items-center">
                <div className="h-44 w-full flex flex-col-reverse items-center justify-start gap-1.5 pb-2 border-b-4 border-slate-400 dark:border-slate-600 relative">
                  <div className="absolute bottom-0 w-1.5 h-40 bg-slate-300 dark:bg-slate-700 rounded-t" />
                  {curHanoi.pegs[pegIdx].map((disk) => (
                    <div
                      key={disk}
                      style={{ width: `${30 + disk * 14}%` }}
                      className={`relative z-10 h-6 rounded font-mono text-[11px] font-bold flex items-center justify-center transition-all ${
                        curHanoi.movedDisk === disk
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-violet-600 text-white'
                      }`}
                    >
                      D{disk}
                    </div>
                  ))}
                </div>
                <span className="mt-2 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Peg {pegLabel}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
              <span className="font-semibold text-violet-600 dark:text-cyan-400 mr-2 tabular-nums">
                Move {Math.min(hanoiStep, hanoiSteps.length - 1)} / {hanoiSteps.length - 1}
              </span>
              {curHanoi.note}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHanoiStep((s) => Math.max(0, s - 1))}
                disabled={hanoiStep === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setHanoiStep((s) => Math.min(hanoiSteps.length - 1, s + 1))}
                disabled={hanoiStep >= hanoiSteps.length - 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHanoiStep(0)}
                aria-label="Reset Tower of Hanoi"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 0/1 KNAPSACK DP TABLE */}
      {section === 'knapsack' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
            Items (weight, value): {weights.map((w, i) => `Item${i + 1}(w=${w}, v=${values[i]})`).join(' · ')} · Capacity = {capacity}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse font-mono text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2 text-left">Item \ Cap</th>
                  {Array.from({ length: capacity + 1 }, (_, c) => (
                    <th key={c} className="py-2 px-2">
                      W={c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {curKnap.table.map((rowVals, rIdx) => (
                  <tr key={rIdx}>
                    <td className="py-2 px-2 text-left font-semibold text-slate-700 dark:text-slate-300">
                      {rIdx === 0 ? '0 (none)' : `Item ${rIdx} (w=${weights[rIdx - 1]}, v=${values[rIdx - 1]})`}
                    </td>
                    {rowVals.map((cell, cIdx) => {
                      const isActive = curKnap.row === rIdx && curKnap.col === cIdx;
                      return (
                        <td
                          key={cIdx}
                          className={`py-2 px-2 border border-slate-200/70 dark:border-slate-800 tabular-nums ${
                            isActive
                              ? 'bg-violet-600 text-white font-bold'
                              : cell > 0
                                ? 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-semibold'
                                : 'text-slate-500'
                          }`}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
              <span className="font-semibold text-violet-600 dark:text-cyan-400 mr-2 tabular-nums">
                Step {Math.min(knapStep, knapSteps.length - 1) + 1} / {knapSteps.length}
              </span>
              {curKnap.note}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setKnapStep((s) => Math.max(0, s - 1))}
                disabled={knapStep === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setKnapStep((s) => Math.min(knapSteps.length - 1, s + 1))}
                disabled={knapStep >= knapSteps.length - 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setKnapStep(knapSteps.length - 1)}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700"
              >
                Fill All
              </button>
              <button
                type="button"
                onClick={() => setKnapStep(0)}
                aria-label="Reset knapsack table"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
