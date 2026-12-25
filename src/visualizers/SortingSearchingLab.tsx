import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Code2, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import {
  generateSearchSteps,
  generateSortSteps,
  type SearchAlgo,
  type SortAlgo,
} from '../engine/algorithmGenerators';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

const SORT_LEARNING: Record<
  SortAlgo,
  {
    name: string;
    best: string;
    avg: string;
    worst: string;
    space: string;
    summary: string;
    pseudocode: string;
    pythonCode: string;
  }
> = {
  bubble: {
    name: 'Bubble Sort',
    best: 'O(n)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Repeatedly compares adjacent elements and swaps out-of-order pairs so largest items bubble to the end.',
    pseudocode: 'for i = 0 to n-2:\n  for j = 0 to n-i-2:\n    if A[j] > A[j+1]: swap(A[j], A[j+1])',
    pythonCode: `def bubble_sort(arr):
    n = len(arr)
    for i in range(n - 1):
        for j in range(n - i - 1):
            if arr[j] > arr[j + 1]:
                arr[j], arr[j + 1] = arr[j + 1], arr[j]
    return arr

if __name__ == "__main__":
    data = [38, 19, 45, 12, 27, 8]
    print("Sorted:", bubble_sort(data))
`,
  },
  selection: {
    name: 'Selection Sort',
    best: 'O(n²)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Finds the minimum element from the unsorted suffix and swaps it into the next sorted prefix slot.',
    pseudocode: 'for i = 0 to n-1:\n  minIdx = i\n  for j = i+1 to n-1:\n    if A[j] < A[minIdx]: minIdx = j\n  swap(A[i], A[minIdx])',
    pythonCode: `def selection_sort(arr):
    n = len(arr)
    for i in range(n):
        min_idx = i
        for j in range(i + 1, n):
            if arr[j] < arr[min_idx]:
                min_idx = j
        arr[i], arr[min_idx] = arr[min_idx], arr[i]
    return arr

if __name__ == "__main__":
    data = [38, 19, 45, 12, 27, 8]
    print("Sorted:", selection_sort(data))
`,
  },
  insertion: {
    name: 'Insertion Sort',
    best: 'O(n)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Builds the sorted prefix one item at a time by shifting larger elements right and inserting each key.',
    pseudocode: 'for i = 1 to n-1:\n  key = A[i]; j = i-1\n  while j >= 0 and A[j] > key:\n    A[j+1] = A[j]; j -= 1\n  A[j+1] = key',
    pythonCode: `def insertion_sort(arr):
    for i in range(1, len(arr)):
        key = arr[i]
        j = i - 1
        while j >= 0 and arr[j] > key:
            arr[j + 1] = arr[j]
            j -= 1
        arr[j + 1] = key
    return arr

if __name__ == "__main__":
    data = [38, 19, 45, 12, 27, 8]
    print("Sorted:", insertion_sort(data))
`,
  },
  merge: {
    name: 'Merge Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n log n)',
    space: 'O(n)',
    summary: 'Divides the array recursively in half and merges sorted halves in linear time with guaranteed O(n log n) worst case.',
    pseudocode: 'mergesort(A):\n  if len(A) <= 1: return A\n  return merge(mergesort(left), mergesort(right))',
    pythonCode: `def merge_sort(arr):
    if len(arr) <= 1:
        return arr
    mid = len(arr) // 2
    left = merge_sort(arr[:mid])
    right = merge_sort(arr[mid:])
    merged = []
    i = j = 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i]); i += 1
        else:
            merged.append(right[j]); j += 1
    merged.extend(left[i:])
    merged.extend(right[j:])
    return merged

if __name__ == "__main__":
    data = [38, 19, 45, 12, 27, 8]
    print("Sorted:", merge_sort(data))
`,
  },
  quick: {
    name: 'Quick Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n²)',
    space: 'O(log n)',
    summary: 'Partitions the array around a pivot element so smaller items move left and larger items move right recursively.',
    pseudocode: 'quicksort(A, lo, hi):\n  if lo < hi:\n    p = partition(A, lo, hi)\n    quicksort(A, lo, p-1); quicksort(A, p+1, hi)',
    pythonCode: `def partition(arr, lo, hi):
    pivot = arr[hi]
    i = lo
    for j in range(lo, hi):
        if arr[j] <= pivot:
            arr[i], arr[j] = arr[j], arr[i]
            i += 1
    arr[i], arr[hi] = arr[hi], arr[i]
    return i

def quicksort(arr, lo, hi):
    if lo < hi:
        p = partition(arr, lo, hi)
        quicksort(arr, lo, p - 1)
        quicksort(arr, p + 1, hi)

if __name__ == "__main__":
    data = [38, 19, 45, 12, 27, 8]
    quicksort(data, 0, len(data) - 1)
    print("Sorted:", data)
`,
  },
  heap: {
    name: 'Heap Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n log n)',
    space: 'O(1)',
    summary: 'Builds an in-place Max-Heap, repeatedly extracts the maximum root to the end, and re-heapifies the remaining prefix.',
    pseudocode: 'buildMaxHeap(A)\nfor end = n-1 down to 1:\n  swap(A[0], A[end])\n  heapify(A, end, 0)',
    pythonCode: `def heapify(arr, n, i):
    largest = i
    l, r = 2 * i + 1, 2 * i + 2
    if l < n and arr[l] > arr[largest]: largest = l
    if r < n and arr[r] > arr[largest]: largest = r
    if largest != i:
        arr[i], arr[largest] = arr[largest], arr[i]
        heapify(arr, n, largest)

def heap_sort(arr):
    n = len(arr)
    for i in range(n // 2 - 1, -1, -1):
        heapify(arr, n, i)
    for end in range(n - 1, 0, -1):
        arr[0], arr[end] = arr[end], arr[0]
        heapify(arr, end, 0)
    return arr

if __name__ == "__main__":
    print("Sorted:", heap_sort([38, 19, 45, 12, 27, 8]))
`,
  },
  shell: {
    name: 'Shell Sort',
    best: 'O(n log n)',
    avg: 'O(n^1.3)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Generalizes insertion sort by comparing elements separated by shrinking gap intervals before a final gap-1 pass.',
    pseudocode: 'gap = n // 2\nwhile gap > 0:\n  gappedInsertionSort(A, gap)\n  gap //= 2',
    pythonCode: `def shell_sort(arr):
    n = len(arr)
    gap = n // 2
    while gap > 0:
        for i in range(gap, n):
            temp = arr[i]
            j = i
            while j >= gap and arr[j - gap] > temp:
                arr[j] = arr[j - gap]
                j -= gap
            arr[j] = temp
        gap //= 2
    return arr

if __name__ == "__main__":
    print("Sorted:", shell_sort([38, 19, 45, 12, 27, 8]))
`,
  },
  counting: {
    name: 'Counting Sort',
    best: 'O(n + k)',
    avg: 'O(n + k)',
    worst: 'O(n + k)',
    space: 'O(k)',
    summary: 'Non-comparison integer sort that tallies frequency counts per key value and writes sorted values directly.',
    pseudocode: 'count[x] += 1 for each x in A\nfor v in range(min, max+1):\n  emit v count[v] times',
    pythonCode: `def counting_sort(arr):
    lo, hi = min(arr), max(arr)
    counts = [0] * (hi - lo + 1)
    for x in arr:
        counts[x - lo] += 1
    out = []
    for idx, c in enumerate(counts):
        out.extend([idx + lo] * c)
    return out

if __name__ == "__main__":
    print("Sorted:", counting_sort([12, 4, 9, 4, 15, 7]))
`,
  },
  radix: {
    name: 'Radix Sort',
    best: 'O(d·(n+b))',
    avg: 'O(d·(n+b))',
    worst: 'O(d·(n+b))',
    space: 'O(n + b)',
    summary: 'Sorts integers digit-by-digit from least significant digit to most significant digit using stable base-10 buckets.',
    pseudocode: 'for exp = 1, 10, 100 ...:\n  distribute A into 10 digit buckets\n  collect buckets in order',
    pythonCode: `def radix_sort(arr):
    exp = 1
    hi = max(arr)
    while hi // exp > 0:
        buckets = [[] for _ in range(10)]
        for x in arr:
            buckets[(x // exp) % 10].append(x)
        arr = [x for b in buckets for x in b]
        exp *= 10
    return arr

if __name__ == "__main__":
    print("Sorted:", radix_sort([38, 19, 45, 12, 27, 8]))
`,
  },
};

