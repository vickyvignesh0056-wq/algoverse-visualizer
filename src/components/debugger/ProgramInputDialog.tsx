import React, { useEffect, useRef } from 'react';
import { Keyboard, Play, RotateCcw, X } from 'lucide-react';
import { useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

/**
 * Persistent Program Input Panel / Pre-Run Dialog.
 * Opens whenever the user clicks Run Visualization on a program with inputs (or clicks Inputs).
 * Automatically pre-fills the user's previous input values so they can reuse or edit one value
 * and immediately run with synchronized output and visualization.
 */
export const ProgramInputDialog: React.FC = () => {
  const inputDialogOpen = useAlgoVerseStore((s) => s.inputDialogOpen);
  const detectedInputs = useAlgoVerseStore((s) => s.detectedInputs);
  const prefilledInputValues = useAlgoVerseStore((s) => s.prefilledInputValues);
  const manualStdinText = useAlgoVerseStore((s) => s.manualStdinText);
  const programTitle = useAlgoVerseStore((s) => s.programTitle);
  const setPrefilledInputValue = useAlgoVerseStore((s) => s.setPrefilledInputValue);
  const setManualStdinText = useAlgoVerseStore((s) => s.setManualStdinText);
  const clearCurrentProgramInputs = useAlgoVerseStore((s) => s.clearCurrentProgramInputs);
  const setInputDialogOpen = useAlgoVerseStore((s) => s.setInputDialogOpen);
  const startExecution = useAlgoVerseStore((s) => s.startExecution);

  const firstInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (inputDialogOpen) {
      setTimeout(() => firstInputRef.current?.focus(), 40);
    }
  }, [inputDialogOpen]);

  if (!inputDialogOpen) return null;

  const hasDynamicLoopInput = detectedInputs.some((d) => d.isDynamic);
  const hasPreviousValues =
    manualStdinText.trim().length > 0 ||
    Object.values(prefilledInputValues).some((v) => v.trim().length > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startExecution();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="algoverse-input-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1524] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="algoverse-input-dialog-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Program Inputs — {programTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {hasPreviousValues
                  ? 'Previous inputs loaded automatically. Edit any value or click Run.'
                  : 'Enter the input values for this run, or leave blank to enter interactively.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInputDialogOpen(false)}
            aria-label="Close program input dialog"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {detectedInputs.length > 0 && (
            <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {detectedInputs.map((inp, idx) => (
                <label key={inp.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {idx + 1}. {inp.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {inp.dataType} · line {inp.line}
                      {inp.isDynamic ? ' · in loop' : ''}
                    </span>
                  </div>
                  <input
                    ref={idx === 0 ? (firstInputRef as React.RefObject<HTMLInputElement>) : undefined}
                    type="text"
                    value={prefilledInputValues[inp.id] ?? ''}
                    onChange={(e) => setPrefilledInputValue(inp.id, e.target.value)}
                    placeholder={`Enter ${inp.label.toLowerCase()}…`}
                    className="w-full px-3 py-2 rounded-md font-mono text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 focus:border-violet-500 focus:outline-none"
                  />
                </label>
              ))}
            </div>
          )}

          {(detectedInputs.length === 0 || hasDynamicLoopInput || manualStdinText.length > 0) && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {detectedInputs.length === 0
                  ? 'Standard Input (one value or line per row)'
                  : 'Additional Loop / Multi-Line Input (optional, one line per prompt)'}
              </span>
              <textarea
                ref={
                  detectedInputs.length === 0
                    ? (firstInputRef as React.RefObject<HTMLTextAreaElement>)
                    : undefined
                }
                rows={3}
                value={manualStdinText}
                onChange={(e) => setManualStdinText(e.target.value)}
                placeholder="e.g.&#10;10&#10;20&#10;30"
                className="w-full px-3 py-2 rounded-md font-mono text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 focus:border-violet-500 focus:outline-none"
              />
            </label>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearCurrentProgramInputs}
                disabled={!hasPreviousValues}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Inputs</span>
              </button>
              {detectedInputs.length > 0 && (
                <button
                  type="button"
                  onClick={() => startExecution({ skipPrefill: true })}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ask Live Instead
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInputDialogOpen(false)}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run Program</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
