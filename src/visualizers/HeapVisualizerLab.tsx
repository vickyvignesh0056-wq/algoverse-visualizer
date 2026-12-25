import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  GitFork,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  generateBottomUpBuildSteps,
  generateHeapDeleteRootSteps,
  generateHeapInsertSteps,
  generateHeapSortSteps,
  generateTopDownBuildSteps,
  leftChildIndex,
  parentIndex,
  rightChildIndex,
  type HeapKind,
  type HeapStep,
} from '../engine/heapEngine';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

const HEAP_PYTHON_CODE = `def heapify_down(arr, n, i, is_min=True):
    best = i
    left = 2 * i + 1
    right = 2 * i + 2
    if left < n and ((arr[left] < arr[best]) if is_min else (arr[left] > arr[best])):
        best = left
    if right < n and ((arr[right] < arr[best]) if is_min else (arr[right] > arr[best])):
        best = right
    if best != i:
        arr[i], arr[best] = arr[best], arr[i]
        heapify_down(arr, n, best, is_min)

def build_heap(arr, is_min=True):
    n = len(arr)
    for i in range(n // 2 - 1, -1, -1):
        heapify_down(arr, n, i, is_min)
    return arr

if __name__ == "__main__":
    data = [25, 18, 42, 7, 30, 14, 9]
    print("Input Array:", data)
    build_heap(data, is_min=True)
    print("Min Heap Array:", data)
`;

function computeTreeLayout(length: number): {
  positions: { index: number; x: number; y: number; level: number }[];
  width: number;
  height: number;
} {
  if (length === 0) return { positions: [], width: 520, height: 220 };
  const levels = Math.floor(Math.log2(length)) + 1;
  const maxLeaves = Math.pow(2, levels - 1);
  const width = Math.max(520, maxLeaves * 74);
  const levelHeight = 70;
  const height = Math.max(220, levels * levelHeight + 44);
  const positions: { index: number; x: number; y: number; level: number }[] = [];

  for (let i = 0; i < length; i++) {
    const level = Math.floor(Math.log2(i + 1));
    const levelStart = Math.pow(2, level) - 1;
    const posInLevel = i - levelStart;
    const nodesInLevel = Math.pow(2, level);
    const slotWidth = width / nodesInLevel;
    const x = slotWidth * (posInLevel + 0.5);
    const y = 38 + level * levelHeight;
    positions.push({ index: i, x, y, level });
  }

  return { positions, width, height };
}

