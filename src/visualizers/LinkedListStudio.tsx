import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  createInitialLinkedList,
  executeLinkedListOp,
  type LLMemoryNode,
  type LLOperationStep,
  type LinkedListOpType,
  type LinkedListState,
} from '../engine/linkedListEngine';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

const OPERATIONS: { id: LinkedListOpType; label: string; category: string }[] = [
  { id: 'insert_begin', label: '1. Insert at Beginning (7-Step)', category: 'Insert' },
  { id: 'insert_end', label: '2. Insert at End', category: 'Insert' },
  { id: 'insert_pos', label: '3. Insert at Position', category: 'Insert' },
  { id: 'delete_begin', label: '4. Delete at Beginning', category: 'Delete' },
  { id: 'delete_end', label: '5. Delete at End', category: 'Delete' },
  { id: 'delete_pos', label: '6. Delete at Position', category: 'Delete' },
  { id: 'search', label: '7. Search Element', category: 'Traverse' },
  { id: 'reverse', label: '8. Reverse Linked List', category: 'Transform' },
  { id: 'find_middle', label: '9. Find Middle Node (Slow/Fast)', category: 'Two-Pointer' },
  { id: 'detect_loop', label: '10. Detect Loop (Floyd Cycle)', category: 'Two-Pointer' },
  { id: 'remove_duplicates', label: '11. Remove Duplicates', category: 'Transform' },
  { id: 'kth_from_end', label: '12. Kth Node from End', category: 'Two-Pointer' },
  { id: 'swap_nodes', label: '13. Swap Two Nodes', category: 'Transform' },
  { id: 'merge_sorted', label: '14. Merge Two Sorted Lists', category: 'Transform' },
];

const REAL_LINKED_LIST_PYTHON = `class Node:
    def __init__(self, data):
        self.data = data
        self.next = None

def insert_beginning(head, value):
    new_node = Node(value)
    new_node.next = head
    return new_node

def reverse_list(head):
    prev = None
    curr = head
    while curr is not None:
        nxt = curr.next
        curr.next = prev
        prev = curr
        curr = nxt
    return prev

def print_list(head):
    curr = head
    vals = []
    while curr is not None:
        vals.append(str(curr.data))
        curr = curr.next
    print(" -> ".join(vals) + " -> NULL")

if __name__ == "__main__":
    head = None
    for v in [40, 30, 20, 10]:
        head = insert_beginning(head, v)
    print("Initial List:")
    print_list(head)
    head = insert_beginning(head, 5)
    print("After Insert at Beginning (5):")
    print_list(head)
    head = reverse_list(head)
    print("After Reverse:")
    print_list(head)
`;

function buildInitialStep(state: LinkedListState): LLOperationStep {
  const chainOrder: number[] = [];
  const byAddr = new Map(state.nodes.map((n) => [n.address, n]));
  let curr = state.headAddr;
  const seen = new Set<number>();
  while (curr !== null && !seen.has(curr)) {
    const node = byAddr.get(curr);
    if (!node) break;
    seen.add(curr);
    chainOrder.push(curr);
    curr = node.nextAddr;
  }
  const tailAddr = chainOrder.length > 0 ? chainOrder[chainOrder.length - 1] : null;
  return {
    stepNumber: 1,
    operation: 'Initial Linked List',
    variable: 'HEAD',
    explanation: `Linked list initialized with ${chainOrder.length} node(s). Click any node to inspect its memory address and pointer fields.`,
    why: 'Each node occupies a separate block in Heap Memory and links to the next node via its next pointer.',
    headAddr: state.headAddr,
    tailAddr,
    pointers: { HEAD: state.headAddr, TAIL: tailAddr },
    nodes: state.nodes,
    chainOrder,
    loopTargetAddr: state.loopTargetAddr,
    foundAddr: null,
  };
}

