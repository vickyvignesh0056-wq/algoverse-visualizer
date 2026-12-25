import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import { buildTraceTableRows } from '../../engine/traceExporter';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';
import { AutomaticDiagramCanvas } from '../visualization/AutomaticDiagramCanvas';

/**
 * Synchronized Dry Run Mode (Part 5):
 * Displays 4 synchronized sections bound directly to the real execution trace:
 * 1. Source Code (exact active line highlight)
 * 2. Data Structure Visualization (AutomaticDiagramCanvas)
 * 3. Variable Tracker & Pointer Changes
 * 4. Step Explanation + Live Dry Run Table
 */
export const DryRunModeModal: React.FC = () => {
  const {
    dryRunOpen,
    setDryRunOpen,
    programTitle,
    files,
    activeFile,
    restoredState,
    currentStepIndex,
    totalSteps,
    isPlaying,
    playSpeedMs,
    traceVersion,
    setPlaySpeedMs,
    stepPrev,
    stepNext,
    togglePlay,
    restartTrace,
    jumpToStep,
  } = useAlgoVerseStore();

  const event = restoredState?.event ?? null;
  const activeSourceFile = useMemo(() => {
    const targetName = event?.file || activeFile;
    return files.find((f) => f.name === targetName) ?? files[0];
  }, [files, activeFile, event?.file]);

  const dryRunRows = useMemo(() => {
    void traceVersion;
    const all = traceEngine.exportAllEvents();
    return buildTraceTableRows(all);
  }, [traceVersion, totalSteps]);

  if (!dryRunOpen) return null;

  const lines = (activeSourceFile?.content ?? '').split(/\r?\n/);
  const currentDiffs = restoredState?.variableDiffs ?? [];
  const changedVars = currentDiffs.filter((v) => v.status === 'changed' || v.status === 'created');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Dry Run Mode"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 sm:p-5"
    >
      <div className="w-full max-w-[1360px] h-[92vh] bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar with Playback Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1524]">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Interactive Dry Run Mode — {programTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Synchronized with actual execution trace · Step {totalSteps > 0 ? currentStepIndex + 1 : 0} / {totalSteps}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={stepPrev}
              disabled={totalSteps === 0 || currentStepIndex <= 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={stepNext}
              disabled={totalSteps === 0 || currentStepIndex >= totalSteps - 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={totalSteps === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={restartTrace}
              disabled={totalSteps === 0}
              aria-label="Reset dry run to step 1"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <select
              aria-label="Dry run speed"
              value={playSpeedMs}
              onChange={(e) => setPlaySpeedMs(Number(e.target.value))}
              className="font-mono text-xs px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19]"
            >
              <option value={1000}>0.5x</option>
              <option value={550}>1x</option>
              <option value={250}>2x</option>
              <option value={100}>5x</option>
            </select>
            <button
              type="button"
              onClick={() => setDryRunOpen(false)}
              aria-label="Close Dry Run Mode"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4 Synchronized Quadrants */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-y-auto">
          {/* 1. Source Code */}
          <div className="lg:col-span-5 flex flex-col border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0F1524] overflow-hidden min-h-[260px]">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-semibold flex items-center justify-between">
              <span>1. Source Code ({activeSourceFile?.name})</span>
              {event && <span className="font-mono text-cyan-600 dark:text-cyan-400">Line {event.line}</span>}
            </div>
            <div className="flex-1 overflow-auto font-mono text-xs p-2 space-y-0.5">
              {lines.map((lineText, idx) => {
                const ln = idx + 1;
                const isActive = event?.line === ln;
                return (
                  <div
                    key={ln}
                    className={`flex items-start gap-3 px-2 py-0.5 rounded ${
                      isActive
                        ? 'bg-violet-600/25 border-l-2 border-cyan-400 text-slate-950 dark:text-white font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-7 text-right text-slate-400 select-none shrink-0 tabular-nums">
                      {isActive ? '➜' : ln}
                    </span>
                    <span className="whitespace-pre">{lineText || ' '}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Data Structure Visualization */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <AutomaticDiagramCanvas compact />

            {/* 3. Variable Tracker & Step Explanation */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0F1524] p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  3. Variable &amp; Pointer Tracker
                </div>
                {currentDiffs.length === 0 ? (
                  <p className="text-xs text-slate-500">No active variables at this step.</p>
                ) : (
                  <div className="space-y-1 font-mono text-xs max-h-36 overflow-y-auto">
                    {currentDiffs.map((v) => (
                      <div
                        key={`${v.scope}:${v.name}`}
                        className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                          v.status === 'changed' || v.status === 'created'
                            ? 'bg-violet-500/15 text-violet-900 dark:text-cyan-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{v.name}</span>
                        <span className="truncate">
                          {v.status === 'changed' && v.previousDisplay !== null
                            ? `${v.previousDisplay} → ${v.currentDisplay}`
                            : v.currentDisplay}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0F1524] p-3 space-y-2 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  4. Step Explanation
                </div>
                {event ? (
                  <div className="space-y-1.5">
                    <div className="font-mono text-violet-700 dark:text-cyan-300 font-semibold">
                      [{event.eventType}] {event.file}:{event.line}
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{event.explanation}</p>
                    {changedVars.length > 0 && (
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        Updated: {changedVars.map((v) => `${v.name}=${v.currentDisplay}`).join(', ')}
                      </div>
                    )}
                    {restoredState?.cumulativeStdout && (
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        Output so far: {restoredState.cumulativeStdout.trim().split('\n').slice(-1)[0]}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-500">
                    Run your program first to inspect synchronized step-by-step explanations.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Synchronized Live Dry Run Table */}
          <div className="lg:col-span-12 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0F1524] overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-semibold">
              Synchronized Dry Run Trace Table (Click any row to jump to that step)
            </div>
            <div className="max-h-48 overflow-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead className="sticky top-0 bg-slate-100 dark:bg-[#111827] text-slate-500">
                  <tr>
                    <th className="py-1.5 px-3">Step</th>
                    <th className="py-1.5 px-3">Line</th>
                    <th className="py-1.5 px-3">Variables</th>
                    <th className="py-1.5 px-3">Changes / Diff</th>
                    <th className="py-1.5 px-3">Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dryRunRows.slice(0, 300).map((r, idx) => {
                    const active = idx === currentStepIndex;
                    return (
                      <tr
                        key={r.step}
                        onClick={() => jumpToStep(idx)}
                        className={`cursor-pointer ${
                          active
                            ? 'bg-violet-600/20 text-violet-900 dark:text-white font-semibold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <td className="py-1.5 px-3 tabular-nums">{r.step}</td>
                        <td className="py-1.5 px-3 tabular-nums">L{r.line}</td>
                        <td className="py-1.5 px-3 truncate max-w-[260px]">{r.variables || '—'}</td>
                        <td className="py-1.5 px-3 text-cyan-700 dark:text-cyan-300 truncate max-w-[260px]">
                          {r.diff || '—'}
                        </td>
                        <td className="py-1.5 px-3 text-emerald-700 dark:text-emerald-400 truncate max-w-[180px]">
                          {r.output || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
