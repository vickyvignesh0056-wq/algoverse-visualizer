import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Play,
  RefreshCw,
  Terminal,
  Trash2,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { diagnoseAndFixCode, isTransportOrProtocolError } from '../../engine/errorFixer';
import { useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

/**
 * Dedicated, always-visible Actual Program Output & Error Panel.
 * - On clean execution: displays actual stdout (preserving whitespace & multiline formatting).
 * - On internal transport/protocol/connection error: shows a separate System / Connection Error
 *   banner with a Retry action (never misclassified as user code syntax error).
 * - On user compilation, runtime, or limit error: hides partial output completely,
 *   displays the error clearly, explains the cause, and provides corrected code with
 *   a one-click "Apply Corrected Code & Run" action.
 */
export const ProgramOutputPanel: React.FC<{ defaultCollapsed?: boolean }> = ({
  defaultCollapsed = false,
}) => {
  const fullProgramStdout = useAlgoVerseStore((s) => s.fullProgramStdout);
  const fullProgramStderr = useAlgoVerseStore((s) => s.fullProgramStderr);
  const compileDiagnostics = useAlgoVerseStore((s) => s.compileDiagnostics);
  const systemError = useAlgoVerseStore((s) => s.systemError);
  const statusSummary = useAlgoVerseStore((s) => s.statusSummary);
  const restoredState = useAlgoVerseStore((s) => s.restoredState);
  const executionStatus = useAlgoVerseStore((s) => s.executionStatus);
  const currentStepIndex = useAlgoVerseStore((s) => s.currentStepIndex);
  const totalSteps = useAlgoVerseStore((s) => s.totalSteps);
  const isOutputStale = useAlgoVerseStore((s) => s.isOutputStale);
  const files = useAlgoVerseStore((s) => s.files);
  const activeFile = useAlgoVerseStore((s) => s.activeFile);
  const language = useAlgoVerseStore((s) => s.language);
  const updateFileContent = useAlgoVerseStore((s) => s.updateFileContent);
  const clearDisplayedOutput = useAlgoVerseStore((s) => s.clearDisplayedOutput);
  const requestRunVisualization = useAlgoVerseStore((s) => s.requestRunVisualization);

  const [scope, setScope] = useState<'full' | 'step'>('full');
  const [copied, setCopied] = useState(false);
  const [copiedFix, setCopiedFix] = useState(false);
  const [showFixCode, setShowFixCode] = useState(true);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  const displayedSystemError = useMemo(() => {
    if (systemError.trim()) return systemError.trim();
    const fallbackErr = (compileDiagnostics || fullProgramStderr).trim();
    if (fallbackErr && isTransportOrProtocolError(fallbackErr)) {
      return fallbackErr;
    }
    return '';
  }, [systemError, compileDiagnostics, fullProgramStderr]);

  const hasSystemError = displayedSystemError.length > 0;

  const displayedCodeError = useMemo(() => {
    if (hasSystemError) return '';
    const err = compileDiagnostics || fullProgramStderr;
    if (err.trim()) return err.trim();
    if (executionStatus === 'error' || executionStatus === 'limit_reached') {
      const summary = statusSummary.trim();
      if (summary && isTransportOrProtocolError(summary)) return '';
      return summary || 'Execution terminated with an error.';
    }
    return '';
  }, [hasSystemError, compileDiagnostics, fullProgramStderr, executionStatus, statusSummary]);

  const hasCodeError = displayedCodeError.length > 0;
  const hasAnyError = hasSystemError || hasCodeError;

  // Always show body when an error occurs so the user never misses an error
  const isBodyVisible = hasAnyError || !collapsed;

  // Never show partial stdout when a code or system error occurred
  const displayedStdout = hasAnyError
    ? ''
    : scope === 'step' && restoredState
      ? restoredState.cumulativeStdout
      : fullProgramStdout;

  const activeFileContent = useMemo(() => {
    const file = files.find((f) => f.name === activeFile) ?? files[0];
    return file?.content ?? '';
  }, [files, activeFile]);

  const diagnosis = useMemo(() => {
    if (!hasCodeError) return null;
    return diagnoseAndFixCode(activeFileContent, displayedCodeError, language);
  }, [hasCodeError, activeFileContent, displayedCodeError, language]);

  const hasRun =
    executionStatus !== 'idle' ||
    totalSteps > 0 ||
    displayedStdout.length > 0 ||
    hasAnyError;

  const lineCount = useMemo(() => {
    if (!displayedStdout) return 0;
    return displayedStdout.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
  }, [displayedStdout]);

  const handleCopy = async () => {
    const textToCopy = hasSystemError
      ? displayedSystemError
      : hasCodeError
        ? displayedCodeError
        : displayedStdout;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCopyFix = async () => {
    if (!diagnosis?.fixedCode) return;
    try {
      await navigator.clipboard.writeText(diagnosis.fixedCode);
      setCopiedFix(true);
      setTimeout(() => setCopiedFix(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleApplyFixAndRun = () => {
    if (!diagnosis?.fixedCode) return;
    const targetName = files.find((f) => f.name === activeFile)?.name ?? files[0]?.name;
    if (!targetName) return;
    updateFileContent(targetName, diagnosis.fixedCode);
    setTimeout(() => {
      requestRunVisualization();
    }, 50);
  };

  return (
    <section
      aria-label="Program Output"
      data-testid="program-output-panel"
      className="flex flex-col bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden shrink-0"
    >
      {/* Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1 bg-slate-50 dark:bg-[#111827] ${
          isBodyVisible ? 'border-b border-slate-200 dark:border-slate-800' : ''
        }`}
      >
        <div className="flex items-center gap-2 text-xs min-w-0 flex-1">
          <button
            type="button"
            onClick={() => !hasAnyError && setCollapsed((c) => !c)}
            className="flex items-center gap-1.5 min-w-0 text-left"
          >
            {hasSystemError ? (
              <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            ) : hasCodeError ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            ) : (
              <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <h2 className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
              {hasSystemError
                ? 'Connection / Server Error'
                : hasCodeError
                  ? 'Error & Auto-Fix'
                  : 'Output'}
            </h2>
            {!hasAnyError && lineCount > 0 && (
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                ({lineCount} {lineCount === 1 ? 'line' : 'lines'})
              </span>
            )}
            {!isBodyVisible && !hasAnyError && displayedStdout.trim().length > 0 && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-emerald-300/90 truncate ml-1">
                · {displayedStdout.trim().split('\n').filter(Boolean).slice(-1)[0]}
              </span>
            )}
          </button>
          {hasCodeError && (
            <span className="font-mono text-[11px] font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
              · Output suppressed due to error
            </span>
          )}
          {hasSystemError && (
            <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
              · Not a syntax error in your code
            </span>
          )}
          {isOutputStale && hasRun && (
            <button
              type="button"
              onClick={requestRunVisualization}
              className="text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:underline ml-1 whitespace-nowrap"
            >
              Code edited — re-run
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {!hasAnyError && totalSteps > 0 && (
            <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px]">
              <button
                type="button"
                onClick={() => setScope('full')}
                className={`px-2 py-0.5 font-medium transition-colors ${
                  scope === 'full'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Full Output
              </button>
              <button
                type="button"
                onClick={() => setScope('step')}
                className={`px-2 py-0.5 font-medium transition-colors ${
                  scope === 'step'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Up to Step {currentStepIndex + 1}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            disabled={!displayedStdout && !hasAnyError}
            aria-label={hasAnyError ? 'Copy error message' : 'Copy program output'}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={clearDisplayedOutput}
            disabled={!displayedStdout && !hasAnyError}
            aria-label="Clear program output"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>

          {!hasAnyError && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand output panel' : 'Collapse output panel'}
              title={collapsed ? 'Expand output panel' : 'Collapse output panel for more code space'}
              className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Body: Clean Output | System/Connection Error | User Code Error + Auto-Fix */}
      {isBodyVisible && (
        <div className="p-2 space-y-2 bg-white dark:bg-[#0B0F19]">
          {hasSystemError ? (
            <div
              role="alert"
              data-testid="system-connection-error"
              className="rounded-md border border-amber-500/45 bg-amber-500/10 dark:bg-amber-950/30 p-2.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Execution Transport / Protocol Error</span>
                </div>
                <button
                  type="button"
                  onClick={requestRunVisualization}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Run</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] leading-relaxed text-amber-900 dark:text-amber-200 whitespace-pre-wrap break-words">
                {displayedSystemError}
              </pre>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                This is an internal runner connection or message error, not a syntax issue in your code. Click Retry Run to reconnect.
              </p>
            </div>
          ) : !hasCodeError ? (
            <pre
              data-testid="actual-program-stdout"
              className="p-2 rounded-md bg-slate-950 border border-slate-800 font-mono text-xs leading-relaxed text-emerald-300 whitespace-pre-wrap break-words min-h-[44px] max-h-[104px] overflow-y-auto"
            >
              {displayedStdout.length > 0 ? (
                displayedStdout
              ) : (
                <span className="text-slate-500 italic">
                  {executionStatus === 'running'
                    ? 'Running program…'
                    : executionStatus === 'waiting_stdin'
                      ? 'Waiting for program input…'
                      : hasRun
                        ? scope === 'step' && fullProgramStdout.length > 0
                          ? 'No output printed yet at this step. Step forward or switch to Full Output.'
                          : '(Program produced no standard output)'
                        : 'Run your program to see actual output here.'}
                </span>
              )}
            </pre>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-0.5">
            {/* User Code Error Card */}
            <div
              role="alert"
              data-testid="actual-program-error"
              className="rounded-md border border-red-500/40 bg-red-500/10 dark:bg-red-950/35 p-2.5 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{diagnosis?.title ?? 'Execution Error'}</span>
              </div>
              <pre className="font-mono text-[11px] leading-relaxed text-red-800 dark:text-red-200 whitespace-pre-wrap break-words">
                {displayedCodeError}
              </pre>
            </div>

            {/* Diagnosis & Auto-Corrected Code Card */}
            {diagnosis && (
              <div
                data-testid="error-fix-card"
                className="rounded-md border border-violet-500/35 bg-violet-500/5 dark:bg-[#12182B] p-2.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span>{diagnosis.fixedCode ? 'Corrected Code Ready' : 'How to Fix'}</span>
                  </div>

                  {diagnosis.fixedCode && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowFixCode((v) => !v)}
                        className="px-2 py-1 rounded text-[11px] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {showFixCode ? 'Hide Code' : 'View Corrected Code'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyFix}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedFix ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedFix ? 'Copied' : 'Copy Fix'}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="apply-corrected-code-btn"
                        onClick={handleApplyFixAndRun}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-violet-600 hover:bg-violet-500 text-white transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        <span>Apply Corrected Code &amp; Run</span>
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong className="text-slate-900 dark:text-slate-100">Why:</strong> {diagnosis.cause}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  <strong>Fix:</strong> {diagnosis.suggestion}
                </p>

                {diagnosis.summaryOfChanges.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {diagnosis.summaryOfChanges.map((change, i) => (
                      <li key={i}>{change}</li>
                    ))}
                  </ul>
                )}

                {diagnosis.fixedCode && showFixCode && (
                  <pre
                    data-testid="auto-corrected-code"
                    className="p-2 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] leading-relaxed text-cyan-200 whitespace-pre overflow-x-auto max-h-[140px] overflow-y-auto"
                  >
                    {diagnosis.fixedCode}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
        </div>
      )}
    </section>
  );
};