const SEARCH_LEARNING: Record<
  SearchAlgo,
  { name: string; best: string; avg: string; worst: string; requirement: string; summary: string; pythonCode: string }
> = {
  linear: {
    name: 'Linear Search',
    best: 'O(1)',
    avg: 'O(n)',
    worst: 'O(n)',
    requirement: 'Any array (unsorted OK)',
    summary: 'Scans each element sequentially from index 0 until the target matches or the array ends.',
    pythonCode: `def linear_search(arr, target):
    for i, val in enumerate(arr):
        if val == target:
            return i
    return -1

if __name__ == "__main__":
    print("Index:", linear_search([38, 19, 45, 12, 27, 8], 27))
`,
  },
  binary: {
    name: 'Binary Search',
    best: 'O(1)',
    avg: 'O(log n)',
    worst: 'O(log n)',
    requirement: 'Sorted array',
    summary: 'Repeatedly halves the active search interval [low..high] by comparing the middle element against the target.',
    pythonCode: `def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

if __name__ == "__main__":
    print("Index:", binary_search([8, 12, 19, 27, 33, 38, 45], 27))
`,
  },
  jump: {
    name: 'Jump Search',
    best: 'O(1)',
    avg: 'O(√n)',
    worst: 'O(√n)',
    requirement: 'Sorted array',
    summary: 'Jumps ahead in fixed blocks of size √n to bracket the target, then performs a linear scan inside that block.',
    pythonCode: `import math

def jump_search(arr, target):
    n = len(arr)
    step = max(1, int(math.sqrt(n)))
    prev = 0
    while prev < n and arr[min(step, n) - 1] < target:
        prev = step
        step += int(math.sqrt(n))
    for i in range(prev, min(step, n)):
        if arr[i] == target:
            return i
    return -1

if __name__ == "__main__":
    print("Index:", jump_search([8, 12, 19, 27, 33, 38, 45], 33))
`,
  },
  interpolation: {
    name: 'Interpolation Search',
    best: 'O(1)',
    avg: 'O(log log n)',
    worst: 'O(n)',
    requirement: 'Sorted & uniformly distributed',
    summary: 'Estimates the probe index proportionally based on target value relative to arr[low] and arr[high].',
    pythonCode: `def interpolation_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi and arr[lo] <= target <= arr[hi]:
        if arr[hi] == arr[lo]:
            return lo if arr[lo] == target else -1
        pos = lo + ((target - arr[lo]) * (hi - lo)) // (arr[hi] - arr[lo])
        if arr[pos] == target:
            return pos
        elif arr[pos] < target:
            lo = pos + 1
        else:
            hi = pos - 1
    return -1

if __name__ == "__main__":
    print("Index:", interpolation_search([10, 20, 30, 40, 50, 60, 70], 50))
`,
  },
};

