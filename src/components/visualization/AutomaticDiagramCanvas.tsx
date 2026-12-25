import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ExecutionEvent, HeapObject } from '../../../shared/schema';
import {
  MAX_DIAGRAM_ZOOM,
  MIN_DIAGRAM_ZOOM,
  computeFitToScreenZoom,
  formatZoomPercent,
  stepZoomIn,
  stepZoomOut,
} from '../../engine/diagramViewport';
import {
  detectLinearVisualizationKind,
  extractLinkedListScene,
  extractStepVisualHighlights,
  getBoilerplateArgsAddrs,
  getVisibleUserFrames,
  type PointerColorRole,
} from '../../engine/linearVisualState';
import { formatRuntimeValue } from '../../engine/traceStore';
import {
  type DiagramLayoutMode,
  traceEngine,
  useAlgoVerseStore,
} from '../../stores/useAlgoVerseStore';
import { FramesObjectsDiagram } from './FramesObjectsDiagram';

function getIndexPointers(event: ExecutionEvent, arrayLen: number): Array<{ name: string; index: number }> {
  const top = event.callStack[event.callStack.length - 1];
  if (!top) return [];
  const pointerNames = new Set([
    'i', 'j', 'k', 'idx', 'index', 'low', 'high', 'mid', 'left', 'right', 'start', 'end', 'pivot', 'pos', 'l', 'r',
  ]);
  const res: Array<{ name: string; index: number }> = [];
  for (const [name, val] of Object.entries(top.locals)) {
    if (
      typeof val === 'number' &&
      Number.isInteger(val) &&
      val >= 0 &&
      val < arrayLen &&
      (pointerNames.has(name.toLowerCase()) || name.toLowerCase().includes('idx'))
    ) {
      res.push({ name, index: val });
    }
  }
  return res;
}

