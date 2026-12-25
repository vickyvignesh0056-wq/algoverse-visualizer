import React, { useMemo } from 'react';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import {
  buildTraceTableRows,
  exportTraceTableCsv,
  exportTraceTableMarkdown,
} from '../../engine/traceExporter';
import { traceEngine, useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

/**
 * Trace Table Export Modal (Part 27 #41):
 * Converts ACTUAL recorded execution history into an educational dry-run table
 * with Markdown, CSV, and Printable PDF export options.
 */
export const TraceTableExportModal: React.FC = () => {
  const {
    exportModalOpen,
    setExportModalOpen,
    programTitle,
    language,
    selectedEntryFile,
    stdinHistory,
    statusSummary,
    traceVersion,
  } = useAlgoVerseStore();

  const events = useMemo(() => {
    void traceVersion;
    if (!exportModalOpen) return [];
    return traceEngine.exportAllEvents();
  }, [exportModalOpen, traceVersion]);

  const rows = useMemo(() => buildTraceTableRows(events), [events]);

  if (!exportModalOpen) return null;

  const exportPayload = {
    programTitle,
    language,
    entryFile: selectedEntryFile,
    stdinHistory,
    events,
    finalResult: statusSummary,
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const slug = programTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Execution Trace Table"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
    >
      <div
        id="algoverse-printable-trace"
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {programTitle} — Recorded Dry-Run Trace Table
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {language.toUpperCase()} · Entry: {selectedEntryFile} · {rows.length} actual recorded steps · Result: {statusSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  exportTraceTableMarkdown(exportPayload),
                  `${slug}-trace-table.md`,
                  'text/markdown;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Markdown (.md)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  exportTraceTableCsv(exportPayload),
                  `${slug}-trace-table.csv`,
                  'text/csv;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>CSV (.csv)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-cyan-600/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/20"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Printable PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setExportModalOpen(false)}
              aria-label="Close Trace Table Export modal"
              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inputs Summary */}
        {stdinHistory.length > 0 && (
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-mono">
            <span className="font-sans font-semibold text-slate-600 dark:text-slate-300 mr-2">
              Recorded Input Values:
            </span>
            {stdinHistory.map((s) => `${s.prompt}: "${s.value}"`).join('  |  ')}
          </div>
        )}

        {/* Dry-Run Table */}
        <div className="flex-1 overflow-auto p-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                <th className="py-2 pr-3 font-semibold">Step</th>
                <th className="py-2 px-3 font-semibold">File : Line</th>
                <th className="py-2 px-3 font-semibold">Variables</th>
                <th className="py-2 px-3 font-semibold">Diff</th>
                <th className="py-2 pl-3 font-semibold">Output</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {rows.map((r) => (
                <tr key={r.step} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                  <td className="py-2 pr-3 tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                    {r.step}
                  </td>
                  <td className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {r.file}:{r.line}
                  </td>
                  <td className="py-2 px-3 text-slate-800 dark:text-slate-200 max-w-xs break-words">
                    {r.variables || '—'}
                  </td>
                  <td className="py-2 px-3 text-violet-700 dark:text-cyan-300 max-w-xs break-words">
                    {r.diff || '—'}
                  </td>
                  <td className="py-2 pl-3 text-emerald-700 dark:text-emerald-400 max-w-[180px] break-words">
                    {r.output || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