const ALL_SORT_ALGOS: SortAlgo[] = [
  'bubble',
  'selection',
  'insertion',
  'merge',
  'quick',
  'heap',
  'shell',
  'counting',
  'radix',
];

const ALL_SEARCH_ALGOS: SearchAlgo[] = ['linear', 'binary', 'jump', 'interpolation'];

export const SortingSearchingLab: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);
  const [category, setCategory] = useState<'sorting' | 'searching'>('sorting');
  const [sortAlgo, setSortAlgo] = useState<SortAlgo>('bubble');
  const [searchAlgo, setSearchAlgo] = useState<SearchAlgo>('binary');
  const [inputText, setInputText] = useState('38, 19, 45, 12, 27, 8, 33');
  const [targetText, setTargetText] = useState('27');
  const [stepIdx, setStepIdx] = useState(0);
  const [mode, setMode] = useState<'visualize' | 'learn'>('visualize');

  const parsedArray = useMemo(() => {
    const nums = inputText
      .split(/[,\s]+/)
      .map((x) => Number(x.trim()))
      .filter((x) => Number.isFinite(x))
      .slice(0, 14);
    return nums.length >= 2 ? nums : [38, 19, 45, 12, 27, 8, 33];
  }, [inputText]);

  const targetVal = Number.isFinite(Number(targetText)) ? Number(targetText) : 27;

  const sortSteps = useMemo(() => generateSortSteps(parsedArray, sortAlgo), [parsedArray, sortAlgo]);
  const searchSteps = useMemo(
    () => generateSearchSteps(parsedArray, targetVal, searchAlgo),
    [parsedArray, targetVal, searchAlgo]
  );

  const totalSteps = category === 'sorting' ? sortSteps.length : searchSteps.length;
  const safeIdx = Math.min(stepIdx, Math.max(0, totalSteps - 1));
  const curSort = sortSteps[safeIdx] ?? sortSteps[0];
  const curSearch = searchSteps[safeIdx] ?? searchSteps[0];
  const maxVal = Math.max(...parsedArray.map((v) => Math.abs(v)), 1);

  const activeTitle = category === 'sorting' ? SORT_LEARNING[sortAlgo].name : SEARCH_LEARNING[searchAlgo].name;
  const activeCode =
    category === 'sorting' ? SORT_LEARNING[sortAlgo].pythonCode : SEARCH_LEARNING[searchAlgo].pythonCode;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Sorting &amp; Searching Algorithms Lab
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            9 sorting algorithms and 4 searching algorithms with live range highlights, Learning Mode, and 1-click real Python code tracing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => {
                setCategory('sorting');
                setStepIdx(0);
              }}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                category === 'sorting'
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Sorting (9)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCategory('searching');
                setStepIdx(0);
              }}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                category === 'searching'
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Searching (4)</span>
            </button>
          </div>

          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => setMode('visualize')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === 'visualize'
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Visualizer
            </button>
            <button
              type="button"
              onClick={() => setMode('learn')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                mode === 'learn'
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Learning Mode</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              loadCustomCode(activeTitle, 'python', [{ name: 'main.py', content: activeCode }], ['arr'])
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Trace Real Code</span>
          </button>
        </div>
      </div>

      {/* Algorithm Selector & Inputs */}
      <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524]">
        <div className="flex flex-wrap items-center gap-1">
          {category === 'sorting'
            ? ALL_SORT_ALGOS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setSortAlgo(a);
                    setStepIdx(0);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    sortAlgo === a
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {SORT_LEARNING[a].name}
                </button>
              ))
            : ALL_SEARCH_ALGOS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setSearchAlgo(a);
                    setStepIdx(0);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    searchAlgo === a
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {SEARCH_LEARNING[a].name}
                </button>
              ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 ml-auto text-xs text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1.5">
            <span>Array:</span>
            <input
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setStepIdx(0);
              }}
              className="w-48 px-2.5 py-1.5 rounded font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
          {category === 'searching' && (
            <label className="flex items-center gap-1.5">
              <span>Target:</span>
              <input
                type="number"
                value={targetText}
                onChange={(e) => {
                  setTargetText(e.target.value);
                  setStepIdx(0);
                }}
                className="w-20 px-2 py-1.5 rounded font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
          )}
        </div>
      </div>

      {mode === 'visualize' ? (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-5">
          {category === 'sorting' ? (
            <div className="h-60 flex items-end justify-center gap-3 pt-8 px-4 bg-slate-50/70 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800">
              {curSort.array.map((val, idx) => {
                const isCompare = curSort.comparing.includes(idx);
                const isSwap = curSort.swapped.includes(idx);
                const isSorted = curSort.sorted.includes(idx);
                const heightPct = Math.max(14, Math.round((Math.abs(val) / maxVal) * 100));

                return (
                  <div key={idx} className="flex flex-col items-center gap-1.5 flex-1 max-w-[64px]">
                    <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                      {val}
                    </span>
                    <div
                      style={{ height: `${Math.round((heightPct / 100) * 150)}px` }}
                      className={`w-full rounded-t-md border transition-all flex items-end justify-center pb-1 text-[10px] font-mono font-bold ${
                        isSwap
                          ? 'bg-cyan-500/80 border-cyan-400 text-slate-950'
                          : isCompare
                            ? 'bg-violet-600/80 border-violet-400 text-white'
                            : isSorted
                              ? 'bg-emerald-600/70 border-emerald-400 text-white'
                              : 'bg-slate-300 dark:bg-slate-700 border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {isSwap ? '⇄' : isCompare ? '?' : isSorted ? '✓' : ''}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      [{idx}]
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 bg-slate-50/70 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-center gap-3">
                {curSearch.array.map((val, idx) => {
                  const inRange = curSearch.low <= idx && idx <= curSearch.high;
                  const isFound = curSearch.foundIndex === idx;
                  const isProbe = curSearch.probe === idx;
                  const wasChecked = curSearch.checked.includes(idx);

                  return (
                    <div key={idx} className="flex flex-col items-center gap-1">
                      <div className="h-4 font-mono text-[10px] font-semibold text-cyan-600 dark:text-cyan-400">
                        {isFound ? 'FOUND' : isProbe ? 'PROBE' : idx === curSearch.low && idx === curSearch.high ? 'L/H' : idx === curSearch.low ? 'LOW' : idx === curSearch.high ? 'HIGH' : ''}
                      </div>
                      <div
                        className={`w-14 h-14 rounded-md border-2 flex items-center justify-center font-mono text-sm font-bold transition-all ${
                          isFound
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : isProbe
                              ? 'bg-violet-600/25 border-violet-500 text-violet-700 dark:text-violet-200'
                              : inRange
                                ? 'bg-white dark:bg-[#131B2E] border-cyan-500/50 text-slate-900 dark:text-slate-100'
                                : wasChecked
                                  ? 'bg-slate-200/60 dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-400'
                                  : 'bg-slate-100/50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-400 opacity-50'
                        }`}
                      >
                        {val}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">[{idx}]</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-center gap-6 text-xs font-mono text-slate-600 dark:text-slate-400">
                <span>Comparisons: {curSearch.checked.length}</span>
                <span>
                  Active Range: {curSearch.low >= 0 ? `[${curSearch.low}..${curSearch.high}]` : 'Exhausted'}
                </span>
                <span>Target: {targetVal}</span>
              </div>
            </div>
          )}

          {/* Step Info & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
              <span className="font-semibold text-violet-600 dark:text-cyan-400 mr-2 tabular-nums">
                Step {safeIdx + 1} / {totalSteps}
              </span>
              {category === 'sorting' ? curSort.note : curSearch.note}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                disabled={safeIdx === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.min(totalSteps - 1, s + 1))}
                disabled={safeIdx >= totalSteps - 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setStepIdx(0)}
                aria-label="Reset visualization"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : category === 'sorting' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] text-sm">
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {SORT_LEARNING[sortAlgo].name} — Learning Guide
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {SORT_LEARNING[sortAlgo].summary}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-1">
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Best Case</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SORT_LEARNING[sortAlgo].best}
                </div>
              </div>
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Average Case</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SORT_LEARNING[sortAlgo].avg}
                </div>
              </div>
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Worst Case</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SORT_LEARNING[sortAlgo].worst}
                </div>
              </div>
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Space Complexity</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SORT_LEARNING[sortAlgo].space}
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Pseudocode</div>
            <pre className="p-3 rounded-md bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto">
              {SORT_LEARNING[sortAlgo].pseudocode}
            </pre>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] text-sm">
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {SEARCH_LEARNING[searchAlgo].name} — Learning Guide
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {SEARCH_LEARNING[searchAlgo].summary}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-1">
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Best / Average</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SEARCH_LEARNING[searchAlgo].best} / {SEARCH_LEARNING[searchAlgo].avg}
                </div>
              </div>
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Worst Case</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SEARCH_LEARNING[searchAlgo].worst}
                </div>
              </div>
              <div className="col-span-2 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Precondition</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {SEARCH_LEARNING[searchAlgo].requirement}
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Python Implementation</div>
            <pre className="p-3 rounded-md bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto">
              {SEARCH_LEARNING[searchAlgo].pythonCode}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
