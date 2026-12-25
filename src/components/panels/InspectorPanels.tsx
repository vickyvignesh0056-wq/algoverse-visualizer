import React, { useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  History,
  Layers,
  Plus,
  Trash2,
  Variable,
} from 'lucide-react';
import { formatRuntimeValue } from '../../engine/traceStore';
import { evaluateWatchExpression } from '../../engine/watchEvaluator';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';
import { ComplexityPanel } from './ComplexityPanel';

type InspectorTab = 'variables' | 'stack' | 'memory' | 'complexity' | 'watch' | 'timeline';

export const InspectorPanels: React.FC<{ defaultCollapsed?: boolean }> = ({
  defaultCollapsed = false,
}) => {
  const {
    restoredState,
    currentStepIndex,
    totalSteps,
    watchExpressions,
    traceVersion,
    selectedMemoryAddr,
    setSelectedMemoryAddr,
    addWatchExpression,
    removeWatchExpression,
    jumpToStep,
  } = useAlgoVerseStore();

  const [activeTab, setActiveTab] = useState<InspectorTab>('variables');
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [newWatch, setNewWatch] = useState('');

  const event = restoredState?.event ?? null;
  const variableDiffs = restoredState?.variableDiffs ?? [];

  const watchResults = useMemo(
    () => watchExpressions.map((expr) => evaluateWatchExpression(expr, event)),
    [watchExpressions, event]
  );

  const timelineEntries = useMemo(() => {
    void traceVersion;
    return traceEngine.getAllMeta();
  }, [traceVersion, totalSteps]);

  // Detect any objects that existed earlier in the trace but are no longer in current heap (deallocated / GC'd)
  const deallocatedAddrs = useMemo(() => {
    if (!event || currentStepIndex <= 0) return [];
    const prev = traceEngine.restoreFullState(currentStepIndex - 1)?.event;
    if (!prev) return [];
    return Object.entries(prev.heap)
      .filter(([addr]) => !(addr in event.heap))
      .map(([addr, obj]) => ({ addr, type: obj.type }));
  }, [event, currentStepIndex]);

  const handleAddWatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWatch.trim()) return;
    addWatchExpression(newWatch.trim());
    setNewWatch('');
  };

  const tabs: Array<{ id: InspectorTab; label: string; title: string; icon: React.ReactNode }> = [
    { id: 'variables', label: 'Variables', title: 'Live Variables & Diffs', icon: <Variable className="w-3.5 h-3.5" /> },
    { id: 'stack', label: 'Stack', title: 'Call Stack Frames', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'memory', label: 'Memory', title: 'Stack & Heap Memory Inspector', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'complexity', label: 'Complexity', title: 'Time & Space Complexity + Calculation & Heap Storage', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'watch', label: 'Watch', title: 'Watch Expressions', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'timeline', label: 'History', title: 'Execution Timeline History', icon: <History className="w-3.5 h-3.5" /> },
  ];

  const handleTabClick = (tabId: InspectorTab) => {
    if (defaultCollapsed && !collapsed && activeTab === tabId) {
      setCollapsed(true);
      return;
    }
    setActiveTab(tabId);
    if (collapsed) setCollapsed(false);
  };

  return (
    <section
      aria-label="Execution Inspector Panels"
      data-testid="inspector-panels"
      className={`flex flex-col bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden shrink-0 ${
        collapsed ? '' : defaultCollapsed ? 'h-[235px]' : 'flex-1 min-h-0'
      }`}
    >
      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Inspector views"
        className={`flex items-center justify-between gap-1 px-2 py-1 bg-slate-50 dark:bg-[#111827] shrink-0 ${
          collapsed ? '' : 'border-b border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-center gap-1 overflow-x-auto min-w-0">
          {tabs.map((tab) => {
            const active = !collapsed && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                title={tab.title}
                aria-selected={active}
                onClick={() => handleTabClick(tab.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#0F1524] text-violet-700 dark:text-violet-300 border border-slate-200 dark:border-slate-700 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.id === 'timeline' && totalSteps > 0 && (
                  <span className="font-mono text-[10px] text-slate-400">({totalSteps})</span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand inspector drawer' : 'Collapse inspector drawer'}
          title={collapsed ? 'Expand Variables / Stack / Memory / Complexity' : 'Collapse drawer for full-height Visual Stage'}
          className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Panel Body */}
      {!collapsed && (
      <div className="flex-1 overflow-y-auto p-2.5 text-xs">
        {/* 1. VARIABLES */}
        {activeTab === 'variables' && (
          <div>
            {variableDiffs.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400 py-5 text-center">
                {event
                  ? 'No local variables in the active stack frame.'
                  : 'Run your code to inspect live variables and value diffs.'}
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-1 pr-2 font-medium">Variable</th>
                    <th className="py-1 px-2 font-medium">Scope</th>
                    <th className="py-1 px-2 font-medium">Type</th>
                    <th className="py-1 pl-2 font-medium">Value / Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
                  {variableDiffs.map((v) => {
                    const isCreated = v.status === 'created';
                    const isChanged = v.status === 'changed';
                    return (
                      <tr
                        key={`${v.scope}:${v.name}`}
                        className={
                          isCreated
                            ? 'bg-emerald-500/12 dark:bg-emerald-500/15'
                            : isChanged
                              ? 'bg-violet-500/12 dark:bg-violet-500/20'
                              : v.status === 'deleted'
                                ? 'opacity-60'
                                : ''
                        }
                      >
                        <td className="py-1.5 pr-2 font-semibold text-slate-900 dark:text-slate-100">
                          <span className="inline-flex items-center gap-1.5">
                            {isCreated && (
                              <span
                                title="First assigned at this step"
                                className="text-[10px] font-sans font-bold text-emerald-700 dark:text-emerald-300"
                              >
                                + NEW
                              </span>
                            )}
                            {isChanged && (
                              <span
                                title="Value updated at this step"
                                className="text-[10px] font-sans font-bold text-violet-700 dark:text-cyan-300"
                              >
                                Δ UPD
                              </span>
                            )}
                            {v.status === 'deleted' && (
                              <span title="Out of scope" className="text-red-500 font-bold">−</span>
                            )}
                            <span>{v.name}</span>
                          </span>
                        </td>
                        <td className="py-1.5 px-2 font-sans text-slate-500 dark:text-slate-400">{v.scope}</td>
                        <td className="py-1.5 px-2 text-slate-600 dark:text-slate-400">{v.type}</td>
                        <td className="py-1.5 pl-2 text-slate-900 dark:text-slate-100 break-all tabular-nums">
                          {isChanged && v.previousDisplay !== null ? (
                            <span>
                              <span className="text-slate-400 line-through mr-1.5">{v.previousDisplay}</span>
                              <span className="text-violet-700 dark:text-cyan-300 font-bold">➜ {v.currentDisplay}</span>
                            </span>
                          ) : isCreated ? (
                            <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                              {v.currentDisplay}
                            </span>
                          ) : (
                            <span>{v.currentDisplay}</span>
                          )}
                          {v.refAddress && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMemoryAddr(v.refAddress ?? null);
                                setActiveTab('memory');
                              }}
                              className="ml-2 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline"
                            >
                              @{v.refAddress}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 2. CALL STACK */}
        {activeTab === 'stack' && (
          <div className="space-y-2">
            {!event || event.callStack.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400 py-6 text-center">Call stack is empty.</p>
            ) : (
              [...event.callStack].reverse().map((frame, idx) => {
                const isTop = idx === 0;
                const argList = Object.entries(frame.args)
                  .map(([k, v]) => `${k}=${formatRuntimeValue(v, event.heap)}`)
                  .join(', ');
                return (
                  <div
                    key={frame.frameId}
                    className={`p-2.5 rounded-md border ${
                      isTop
                        ? 'border-violet-500/50 bg-violet-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1322]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {isTop ? '➜ ' : ''}
                        {frame.functionName}({argList})
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {frame.file}:{frame.line}
                        {frame.isLibrary ? ' · stdlib' : ''}
                      </span>
                    </div>
                    {frame.returnValue !== undefined && (
                      <div className="mt-1 font-mono text-emerald-700 dark:text-emerald-400">
                        Return value: {formatRuntimeValue(frame.returnValue, event.heap)}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* 3. STACK MEMORY vs HEAP MEMORY INSPECTOR */}
        {activeTab === 'memory' && (
          <div className="space-y-3">
            {!event ? (
              <p className="text-slate-500 dark:text-slate-400 py-6 text-center">
                Execute your program to inspect Stack Memory frames and Heap Memory allocations.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Stack Memory Column */}
                <div className="space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>Stack Memory (Frames &amp; References)</span>
                    <span className="text-[10px] font-mono text-slate-500">{event.callStack.length} frame(s)</span>
                  </div>
                  {event.callStack.length === 0 ? (
                    <div className="p-3 rounded border border-slate-200 dark:border-slate-800 text-slate-500">
                      Stack frames released after exit.
                    </div>
                  ) : (
                    [...event.callStack].reverse().map((frame) => (
                      <div
                        key={frame.frameId}
                        className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1322] font-mono space-y-1"
                      >
                        <div className="font-semibold text-cyan-700 dark:text-cyan-300">
                          Frame: {frame.functionName}()
                        </div>
                        {Object.entries(frame.locals).map(([k, v]) => {
                          const isRef = typeof v === 'string' && v.startsWith('ref:0x');
                          const refAddr = isRef ? v.slice(4) : null;
                          return (
                            <div key={k} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-600 dark:text-slate-400">{k}</span>
                              {refAddr ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedMemoryAddr(refAddr)}
                                  className="text-violet-600 dark:text-violet-300 font-semibold hover:underline"
                                >
                                  → Heap {refAddr}
                                </button>
                              ) : (
                                <span className="text-slate-900 dark:text-slate-100">
                                  {formatRuntimeValue(v, event.heap)}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                {/* Heap Memory Column */}
                <div className="space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>Heap Memory (Dynamic Objects)</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {Object.keys(event.heap).length} allocated
                    </span>
                  </div>
                  {Object.keys(event.heap).length === 0 ? (
                    <div className="p-3 rounded border border-slate-200 dark:border-slate-800 text-slate-500">
                      No dynamic heap objects allocated at this step.
                    </div>
                  ) : (
                    Object.entries(event.heap).map(([addr, obj]) => {
                      const isSelected = selectedMemoryAddr === addr;
                      return (
                        <button
                          key={addr}
                          type="button"
                          onClick={() => setSelectedMemoryAddr(addr)}
                          className={`w-full text-left p-2.5 rounded-md border font-mono transition-colors ${
                            isSelected
                              ? 'border-cyan-400 bg-cyan-500/15'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1322] hover:border-violet-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold text-violet-700 dark:text-violet-300">
                              {obj.type}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {obj.addressKind} {obj.address} · Allocated
                            </span>
                          </div>
                          {obj.elements ? (
                            <div className="text-slate-800 dark:text-slate-200 break-all text-[11px]">
                              [{obj.elements.map((e) => formatRuntimeValue(e, event.heap)).join(', ')}]
                            </div>
                          ) : (
                            <div className="space-y-0.5 text-[11px] text-slate-800 dark:text-slate-200">
                              {Object.entries(obj.fields).map(([k, v]) => (
                                <div key={k}>
                                  <span className="text-slate-500">{k}:</span>{' '}
                                  {formatRuntimeValue(v, event.heap)}
                                </div>
                              ))}
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}

                  {deallocatedAddrs.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                        Deallocated / Out-of-Scope Blocks
                      </div>
                      {deallocatedAddrs.map((d) => (
                        <div
                          key={d.addr}
                          className="px-2.5 py-1.5 rounded border border-red-500/30 bg-red-500/10 font-mono text-[11px] text-red-700 dark:text-red-300"
                        >
                          {d.type} @ {d.addr} — Deallocated / Unreachable
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3.5 TIME & SPACE COMPLEXITY + STEP-BY-STEP CALCULATION & HEAP STORAGE */}
        {activeTab === 'complexity' && (
          <ComplexityPanel
            onSelectHeapAddr={(addr) => {
              setSelectedMemoryAddr(addr);
            }}
          />
        )}

        {/* 4. WATCH EXPRESSIONS */}
        {activeTab === 'watch' && (
          <div className="space-y-3">
            <form onSubmit={handleAddWatch} className="flex items-center gap-2">
              <input
                type="text"
                value={newWatch}
                onChange={(e) => setNewWatch(e.target.value)}
                placeholder="Add expression e.g. arr[mid], low <= high, head.next.data"
                aria-label="Add watch expression"
                className="flex-1 px-2.5 py-1.5 rounded-md font-mono text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Watch</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {watchResults.map((w) => (
                <div key={w.expression} className="flex items-center justify-between gap-2 py-2 font-mono">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{w.expression}</div>
                    {!w.ok && w.error && (
                      <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">{w.error}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={w.ok ? 'font-semibold text-cyan-700 dark:text-cyan-300' : 'text-slate-400 italic'}>
                      {w.display}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeWatchExpression(w.expression)}
                      aria-label={`Remove watch ${w.expression}`}
                      className="p-1 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. CHRONOLOGICAL EXECUTION HISTORY TIMELINE */}
        {activeTab === 'timeline' && (
          <div className="space-y-1">
            {timelineEntries.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400 py-6 text-center">No execution steps recorded yet.</p>
            ) : (
              timelineEntries.slice(0, 500).map((entry) => {
                const isCurrent = entry.stepIndex === currentStepIndex;
                return (
                  <button
                    key={entry.stepIndex}
                    type="button"
                    onClick={() => jumpToStep(entry.stepIndex)}
                    className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded font-mono text-xs transition-colors ${
                      isCurrent
                        ? 'bg-violet-600/20 text-violet-900 dark:text-violet-100 font-semibold border border-violet-500/40'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="truncate">
                      <span className="tabular-nums text-slate-400 mr-2">#{entry.stepIndex + 1}</span>
                      <span className="text-cyan-700 dark:text-cyan-400 mr-2">
                        {entry.file}:{entry.line}
                      </span>
                      <span className="font-sans">{entry.explanation}</span>
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">{entry.eventType}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
      )}
    </section>
  );
};