export const AutomaticDiagramCanvas: React.FC<{
  compact?: boolean;
  fillHeight?: boolean;
}> = ({ compact = false, fillHeight = false }) => {
  const restoredState = useAlgoVerseStore((s) => s.restoredState);
  const visualizationMode = useAlgoVerseStore((s) => s.visualizationMode);
  const diagramMode = useAlgoVerseStore((s) => s.diagramMode);
  const setDiagramMode = useAlgoVerseStore((s) => s.setDiagramMode);
  const stepIntoLibrary = useAlgoVerseStore((s) => s.stepIntoLibrary);
  const selectedMemoryAddr = useAlgoVerseStore((s) => s.selectedMemoryAddr);
  const setSelectedMemoryAddr = useAlgoVerseStore((s) => s.setSelectedMemoryAddr);
  const currentStepIndex = useAlgoVerseStore((s) => s.currentStepIndex);
  const totalSteps = useAlgoVerseStore((s) => s.totalSteps);
  const isPlaying = useAlgoVerseStore((s) => s.isPlaying);
  const stepPrev = useAlgoVerseStore((s) => s.stepPrev);
  const stepNext = useAlgoVerseStore((s) => s.stepNext);
  const togglePlay = useAlgoVerseStore((s) => s.togglePlay);
  const restartTrace = useAlgoVerseStore((s) => s.restartTrace);
  const jumpToStep = useAlgoVerseStore((s) => s.jumpToStep);
  const stdinHistory = useAlgoVerseStore((s) => s.stdinHistory);

  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null
  );

  const event = restoredState?.event ?? null;
  const prevEvent = useMemo(
    () => (currentStepIndex > 0 ? traceEngine.restoreEvent(currentStepIndex - 1)?.event ?? null : null),
    [currentStepIndex, event]
  );

  const preferLinear = visualizationMode === 'linear';
  const detected = useMemo(
    () => detectLinearVisualizationKind(event, preferLinear),
    [event, preferLinear]
  );
  const effectiveMode = diagramMode === 'auto' ? detected.kind : diagramMode;

  const visibleFrames = useMemo(
    () => getVisibleUserFrames(event, stepIntoLibrary),
    [event, stepIntoLibrary]
  );

  const boilerplateAddrs = useMemo(
    () => (event ? getBoilerplateArgsAddrs(event) : new Set<string>()),
    [event]
  );

  const highlights = useMemo(
    () => extractStepVisualHighlights(restoredState, prevEvent),
    [restoredState, prevEvent]
  );

  const handleZoomIn = useCallback(() => {
    setZoom((z) => stepZoomIn(z));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => stepZoomOut(z));
  }, []);

  const centerCanvasScroll = useCallback(() => {
    requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (!el) return;
      el.scrollLeft = Math.max(0, Math.round((el.scrollWidth - el.clientWidth) / 2));
      el.scrollTop = Math.max(0, Math.round((el.scrollHeight - el.clientHeight) / 2));
    });
  }, []);

  const handleResetActualSize = useCallback(() => {
    setZoom(1);
    centerCanvasScroll();
  }, [centerCanvasScroll]);

  const namedArrays = useMemo(() => {
    if (!event) return [];
    const seen = new Set<string>();
    const list: Array<{ label: string; addr: string; obj: HeapObject }> = [];
    for (let fIdx = visibleFrames.length - 1; fIdx >= 0; fIdx--) {
      const frame = visibleFrames[fIdx];
      for (const [k, v] of Object.entries(frame.locals)) {
        if (typeof v === 'string' && v.startsWith('ref:0x')) {
          const addr = v.slice(4);
          if (boilerplateAddrs.has(addr)) continue;
          const obj = event.heap[addr];
          if (obj?.elements && !seen.has(addr)) {
            seen.add(addr);
            list.push({ label: k, addr, obj });
          }
        }
      }
    }
    return list;
  }, [event, visibleFrames, boilerplateAddrs]);

  // Complete Linked List Scene: primary chain, CURRENT active pointer, detached/pending heap nodes, callout & legend
  const linkedListScene = useMemo(
    () => extractLinkedListScene(event, visibleFrames, highlights),
    [event, visibleFrames, highlights]
  );

  // Complete Binary Tree layout with dynamic horizontal bounds
  const treeLayout = useMemo(() => {
    if (!event) return { nodes: [], edges: [], width: 640, height: 240 };
    const top = event.callStack[event.callStack.length - 1];
    let rootAddr: string | null = null;
    const activeAddrs = new Set<string>();

    if (top) {
      for (const [k, v] of Object.entries(top.locals)) {
        if (typeof v === 'string' && v.startsWith('ref:0x')) {
          const addr = v.slice(4);
          const obj = event.heap[addr];
          if (obj && 'left' in obj.fields && 'right' in obj.fields) {
            activeAddrs.add(addr);
            if (k === 'root') rootAddr = addr;
          }
        }
      }
    }
    if (!rootAddr && event.callStack[0]) {
      const modRoot = event.callStack[0].locals['root'];
      if (typeof modRoot === 'string' && modRoot.startsWith('ref:0x')) {
        rootAddr = modRoot.slice(4);
      }
    }
    if (!rootAddr) {
      const first = Object.entries(event.heap).find(([, o]) => 'left' in o.fields && 'right' in o.fields);
      rootAddr = first ? first[0] : null;
    }
    if (!rootAddr) return { nodes: [], edges: [], width: 640, height: 240 };

    const nodes: Array<{ addr: string; label: string; x: number; y: number; active: boolean }> = [];
    const edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const visited = new Set<string>();

    const place = (addr: string, x: number, y: number, spread: number, depth: number) => {
      if (visited.has(addr) || depth > 7) return;
      const obj = event.heap[addr];
      if (!obj) return;
      visited.add(addr);
      const valField = obj.fields.val ?? obj.fields.data ?? obj.fields.value ?? obj.fields.key ?? addr;
      nodes.push({ addr, label: String(valField), x, y, active: activeAddrs.has(addr) });

      const leftVal = obj.fields.left;
      const rightVal = obj.fields.right;
      const nextSpread = Math.max(44, spread * 0.56);
      if (typeof leftVal === 'string' && leftVal.startsWith('ref:0x')) {
        edges.push({ x1: x, y1: y, x2: x - spread, y2: y + 72 });
        place(leftVal.slice(4), x - spread, y + 72, nextSpread, depth + 1);
      }
      if (typeof rightVal === 'string' && rightVal.startsWith('ref:0x')) {
        edges.push({ x1: x, y1: y, x2: x + spread, y2: y + 72 });
        place(rightVal.slice(4), x + spread, y + 72, nextSpread, depth + 1);
      }
    };

    place(rootAddr, 340, 44, 130, 0);
    const minX = Math.min(...nodes.map((n) => n.x), 40);
    const shiftX = minX < 40 ? 40 - minX : 0;
    const shiftedNodes = nodes.map((n) => ({ ...n, x: n.x + shiftX }));
    const shiftedEdges = edges.map((e) => ({
      ...e,
      x1: e.x1 + shiftX,
      x2: e.x2 + shiftX,
    }));
    const maxX = Math.max(...shiftedNodes.map((n) => n.x), 600) + 60;
    const maxY = Math.max(...shiftedNodes.map((n) => n.y), 200) + 50;
    return { nodes: shiftedNodes, edges: shiftedEdges, width: maxX, height: maxY };
  }, [event]);

  const heapObjects = useMemo(
    () =>
      event
        ? Object.entries(event.heap).filter(([addr]) => !boilerplateAddrs.has(addr))
        : [],
    [event, boilerplateAddrs]
  );

  // Compute dynamic SVG dimensions so NOTHING is ever cropped
  const { svgWidth, svgHeight } = useMemo(() => {
    if (!event) return { svgWidth: 680, svgHeight: 240 };
    if (effectiveMode === 'linked_list' && linkedListScene.nodes.length > 0) {
      const nodeCount = linkedListScene.nodes.length;
      const chainW = 104 + nodeCount * 204 - 56 + 96;
      const hasDetached = linkedListScene.detachedNodes.length > 0;
      const detachedW = hasDetached ? 90 + linkedListScene.detachedNodes.length * 184 : 0;
      const w = Math.max(660, chainW, detachedW);
      const h = hasDetached ? 360 : 250;
      return { svgWidth: w, svgHeight: h };
    }
    if ((effectiveMode === 'array' || effectiveMode === 'queue') && namedArrays.length > 0) {
      const maxLen = Math.max(...namedArrays.map((a) => a.obj.elements?.length ?? 0), 1);
      const w = Math.max(680, 64 + maxLen * 68);
      const h = Math.max(210, 48 + Math.min(namedArrays.length, 4) * 112);
      return { svgWidth: w, svgHeight: h };
    }
    if (effectiveMode === 'tree' && treeLayout.nodes.length > 0) {
      return { svgWidth: Math.max(680, treeLayout.width), svgHeight: Math.max(220, treeLayout.height) };
    }
    if (effectiveMode === 'stack' && namedArrays.length > 0) {
      const len = namedArrays[0].obj.elements?.length ?? 0;
      return { svgWidth: 680, svgHeight: Math.max(220, 64 + len * 36) };
    }
    if (heapObjects.length === 0) {
      const varCount = Math.max(1, highlights.assignments.length);
      const rows = Math.ceil(varCount / 3);
      return { svgWidth: 680, svgHeight: Math.max(195, 56 + rows * 76) };
    }
    const rows = Math.ceil(Math.max(1, heapObjects.length) / 3);
    return { svgWidth: 680, svgHeight: Math.max(210, 48 + rows * 118) };
  }, [
    event,
    effectiveMode,
    linkedListScene.nodes.length,
    linkedListScene.detachedNodes.length,
    namedArrays,
    treeLayout,
    heapObjects.length,
    highlights.assignments.length,
  ]);

  // Real Fit-to-Screen: measures the visible canvas viewport and the active diagram's intrinsic viewBox
  const handleFitToScreen = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      setZoom(1);
      return;
    }
    const svgEl = container.querySelector<SVGSVGElement>('[data-testid="visual-stage-svg"]');
    const vb = svgEl?.viewBox?.baseVal;
    const contentWidth = vb && vb.width > 0 ? vb.width : svgWidth;
    const contentHeight = vb && vb.height > 0 ? vb.height : svgHeight;

    const nextZoom = computeFitToScreenZoom({
      viewportWidth: container.clientWidth,
      viewportHeight: container.clientHeight,
      contentWidth,
      contentHeight,
      paddingX: 36,
      paddingY: 72,
    });
    setZoom(nextZoom);
    centerCanvasScroll();
  }, [svgWidth, svgHeight, centerCanvasScroll]);

  // Ctrl/Cmd + Mouse Wheel zoom directly on the Visual Stage canvas
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoom((z) => stepZoomIn(z, 0.1));
      } else if (e.deltaY > 0) {
        setZoom((z) => stepZoomOut(z, 0.1));
      }
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  // Drag-to-pan on canvas background when inspecting zoomed/large data structures
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | SVGElement | null;
    if (target && target.closest('button, select, input, a, .cursor-pointer')) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    setIsPanning(true);
  };

  useEffect(() => {
    if (!isPanning) return;
    const onMove = (e: MouseEvent) => {
      const start = panStartRef.current;
      const el = scrollContainerRef.current;
      if (!start || !el) return;
      el.scrollLeft = start.scrollLeft - (e.clientX - start.x);
      el.scrollTop = start.scrollTop - (e.clientY - start.y);
    };
    const onUp = () => {
      panStartRef.current = null;
      setIsPanning(false);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isPanning]);

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      handleZoomIn();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      handleZoomOut();
    } else if (e.key === '0') {
      e.preventDefault();
      handleFitToScreen();
    }
  };

  const selectedObj = selectedMemoryAddr && event ? event.heap[selectedMemoryAddr] : null;
  const selectedIncomingRefs = useMemo(() => {
    if (!selectedMemoryAddr || !event) return [];
    const incoming: string[] = [];
    for (const frame of event.callStack) {
      for (const [k, v] of Object.entries(frame.locals)) {
        if (v === `ref:${selectedMemoryAddr}`) incoming.push(`${frame.functionName}.${k}`);
      }
    }
    for (const [addr, obj] of Object.entries(event.heap)) {
      for (const [fk, fv] of Object.entries(obj.fields)) {
        if (fv === `ref:${selectedMemoryAddr}`) incoming.push(`${obj.type}@${addr}.${fk}`);
      }
    }
    return incoming;
  }, [selectedMemoryAddr, event]);

  const stageBody = (
    <section
      aria-label="Automatic Execution Visualization Stage"
      className={`flex flex-col bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 overflow-hidden ${
        isFullscreen
          ? 'fixed inset-3 z-50 rounded-xl shadow-2xl'
          : fillHeight
            ? 'rounded-lg h-full flex-1 min-h-0'
            : 'rounded-lg'
      }`}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] shrink-0">
        <div className="flex items-center gap-1.5 text-xs min-w-0">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Visual Stage
          </h2>
          <span aria-hidden="true" className="text-slate-400 shrink-0">·</span>
          <span className="text-slate-600 dark:text-slate-400 truncate">
            {diagramMode === 'auto' ? `Auto: ${detected.title}` : `Manual: ${diagramMode}`}
          </span>
          {effectiveMode === 'linked_list' && linkedListScene.nodes.length > 0 && (
            <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400 whitespace-nowrap shrink-0">
              ({linkedListScene.nodes.length} {linkedListScene.nodes.length === 1 ? 'node' : 'nodes'})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Visualization Layout Mode"
            value={diagramMode}
            onChange={(e) => setDiagramMode(e.target.value as DiagramLayoutMode)}
            className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 max-w-[118px]"
          >
            <option value="auto">Auto Detect</option>
            <option value="frames_objects">Frames &amp; Heap Objects</option>
            <option value="linked_list">Linked List (Linear)</option>
            <option value="array">Indexed Array</option>
            <option value="tree">Binary Tree</option>
            <option value="stack">Vertical Stack</option>
            <option value="queue">Horizontal Queue</option>
            <option value="memory">Memory &amp; Objects Grid</option>
          </select>

          <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] overflow-hidden">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_DIAGRAM_ZOOM}
              aria-label="Zoom out diagram"
              title="Zoom out (-)"
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetActualSize}
              aria-label="Reset zoom to 100%"
              title="Reset zoom to 100%"
              className="px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-x border-slate-200 dark:border-slate-700/80 transition-colors min-w-[42px] text-center"
            >
              {formatZoomPercent(zoom)}
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_DIAGRAM_ZOOM}
              aria-label="Zoom in diagram"
              title="Zoom in (+)"
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleFitToScreen}
            aria-label="Fit diagram to screen"
            title="Fit entire diagram to screen (0)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsFullscreen((f) => {
                const next = !f;
                requestAnimationFrame(() => {
                  if (next) {
                    setZoom(1.15);
                  } else {
                    setZoom(1);
                  }
                });
                return next;
              });
            }}
            aria-label={isFullscreen ? 'Exit Full Screen visualization' : 'Full Screen visualization'}
            title={isFullscreen ? 'Exit Full Screen' : 'Open Full Screen Visualizer Stage'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border border-violet-500/60 bg-violet-600/15 text-violet-700 dark:text-violet-200 hover:bg-violet-600/25 transition-colors whitespace-nowrap"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit Full Screen</span>
              </>
            ) : (
              <>
                <Expand className="w-3.5 h-3.5" />
                <span>Full Screen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Big Screen Interactive Playback Bar (step through full program inside Big Screen!) */}
      {isFullscreen && totalSteps > 0 && (
        <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#0B1020] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={stepPrev}
              disabled={currentStepIndex <= 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={stepNext}
              disabled={currentStepIndex >= totalSteps - 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827]"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={restartTrace}
              aria-label="Restart from step 1"
              className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3 flex-1 min-w-[240px]">
            <span className="font-mono text-xs font-semibold text-violet-700 dark:text-cyan-400 whitespace-nowrap tabular-nums">
              Step {currentStepIndex + 1} / {totalSteps}
            </span>
            <input
              type="range"
              aria-label="Big Screen timeline scrubber"
              min={0}
              max={Math.max(0, totalSteps - 1)}
              value={Math.max(0, currentStepIndex)}
              onChange={(e) => jumpToStep(Number(e.target.value))}
              className="flex-1 accent-violet-600 cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* Step Explanation + Highlighted Live Variable Assignments Strip */}
      {event && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1322] flex flex-col gap-1 shrink-0">
          <div className="flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold flex items-center gap-1.5 min-w-0">
              <span className="text-violet-600 dark:text-cyan-400 shrink-0">➜</span>
              <span className="text-violet-700 dark:text-violet-300 shrink-0 tabular-nums">
                {event.file}:{event.line}
              </span>
              <span aria-hidden="true" className="text-slate-400 shrink-0">—</span>
              <span className="truncate font-sans font-medium text-slate-700 dark:text-slate-200">
                {event.explanation.replace(/^Executed\s+[^—–-]+\s*[—–-]\s*/i, 'Executed: ')}
              </span>
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              {event.eventType}
              {event.isLibraryFrame ? ' · Library' : ''}
            </span>
          </div>

          {/* Live Variable State & First-Assigned Value Highlights */}
          <div
            data-testid="linear-live-assignments"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-mono"
          >
            <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 shrink-0">
              State:
            </span>
            {highlights.assignments.length === 0 ? (
              <span className="font-sans text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {currentStepIndex === 0 && totalSteps > 1
                  ? 'Entering function — click Next to see the first value assigned'
                  : 'No active local values yet at this step'}
              </span>
            ) : (
              highlights.assignments
                .filter((item) => item.name !== 'this')
                .slice(0, 6)
                .map((item) => {
                const isNew = item.status === 'assigned';
                const isUpd = item.status === 'updated';
                const isRemoved = item.status === 'removed';
                const containerCls = isNew
                  ? 'border-emerald-500/60 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
                  : isUpd
                    ? 'border-violet-500/70 bg-violet-500/18 text-violet-950 dark:text-violet-100'
                    : isRemoved
                      ? 'border-slate-300/60 dark:border-slate-700/60 opacity-55 text-slate-500 line-through'
                      : 'border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-[#131B2E] text-slate-800 dark:text-slate-200';

                // Format heap node references cleanly: Node(data=10, next=0x10002) (0x10003)
                const refObj = item.refAddress && event ? event.heap[item.refAddress] : null;
                let compactCurr = item.currentDisplay;
                if (refObj && 'next' in refObj.fields) {
                  const dVal = refObj.fields.data ?? refObj.fields.val ?? refObj.fields.value ?? '?';
                  const nVal =
                    typeof refObj.fields.next === 'string' && refObj.fields.next.startsWith('ref:')
                      ? refObj.fields.next.slice(4)
                      : 'NULL';
                  compactCurr = `${refObj.type}(data=${String(dVal)}, next=${nVal}) (${item.refAddress})`;
                } else if (compactCurr.length > 32) {
                  compactCurr = `${compactCurr.slice(0, 29)}…`;
                }

                const showInlineDiff =
                  isUpd &&
                  item.previousDisplay !== null &&
                  !refObj &&
                  item.previousDisplay.length <= 16;

                const clickable = Boolean(item.refAddress);
                const inner = (
                  <>
                    {isNew && (
                      <span className="text-[9px] font-sans font-bold text-emerald-700 dark:text-emerald-300">
                        NEW
                      </span>
                    )}
                    {isUpd && (
                      <span className="text-[9px] font-sans font-bold text-violet-700 dark:text-purple-300">
                        UPD
                      </span>
                    )}
                    <span className="font-semibold">{item.name}</span>
                    <span className="text-slate-400">=</span>
                    {showInlineDiff ? (
                      <span className="tabular-nums">
                        <span className="text-slate-400 line-through mr-1">
                          {item.previousDisplay}
                        </span>
                        <span className="font-bold text-violet-700 dark:text-cyan-300">
                          ➜ {compactCurr}
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`tabular-nums ${
                          isNew
                            ? 'font-bold text-emerald-700 dark:text-emerald-300'
                            : isUpd
                              ? 'font-semibold text-violet-800 dark:text-violet-200'
                              : ''
                        }`}
                      >
                        {compactCurr}
                      </span>
                    )}
                  </>
                );

                return clickable ? (
                  <button
                    key={`${item.scope}:${item.name}`}
                    type="button"
                    onClick={() => setSelectedMemoryAddr(item.refAddress ?? null)}
                    title={`Inspect ${item.name} at ${item.refAddress}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border whitespace-nowrap shrink-0 transition-colors hover:border-cyan-400 ${containerCls}`}
                  >
                    {inner}
                  </button>
                ) : (
                  <span
                    key={`${item.scope}:${item.name}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${containerCls}`}
                  >
                    {inner}
                  </span>
                );
              })
            )}
          </div>

          {(event.branchInfo || event.loopInfo) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {event.branchInfo && (
                <div className="inline-flex items-center gap-2 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Condition:</span>
                  <span className="text-slate-900 dark:text-slate-100">{event.branchInfo.expression}</span>
                  <span
                    className={`font-bold ${
                      event.branchInfo.result
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {event.branchInfo.result ? '✓ TRUE' : '✕ FALSE'}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">→ {event.branchInfo.branchTaken}</span>
                </div>
              )}
              {event.loopInfo && (
                <div className="inline-flex items-center gap-2 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Loop:</span>
                  <span className="font-semibold text-violet-700 dark:text-violet-300 tabular-nums">
                    Iteration {event.loopInfo.iteration}
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">({event.loopInfo.condition})</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Processed User Input indicator when program consumed STDIN */}
      {event && stdinHistory.length > 0 && (
        <div className="px-3 py-1 border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0B1020] flex flex-wrap items-center gap-2 text-xs shrink-0">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Inputs used:
          </span>
          <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap gap-1.5">
            {stdinHistory.map((item) => (
              <span
                key={item.index}
                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300"
              >
                {item.value}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable, Centered Interactive Horizontal SVG Canvas + Floating Info Callout & Chain Legend */}
      <div
        className={`relative w-full overflow-hidden bg-slate-50/40 dark:bg-[#0B0F19] ${
          isFullscreen || fillHeight ? 'flex-1 min-h-0' : compact ? 'h-[235px]' : 'h-[300px]'
        }`}
      >
        {/* Top-Right Execution Info Callout Card (100% driven by live execution state) */}
        {event && effectiveMode === 'linked_list' && linkedListScene.nodes.length > 0 && (
          <div
            data-testid="execution-info-callout"
            className="hidden sm:block absolute top-3 right-3 z-10 max-w-[295px] rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-[#111829]/90 backdrop-blur px-3 py-2 shadow-lg pointer-events-none"
          >
            <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 mb-0.5">
              Execution Info:
            </div>
            <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300 font-mono">
              {linkedListScene.executionInfo.headline}
            </p>
            {linkedListScene.executionInfo.sequence && (
              <p className="mt-1 text-[11px] leading-snug text-violet-700 dark:text-violet-300 font-mono font-medium">
                {linkedListScene.executionInfo.sequence}
              </p>
            )}
          </div>
        )}

        {/* Bottom-Left Chain Legend Bar */}
        {event && effectiveMode === 'linked_list' && linkedListScene.legendText && (
          <div
            data-testid="linked-list-legend"
            className="absolute bottom-3 left-3 z-10 max-w-[calc(100%-235px)] inline-flex items-center gap-2 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-[#111829]/90 backdrop-blur px-3 py-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 shadow-md truncate"
          >
            <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0 shadow-[0_0_8px_rgba(139,92,246,0.9)]" />
            <span className="truncate">{linkedListScene.legendText}</span>
          </div>
        )}

        {/* Bottom-Right Floating On-Canvas Zoom In, Zoom Out & Fit-to-Screen Controls */}
        {event && (
          <div
            role="toolbar"
            aria-label="Diagram canvas zoom controls"
            data-testid="canvas-zoom-controls"
            className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-0.5 rounded-lg border border-slate-200/90 dark:border-slate-700/85 bg-white/95 dark:bg-[#111829]/95 backdrop-blur px-1.5 py-1 shadow-lg"
          >
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_DIAGRAM_ZOOM}
              data-testid="canvas-zoom-out"
              aria-label="Canvas zoom out"
              title="Zoom out (- or Ctrl+Scroll)"
              className="p-1.5 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetActualSize}
              data-testid="canvas-zoom-level"
              aria-label="Reset diagram zoom to 100%"
              title="Click to reset zoom to 100%"
              className="px-1.5 py-1 rounded text-[11px] font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[44px] text-center transition-colors"
            >
              {formatZoomPercent(zoom)}
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_DIAGRAM_ZOOM}
              data-testid="canvas-zoom-in"
              aria-label="Canvas zoom in"
              title="Zoom in (+ or Ctrl+Scroll)"
              className="p-1.5 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={handleFitToScreen}
              data-testid="canvas-fit-screen"
              aria-label="Fit diagram to screen"
              title="Fit entire data structure to screen (0)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-500/15 transition-colors whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          tabIndex={0}
          aria-label="Interactive diagram canvas viewport"
          onMouseDown={handleCanvasMouseDown}
          onKeyDown={handleCanvasKeyDown}
          className={`w-full h-full overflow-auto focus:outline-none ${
            event ? (isPanning ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
          }`}
        >
        {!event ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Click <span className="font-semibold text-violet-600 dark:text-violet-400">Run Visualization</span> to visualize live data structures.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Arrays, linked lists, stacks, queues, trees, graphs, and Frames → Heap Objects pointer graphs update automatically from real execution.
            </p>
          </div>
        ) : effectiveMode === 'frames_objects' ? (
          <FramesObjectsDiagram
            event={event}
            selectedMemoryAddr={selectedMemoryAddr}
            onSelectAddress={setSelectedMemoryAddr}
            zoom={zoom}
            hideAutoDriver={!stepIntoLibrary}
          />
        ) : (
          <div
            className={
              effectiveMode === 'linked_list' && linkedListScene.nodes.length > 0
                ? 'min-w-full min-h-full flex items-center justify-center px-4 pt-16 pb-12'
                : 'min-w-full min-h-full flex items-start justify-start p-2'
            }
          >
          <svg
            data-testid="visual-stage-svg"
            width={Math.round(svgWidth * zoom)}
            height={Math.round(svgHeight * zoom)}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="block select-none"
          >
            <defs>
              <marker
                id="algoverse-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#a855f7" />
              </marker>
              <marker
                id="algoverse-arrow-emerald"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
              </marker>
              <filter id="algoverse-purple-glow" x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="4.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* ARRAY / QUEUE VIEW — ALL ELEMENTS RENDERED WITH LIVE CHANGE & POINTER HIGHLIGHTS */}
            {(effectiveMode === 'array' || effectiveMode === 'queue') && namedArrays.length > 0 && (
              <g>
                {namedArrays.slice(0, 4).map((arrItem, rowIdx) => {
                  const yBase = 44 + rowIdx * 108;
                  const elems = arrItem.obj.elements ?? [];
                  const pointers = getIndexPointers(event, elems.length);
                  const changedIndices = new Set(highlights.changedArrayIndices[arrItem.addr] ?? []);
                  const isNewArray = highlights.createdHeapAddrs.has(arrItem.addr);
                  const cellW = 58;
                  return (
                    <g key={arrItem.addr} transform={`translate(24, ${yBase})`}>
                      <text
                        x={0}
                        y={-14}
                        onClick={() => setSelectedMemoryAddr(arrItem.addr)}
                        className="fill-slate-700 dark:fill-slate-200 text-[12px] font-mono font-semibold cursor-pointer hover:fill-violet-400"
                      >
                        {arrItem.label} ({arrItem.obj.type}, len={elems.length}) · {arrItem.obj.addressKind} {arrItem.addr}
                        {isNewArray ? ' · NEW' : ''}
                      </text>
                      {elems.map((el, idx) => {
                        const matchedPtrs = pointers.filter((p) => p.index === idx);
                        const isCellChanged = changedIndices.has(idx);
                        const hasMovedPtr = matchedPtrs.some((p) => highlights.activePointerNames.has(p.name));
                        const isHighlighted = matchedPtrs.length > 0;
                        const x = idx * (cellW + 8);
                        return (
                          <g
                            key={idx}
                            transform={`translate(${x}, 0)`}
                            onClick={() => setSelectedMemoryAddr(arrItem.addr)}
                            className="cursor-pointer"
                          >
                            {isCellChanged && (
                              <text
                                x={cellW / 2}
                                y={-4}
                                textAnchor="middle"
                                className="fill-emerald-600 dark:fill-emerald-400 text-[9px] font-mono font-bold"
                              >
                                {isNewArray ? 'NEW' : 'UPD'}
                              </text>
                            )}
                            <rect
                              width={cellW}
                              height={42}
                              rx={6}
                              className={
                                isCellChanged
                                  ? 'fill-emerald-500/20 stroke-emerald-400'
                                  : isHighlighted
                                    ? 'fill-violet-600/25 stroke-violet-500'
                                    : 'fill-white dark:fill-[#151D30] stroke-slate-300 dark:stroke-slate-700'
                              }
                              strokeWidth={isCellChanged || hasMovedPtr ? 2.4 : isHighlighted ? 2 : 1.25}
                            />
                            <text
                              x={cellW / 2}
                              y={25}
                              textAnchor="middle"
                              className="fill-slate-900 dark:fill-slate-100 text-[12px] font-mono font-semibold"
                            >
                              {formatRuntimeValue(el, event.heap).slice(0, 8)}
                            </text>
                            <text
                              x={cellW / 2}
                              y={56}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                            >
                              [{idx}]
                            </text>
                            {matchedPtrs.length > 0 && (
                              <text
                                x={cellW / 2}
                                y={72}
                                textAnchor="middle"
                                className={
                                  hasMovedPtr
                                    ? 'fill-emerald-600 dark:fill-emerald-300 text-[10px] font-mono font-bold'
                                    : 'fill-cyan-700 dark:fill-cyan-300 text-[10px] font-mono font-bold'
                                }
                              >
                                ▲ {matchedPtrs.map((p) => p.name).join(',')}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </g>
            )}

            {/* VERTICAL STACK VIEW */}
            {effectiveMode === 'stack' && namedArrays.length > 0 && (
              <g transform="translate(240, 28)">
                <text x={0} y={-8} className="fill-slate-700 dark:fill-slate-200 text-[12px] font-mono font-semibold">
                  Stack: {namedArrays[0].label} (size={namedArrays[0].obj.elements?.length ?? 0})
                </text>
                {[...(namedArrays[0].obj.elements ?? [])].reverse().map((el, i) => (
                  <g key={i} transform={`translate(0, ${i * 34})`}>
                    <rect
                      width={160}
                      height={28}
                      rx={5}
                      className={
                        i === 0
                          ? 'fill-violet-600/20 stroke-violet-500'
                          : 'fill-white dark:fill-[#151D30] stroke-slate-300 dark:stroke-slate-700'
                      }
                      strokeWidth={i === 0 ? 2 : 1.2}
                    />
                    <text x={80} y={18} textAnchor="middle" className="fill-slate-900 dark:fill-slate-100 text-[12px] font-mono font-semibold">
                      {formatRuntimeValue(el, event.heap)}
                    </text>
                    {i === 0 && (
                      <text x={172} y={18} className="fill-cyan-600 dark:fill-cyan-300 text-[11px] font-mono font-semibold">
                        ← TOP
                      </text>
                    )}
                  </g>
                ))}
              </g>
            )}

            {/* MASSIVE CRYSTAL-CLEAR LINKED LIST VIEW — GLOWING CURRENT NODE, COLOR-CODED POINTERS & DETACHED PENDING NODES */}
            {effectiveMode === 'linked_list' && linkedListScene.nodes.length > 0 && (() => {
              const nodeW = 148;
              const nodeH = 74;
              const stride = 204;
              const chainTotalW = linkedListScene.nodes.length * stride - (stride - nodeW);
              const startX = Math.max(92, Math.round((svgWidth - chainTotalW) / 2));
              const startY = 86;

              const pillStyle = (role: PointerColorRole) => {
                if (role === 'emerald') {
                  return { bg: 'rgba(16,185,129,0.22)', stroke: '#34d399', text: '#6ee7b7' };
                }
                if (role === 'teal') {
                  return { bg: 'rgba(20,184,166,0.22)', stroke: '#2dd4bf', text: '#5eead4' };
                }
                if (role === 'amber') {
                  return { bg: 'rgba(245,158,11,0.2)', stroke: '#fbbf24', text: '#fde68a' };
                }
                if (role === 'purple') {
                  return { bg: 'rgba(168,85,247,0.25)', stroke: '#a855f7', text: '#e9d5ff' };
                }
                return { bg: 'rgba(6,182,212,0.18)', stroke: '#22d3ee', text: '#67e8f9' };
              };

              return (
                <g>
                  <g transform={`translate(${startX}, ${startY})`}>
                    {/* HEAD Label */}
                    <text
                      x={-18}
                      y={nodeH / 2 + 5}
                      textAnchor="end"
                      className="fill-cyan-600 dark:fill-cyan-300 text-[13px] font-mono font-bold tracking-wide"
                    >
                      HEAD →
                    </text>

                    {linkedListScene.nodes.map((node, idx) => {
                      const x = idx * stride;
                      const isSelected = selectedMemoryAddr === node.addr;
                      const isActiveCurrent = node.activePointerName !== null;
                      const isTail = idx === linkedListScene.nodes.length - 1 && !linkedListScene.cycleTarget;

                      const secondaryPointers = node.pointers.filter((p) => !p.isActive);
                      const primaryActivePtr = node.pointers.find((p) => p.isActive) ?? null;

                      return (
                        <g
                          key={node.addr}
                          transform={`translate(${x}, 0)`}
                          onClick={() => setSelectedMemoryAddr(node.addr)}
                          className="cursor-pointer"
                        >
                          {/* Active pointer headline above node (e.g. `tail ▼ (UPDATED)`) */}
                          {primaryActivePtr && (
                            <text
                              x={nodeW / 2}
                              y={secondaryPointers.length > 0 ? -56 : -22}
                              textAnchor="middle"
                              className="fill-violet-600 dark:fill-purple-300 text-[13px] font-mono font-bold"
                            >
                              {primaryActivePtr.name} ▼ ({node.isNew ? 'NEW' : 'UPDATED'})
                            </text>
                          )}

                          {/* Secondary pointer badges (`slow ▼`, `left ▼`) when active node also has other pointers; standard tags only on non-active nodes */}
                          {isActiveCurrent ? (
                            secondaryPointers.length > 0 ? (
                              <g>
                                {secondaryPointers.slice(0, 2).map((ptr, pIdx) => {
                                  const count = Math.min(secondaryPointers.length, 2);
                                  const badgeW = 62;
                                  const totalBadgesW = count * badgeW + (count - 1) * 8;
                                  const bx = (nodeW - totalBadgesW) / 2 + pIdx * (badgeW + 8);
                                  const st = pillStyle(ptr.colorRole);
                                  return (
                                    <g key={ptr.name} transform={`translate(${bx}, -44)`}>
                                      <rect
                                        width={badgeW}
                                        height={20}
                                        rx={5}
                                        fill={st.bg}
                                        stroke={st.stroke}
                                        strokeWidth={1.2}
                                      />
                                      <text
                                        x={badgeW / 2}
                                        y={14}
                                        textAnchor="middle"
                                        fill={st.text}
                                        className="text-[11px] font-mono font-bold"
                                      >
                                        {ptr.name} ▼
                                      </text>
                                      <text
                                        x={badgeW / 2}
                                        y={29}
                                        textAnchor="middle"
                                        fill={st.stroke}
                                        className="text-[10px] font-mono font-bold"
                                      >
                                        ↓
                                      </text>
                                    </g>
                                  );
                                })}
                              </g>
                            ) : null
                          ) : (
                            <>
                              {/* Standard pointer tags above non-active nodes */}
                              {node.pointers.length > 0 && (
                                <text
                                  x={nodeW / 2}
                                  y={-28}
                                  textAnchor="middle"
                                  className="fill-cyan-700 dark:fill-cyan-300 text-[12px] font-mono font-bold"
                                >
                                  {node.pointers.map((p) => p.name).join(', ')} ▼
                                </text>
                              )}
                              {/* Node index #0, #1, #2 */}
                              <text
                                x={nodeW / 2}
                                y={-10}
                                textAnchor="middle"
                                className={
                                  node.isNew
                                    ? 'fill-emerald-600 dark:fill-emerald-400 text-[11px] font-mono font-bold'
                                    : node.isUpdated
                                      ? 'fill-amber-600 dark:fill-amber-300 text-[11px] font-mono font-bold'
                                      : 'fill-slate-500 dark:fill-slate-400 text-[11px] font-mono'
                                }
                              >
                                {node.isNew ? `#${idx} · NEW` : node.isUpdated ? `#${idx} · UPD` : `#${idx}`}
                              </text>
                            </>
                          )}

                          {/* Node Card */}
                          <rect
                            width={nodeW}
                            height={nodeH}
                            rx={10}
                            filter={isActiveCurrent || isSelected ? 'url(#algoverse-purple-glow)' : undefined}
                            className={
                              isSelected
                                ? 'fill-cyan-500/20 stroke-cyan-400'
                                : isActiveCurrent
                                  ? 'fill-violet-600/25 dark:fill-[#1D163A] stroke-purple-400'
                                  : node.isNew
                                    ? 'fill-emerald-500/18 dark:fill-[#102624] stroke-emerald-400'
                                    : node.isUpdated
                                      ? 'fill-amber-500/15 dark:fill-[#221D14] stroke-amber-400'
                                      : 'fill-white dark:fill-[#161B33] stroke-violet-500/65 dark:stroke-violet-400/70'
                            }
                            strokeWidth={isActiveCurrent || isSelected ? 3 : 1.75}
                          />

                          {/* CURRENT: <ptr> Top-Edge Pill Badge on Active Node */}
                          {isActiveCurrent && node.activePointerName && (
                            <g transform={`translate(${(nodeW - 96) / 2}, -11)`}>
                              <rect
                                width={96}
                                height={20}
                                rx={10}
                                fill="#a855f7"
                                stroke="#e9d5ff"
                                strokeWidth={1}
                              />
                              <text
                                x={48}
                                y={13.5}
                                textAnchor="middle"
                                fill="#ffffff"
                                className="text-[10px] font-mono font-bold tracking-wide"
                              >
                                CURRENT: {node.activePointerName}
                              </text>
                            </g>
                          )}

                          {/* Cell Divider */}
                          <line
                            x1={76}
                            y1={isActiveCurrent ? 10 : 0}
                            x2={76}
                            y2={nodeH}
                            className="stroke-slate-300 dark:stroke-violet-400/35"
                            strokeWidth={1.2}
                          />

                          {/* Cell Labels: data | next */}
                          <text
                            x={38}
                            y={23}
                            textAnchor="middle"
                            className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono"
                          >
                            data
                          </text>
                          <text
                            x={112}
                            y={23}
                            textAnchor="middle"
                            className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono"
                          >
                            next
                          </text>

                          {/* Large Bold Node Data Value */}
                          <text
                            x={38}
                            y={54}
                            textAnchor="middle"
                            className="fill-slate-900 dark:fill-white text-[20px] font-mono font-bold"
                          >
                            {node.dataVal.slice(0, 6)}
                          </text>

                          {/* Next Pointer Indicator (dot or NULL box) */}
                          {node.nextAddr ? (
                            <circle cx={112} cy={48} r={4.5} fill="#c084fc" />
                          ) : (
                            <text
                              x={112}
                              y={52}
                              textAnchor="middle"
                              className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono font-semibold"
                            >
                              NULL ⧇
                            </text>
                          )}

                          {/* Bottom Heap Address & Next Target Metadata */}
                          <text
                            x={nodeW / 2}
                            y={nodeH + 20}
                            textAnchor="middle"
                            className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono"
                          >
                            {node.addr}
                          </text>
                          <text
                            x={nodeW / 2}
                            y={nodeH + 36}
                            textAnchor="middle"
                            className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono"
                          >
                            next: {node.nextAddr ?? 'NULL'}
                          </text>

                          {/* Thick Glowing Arrow to Next Node */}
                          {node.nextAddr && idx < linkedListScene.nodes.length - 1 && (
                            <line
                              x1={nodeW}
                              y1={nodeH / 2}
                              x2={stride - 4}
                              y2={nodeH / 2}
                              stroke={node.isNew || node.isUpdated ? '#34d399' : '#a855f7'}
                              strokeWidth={3}
                              markerEnd={
                                node.isNew || node.isUpdated
                                  ? 'url(#algoverse-arrow-emerald)'
                                  : 'url(#algoverse-arrow)'
                              }
                            />
                          )}

                          {/* TAIL Label */}
                          {isTail && (
                            <text
                              x={nodeW + 16}
                              y={nodeH / 2 + 5}
                              className="fill-pink-600 dark:fill-pink-400 text-[13px] font-mono font-bold tracking-wide"
                            >
                              ← TAIL
                            </text>
                          )}
                          {idx === linkedListScene.nodes.length - 1 && linkedListScene.cycleTarget && (
                            <text
                              x={nodeW + 14}
                              y={nodeH / 2 + 5}
                              className="fill-amber-500 text-[12px] font-mono font-bold"
                            >
                              ↺ LOOP→{linkedListScene.cycleTarget}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>

                  {/* DETACHED / PENDING HEAP NODES (e.g. `right` waiting to be merged, `second` split half) */}
                  {linkedListScene.detachedNodes.length > 0 && (
                    <g
                      data-testid="detached-pending-nodes"
                      transform={`translate(${Math.max(
                        startX + chainTotalW - linkedListScene.detachedNodes.length * 170,
                        40
                      )}, ${startY + nodeH + 78})`}
                    >
                      {linkedListScene.detachedNodes.slice(0, 3).map((det, dIdx) => {
                        const dx = dIdx * 176;
                        const boxW = 156;
                        const boxH = 74;
                        const isSel = selectedMemoryAddr === det.addr;
                        return (
                          <g
                            key={det.addr}
                            transform={`translate(${dx}, 0)`}
                            onClick={() => setSelectedMemoryAddr(det.addr)}
                            className="cursor-pointer"
                          >
                            <text
                              x={boxW / 2}
                              y={-10}
                              textAnchor="middle"
                              className="fill-slate-600 dark:fill-slate-300 text-[12px] font-mono font-bold"
                            >
                              {det.pointers.join(', ')} ▼
                            </text>
                            <rect
                              width={boxW}
                              height={boxH}
                              rx={10}
                              strokeDasharray="6 4"
                              className={
                                isSel
                                  ? 'fill-cyan-500/18 stroke-cyan-400'
                                  : det.isActive
                                    ? 'fill-amber-500/12 dark:fill-[#1A1A2E] stroke-amber-400/80'
                                    : 'fill-slate-100/70 dark:fill-[#12182B] stroke-slate-400 dark:stroke-slate-600'
                              }
                              strokeWidth={isSel || det.isActive ? 2 : 1.5}
                            />
                            <text
                              x={boxW / 2}
                              y={20}
                              textAnchor="middle"
                              className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-mono font-semibold"
                            >
                              Node {det.pointers[0]}
                            </text>
                            <text
                              x={boxW / 2}
                              y={36}
                              textAnchor="middle"
                              className="fill-slate-700 dark:fill-slate-200 text-[11px] font-mono"
                            >
                              (data={det.chainValues.join('→')})
                            </text>
                            <text
                              x={boxW / 2}
                              y={51}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono"
                            >
                              @{det.addr}
                            </text>
                            <text
                              x={boxW / 2}
                              y={65}
                              textAnchor="middle"
                              className="fill-violet-600 dark:fill-slate-400 text-[10px] font-mono"
                            >
                              [{det.statusLabel}]
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })()}

            {/* BINARY TREE VIEW — CLICKABLE NODES */}
            {effectiveMode === 'tree' && treeLayout.nodes.length > 0 && (
              <g>
                {treeLayout.edges.map((edge, idx) => (
                  <line
                    key={idx}
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    className="stroke-slate-400 dark:stroke-slate-600"
                    strokeWidth={1.5}
                  />
                ))}
                {treeLayout.nodes.map((n) => {
                  const isSel = selectedMemoryAddr === n.addr;
                  return (
                    <g
                      key={n.addr}
                      transform={`translate(${n.x}, ${n.y})`}
                      onClick={() => setSelectedMemoryAddr(n.addr)}
                      className="cursor-pointer"
                    >
                      <circle
                        r={21}
                        className={
                          isSel
                            ? 'fill-cyan-500/30 stroke-cyan-400'
                            : n.active
                              ? 'fill-violet-600/25 stroke-cyan-400'
                              : 'fill-white dark:fill-[#151D30] stroke-violet-500'
                        }
                        strokeWidth={isSel || n.active ? 2.5 : 1.5}
                      />
                      <text y={5} textAnchor="middle" className="fill-slate-900 dark:fill-slate-100 text-[13px] font-mono font-semibold">
                        {n.label}
                      </text>
                      <text y={33} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                        {n.addr}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* LINEAR VARIABLE ASSIGNMENTS & OBJECTS VIEW — HIGHLIGHTS FIRST VALUE ASSIGNED & UPDATES */}
            {(effectiveMode === 'memory' ||
              effectiveMode === 'graph' ||
              (effectiveMode === 'array' && namedArrays.length === 0) ||
              (effectiveMode === 'stack' && namedArrays.length === 0) ||
              (effectiveMode === 'queue' && namedArrays.length === 0) ||
              (effectiveMode === 'linked_list' && linkedListScene.nodes.length === 0) ||
              (effectiveMode === 'tree' && treeLayout.nodes.length === 0)) && (
              <g transform="translate(24, 22)">
                {heapObjects.length === 0 ? (
                  <g>
                    <text x={0} y={16} className="fill-slate-700 dark:fill-slate-200 text-[12px] font-semibold">
                      Active Stack Frame · {visibleFrames[visibleFrames.length - 1]?.functionName ?? 'terminated'}()
                    </text>
                    {highlights.assignments.length === 0 ? (
                      <text x={0} y={48} className="fill-slate-500 dark:fill-slate-400 text-[12px]">
                        Ready at function entry — press Next to trace the first assigned value.
                      </text>
                    ) : (
                      highlights.assignments.map((item, idx) => {
                        const isNew = item.status === 'assigned';
                        const isUpd = item.status === 'updated';
                        return (
                          <g
                            key={`${item.scope}:${item.name}`}
                            transform={`translate(${(idx % 3) * 212}, ${32 + Math.floor(idx / 3) * 74})`}
                          >
                            <rect
                              width={198}
                              height={60}
                              rx={6}
                              className={
                                isNew
                                  ? 'fill-emerald-500/15 stroke-emerald-400'
                                  : isUpd
                                    ? 'fill-violet-600/20 stroke-violet-400'
                                    : 'fill-white dark:fill-[#151D30] stroke-slate-300 dark:stroke-slate-700'
                              }
                              strokeWidth={isNew || isUpd ? 2.2 : 1.2}
                            />
                            <text x={12} y={20} className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono font-semibold">
                              {item.name} ({item.type})
                            </text>
                            {(isNew || isUpd) && (
                              <text
                                x={186}
                                y={20}
                                textAnchor="end"
                                className={
                                  isNew
                                    ? 'fill-emerald-600 dark:fill-emerald-300 text-[10px] font-mono font-bold'
                                    : 'fill-cyan-600 dark:fill-cyan-300 text-[10px] font-mono font-bold'
                                }
                              >
                                {isNew ? '+ NEW' : 'Δ UPD'}
                              </text>
                            )}
                            <text
                              x={12}
                              y={44}
                              className={
                                isNew
                                  ? 'fill-emerald-700 dark:fill-emerald-200 text-[13px] font-mono font-bold'
                                  : isUpd
                                    ? 'fill-violet-700 dark:fill-cyan-200 text-[13px] font-mono font-bold'
                                    : 'fill-slate-900 dark:fill-slate-100 text-[13px] font-mono font-semibold'
                              }
                            >
                              {isUpd && item.previousDisplay !== null
                                ? `${item.previousDisplay.slice(0, 8)} ➜ ${item.currentDisplay.slice(0, 10)}`
                                : item.currentDisplay.slice(0, 20)}
                            </text>
                          </g>
                        );
                      })
                    )}
                  </g>
                ) : (
                  heapObjects.map(([addr, obj], idx) => {
                    const isSel = selectedMemoryAddr === addr;
                    const isNewObj = highlights.createdHeapAddrs.has(addr);
                    const isUpdObj = highlights.updatedHeapAddrs.has(addr);
                    return (
                      <g
                        key={addr}
                        transform={`translate(${(idx % 3) * 212}, ${Math.floor(idx / 3) * 112})`}
                        onClick={() => setSelectedMemoryAddr(addr)}
                        className="cursor-pointer"
                      >
                        <rect
                          width={198}
                          height={94}
                          rx={6}
                          className={
                            isSel
                              ? 'fill-cyan-500/20 stroke-cyan-400'
                              : isNewObj
                                ? 'fill-emerald-500/15 stroke-emerald-400'
                                : isUpdObj
                                  ? 'fill-amber-500/15 stroke-amber-400'
                                  : 'fill-white dark:fill-[#151D30] stroke-slate-300 dark:stroke-slate-700'
                          }
                          strokeWidth={isSel || isNewObj || isUpdObj ? 2.2 : 1.25}
                        />
                        <text x={10} y={20} className="fill-violet-700 dark:fill-violet-300 text-[11px] font-mono font-semibold">
                          {obj.type} · {addr} {isNewObj ? '· NEW' : isUpdObj ? '· UPD' : ''}
                        </text>
                        <line x1={0} y1={28} x2={198} y2={28} className="stroke-slate-200 dark:stroke-slate-800" />
                        {obj.elements ? (
                          <text x={10} y={50} className="fill-slate-800 dark:fill-slate-200 text-[11px] font-mono">
                            [{obj.elements.slice(0, 6).map((e) => formatRuntimeValue(e, event.heap)).join(', ')}
                            {obj.elements.length > 6 ? ', …' : ''}]
                          </text>
                        ) : (
                          Object.entries(obj.fields)
                            .slice(0, 3)
                            .map(([fk, fv], fi) => (
                              <text
                                key={fk}
                                x={10}
                                y={46 + fi * 16}
                                className="fill-slate-800 dark:fill-slate-200 text-[11px] font-mono"
                              >
                                {fk}: {formatRuntimeValue(fv, event.heap).slice(0, 18)}
                              </text>
                            ))
                        )}
                      </g>
                    );
                  })
                )}
              </g>
            )}
          </svg>
          </div>
        )}
        </div>
      </div>

      {/* Interactive Memory Address Inspector Strip (opens when any node/object is clicked) */}
      {selectedObj && selectedMemoryAddr && (
        <div
          data-testid="memory-address-inspector"
          className="px-3 py-2.5 border-t border-cyan-500/40 bg-cyan-500/10 dark:bg-[#0D1A2B] text-xs font-mono"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="font-semibold text-cyan-800 dark:text-cyan-300">
              Memory Address Inspector — {selectedObj.type} @ {selectedMemoryAddr} ({selectedObj.addressKind} Runtime Address)
            </span>
            <button
              type="button"
              onClick={() => setSelectedMemoryAddr(null)}
              aria-label="Close memory address inspector"
              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <span className="text-slate-500">Status: </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Allocated</span>
            </div>
            <div>
              <span className="text-slate-500">Type: </span>
              <span className="text-slate-900 dark:text-slate-100">{selectedObj.type}</span>
            </div>
            <div>
              <span className="text-slate-500">Data/Val: </span>
              <span className="text-slate-900 dark:text-slate-100">
                {String(
                  selectedObj.fields.data ??
                    selectedObj.fields.val ??
                    selectedObj.fields.value ??
                    (selectedObj.elements ? `[len=${selectedObj.elements.length}]` : 'object')
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Next Ptr: </span>
              <span className="text-violet-700 dark:text-violet-300">
                {typeof selectedObj.fields.next === 'string' && selectedObj.fields.next.startsWith('ref:')
                  ? selectedObj.fields.next.slice(4)
                  : 'NULL'}
              </span>
            </div>
          </div>
          {selectedIncomingRefs.length > 0 && (
            <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              Referenced by: <strong className="text-cyan-700 dark:text-cyan-300">{selectedIncomingRefs.join(', ')}</strong>
            </div>
          )}
        </div>
      )}
    </section>
  );

  if (isFullscreen) {
    return (
      <>
        <div className="fixed inset-0 z-40 bg-slate-950/75" onClick={() => setIsFullscreen(false)} />
        {stageBody}
      </>
    );
  }
  return stageBody;
};