export const LinkedListStudio: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);

  const [listState, setListState] = useState<LinkedListState>(() =>
    createInitialLinkedList([10, 20, 30, 40])
  );
  const [steps, setSteps] = useState<LLOperationStep[]>(() => [
    buildInitialStep(createInitialLinkedList([10, 20, 30, 40])),
  ]);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [selectedOp, setSelectedOp] = useState<LinkedListOpType>('insert_begin');
  const [valInput, setValInput] = useState('5');
  const [posInput, setPosInput] = useState('2');
  const [kInput, setKInput] = useState('2');
  const [swapAInput, setSwapAInput] = useState('10');
  const [swapBInput, setSwapBInput] = useState('30');
  const [mergeInput, setMergeInput] = useState('15, 25, 35');

  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [inspectedAddr, setInspectedAddr] = useState<number | null>(1001);

  const currentStep = steps[Math.min(stepIndex, steps.length - 1)] ?? steps[0];

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  const handleRunOp = () => {
    setIsPlaying(false);
    const mergeValues = mergeInput
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));

    const { steps: opSteps, nextState } = executeLinkedListOp(listState, selectedOp, {
      value: Number.isFinite(Number(valInput)) ? Number(valInput) : 5,
      position: Number.isFinite(Number(posInput)) ? Number(posInput) : 1,
      k: Number.isFinite(Number(kInput)) ? Number(kInput) : 2,
      swapA: Number.isFinite(Number(swapAInput)) ? Number(swapAInput) : 10,
      swapB: Number.isFinite(Number(swapBInput)) ? Number(swapBInput) : 30,
      mergeValues: mergeValues.length > 0 ? mergeValues : [15, 25, 35],
    });

    setListState(nextState);
    setSteps(opSteps);
    setStepIndex(0);
    if (opSteps[0]?.nodes.length) {
      setInspectedAddr(opSteps[0].headAddr ?? opSteps[0].nodes[0].address);
    }
  };

  const handleResetDefault = (values: number[]) => {
    setIsPlaying(false);
    const fresh = createInitialLinkedList(values);
    setListState(fresh);
    setSteps([buildInitialStep(fresh)]);
    setStepIndex(0);
    setInspectedAddr(fresh.headAddr);
    setZoom(1);
  };

  const handleGenerate50 = () => {
    const vals = Array.from({ length: 50 }, (_, i) => (i + 1) * 10);
    handleResetDefault(vals);
  };

  // Build ordered render list: reachable chain nodes + any detached active node (e.g., newly_created / deleting)
  const { chainNodes, detachedNodes, nodeMap } = useMemo(() => {
    const map = new Map<number, LLMemoryNode>();
    for (const n of currentStep.nodes) {
      map.set(n.address, n);
    }
    const inChain = new Set<number>(currentStep.chainOrder);
    const ordered: LLMemoryNode[] = [];
    for (const addr of currentStep.chainOrder) {
      const node = map.get(addr);
      if (node) ordered.push(node);
    }
    const detached = currentStep.nodes.filter(
      (n) => !inChain.has(n.address) && n.status !== 'deallocated'
    );
    return { chainNodes: ordered, detachedNodes: detached, nodeMap: map };
  }, [currentStep]);

  const pointersByAddr = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const [label, addr] of Object.entries(currentStep.pointers)) {
      if (addr !== null) {
        const list = map.get(addr) ?? [];
        if (!list.includes(label)) list.push(label);
        map.set(addr, list);
      }
    }
    return map;
  }, [currentStep.pointers]);

  const inspectedNode = useMemo(() => {
    if (inspectedAddr === null) return currentStep.nodes[0] ?? null;
    return nodeMap.get(inspectedAddr) ?? currentStep.nodes[0] ?? null;
  }, [inspectedAddr, nodeMap, currentStep.nodes]);

  const incomingRefs = useMemo(() => {
    if (!inspectedNode) return [];
    const refs: string[] = [];
    for (const [pName, addr] of Object.entries(currentStep.pointers)) {
      if (addr === inspectedNode.address) refs.push(`Stack ptr: ${pName}`);
    }
    for (const n of currentStep.nodes) {
      if (n.status !== 'deallocated' && n.nextAddr === inspectedNode.address) {
        refs.push(`${n.id} (@${n.address}).next`);
      }
    }
    return refs;
  }, [inspectedNode, currentStep]);

  // SVG Layout dimensions — NEVER crops or truncates any node (supports 50+ nodes seamlessly)
  const nodeW = 148;
  const nodeH = 74;
  const gapX = 48;
  const startX = 92;
  const chainY = detachedNodes.length > 0 ? 156 : 86;
  const totalChainCount = chainNodes.length;
  const svgWidth = Math.max(
    740,
    startX + Math.max(1, totalChainCount) * (nodeW + gapX) + 120
  );
  const svgHeight = detachedNodes.length > 0 ? 292 : 228;

  const renderSvgDiagram = () => (
    <div className="overflow-auto bg-slate-50 dark:bg-[#0B0F19] rounded-md border border-slate-200 dark:border-slate-800 p-2">
      <div
        style={{
          width: `${Math.round(svgWidth * zoom)}px`,
          height: `${Math.round(svgHeight * zoom)}px`,
        }}
      >
        <svg
          width={svgWidth * zoom}
          height={svgHeight * zoom}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block"
        >
          <defs>
            <marker
              id="ll-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0 L7,3.5 L0,7 Z" fill="#22d3ee" />
            </marker>
            <marker
              id="ll-arrow-loop"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0 L7,3.5 L0,7 Z" fill="#f59e0b" />
            </marker>
          </defs>

          {/* Detached newly created or deleting nodes (e.g., Step 1–4 of 7-step insertion) */}
          {detachedNodes.map((dn, idx) => {
            const dx = 92 + idx * (nodeW + 52);
            const dy = 24;
            const isSelected = inspectedNode?.address === dn.address;
            const badgeColor =
              dn.status === 'newly_created'
                ? '#10b981'
                : dn.status === 'deleting'
                  ? '#ef4444'
                  : '#8b5cf6';
            const ptrLabels = pointersByAddr.get(dn.address) ?? [];
            return (
              <g
                key={`detached-${dn.address}`}
                onClick={() => setInspectedAddr(dn.address)}
                className="cursor-pointer"
              >
                <text
                  x={dx}
                  y={dy - 6}
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="bold"
                  fill={badgeColor}
                >
                  {dn.status === 'newly_created'
                    ? 'NEW HEAP NODE'
                    : dn.status === 'deleting'
                      ? 'UNLINKED (DELETING)'
                      : 'DETACHED NODE'}
                  {ptrLabels.length ? ` [${ptrLabels.join(', ')}]` : ''}
                </text>
                <rect
                  x={dx}
                  y={dy}
                  width={nodeW}
                  height={nodeH}
                  rx={8}
                  fill="#131B2E"
                  stroke={isSelected ? '#22d3ee' : badgeColor}
                  strokeWidth={isSelected ? 3 : 2}
                />
                <line
                  x1={dx + 80}
                  y1={dy}
                  x2={dx + 80}
                  y2={dy + nodeH}
                  stroke="#334155"
                  strokeWidth={1.5}
                />
                <text
                  x={dx + 40}
                  y={dy + 20}
                  textAnchor="middle"
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#94a3b8"
                >
                  DATA
                </text>
                <text
                  x={dx + 40}
                  y={dy + 46}
                  textAnchor="middle"
                  fontSize={16}
                  fontWeight="bold"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#f8fafc"
                >
                  {dn.data}
                </text>
                <text
                  x={dx + 114}
                  y={dy + 20}
                  textAnchor="middle"
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#94a3b8"
                >
                  NEXT
                </text>
                <text
                  x={dx + 114}
                  y={dy + 44}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight="bold"
                  fontFamily="JetBrains Mono, monospace"
                  fill={dn.nextAddr !== null ? '#22d3ee' : '#f43f5e'}
                >
                  {dn.nextAddr !== null ? `@${dn.nextAddr}` : 'NULL'}
                </text>
                <text
                  x={dx + nodeW / 2}
                  y={dy + nodeH - 8}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#a78bfa"
                >
                  addr: {dn.address} (sim)
                </text>
              </g>
            );
          })}

          {/* HEAD Entry Arrow */}
          <g>
            <rect
              x={14}
              y={chainY + 20}
              width={56}
              height={28}
              rx={6}
              fill="#7c3aed"
            />
            <text
              x={42}
              y={chainY + 38}
              textAnchor="middle"
              fontSize={11}
              fontWeight="bold"
              fontFamily="JetBrains Mono, monospace"
              fill="#ffffff"
            >
              HEAD
            </text>
            <line
              x1={70}
              y1={chainY + 34}
              x2={startX - 4}
              y2={chainY + 34}
              stroke="#22d3ee"
              strokeWidth={2}
              markerEnd="url(#ll-arrow)"
            />
          </g>

          {chainNodes.length === 0 && (
            <g>
              <rect
                x={startX}
                y={chainY + 14}
                width={96}
                height={40}
                rx={8}
                fill="#1e293b"
                stroke="#f43f5e"
                strokeDasharray="4 3"
              />
              <text
                x={startX + 48}
                y={chainY + 39}
                textAnchor="middle"
                fontSize={13}
                fontWeight="bold"
                fontFamily="JetBrains Mono, monospace"
                fill="#fb7185"
              >
                NULL (Empty)
              </text>
            </g>
          )}

          {/* Complete Linked List Chain — EVERY node rendered */}
          {chainNodes.map((node, idx) => {
            const x = startX + idx * (nodeW + gapX);
            const y = chainY;
            const isSelected = inspectedNode?.address === node.address;
            const isFound = currentStep.foundAddr === node.address;
            const ptrs = pointersByAddr.get(node.address) ?? [];
            const isTail = currentStep.tailAddr === node.address;

            let borderStroke = '#475569';
            if (isSelected) borderStroke = '#22d3ee';
            else if (isFound || node.status === 'newly_created') borderStroke = '#10b981';
            else if (node.status === 'deleting') borderStroke = '#ef4444';
            else if (node.status === 'highlighted') borderStroke = '#a855f7';

            return (
              <g key={`chain-${node.address}`}>
                {/* Active pointer badges above node */}
                {ptrs.length > 0 && (
                  <text
                    x={x + nodeW / 2}
                    y={y - 10}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#22d3ee"
                  >
                    {ptrs.join(' · ')}
                  </text>
                )}

                {/* Node box (clickable for Memory Address Inspector) */}
                <g onClick={() => setInspectedAddr(node.address)} className="cursor-pointer">
                  <rect
                    x={x}
                    y={y}
                    width={nodeW}
                    height={nodeH}
                    rx={8}
                    fill={
                      node.status === 'highlighted'
                        ? '#2e1065'
                        : node.status === 'newly_created'
                          ? '#064e3b'
                          : node.status === 'deleting'
                            ? '#450a0a'
                            : '#131B2E'
                    }
                    stroke={borderStroke}
                    strokeWidth={isSelected || node.status !== 'allocated' ? 2.6 : 1.6}
                  />
                  {/* Divider between Data and Next */}
                  <line
                    x1={x + 80}
                    y1={y}
                    x2={x + 80}
                    y2={y + nodeH - 18}
                    stroke="#334155"
                    strokeWidth={1.5}
                  />
                  <line
                    x1={x}
                    y1={y + nodeH - 18}
                    x2={x + nodeW}
                    y2={y + nodeH - 18}
                    stroke="#1e293b"
                    strokeWidth={1}
                  />
                  {/* Data Field */}
                  <text
                    x={x + 40}
                    y={y + 15}
                    textAnchor="middle"
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#94a3b8"
                  >
                    DATA
                  </text>
                  <text
                    x={x + 40}
                    y={y + 42}
                    textAnchor="middle"
                    fontSize={17}
                    fontWeight="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#ffffff"
                  >
                    {node.data}
                  </text>

                  {/* Next Pointer Field */}
                  <text
                    x={x + 114}
                    y={y + 15}
                    textAnchor="middle"
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#94a3b8"
                  >
                    NEXT
                  </text>
                  <text
                    x={x + 114}
                    y={y + 40}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill={node.nextAddr !== null ? '#67e8f9' : '#fb7185'}
                  >
                    {node.nextAddr !== null ? `@${node.nextAddr}` : 'NULL'}
                  </text>

                  {/* Bottom Footer: Position + Address */}
                  <text
                    x={x + 10}
                    y={y + nodeH - 5}
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#94a3b8"
                  >
                    pos #{idx}
                  </text>
                  <text
                    x={x + nodeW - 8}
                    y={y + nodeH - 5}
                    textAnchor="end"
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#c4b5fd"
                  >
                    addr:{node.address}
                  </text>
                </g>

                {/* Arrow to next node or NULL terminator */}
                {idx < chainNodes.length - 1 ? (
                  <line
                    x1={x + nodeW}
                    y1={y + 34}
                    x2={x + nodeW + gapX - 4}
                    y2={y + 34}
                    stroke="#22d3ee"
                    strokeWidth={2.2}
                    markerEnd="url(#ll-arrow)"
                  />
                ) : currentStep.loopTargetAddr === null ? (
                  <g>
                    <line
                      x1={x + nodeW}
                      y1={y + 34}
                      x2={x + nodeW + 26}
                      y2={y + 34}
                      stroke="#64748b"
                      strokeWidth={2}
                    />
                    <rect
                      x={x + nodeW + 28}
                      y={y + 20}
                      width={56}
                      height={28}
                      rx={6}
                      fill="#1e293b"
                      stroke="#f43f5e"
                    />
                    <text
                      x={x + nodeW + 56}
                      y={y + 38}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#fb7185"
                    >
                      NULL
                    </text>
                    {isTail && (
                      <text
                        x={x + nodeW / 2}
                        y={y + nodeH + 18}
                        textAnchor="middle"
                        fontSize={10.5}
                        fontWeight="bold"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#a78bfa"
                      >
                        ↑ TAIL
                      </text>
                    )}
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* Cycle Back-Edge Arc if loop exists */}
          {currentStep.loopTargetAddr !== null && chainNodes.length > 1 && (() => {
            const targetIdx = chainNodes.findIndex((n) => n.address === currentStep.loopTargetAddr);
            if (targetIdx < 0) return null;
            const lastIdx = chainNodes.length - 1;
            const startLoopX = startX + lastIdx * (nodeW + gapX) + nodeW;
            const targetLoopX = startX + targetIdx * (nodeW + gapX) + nodeW / 2;
            const arcY = chainY + nodeH + 34;
            return (
              <g>
                <path
                  d={`M ${startLoopX} ${chainY + 34} L ${startLoopX + 22} ${chainY + 34} L ${startLoopX + 22} ${arcY} L ${targetLoopX} ${arcY} L ${targetLoopX} ${chainY + nodeH + 4}`}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  strokeDasharray="6 3"
                  markerEnd="url(#ll-arrow-loop)"
                />
                <text
                  x={(startLoopX + targetLoopX) / 2}
                  y={arcY - 5}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight="bold"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#fbbf24"
                >
                  CYCLE → @{currentStep.loopTargetAddr}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Complete Linked List Visualizer &amp; Memory Lab
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Every node rendered with Data, Next pointer, simulated memory address, HEAD &amp; TAIL, 7-step insertion, deallocation tracking, and 50+ node horizontal scroll support.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleResetDefault([10, 20, 30, 40])}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Reset [10,20,30,40]
          </button>
          <button
            type="button"
            onClick={handleGenerate50}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate 50 Nodes</span>
          </button>
          <button
            type="button"
            onClick={() =>
              loadCustomCode(
                'Linked List Operations (Python)',
                'python',
                [{ name: 'main.py', content: REAL_LINKED_LIST_PYTHON }],
                ['head', 'curr']
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Trace Real Code</span>
          </button>
        </div>
      </div>

      {/* 14-Operation Control Bar */}
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs min-w-[230px]">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Linked List Operation (14 Modes)</span>
          <select
            aria-label="Linked List Operation"
            value={selectedOp}
            onChange={(e) => setSelectedOp(e.target.value as LinkedListOpType)}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 font-medium"
          >
            {OPERATIONS.map((op) => (
              <option key={op.id} value={op.id}>
                {op.label}
              </option>
            ))}
          </select>
        </label>

        {(selectedOp === 'insert_begin' ||
          selectedOp === 'insert_end' ||
          selectedOp === 'insert_pos' ||
          selectedOp === 'search') && (
          <label className="flex flex-col gap-1 text-xs w-28">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Value</span>
            <input
              type="number"
              value={valInput}
              onChange={(e) => setValInput(e.target.value)}
              className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
        )}

        {(selectedOp === 'insert_pos' || selectedOp === 'delete_pos') && (
          <label className="flex flex-col gap-1 text-xs w-28">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Position (0-idx)</span>
            <input
              type="number"
              min={0}
              value={posInput}
              onChange={(e) => setPosInput(e.target.value)}
              className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
        )}

        {selectedOp === 'kth_from_end' && (
          <label className="flex flex-col gap-1 text-xs w-24">
            <span className="font-semibold text-slate-600 dark:text-slate-300">K</span>
            <input
              type="number"
              min={1}
              value={kInput}
              onChange={(e) => setKInput(e.target.value)}
              className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
        )}

        {selectedOp === 'swap_nodes' && (
          <>
            <label className="flex flex-col gap-1 text-xs w-24">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Value A</span>
              <input
                type="number"
                value={swapAInput}
                onChange={(e) => setSwapAInput(e.target.value)}
                className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs w-24">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Value B</span>
              <input
                type="number"
                value={swapBInput}
                onChange={(e) => setSwapBInput(e.target.value)}
                className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
          </>
        )}

        {selectedOp === 'merge_sorted' && (
          <label className="flex flex-col gap-1 text-xs w-48">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Second Sorted List</span>
            <input
              type="text"
              value={mergeInput}
              onChange={(e) => setMergeInput(e.target.value)}
              placeholder="15, 25, 35"
              className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
        )}

        <button
          type="button"
          onClick={handleRunOp}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 h-[34px] rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Run Operation</span>
        </button>

        <div className="ml-auto flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">
          <span>Nodes: <strong className="text-slate-900 dark:text-slate-100">{chainNodes.length}</strong></span>
          <span>·</span>
          <span>HEAD: <strong className="text-cyan-600 dark:text-cyan-400">{currentStep.headAddr ?? 'NULL'}</strong></span>
          <span>·</span>
          <span>TAIL: <strong className="text-violet-600 dark:text-violet-400">{currentStep.tailAddr ?? 'NULL'}</strong></span>
        </div>
      </div>

      {/* Main Scrollable Diagram Card */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <span className="font-mono font-bold text-violet-600 dark:text-cyan-400 mr-2">
              Step {stepIndex + 1} / {steps.length} · {currentStep.operation}
            </span>
            <span className="text-slate-700 dark:text-slate-200">{currentStep.explanation}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono w-10 text-center text-slate-500">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              aria-label="Fullscreen linked list"
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fullscreen</span>
            </button>
          </div>
        </div>

        {renderSvgDiagram()}

        {/* Playback Controls + Why explanation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
            <strong className="text-violet-600 dark:text-violet-400">Why:</strong> {currentStep.why}
            {currentStep.resultNote && (
              <span className="ml-2 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                [{currentStep.resultNote}]
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              disabled={stepIndex === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={steps.length <= 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              disabled={stepIndex >= steps.length - 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setStepIndex(0);
              }}
              aria-label="Reset steps"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Panel: Stack/Heap + Memory Address Inspector | Step-by-Step Dry Run Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Stack vs Heap + Interactive Memory Address Inspector */}
        <div className="xl:col-span-6 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-violet-500" />
              <span>Stack vs Heap Memory &amp; Address Inspector</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              Simulated logical addresses (1001+)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Stack Frame Pointers */}
            <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400 flex items-center gap-1">
                <Layers className="w-3 h-3" />
                <span>Stack Memory (Pointers)</span>
              </div>
              <div className="space-y-1 font-mono text-xs">
                {Object.entries(currentStep.pointers).map(([name, addr]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => addr !== null && setInspectedAddr(addr)}
                    className="w-full flex items-center justify-between px-2 py-1 rounded bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/60 text-left"
                  >
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{name}</span>
                    <span className={addr !== null ? 'text-cyan-600 dark:text-cyan-400' : 'text-rose-500'}>
                      {addr !== null ? `→ @${addr}` : 'NULL'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Selected Node Address Inspector */}
            <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-cyan-500/30 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                Memory Address Inspector
              </div>
              {inspectedNode ? (
                <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs font-mono">
                  <dt className="text-slate-500">Node Name:</dt>
                  <dd className="font-bold text-slate-900 dark:text-slate-100">{inspectedNode.id}</dd>
                  <dt className="text-slate-500">Memory Addr:</dt>
                  <dd className="text-violet-600 dark:text-violet-300">
                    {inspectedNode.address} (simulated)
                  </dd>
                  <dt className="text-slate-500">Data Value:</dt>
                  <dd className="font-bold text-emerald-600 dark:text-emerald-400">{inspectedNode.data}</dd>
                  <dt className="text-slate-500">Next Pointer:</dt>
                  <dd className="text-cyan-600 dark:text-cyan-400">
                    {inspectedNode.nextAddr !== null ? `@${inspectedNode.nextAddr}` : 'NULL'}
                  </dd>
                  <dt className="text-slate-500">Prev Link:</dt>
                  <dd className="text-slate-700 dark:text-slate-300">
                    {inspectedNode.prevAddr !== null ? `@${inspectedNode.prevAddr}` : 'NULL'}
                  </dd>
                  <dt className="text-slate-500">Status:</dt>
                  <dd
                    className={
                      inspectedNode.status === 'deallocated'
                        ? 'text-rose-500 font-bold'
                        : inspectedNode.status === 'newly_created'
                          ? 'text-emerald-500 font-bold'
                          : 'text-cyan-500 font-semibold'
                    }
                  >
                    {inspectedNode.status.toUpperCase()}
                  </dd>
                  <dt className="text-slate-500 col-span-2 mt-1">Incoming Links:</dt>
                  <dd className="col-span-2 text-[11px] text-slate-700 dark:text-slate-300">
                    {incomingRefs.length > 0 ? incomingRefs.join(', ') : 'None (unreachable / freed)'}
                  </dd>
                </dl>
              ) : (
                <p className="text-xs text-slate-500">Click any node in the diagram or heap table.</p>
              )}
            </div>
          </div>

          {/* Heap Memory Allocation Table (includes deallocated blocks) */}
          <div className="max-h-44 overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left font-mono text-[11px] border-collapse">
              <thead className="bg-slate-100 dark:bg-[#131B2E] text-slate-500 sticky top-0">
                <tr>
                  <th className="py-1.5 px-2">Addr (Sim)</th>
                  <th className="py-1.5 px-2">Node</th>
                  <th className="py-1.5 px-2">Data</th>
                  <th className="py-1.5 px-2">Next</th>
                  <th className="py-1.5 px-2">Heap Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {currentStep.nodes.map((n) => (
                  <tr
                    key={`heap-${n.address}`}
                    onClick={() => setInspectedAddr(n.address)}
                    className={`cursor-pointer transition-colors ${
                      inspectedNode?.address === n.address
                        ? 'bg-violet-600/15'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-1.5 px-2 text-violet-600 dark:text-violet-300">@{n.address}</td>
                    <td className="py-1.5 px-2 font-semibold">{n.id}</td>
                    <td className="py-1.5 px-2">{n.data}</td>
                    <td className="py-1.5 px-2 text-cyan-600 dark:text-cyan-400">
                      {n.nextAddr !== null ? `@${n.nextAddr}` : 'NULL'}
                    </td>
                    <td className="py-1.5 px-2">
                      <span
                        className={
                          n.status === 'deallocated'
                            ? 'text-rose-500 font-bold'
                            : n.status === 'newly_created'
                              ? 'text-emerald-500 font-bold'
                              : n.status === 'deleting'
                                ? 'text-amber-500 font-bold'
                                : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {n.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Step-by-Step Operation Dry Run Table */}
        <div className="xl:col-span-6 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-col">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
            Step-by-Step Operation Trace Table
          </h2>
          <div className="flex-1 max-h-[340px] overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-[#131B2E] text-slate-500 sticky top-0">
                <tr>
                  <th className="py-2 px-2.5 w-12">Step</th>
                  <th className="py-2 px-2.5">Operation</th>
                  <th className="py-2 px-2.5">Pointer / Var</th>
                  <th className="py-2 px-2.5">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {steps.map((st, idx) => (
                  <tr
                    key={st.stepNumber}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex(idx);
                    }}
                    className={`cursor-pointer ${
                      idx === stepIndex
                        ? 'bg-violet-600/20 text-slate-900 dark:text-white font-medium'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2 px-2.5 font-mono font-bold text-violet-600 dark:text-cyan-400">
                      #{st.stepNumber}
                    </td>
                    <td className="py-2 px-2.5 font-semibold whitespace-nowrap">{st.operation}</td>
                    <td className="py-2 px-2.5 font-mono text-cyan-700 dark:text-cyan-300 whitespace-nowrap">
                      {st.variable}
                    </td>
                    <td className="py-2 px-2.5">{st.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Fullscreen Modal */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3 text-white">
            <div className="text-sm font-semibold">
              Linked List Fullscreen Stage — {chainNodes.length} Nodes · Step {stepIndex + 1}/{steps.length}:{' '}
              <span className="text-cyan-400">{currentStep.operation}</span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Exit Fullscreen</span>
            </button>
          </div>
          <div className="flex-1 overflow-auto bg-[#0F1524] rounded-lg p-4 border border-slate-800">
            {renderSvgDiagram()}
          </div>
        </div>
      )}
    </div>
  );
};