export const HeapVisualizerLab: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);

  const [kind, setKind] = useState<HeapKind>('min');
  const [arrayInput, setArrayInput] = useState('25, 18, 42, 7, 30, 14, 9');
  const [insertVal, setInsertVal] = useState('5');

  const initialBuild = useMemo(
    () => generateBottomUpBuildSteps([25, 18, 42, 7, 30, 14, 9], 'min'),
    []
  );
  const [heapArray, setHeapArray] = useState<number[]>(initialBuild.finalHeap);
  const [steps, setSteps] = useState<HeapStep[]>(initialBuild.steps);
  const [stepIdx, setStepIdx] = useState(initialBuild.steps.length - 1);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const curStep = steps[Math.min(stepIdx, steps.length - 1)] ?? steps[0];

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 750);
    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  const parseInputArray = (): number[] => {
    const nums = arrayInput
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n))
      .slice(0, 31);
    return nums.length > 0 ? nums : [25, 18, 42, 7, 30, 14, 9];
  };

  const handleToggleKind = (nextKind: HeapKind) => {
    setIsPlaying(false);
    setKind(nextKind);
    const res = generateBottomUpBuildSteps(heapArray.length ? heapArray : parseInputArray(), nextKind);
    setHeapArray(res.finalHeap);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(0);
  };

  const handleInsert = () => {
    const val = Number(insertVal);
    if (!Number.isFinite(val)) return;
    setIsPlaying(false);
    const res = generateHeapInsertSteps(heapArray, val, kind);
    setHeapArray(res.finalHeap);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(res.steps[0]?.activeIndex ?? 0);
  };

  const handleDeleteRoot = () => {
    setIsPlaying(false);
    const res = generateHeapDeleteRootSteps(heapArray, kind);
    setHeapArray(res.finalHeap);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(0);
  };

  const handleBottomUpBuild = () => {
    setIsPlaying(false);
    const nums = parseInputArray();
    const res = generateBottomUpBuildSteps(nums, kind);
    setHeapArray(res.finalHeap);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(0);
  };

  const handleTopDownBuild = () => {
    setIsPlaying(false);
    const nums = parseInputArray();
    const res = generateTopDownBuildSteps(nums, kind);
    setHeapArray(res.finalHeap);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(0);
  };

  const handleHeapSort = () => {
    setIsPlaying(false);
    const nums = heapArray.length ? heapArray : parseInputArray();
    const res = generateHeapSortSteps(nums, kind);
    setHeapArray(res.finalArray);
    setSteps(res.steps);
    setStepIdx(0);
    setSelectedIdx(0);
  };

  const treeLayout = useMemo(
    () => computeTreeLayout(curStep.array.length),
    [curStep.array.length]
  );

  // Determine the index currently inspected for the Zero-Based Formula explainer
  const inspectedIdx =
    curStep.array.length === 0
      ? -1
      : Math.min(
          curStep.activeIndex !== null ? curStep.activeIndex : selectedIdx,
          curStep.array.length - 1
        );

  const pIdx = inspectedIdx >= 0 ? parentIndex(inspectedIdx) : -1;
  const lIdx = inspectedIdx >= 0 ? leftChildIndex(inspectedIdx) : -1;
  const rIdx = inspectedIdx >= 0 ? rightChildIndex(inspectedIdx) : -1;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Heap Data Structure — Synchronized Tree &amp; Array Visualizer
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Watch Min Heap and Max Heap operations update the Complete Binary Tree (left) and Zero-Based Array (right) simultaneously.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => handleToggleKind('min')}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                kind === 'min'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Min Heap (Parent ≤ Children)
            </button>
            <button
              type="button"
              onClick={() => handleToggleKind('max')}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                kind === 'max'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Max Heap (Parent ≥ Children)
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              loadCustomCode(
                'Min/Max Heapify Build (Python)',
                'python',
                [{ name: 'main.py', content: HEAP_PYTHON_CODE }],
                ['data', 'i', 'best']
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Trace Real Code</span>
          </button>
        </div>
      </div>

      {/* Explicit Concept Clarification Banner */}
      <div className="px-3.5 py-2.5 rounded-lg border border-violet-500/30 bg-violet-500/10 text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2">
        <Info className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
        <div>
          <strong className="text-violet-700 dark:text-violet-300">Heap Data Structure ≠ Heap Memory:</strong>{' '}
          A <strong>Heap Data Structure</strong> is a <em>Complete Binary Tree</em> stored in a contiguous array for O(log n) priority queue inserts/extracts. <strong>Heap Memory</strong> (in the Memory tab) is the dynamic RAM region where objects like linked-list nodes are allocated.
        </div>
      </div>

      {/* Operation Controls */}
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-wrap items-end gap-3">
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-xs w-24">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Insert Val</span>
            <input
              type="number"
              value={insertVal}
              onChange={(e) => setInsertVal(e.target.value)}
              className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
          <button
            type="button"
            onClick={handleInsert}
            className="inline-flex items-center gap-1 px-3 py-1.5 h-[34px] rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Insert (Bubble-Up)</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleDeleteRoot}
          disabled={heapArray.length === 0}
          className="inline-flex items-center gap-1 px-3 py-1.5 h-[34px] rounded-md text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete Root (Sink-Down)</span>
        </button>

        <div className="h-7 w-px bg-slate-200 dark:bg-slate-800 hidden md:block" />

        <label className="flex flex-col gap-1 text-xs min-w-[200px] flex-1 max-w-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Input Array</span>
          <input
            type="text"
            value={arrayInput}
            onChange={(e) => setArrayInput(e.target.value)}
            className="px-2.5 py-1.5 rounded-md font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
          />
        </label>

        <button
          type="button"
          onClick={handleBottomUpBuild}
          className="px-3 py-1.5 h-[34px] rounded-md text-xs font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/20"
        >
          Bottom-Up Build O(n)
        </button>
        <button
          type="button"
          onClick={handleTopDownBuild}
          className="px-3 py-1.5 h-[34px] rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Top-Down Build
        </button>
        <button
          type="button"
          onClick={handleHeapSort}
          className="px-3 py-1.5 h-[34px] rounded-md text-xs font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
        >
          Heap Sort
        </button>
      </div>

      {/* Synchronized Side-by-Side Visualization: LEFT = Binary Tree, RIGHT = Zero-Based Array */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT: Complete Binary Tree */}
        <div className="xl:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <GitFork className="w-3.5 h-3.5 text-violet-500" />
              <span>Complete Binary Tree View ({kind === 'min' ? 'Min' : 'Max'} Heap)</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500">Click any node to inspect indices</span>
          </div>

          <div className="overflow-auto bg-slate-50 dark:bg-[#0B0F19] rounded-md border border-slate-200 dark:border-slate-800 p-2 min-h-[260px] flex items-center justify-center">
            {curStep.array.length === 0 ? (
              <div className="text-xs font-mono text-slate-500">Heap is empty. Insert a value above.</div>
            ) : (
              <svg
                width={treeLayout.width}
                height={treeLayout.height}
                viewBox={`0 0 ${treeLayout.width} ${treeLayout.height}`}
                className="block mx-auto"
              >
                {/* Edges */}
                {treeLayout.positions.map((pos) => {
                  const p = parentIndex(pos.index);
                  if (p < 0) return null;
                  const parentPos = treeLayout.positions[p];
                  const isEdgeHighlighted =
                    (curStep.comparingIndices.includes(pos.index) &&
                      curStep.comparingIndices.includes(p)) ||
                    (curStep.swappedIndices.includes(pos.index) &&
                      curStep.swappedIndices.includes(p));
                  const isSorted = pos.index >= curStep.sortedTailStart;
                  return (
                    <line
                      key={`edge-${pos.index}`}
                      x1={parentPos.x}
                      y1={parentPos.y}
                      x2={pos.x}
                      y2={pos.y}
                      stroke={
                        isEdgeHighlighted ? '#22d3ee' : isSorted ? '#1e293b' : '#475569'
                      }
                      strokeWidth={isEdgeHighlighted ? 3.2 : 1.8}
                      strokeDasharray={isSorted ? '4 4' : undefined}
                    />
                  );
                })}

                {/* Nodes */}
                {treeLayout.positions.map((pos) => {
                  const val = curStep.array[pos.index];
                  const isSorted = pos.index >= curStep.sortedTailStart;
                  const isSwapped = curStep.swappedIndices.includes(pos.index);
                  const isComparing = curStep.comparingIndices.includes(pos.index);
                  const isActive = curStep.activeIndex === pos.index;
                  const isInspected = inspectedIdx === pos.index;

                  let fill = '#1e293b';
                  let stroke = '#64748b';
                  if (isSorted) {
                    fill = '#065f46';
                    stroke = '#34d399';
                  } else if (isSwapped) {
                    fill = '#0e7490';
                    stroke = '#22d3ee';
                  } else if (isComparing) {
                    fill = '#92400e';
                    stroke = '#fbbf24';
                  } else if (isActive) {
                    fill = '#6d28d9';
                    stroke = '#c4b5fd';
                  }

                  return (
                    <g
                      key={`node-${pos.index}`}
                      onClick={() => setSelectedIdx(pos.index)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={21}
                        fill={fill}
                        stroke={isInspected ? '#22d3ee' : stroke}
                        strokeWidth={isInspected ? 3.2 : 2}
                      />
                      <text
                        x={pos.x}
                        y={pos.y + 4}
                        textAnchor="middle"
                        fontSize={13}
                        fontWeight="bold"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#ffffff"
                      >
                        {val}
                      </text>
                      <text
                        x={pos.x}
                        y={pos.y + 34}
                        textAnchor="middle"
                        fontSize={10}
                        fontFamily="JetBrains Mono, monospace"
                        fill={isInspected ? '#22d3ee' : '#94a3b8'}
                      >
                        [{pos.index}]
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>

        {/* RIGHT: Synchronized Zero-Based Array + Formulas */}
        <div className="xl:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Synchronized Zero-Based Array [0..{Math.max(0, curStep.array.length - 1)}]
            </h2>
            <span className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400">
              Live 1:1 Sync
            </span>
          </div>

          <div className="flex flex-wrap gap-2 p-3 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
            {curStep.array.map((val, idx) => {
              const isSorted = idx >= curStep.sortedTailStart;
              const isSwapped = curStep.swappedIndices.includes(idx);
              const isComparing = curStep.comparingIndices.includes(idx);
              const isActive = curStep.activeIndex === idx;
              const isInspected = inspectedIdx === idx;
              const isParentOfInspected = pIdx === idx;
              const isLeftOfInspected = lIdx === idx;
              const isRightOfInspected = rIdx === idx;

              let cellStyle =
                'bg-white dark:bg-[#131B2E] border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100';
              if (isSorted)
                cellStyle = 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300';
              else if (isSwapped)
                cellStyle = 'bg-cyan-500/20 border-cyan-400 text-cyan-800 dark:text-cyan-200';
              else if (isComparing)
                cellStyle = 'bg-amber-500/20 border-amber-400 text-amber-800 dark:text-amber-200';
              else if (isActive)
                cellStyle = 'bg-violet-600/25 border-violet-500 text-violet-800 dark:text-violet-200';

              const roleTag =
                idx === 0
                  ? 'ROOT'
                  : isParentOfInspected
                    ? 'PARENT'
                    : isLeftOfInspected
                      ? 'LEFT'
                      : isRightOfInspected
                        ? 'RIGHT'
                        : isSorted
                          ? 'SORTED'
                          : '';

              return (
                <button
                  key={`arr-${idx}`}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`min-w-[54px] px-2 py-1.5 rounded-md border font-mono text-center transition-all ${cellStyle} ${
                    isInspected ? 'ring-2 ring-cyan-400' : ''
                  }`}
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">[{idx}]</div>
                  <div className="text-sm font-bold">{val}</div>
                  <div className="text-[9px] font-semibold text-violet-600 dark:text-cyan-300 h-3">
                    {roleTag}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Zero-Based Index Formula Explorer */}
          <div className="p-3 rounded-md border border-violet-500/30 bg-slate-50 dark:bg-[#0B0F19] space-y-2 text-xs">
            <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between">
              <span>Zero-Based Index Formulas</span>
              {inspectedIdx >= 0 && (
                <span className="font-mono text-cyan-600 dark:text-cyan-400">
                  Inspecting i = {inspectedIdx} (val = {curStep.array[inspectedIdx]})
                </span>
              )}
            </div>

            {inspectedIdx >= 0 ? (
              <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px]">
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500">Parent = floor((i − 1) / 2)</span>
                  <span className="font-semibold text-violet-600 dark:text-violet-300">
                    {pIdx >= 0 ? `arr[${pIdx}] = ${curStep.array[pIdx]}` : 'None (Root)'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500">Left Child = 2i + 1</span>
                  <span className="font-semibold text-cyan-600 dark:text-cyan-300">
                    {lIdx < curStep.array.length
                      ? `arr[${lIdx}] = ${curStep.array[lIdx]}`
                      : `idx ${lIdx} (out of bounds)`}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500">Right Child = 2i + 2</span>
                  <span className="font-semibold text-cyan-600 dark:text-cyan-300">
                    {rIdx < curStep.array.length
                      ? `arr[${rIdx}] = ${curStep.array[rIdx]}`
                      : `idx ${rIdx} (out of bounds)`}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Step Playback & Explanation Footer */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 text-xs">
          <div className="font-mono">
            <span className="font-bold text-violet-600 dark:text-cyan-400 mr-2">
              Step {stepIdx + 1} / {steps.length} · {curStep.operation}
            </span>
            <span className="text-slate-800 dark:text-slate-200">{curStep.explanation}</span>
          </div>
          <div className="font-mono text-[11px] text-slate-500">{curStep.formulaNote}</div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            disabled={stepIdx === 0}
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
            onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
            disabled={stepIdx >= steps.length - 1}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setStepIdx(0);
            }}
            aria-label="Reset heap steps"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
