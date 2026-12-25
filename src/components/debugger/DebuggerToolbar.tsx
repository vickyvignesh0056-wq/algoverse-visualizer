import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileUp,
  Keyboard,
  Pause,
  Play,
  RotateCcw,
  Square,
  StepForward,
  Table2,
} from 'lucide-react';
import type { SupportedLanguage } from '../../../shared/schema';
import { CODE_TEMPLATES } from '../../data/programs';
import { buildTraceExportJson } from '../../engine/traceExporter';
import { formatShortcutLabel } from '../../hooks/useDebuggerShortcuts';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

export const DebuggerToolbar: React.FC = () => {
  const {
    language,
    programTitle,
    files,
    selectedEntryFile,
    detectedInputs,
    prefilledInputValues,
    manualStdinText,
    stdinHistory,
    executionStatus,
    runnerMode,
    currentStepIndex,
    totalSteps,
    isPlaying,
    playSpeedMs,
    stepIntoLibrary,
    shortcuts,
    setLanguage,
    resetCodeToLanguageStarter,
    loadTemplate,
    setStepIntoLibrary,
    setPlaySpeedMs,
    setExportModalOpen,
    setInputDialogOpen,
    requestRunVisualization,
    stopExecution,
    stepPrev,
    stepNext,
    restartTrace,
    togglePlay,
    jumpToStep,
    importOfflineTrace,
  } = useAlgoVerseStore();

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const isRunning = executionStatus === 'running' || executionStatus === 'waiting_stdin';
  const hasTrace = totalSteps > 0;
  const savedInputCount =
    Object.values(prefilledInputValues).filter((v) => v.trim().length > 0).length +
    (manualStdinText.trim().length > 0 ? 1 : 0);

  const handleExportJson = () => {
    const events = traceEngine.exportAllEvents();
    const data = buildTraceExportJson({
      programTitle,
      language,
      entryFile: selectedEntryFile,
      files,
      stdinHistory,
      events,
      checkpoints: traceEngine.getKeyframes(),
      exitStatus: executionStatus,
      runnerMode,
      stepIntoLibrary,
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${programTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.algoverse.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importOfflineTrace(text);
    if (!res.ok) {
      setImportError(res.error ?? 'Failed to import trace file');
    } else {
      setImportError(null);
    }
    e.target.value = '';
  };

  return (
    <div className="flex flex-col gap-1 px-2.5 py-1.5 bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
      {/* Row 1: Primary Run, Inputs, Step Controls & Language/Templates */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={requestRunVisualization}
            disabled={executionStatus === 'running'}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run Visualization</span>
          </button>

          <button
            type="button"
            onClick={() => setInputDialogOpen(true)}
            aria-label="Configure program inputs"
            title="View or edit saved program inputs"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              detectedInputs.length > 0 || savedInputCount > 0
                ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/20'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>
              Inputs
              {detectedInputs.length > 0
                ? ` (${detectedInputs.length})`
                : savedInputCount > 0
                  ? ' (saved)'
                  : ''}
            </span>
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={stopExecution}
              aria-label="Stop execution"
              title="Stop active process"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-md text-xs font-medium bg-red-600/15 text-red-700 dark:text-red-400 hover:bg-red-600/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </button>
          )}

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-1" aria-hidden="true" />

          {/* Step Navigation Controls */}
          <button
            type="button"
            onClick={stepPrev}
            disabled={!hasTrace || currentStepIndex <= 0}
            aria-label="Previous execution step"
            title={`Previous step (${formatShortcutLabel(shortcuts.prev)})`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!hasTrace) {
                requestRunVisualization();
              } else {
                stepNext();
              }
            }}
            disabled={executionStatus === 'running' || (hasTrace && currentStepIndex >= totalSteps - 1)}
            aria-label="Next execution step"
            title={`Next step (${formatShortcutLabel(shortcuts.next)})`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => jumpToStep(Math.max(0, totalSteps - 1))}
            disabled={!hasTrace || currentStepIndex >= totalSteps - 1}
            aria-label="Jump to last execution step"
            title="Jump to last step"
            className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Last</span>
          </button>

          <button
            type="button"
            onClick={togglePlay}
            disabled={!hasTrace}
            aria-label={isPlaying ? 'Pause playback' : 'Play execution'}
            title={`Play / Pause (${formatShortcutLabel(shortcuts.playPause)})`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <StepForward className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={restartTrace}
            disabled={!hasTrace}
            aria-label="Reset trace to step 1"
            title={`Reset trace (${formatShortcutLabel(shortcuts.restart)})`}
            className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Controls: Language, Reset Code, Templates, Export */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Programming Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-800 dark:text-slate-100"
          >
            <option value="python">Python 3.11</option>
            <option value="java">Java (modern version: Java 25)</option>
            <option value="c">C (C17 + GNU extensions)</option>
            <option value="cpp">C++ (C++17 + GNU extensions)</option>
            <option value="javascript">JavaScript (ES2025)</option>
          </select>

          <button
            type="button"
            onClick={resetCodeToLanguageStarter}
            title="Clear editor to empty code for the selected language"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Code</span>
          </button>

          <select
            aria-label="Load Code Template"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                loadTemplate(e.target.value);
                e.target.value = '';
              }
            }}
            className="text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-800 dark:text-slate-100 max-w-[190px]"
          >
            <option value="" disabled>
              Load Sample Program…
            </option>
            {CODE_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={!hasTrace}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Trace Table</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!hasTrace}
            aria-label="Export JSON Trace"
            title="Export offline .algoverse.json trace"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <FileDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            aria-label="Import JSON Trace"
            title="Import .algoverse.json trace for offline replay"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileUp className="w-3.5 h-3.5" />
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </div>

      {/* Row 2: Scrubber Timeline, Speed, and Step Into Library Code */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80 text-xs">
        <div className="flex items-center gap-3 flex-1 min-w-[220px]">
          <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
            {hasTrace ? `Step ${currentStepIndex + 1} / ${totalSteps}` : 'Step 0 / 0'}
          </span>
          <input
            type="range"
            aria-label="Execution timeline scrubber"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            value={Math.max(0, currentStepIndex)}
            disabled={!hasTrace}
            onChange={(e) => jumpToStep(Number(e.target.value))}
            className="flex-1 accent-violet-600 cursor-pointer disabled:opacity-40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <span>Speed:</span>
            <select
              aria-label="Playback speed"
              value={playSpeedMs}
              onChange={(e) => setPlaySpeedMs(Number(e.target.value))}
              className="font-mono text-xs px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827]"
            >
              <option value={1000}>0.5x</option>
              <option value={550}>1x</option>
              <option value={250}>2x</option>
              <option value={100}>5x</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={stepIntoLibrary}
              onChange={(e) => setStepIntoLibrary(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 accent-violet-600"
            />
            <span>Step Into Library Code</span>
          </label>
        </div>
      </div>

      {importError && (
        <div
          role="alert"
          className="text-xs px-3 py-1.5 rounded bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300"
        >
          {importError}
        </div>
      )}
    </div>
  );
};
