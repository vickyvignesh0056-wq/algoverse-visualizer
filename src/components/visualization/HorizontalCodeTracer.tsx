import React, { useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Layers,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { formatRuntimeValue } from '../../engine/traceStore';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

const POINTER_NAME_SET = new Set([
  'head',
  'tail',
  'curr',
  'current',
  'temp',
  'tmp',
  'next',
  'prev',
  'previous',
  'node',
  'newnode',
  'ptr',
  'p',
  'q',
  'root',
  'left',
  'right',
  'low',
  'high',
  'mid',
  'start',
  'end',
  'front',
  'rear',
  'top',
  'slow',
  'fast',
  'i',
  'j',
  'k',
  'pivot',
]);

/**
 * Mode 1: Horizontal Code Tracer
 * Displays source code alongside live variable values, pointer movements,
 * branch TRUE/FALSE evaluations, loop iterations, recursive call stack,
 * and a horizontal step-by-step execution sequence.
 */
export const HorizontalCodeTracer: React.FC = () => {
  const files = useAlgoVerseStore((s) => s.files);
  const activeFile = useAlgoVerseStore((s) => s.activeFile);
  const restoredState = useAlgoVerseStore((s) => s.restoredState);
  const currentStepIndex = useAlgoVerseStore((s) => s.currentStepIndex);
  const totalSteps = useAlgoVerseStore((s) => s.totalSteps);
  const nextStepLine = useAlgoVerseStore((s) => s.nextStepLine);
  const nextStepFile = useAlgoVerseStore((s) => s.nextStepFile);
  const isPlaying = useAlgoVerseStore((s) => s.isPlaying);
  const traceVersion = useAlgoVerseStore((s) => s.traceVersion);
  const stepPrev = useAlgoVerseStore((s) => s.stepPrev);
  const stepNext = useAlgoVerseStore((s) => s.stepNext);
  const togglePlay = useAlgoVerseStore((s) => s.togglePlay);
  const restartTrace = useAlgoVerseStore((s) => s.restartTrace);
  const jumpToStep = useAlgoVerseStore((s) => s.jumpToStep);
  const requestRunVisualization = useAlgoVerseStore((s) => s.requestRunVisualization);

  const codeScrollRef = useRef<HTMLDivElement | null>(null);
  const stepsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const activeStepCardRef = useRef<HTMLButtonElement | null>(null);

  const event = restoredState?.event ?? null;
  const variableDiffs = restoredState?.variableDiffs ?? [];
  const hasTrace = totalSteps > 0 && event !== null;

  const currentFileName = event && files.some((f) => f.name === event.file) ? event.file : activeFile;
  const sourceFile = files.find((f) => f.name === currentFileName) ?? files[0];
  const sourceLines = useMemo(() => (sourceFile?.content ?? '').split(/\r?\n/), [sourceFile?.content]);

  const activeLine = event && event.file === currentFileName ? event.line : null;
  const upcomingLine =
    nextStepLine !== null && nextStepFile === currentFileName && nextStepLine !== activeLine
      ? nextStepLine
      : null;

  const visitedLineSet = useMemo(() => {
    const arr = restoredState?.visitedLinesByFile[currentFileName] ?? [];
    return new Set<number>(arr);
  }, [restoredState, currentFileName]);

  // Identify pointer / cursor / heap reference variables to highlight pointer movements
  const pointerVars = useMemo(() => {
    return variableDiffs.filter(
      (v) =>
        v.status !== 'deleted' &&
        (Boolean(v.refAddress) || POINTER_NAME_SET.has(v.name.toLowerCase()))
    );
  }, [variableDiffs]);

  // Map variables to source lines where they appear or changed, for clean beside-code display
  const inlineSummaryByLine = useMemo(() => {
    const map = new Map<number, string>();
    if (!event || !activeLine) return map;

    const changed = variableDiffs.filter((v) => v.status === 'changed' || v.status === 'created');
    if (changed.length > 0) {
      map.set(
        activeLine,
        changed
          .slice(0, 4)
          .map((v) =>
            v.status === 'changed' && v.previousDisplay !== null
              ? `${v.name}: ${v.previousDisplay} → ${v.currentDisplay}`
              : `${v.name} = ${v.currentDisplay}`
          )
          .join('  |  ')
      );
    } else if (variableDiffs.length > 0) {
      // Show variables referenced in the active line
      const lineText = sourceLines[activeLine - 1] ?? '';
      const referenced = variableDiffs.filter(
        (v) => v.status !== 'deleted' && new RegExp(`\\b${v.name}\\b`).test(lineText)
      );
      const toShow = (referenced.length > 0 ? referenced : variableDiffs).slice(0, 3);
      map.set(
        activeLine,
        toShow.map((v) => `${v.name} = ${v.currentDisplay}`).join('  |  ')
      );
    }
    return map;
  }, [event, activeLine, variableDiffs, sourceLines]);

  const allStepsMeta = useMemo(() => {
    void traceVersion;
    return traceEngine.getAllMeta();
  }, [traceVersion, totalSteps]);

  // Window steps around current step for fast horizontal rendering even on 5000-step traces
  const stepWindow = useMemo(() => {
    if (allStepsMeta.length <= 120) {
      return { offset: 0, items: allStepsMeta };
    }
    const start = Math.max(0, currentStepIndex - 40);
    const end = Math.min(allStepsMeta.length, start + 120);
    return { offset: start, items: allStepsMeta.slice(start, end) };
  }, [allStepsMeta, currentStepIndex]);

  useEffect(() => {
    const container = codeScrollRef.current;
    const row = activeLineRef.current;
    if (!container || !row) return;
    const targetTop = row.offsetTop - container.clientHeight / 2 + row.clientHeight / 2;
    container.scrollTop = Math.max(0, targetTop);
  }, [activeLine, currentStepIndex]);

  useEffect(() => {
    const container = stepsScrollRef.current;
    const card = activeStepCardRef.current;
    if (!container || !card) return;
    const targetLeft = card.offsetLeft - container.clientWidth / 2 + card.clientWidth / 2;
    container.scrollLeft = Math.max(0, targetLeft);
  }, [currentStepIndex]);

  return (
    <section
      aria-label="Horizontal Code Tracer"
      data-testid="horizontal-code-tracer"
      className="flex flex-col bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Top Tracer Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]">
        <div className="flex items-center gap-2 text-xs">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">Horizontal Code Tracer</h2>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span className="font-mono text-[11px] font-semibold text-violet-700 dark:text-cyan-300 tabular-nums">
            {hasTrace ? `Step ${currentStepIndex + 1} of ${totalSteps}` : 'Ready'}
          </span>
          {activeLine && (
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
              ({currentFileName}:{activeLine}
              {upcomingLine ? ` → next L${upcomingLine}` : ''})
            </span>
          )}
        </div>

        {/* Synchronized Tracer Playback Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={stepPrev}
            disabled={!hasTrace || currentStepIndex <= 0}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev Step</span>
          </button>
          <button
            type="button"
            onClick={hasTrace ? stepNext : requestRunVisualization}
            disabled={hasTrace && currentStepIndex >= totalSteps - 1}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
          >
            <span>Next Step</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            disabled={!hasTrace}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={restartTrace}
            disabled={!hasTrace}
            aria-label="Reset tracer to step 1"
            title="Reset to step 1"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {!hasTrace ? (
        <div className="h-[320px] flex flex-col items-center justify-center text-center px-6 gap-2 bg-slate-50/40 dark:bg-[#0B0F19]">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Click <span className="font-semibold text-violet-600 dark:text-violet-400">Run Visualization</span> to trace execution line by line.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Each step highlights the active line, previews the next line, tracks variable diffs and pointer movements, and displays branch TRUE/FALSE decisions and call stack frames.
          </p>
        </div>
      ) : (
        <>
          {/* Current Step Summary + Branch & Loop Badges */}
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1322] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-medium text-slate-800 dark:text-slate-100">
              ▶ {event.explanation}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {event.branchInfo && (
                <span
                  data-testid="tracer-branch-badge"
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                    event.branchInfo.result
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <GitBranch className="w-3 h-3" />
                  <span>{event.branchInfo.expression}</span>
                  <span>→ {event.branchInfo.result ? 'TRUE' : 'FALSE'}</span>
                </span>
              )}
              {event.loopInfo && (
                <span
                  data-testid="tracer-loop-badge"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[11px] font-semibold border bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300"
                >
                  <Repeat className="w-3 h-3" />
                  <span>Iteration #{event.loopInfo.iteration}</span>
                  <span className="opacity-80">
                    ({event.loopInfo.continues ? 'CONTINUE' : 'EXIT'})
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Horizontal Main Body: Left = Line-by-Line Annotated Source, Right = Live State & Pointers */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0B0F19]">
            {/* Left 7 cols: Annotated Line-by-Line Source Code */}
            <div ref={codeScrollRef} className="lg:col-span-7 relative overflow-auto max-h-[300px] font-mono text-xs">
              {sourceLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isCurrent = lineNum === activeLine;
                const isNext = lineNum === upcomingLine;
                const isVisited = visitedLineSet.has(lineNum);
                const inlineVal = inlineSummaryByLine.get(lineNum);

                return (
                  <div
                    key={lineNum}
                    ref={isCurrent ? activeLineRef : undefined}
                    data-line-number={lineNum}
                    data-active-line={isCurrent ? 'true' : undefined}
                    data-next-line={isNext ? 'true' : undefined}
                    className={`flex items-baseline gap-2 px-3 py-1 border-l-2 transition-colors ${
                      isCurrent
                        ? 'bg-violet-600/15 dark:bg-violet-600/25 border-violet-500 text-slate-950 dark:text-white font-semibold'
                        : isNext
                          ? 'bg-cyan-500/10 dark:bg-cyan-500/15 border-cyan-400 text-slate-900 dark:text-slate-100'
                          : isVisited
                            ? 'bg-slate-100/50 dark:bg-slate-800/20 border-transparent text-slate-700 dark:text-slate-300'
                            : 'border-transparent text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span className="w-7 text-right shrink-0 select-none text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {lineNum}
                    </span>

                    <span className="w-11 shrink-0 select-none text-[10px] font-bold">
                      {isCurrent ? (
                        <span className="text-violet-700 dark:text-cyan-300">▶ NOW</span>
                      ) : isNext ? (
                        <span className="text-cyan-700 dark:text-cyan-400">⇢ NEXT</span>
                      ) : null}
                    </span>

                    <code className="whitespace-pre shrink-0">{lineText || ' '}</code>

                    {/* Inline Variable Value / Branch / Loop annotation right beside the code */}
                    {isCurrent && (inlineVal || event.branchInfo || event.loopInfo) && (
                      <span className="ml-auto pl-4 flex items-center gap-2 shrink-0 text-[11px]">
                        {event.branchInfo && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              event.branchInfo.result
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {event.branchInfo.result ? 'TRUE' : 'FALSE'}
                          </span>
                        )}
                        {event.loopInfo && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-700 dark:text-violet-300 font-semibold">
                            iter #{event.loopInfo.iteration}
                          </span>
                        )}
                        {inlineVal && (
                          <span className="px-2 py-0.5 rounded bg-slate-900/90 dark:bg-slate-900 text-cyan-300 border border-slate-700/70">
                            {inlineVal}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right 5 cols: Pointer Movements, Variable Changes, and Call Stack */}
            <div className="lg:col-span-5 overflow-y-auto max-h-[340px] p-3 space-y-3 text-xs">
              {/* Pointer & Index Movements */}
              {pointerVars.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                    Pointers &amp; Cursors
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pointerVars.map((p) => {
                      const moved = p.status === 'changed' || p.status === 'created';
                      return (
                        <div
                          key={`${p.scope}:${p.name}`}
                          className={`px-2 py-1 rounded border font-mono text-[11px] ${
                            moved
                              ? 'border-cyan-500/60 bg-cyan-500/15 text-slate-900 dark:text-cyan-100'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="font-bold text-violet-700 dark:text-violet-300">{p.name}</span>
                          <span className="mx-1 text-slate-400">→</span>
                          {p.status === 'changed' && p.previousDisplay !== null ? (
                            <span>
                              <span className="line-through opacity-60 mr-1">{p.previousDisplay}</span>
                              <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                                {p.currentDisplay}
                              </span>
                            </span>
                          ) : (
                            <span className="font-semibold">{p.currentDisplay}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Variable Changes & Values */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Variable State (Step {currentStepIndex + 1})
                </div>
                {variableDiffs.length === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">No local variables in scope yet.</div>
                ) : (
                  <div className="space-y-1 font-mono">
                    {variableDiffs.map((v) => {
                      const isModified = v.status === 'changed' || v.status === 'created';
                      return (
                        <div
                          key={`${v.scope}:${v.name}`}
                          className={`flex items-center justify-between gap-2 px-2 py-1 rounded border text-[11px] ${
                            isModified
                              ? 'border-violet-500/50 bg-violet-500/10'
                              : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1524]'
                          }`}
                        >
                          <span className="font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                            {v.status === 'created' && (
                              <span className="text-emerald-600 dark:text-emerald-400 mr-1">+</span>
                            )}
                            {v.status === 'changed' && (
                              <span className="text-cyan-600 dark:text-cyan-400 mr-1">Δ</span>
                            )}
                            {v.name}
                          </span>
                          <span className="truncate text-right text-slate-800 dark:text-slate-200">
                            {v.status === 'changed' && v.previousDisplay !== null ? (
                              <>
                                <span className="line-through text-slate-400 mr-1">{v.previousDisplay}</span>
                                <span className="text-violet-700 dark:text-cyan-300 font-semibold">
                                  → {v.currentDisplay}
                                </span>
                              </>
                            ) : (
                              v.currentDisplay
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recursive / Active Function Call Stack */}
              {event.callStack.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Layers className="w-3 h-3" />
                    <span>Call Stack ({event.callStack.length})</span>
                  </div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {[...event.callStack].reverse().map((frame, i) => {
                      const argsStr = Object.entries(frame.args)
                        .map(([k, v]) => `${k}=${formatRuntimeValue(v, event.heap)}`)
                        .join(', ');
                      return (
                        <div
                          key={frame.frameId}
                          className={`px-2 py-1 rounded border flex items-center justify-between gap-2 ${
                            i === 0
                              ? 'border-violet-500/50 bg-violet-500/10 text-slate-900 dark:text-slate-100 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span className="truncate">
                            {i === 0 ? '▶ ' : ''}
                            {frame.functionName}({argsStr})
                          </span>
                          <span className="text-[10px] shrink-0">L{frame.line}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Horizontal Execution Sequence Strip */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1322] px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Execution Steps Sequence (click any step to jump)
            </div>
            <div ref={stepsScrollRef} className="relative flex items-stretch gap-1.5 overflow-x-auto pb-1">
              {stepWindow.items.map((entry) => {
                const isCurr = entry.stepIndex === currentStepIndex;
                return (
                  <button
                    key={entry.stepIndex}
                    ref={isCurr ? activeStepCardRef : undefined}
                    type="button"
                    onClick={() => jumpToStep(entry.stepIndex)}
                    className={`shrink-0 flex flex-col items-start px-2.5 py-1.5 rounded-md border font-mono text-[11px] transition-colors min-w-[96px] max-w-[160px] text-left ${
                      isCurr
                        ? 'bg-violet-600 text-white border-violet-500 shadow-sm'
                        : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-violet-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full gap-1.5">
                      <span className="font-bold tabular-nums">#{entry.stepIndex + 1}</span>
                      <span className={isCurr ? 'text-violet-100' : 'text-cyan-700 dark:text-cyan-400'}>
                        L{entry.line}
                      </span>
                    </div>
                    <div
                      className={`text-[10px] truncate w-full mt-0.5 ${
                        isCurr ? 'text-violet-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {entry.branchInfo
                        ? `${entry.branchInfo.result ? 'TRUE' : 'FALSE'}: ${entry.branchInfo.expression}`
                        : entry.loopInfo
                          ? `Loop #${entry.loopInfo.iteration}`
                          : entry.eventType}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
};
