import React, { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import {
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SupportedLanguage } from '../../../shared/schema';
import { useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

// Configure Monaco workers via Vite ?worker bundles so workers never fail
// dynamic module imports from blob: URLs in dev or production.
const monacoGlobal = self as unknown as {
  MonacoEnvironment?: {
    getWorker: (_moduleId: string, label: string) => Worker;
  };
};

if (!monacoGlobal.MonacoEnvironment) {
  monacoGlobal.MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === 'json') {
        return new jsonWorker();
      }
      if (label === 'typescript' || label === 'javascript') {
        return new tsWorker();
      }
      return new editorWorker();
    },
  };
}

// Configure Monaco to load 100% from local bundle (zero external CDN dependency)
loader.config({ monaco });

function mapMonacoLanguage(lang: SupportedLanguage, filename: string): string {
  if (filename.endsWith('.py')) return 'python';
  if (filename.endsWith('.java')) return 'java';
  if (/\.(js|mjs|cjs)$/i.test(filename)) return 'javascript';
  if (/\.(cpp|cc|cxx|hpp)$/i.test(filename)) return 'cpp';
  if (/\.(c|h)$/i.test(filename)) return 'c';
  return lang;
}

export const CodeEditorPane: React.FC = () => {
  const {
    files,
    activeFile,
    language,
    theme,
    entryAnalysis,
    selectedEntryFile,
    breakpoints,
    restoredState,
    currentStepIndex,
    nextStepLine,
    nextStepFile,
    pendingStdin,
    setActiveFile,
    updateFileContent,
    addSourceFile,
    deleteSourceFile,
    setSelectedEntryFile,
    toggleBreakpoint,
    setActiveCursorLine,
  } = useAlgoVerseStore();

  const [showExplorer, setShowExplorer] = useState(files.length > 1);
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentFileObj = files.find((f) => f.name === activeFile) ?? files[0];

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    decorationsRef.current = editor.createDecorationsCollection([]);

    editor.onMouseDown((e) => {
      if (
        e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN ||
        e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
      ) {
        const line = e.target.position?.lineNumber;
        if (line) {
          useAlgoVerseStore.getState().toggleBreakpoint(
            useAlgoVerseStore.getState().activeFile,
            line
          );
        }
      }
    });

    editor.onDidChangeCursorPosition((e) => {
      setActiveCursorLine(e.position.lineNumber);
    });
  };

  // Sync Monaco decorations: active line arrow, STDIN wait highlight, visited lines, breakpoints, inline ghost values
  useEffect(() => {
    const editor = editorRef.current;
    const collection = decorationsRef.current;
    if (!editor || !collection) return;

    const decs: monaco.editor.IModelDeltaDecoration[] = [];

    // 1. Breakpoints
    const fileBps = breakpoints[activeFile] ?? [];
    for (const bpLine of fileBps) {
      decs.push({
        range: new monaco.Range(bpLine, 1, bpLine, 1),
        options: {
          isWholeLine: false,
          glyphMarginClassName: 'algoverse-breakpoint-glyph',
          glyphMarginHoverMessage: { value: `Breakpoint at line ${bpLine} (F9 to toggle)` },
        },
      });
    }

    // 2. Visited lines
    const visited = restoredState?.visitedLinesByFile[activeFile] ?? [];
    for (const vLine of visited) {
      decs.push({
        range: new monaco.Range(vLine, 1, vLine, 1),
        options: {
          isWholeLine: true,
          className: 'algoverse-visited-line',
        },
      });
    }

    // 3. Active executing line or STDIN wait line
    const activeEvt = restoredState?.event;
    const isStdinHere = pendingStdin && pendingStdin.file === activeFile;
    const activeLine = isStdinHere
      ? pendingStdin.line
      : activeEvt && activeEvt.file === activeFile
        ? activeEvt.line
        : null;

    if (activeLine) {
      // Build high-contrast inline live assignment values (ignoring empty boilerplate `args` when real vars exist)
      const allDiffs = restoredState?.variableDiffs ?? [];
      const nonArgsDiffs = allDiffs.filter(
        (d) => !(d.name === 'args' && d.type === 'String[]' && d.currentDisplay === '[]')
      );
      const effectiveDiffs = nonArgsDiffs.length > 0 ? nonArgsDiffs : allDiffs;
      const changed = effectiveDiffs
        .filter((d) => d.status === 'changed' || d.status === 'created')
        .slice(0, 3);
      const hasNewOrChanged = changed.length > 0;
      const shownVars = hasNewOrChanged ? changed : effectiveDiffs.slice(0, 3);
      const ghostText = shownVars
        .map((d) =>
          d.status === 'changed' && d.previousDisplay !== null
            ? `Δ ${d.name}: ${d.previousDisplay} ➜ ${d.currentDisplay}`
            : d.status === 'created'
              ? `+ ${d.name} = ${d.currentDisplay}`
              : `${d.name} = ${d.currentDisplay}`
        )
        .join('  ·  ');

      const lineClass = isStdinHere
        ? 'algoverse-stdin-line'
        : activeEvt?.eventType === 'EXCEPTION'
          ? 'algoverse-error-line'
          : 'algoverse-active-line';

      const glyphClass = isStdinHere
        ? 'algoverse-gutter-stdin'
        : 'algoverse-gutter-arrow';

      decs.push({
        range: new monaco.Range(activeLine, 1, activeLine, 1),
        options: {
          isWholeLine: true,
          className: lineClass,
          glyphMarginClassName: glyphClass,
          glyphMarginHoverMessage: {
            value: isStdinHere
              ? `Waiting for STDIN at line ${activeLine}: ${pendingStdin.prompt}`
              : `Executing line ${activeLine}: ${activeEvt?.explanation ?? ''}`,
          },
        },
      });

      const model = editor.getModel();
      if (model && activeLine <= model.getLineCount()) {
        // Highlight assigned/updated variable tokens directly on the active line
        if (hasNewOrChanged) {
          const lineContent = model.getLineContent(activeLine);
          for (const d of changed) {
            const escaped = d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rx = new RegExp(`\\b${escaped}\\b`, 'g');
            let m: RegExpExecArray | null;
            while ((m = rx.exec(lineContent)) !== null) {
              decs.push({
                range: new monaco.Range(
                  activeLine,
                  m.index + 1,
                  activeLine,
                  m.index + 1 + d.name.length
                ),
                options: {
                  inlineClassName:
                    d.status === 'created'
                      ? 'algoverse-assigned-token-new'
                      : 'algoverse-assigned-token-upd',
                },
              });
            }
          }
        }

        const stepLabel =
          !isStdinHere && currentStepIndex >= 0
            ? `▶ Step ${currentStepIndex + 1} Executed`
            : '';
        const conciseDelta =
          changed.length > 0 && changed[0].currentDisplay.length <= 24
            ? `  ·  ${changed[0].name} = ${changed[0].currentDisplay}`
            : '';
        const badgeContent = stepLabel
          ? `   ${stepLabel}${conciseDelta}`
          : ghostText
            ? `   // ${ghostText.slice(0, 40)}`
            : '';

        if (badgeContent) {
          const maxCol = model.getLineMaxColumn(activeLine);
          decs.push({
            range: new monaco.Range(activeLine, maxCol, activeLine, maxCol),
            options: {
              isWholeLine: false,
              after: {
                content: badgeContent,
                inlineClassName: hasNewOrChanged
                  ? 'algoverse-inline-ghost-active'
                  : 'algoverse-inline-ghost',
              },
            },
          });
        }
      }

      editor.revealLineInCenter(activeLine);
    }

    // 4. Next executing line preview highlight
    if (
      nextStepLine !== null &&
      nextStepFile === activeFile &&
      nextStepLine !== activeLine
    ) {
      decs.push({
        range: new monaco.Range(nextStepLine, 1, nextStepLine, 1),
        options: {
          isWholeLine: true,
          className: 'algoverse-next-line',
          glyphMarginClassName: 'algoverse-gutter-next',
          glyphMarginHoverMessage: { value: `Next line to execute (line ${nextStepLine})` },
        },
      });
    }

    collection.set(decs);
  }, [activeFile, breakpoints, restoredState, currentStepIndex, nextStepLine, nextStepFile, pendingStdin]);

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    addSourceFile(newFileName.trim(), '');
    setNewFileName('');
    setAddingFile(false);
    setShowExplorer(true);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = e.target.files;
    if (!uploaded) return;
    for (const file of Array.from(uploaded)) {
      const text = await file.text();
      const exists = useAlgoVerseStore.getState().files.some((f) => f.name === file.name);
      if (exists) {
        updateFileContent(file.name, text);
        setActiveFile(file.name);
      } else {
        addSourceFile(file.name, text);
      }
    }
    e.target.value = '';
  };

  const handleDownloadActive = () => {
    if (!currentFileObj) return;
    const blob = new Blob([currentFileObj.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFileObj.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Source Code Editor"
      className="flex flex-col h-full min-h-0 bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Top File Tabs & Actions */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
          <button
            type="button"
            onClick={() => setShowExplorer((v) => !v)}
            aria-label="Toggle multi-file explorer"
            title="Toggle multi-file explorer"
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              showExplorer
                ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
          </button>

          {files.map((f) => {
            const isActive = f.name === activeFile;
            const isEntry = f.name === selectedEntryFile;
            return (
              <button
                key={f.name}
                type="button"
                onClick={() => setActiveFile(f.name)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-violet-500" />
                <span>{f.name}</span>
                {isEntry && (
                  <span
                    className="text-[10px] font-sans font-semibold text-cyan-700 dark:text-cyan-400"
                    title="Selected Entry Point"
                  >
                    [entry]
                  </span>
                )}
              </button>
            );
          })}

          {restoredState?.event && (() => {
            const cleanExpl = restoredState.event.explanation.replace(
              /^Executed\s+[^—–-]+\s*[—–-]\s*/i,
              'Executed: '
            );
            return (
              <span
                data-testid="editor-line-status-badge"
                className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border border-blue-500/35 bg-blue-500/12 dark:bg-blue-500/18 text-blue-800 dark:text-blue-200 font-mono text-[11px] font-medium truncate max-w-[360px]"
                title={`Line ${restoredState.event.line} — ${cleanExpl}`}
              >
                <span className="shrink-0 font-semibold tabular-nums">
                  Line {restoredState.event.line}
                </span>
                <span aria-hidden="true" className="opacity-60 shrink-0">—</span>
                <span className="truncate">{cleanExpl}</span>
              </span>
            );
          })()}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAddingFile((v) => !v)}
            aria-label="New source file"
            title="Create new file"
            className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload source file"
            title="Upload source files"
            className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <Upload className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDownloadActive}
            aria-label="Download active source file"
            title="Download active file"
            className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <Download className="w-4 h-4" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".py,.c,.cpp,.cc,.h,.hpp,.java,.txt"
            className="hidden"
            onChange={handleUploadFile}
          />
        </div>
      </div>

      {/* Multi-file Entry Point Detection Bar — auto-hides during active trace (unless multiple entry points) to maximize visible code lines */}
      {(!restoredState?.event || entryAnalysis.status === 'multiple') && (
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1322] text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
          <span className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
            Entry Point:
          </span>

          {entryAnalysis.status === 'single' ? (
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
              {entryAnalysis.autoSelected}
              <span className="font-sans font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                (auto-detected line {entryAnalysis.candidates[0]?.line})
              </span>
            </span>
          ) : entryAnalysis.status === 'multiple' ? (
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Select Entry Point</span>
              <select
                aria-label="Select Entry Point"
                value={selectedEntryFile}
                onChange={(e) => setSelectedEntryFile(e.target.value)}
                className="font-mono text-xs px-2 py-0.5 rounded border border-amber-500/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {entryAnalysis.candidates.map((c) => (
                  <option key={c.file} value={c.file}>
                    {c.file} (line {c.line})
                  </option>
                ))}
              </select>
              <span className="text-amber-700 dark:text-amber-400">
                Multiple entry points detected
              </span>
            </label>
          ) : files.every((f) => f.content.trim().length === 0) ? (
            <span className="text-slate-500 dark:text-slate-400">
              Empty editor — paste code (with or without main) or load a sample
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                Auto Example Driver
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                (no main() needed — runs with sample input)
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 shrink-0 font-mono text-[11px]">
          {restoredState?.event ? (
            <>
              <span className="font-semibold text-violet-700 dark:text-violet-300 tabular-nums">
                ➜ Line {restoredState.event.line}
              </span>
              {nextStepLine !== null && nextStepLine !== restoredState.event.line && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-700 dark:text-cyan-300 tabular-nums">
                    Next: L{nextStepLine}
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="font-sans">
              {files.length} {files.length === 1 ? 'file' : 'files'} · Click gutter for breakpoint (◆)
            </span>
          )}
        </div>
      </div>
      )}

      {/* Optional Add New File Inline Form */}
      {addingFile && (
        <form
          onSubmit={handleCreateFile}
          className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60"
        >
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="e.g. helper.py, utils.h, Node.java"
            aria-label="New file name"
            autoFocus
            className="flex-1 text-xs font-mono px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded bg-violet-600 text-white hover:bg-violet-500 transition-colors"
          >
            Add File
          </button>
          <button
            type="button"
            onClick={() => setAddingFile(false)}
            className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Editor Body with optional Multi-File Explorer */}
      <div className="flex flex-1 min-h-0">
        {showExplorer && (
          <aside
            aria-label="Project Files"
            className="w-44 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0C1220] p-2 overflow-y-auto"
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1.5 mb-2">
              Project Files
            </div>
            <ul className="space-y-1">
              {files.map((f) => {
                const isActive = f.name === activeFile;
                const bpCount = (breakpoints[f.name] ?? []).length;
                return (
                  <li
                    key={f.name}
                    className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded text-xs font-mono ${
                      isActive
                        ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFile(f.name)}
                      className="flex-1 text-left truncate"
                    >
                      {f.name}
                    </button>
                    {bpCount > 0 && (
                      <span className="text-[10px] text-red-500 font-sans" title={`${bpCount} breakpoints`}>
                        ◆{bpCount}
                      </span>
                    )}
                    {files.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteSourceFile(f.name)}
                        aria-label={`Delete ${f.name}`}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-500 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </aside>
        )}

        <div className="flex-1 min-w-0 h-full">
          <Editor
            height="100%"
            language={mapMonacoLanguage(language, currentFileObj?.name ?? 'main.py')}
            theme={theme === 'dark' ? 'vs-dark' : 'vs'}
            value={currentFileObj?.content ?? ''}
            onChange={(val) => {
              if (currentFileObj && val !== undefined) {
                updateFileContent(currentFileObj.name, val);
              }
            }}
            onMount={handleMount}
            options={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 12,
              lineHeight: 15.5,
              minimap: { enabled: false },
              stickyScroll: { enabled: false },
              glyphMargin: true,
              folding: true,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4,
              renderLineHighlight: 'gutter',
              padding: { top: 6, bottom: 6 },
            }}
          />
        </div>
      </div>
    </section>
  );
};
