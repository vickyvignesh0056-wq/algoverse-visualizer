import React, { useMemo } from 'react';
import { Calculator, Clock, Cpu, Database, HardDrive } from 'lucide-react';
import { analyzeProgramComplexity } from '../../engine/complexityAnalyzer';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

export const ComplexityPanel: React.FC<{ onSelectHeapAddr?: (addr: string) => void }> = ({
  onSelectHeapAddr,
}) => {
  const files = useAlgoVerseStore((s) => s.files);
  const language = useAlgoVerseStore((s) => s.language);
  const restoredState = useAlgoVerseStore((s) => s.restoredState);
  const totalSteps = useAlgoVerseStore((s) => s.totalSteps);
  const traceVersion = useAlgoVerseStore((s) => s.traceVersion);

  const analysis = useMemo(() => {
    void traceVersion;
    void totalSteps;
    const events = traceEngine.exportAllEvents();
    return analyzeProgramComplexity({
      files,
      language,
      events,
      currentEvent: restoredState?.event ?? null,
    });
  }, [files, language, restoredState, totalSteps, traceVersion]);

  const { timeComplexity, spaceComplexity, calculationSteps, lineBreakdown, runtimeMetrics, heapStorageGuide } =
    analysis;

  return (
    <div data-testid="complexity-panel" className="space-y-4">
      {/* Top Big-O Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-3 rounded-lg border border-violet-500/40 bg-violet-500/10">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
              <Clock className="w-3.5 h-3.5" />
              Time Complexity
            </span>
            <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
              {timeComplexity.bigO}
            </span>
          </div>
          <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
            {timeComplexity.dominantPattern}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px] text-slate-600 dark:text-slate-400">
            <span>Best: <strong className="text-emerald-600 dark:text-emerald-400">{timeComplexity.best}</strong></span>
            <span>Avg: <strong className="text-cyan-700 dark:text-cyan-300">{timeComplexity.average}</strong></span>
            <span>Worst: <strong className="text-violet-700 dark:text-violet-300">{timeComplexity.worst}</strong></span>
          </div>
        </div>

        <div className="p-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              <Database className="w-3.5 h-3.5" />
              Space Complexity
            </span>
            <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
              {spaceComplexity.bigO}
            </span>
          </div>
          <div className="text-[11px] text-slate-700 dark:text-slate-300">
            {spaceComplexity.explanation}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[10px] text-slate-600 dark:text-slate-400">
            <span>Stack Frames: <strong className="text-sky-700 dark:text-sky-300">{spaceComplexity.stackSpace}</strong></span>
            <span>Heap Memory: <strong className="text-amber-700 dark:text-amber-300">{spaceComplexity.heapSpace}</strong></span>
          </div>
        </div>
      </div>

      {/* Step-by-Step Time Complexity Calculation & Solution */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D1322] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Calculator className="w-3.5 h-3.5 text-violet-500" />
            <span>How Time Complexity Is Calculated &amp; Solved</span>
          </h3>
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300">
            {timeComplexity.recurrenceOrFormula}
          </span>
        </div>

        <ol className="space-y-2">
          {calculationSteps.map((step) => (
            <li
              key={step.stepNumber}
              className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Step {step.stepNumber}: {step.title}
                </span>
                <code className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0B0F19] text-cyan-700 dark:text-cyan-300">
                  {step.formula}
                </code>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {step.detail}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Live Measured Execution Counts (Real Trace) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D1322] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Cpu className="w-3.5 h-3.5 text-cyan-500" />
            <span>Measured Runtime Operations (Actual Execution)</span>
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            {runtimeMetrics.hasTrace ? 'Live trace metrics' : 'Run Start Visualization to measure'}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
          <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Total Steps</div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {runtimeMetrics.totalStepsExecuted}
            </div>
          </div>
          <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Loop Iterations</div>
            <div className="text-sm font-bold text-violet-600 dark:text-violet-300">
              {runtimeMetrics.loopIterations}
            </div>
          </div>
          <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Max Stack Depth</div>
            <div className="text-sm font-bold text-sky-600 dark:text-sky-300">
              {runtimeMetrics.maxCallStackDepth}
            </div>
          </div>
          <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Peak Heap Objects</div>
            <div className="text-sm font-bold text-amber-600 dark:text-amber-300">
              {runtimeMetrics.peakHeapObjects}
            </div>
          </div>
        </div>
      </div>

      {/* How Data Is Stored in Stack vs Heap Memory */}
      <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 dark:bg-[#161526] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <HardDrive className="w-3.5 h-3.5 text-amber-500" />
            <span>How Your Data Is Stored in Heap Memory</span>
          </h3>
          <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
            Stack ≈ {runtimeMetrics.estimatedStackBytes}B · Heap ≈ {runtimeMetrics.estimatedHeapBytes}B
          </span>
        </div>

        <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
          {heapStorageGuide.summary}
        </p>

        {heapStorageGuide.heapEntries.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Active Heap Allocations ({heapStorageGuide.heapEntries.length}):
            </div>
            <div className="space-y-1.5">
              {heapStorageGuide.heapEntries.map((item) => (
                <div
                  key={item.address}
                  onClick={() => onSelectHeapAddr?.(item.address)}
                  className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] font-mono text-[11px] cursor-pointer hover:border-amber-400/60 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      {item.type} instance @ {item.address}
                    </span>
                    <span className="text-[10px] text-slate-500">{item.layoutBreakdown}</span>
                  </div>
                  <div className="text-slate-800 dark:text-slate-200 mt-0.5">
                    Fields: {item.fieldsSummary}
                  </div>
                  {item.referencedBy.length > 0 && (
                    <div className="text-[10px] text-cyan-700 dark:text-cyan-300 mt-0.5">
                      Pointed to by: {item.referencedBy.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Line-by-Line Cost Breakdown */}
      {lineBreakdown.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-800 dark:text-slate-200">
            Dominant Line-by-Line Cost Contribution
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
            {lineBreakdown.map((item, idx) => (
              <div key={`${item.file}:${item.line}:${idx}`} className="px-3 py-1.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-slate-800 dark:text-slate-200 truncate">
                    <span className="text-cyan-700 dark:text-cyan-400 mr-2">
                      {item.file}:{item.line}
                    </span>
                    {item.code}
                  </div>
                  <div className="font-sans text-[10px] text-slate-500">{item.reason}</div>
                </div>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold">
                  {item.cost}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
