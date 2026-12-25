import React, { useEffect, useState } from 'react';
import { Bookmark, Code2, RotateCcw, Sun, Moon } from 'lucide-react';
import { CODE_TEMPLATES } from '../data/programs';
import { formatShortcutLabel } from '../hooks/useDebuggerShortcuts';
import { type ShortcutBindings, useAlgoVerseStore } from '../stores/useAlgoVerseStore';

interface RuntimeHealth {
  python: { available: boolean; version: string; mode: string };
  c: { available: boolean; version: string; mode: string };
  cpp: { available: boolean; version: string; mode: string };
  java: { available: boolean; version: string; mode: string };
}

export const DashboardPage: React.FC = () => {
  const { loadTemplate, setActivePage, bookmarks, recentlyViewed } = useAlgoVerseStore();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            AlgoVerse Workspace Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Understand Every Line. Visualize Every Step. Launch any real-execution template or CS lab below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('visualizer')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
        >
          <Code2 className="w-4 h-4" />
          <span>Open Universal Code Visualizer</span>
        </button>
      </div>

      {/* Quick Launch Real Templates */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Real-Execution Program Templates
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {CODE_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tpl.language.toUpperCase()} · {tpl.category} · {tpl.files.length}{' '}
                  {tpl.files.length === 1 ? 'file' : 'files'}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {tpl.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {tpl.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadTemplate(tpl.id)}
                className="self-start px-3 py-1.5 rounded-md text-xs font-semibold border border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 transition-colors"
              >
                Load &amp; Visualize
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Bookmarks & Recent */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Bookmark className="w-4 h-4 text-violet-500" />
            <span>Saved Bookmarks</span>
          </div>
          {bookmarks.length === 0 ? (
            <p className="text-xs text-slate-500">No bookmarks saved yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {bookmarks.map((b) => (
                <li key={b.id} className="py-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setActivePage(b.page)}
                    className="font-medium text-slate-800 dark:text-slate-200 hover:text-violet-600"
                  >
                    {b.title}
                  </button>
                  <span className="text-slate-400 font-mono">{b.savedAt}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recently Viewed Modules
          </div>
          {recentlyViewed.length === 0 ? (
            <p className="text-xs text-slate-500">Your visited workspaces appear here.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {recentlyViewed.map((r) => (
                <li key={r.id} className="py-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setActivePage(r.page)}
                    className="font-medium text-slate-800 dark:text-slate-200 hover:text-violet-600"
                  >
                    {r.title}
                  </button>
                  <span className="text-slate-400 font-mono">{r.savedAt}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export const RoadmapPage: React.FC = () => {
  const setActivePage = useAlgoVerseStore((s) => s.setActivePage);
  const stages = [
    {
      step: '01. Programming Fundamentals',
      topics: 'Variables, Conditions, Loops, Functions, Recursion, Live STDIN',
      target: 'oop' as const,
    },
    {
      step: '02. Linear & Non-Linear Data Structures',
      topics: 'Arrays, Linked Lists, Stacks, Queues, Binary Search Trees, Graphs',
      target: 'datastructures' as const,
    },
    {
      step: '03. Sorting, Searching & Dynamic Programming',
      topics: 'Binary Search, Merge/Quick Sort, Memoization & Tabulation',
      target: 'sorting' as const,
    },
    {
      step: '04. Operating Systems & Concurrency',
      topics: "FCFS/SJF/RR Scheduling, Banker's Deadlock Avoidance, FIFO/LRU/Optimal Paging",
      target: 'os' as const,
    },
    {
      step: '05. Computer Organization & Digital Logic',
      topics: 'Logic Gates, Full Adders, Binary/Hex Conversion, Single-Bus CPU Datapath',
      target: 'architecture' as const,
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Computer Science Learning Roadmap
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
          Structured progression from core programming fundamentals to systems architecture.
        </p>
      </div>

      <div className="space-y-3">
        {stages.map((st) => (
          <div
            key={st.step}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{st.step}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{st.topics}</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage(st.target)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Open Module
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    theme,
    setTheme,
    stepIntoLibrary,
    setStepIntoLibrary,
    limits,
    setLimits,
    shortcuts,
    setShortcut,
    resetShortcuts,
  } = useAlgoVerseStore();

  const [capturingAction, setCapturingAction] = useState<keyof ShortcutBindings | null>(null);
  const [runtimes, setRuntimes] = useState<RuntimeHealth | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setRuntimes(d.runtimes))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!capturingAction) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const parts: string[] = [];
      if (e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      if (e.code === 'Space') parts.push('Space');
      else if (/^F\d+$/.test(e.key)) parts.push(e.key);
      else if (e.key.startsWith('Arrow')) parts.push(e.key);
      else parts.push(e.code);

      setShortcut(capturingAction, parts.join('+'));
      setCapturingAction(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [capturingAction, setShortcut]);

  const shortcutLabels: Array<[keyof ShortcutBindings, string]> = [
    ['next', 'Next execution step'],
    ['prev', 'Previous execution step'],
    ['playPause', 'Play / Pause'],
    ['continueRun', 'Continue'],
    ['toggleBreakpoint', 'Toggle breakpoint'],
    ['stepOver', 'Step Over'],
    ['stepInto', 'Step Into'],
    ['stepOut', 'Step Out'],
    ['restart', 'Restart'],
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Workspace Settings &amp; Shortcuts
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
          Configure appearance, standard library filtering, execution safety limits, and IDE keyboard shortcuts.
        </p>
      </div>

      {/* Theme & Stdlib Filter */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Theme</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              High-contrast dark and light workspace themes synced with Monaco Editor.
            </p>
          </div>
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded ${
                theme === 'dark'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded ${
                theme === 'light'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Step Into Library Code
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              By default, Python stdlib/site-packages, JDK, and C/C++ system frames are filtered while preserving user exceptions.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={stepIntoLibrary}
              onChange={(e) => setStepIntoLibrary(e.target.checked)}
              className="accent-violet-600"
            />
            <span>{stepIntoLibrary ? 'Enabled' : 'Filtered (Default)'}</span>
          </label>
        </div>
      </div>

      {/* Execution Safety Limits */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Execution Safety Limits
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-600 dark:text-slate-400">Max Steps (10 – 20,000)</span>
            <input
              type="number"
              min={10}
              max={20000}
              value={limits.maxSteps}
              onChange={(e) =>
                setLimits({ maxSteps: Math.min(20000, Math.max(10, Math.round(Number(e.target.value) || 5000))) })
              }
              className="px-2.5 py-1.5 rounded font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-600 dark:text-slate-400">CPU Timeout (seconds)</span>
            <input
              type="number"
              min={1}
              max={30}
              value={Math.round(limits.cpuTimeoutMs / 1000)}
              onChange={(e) =>
                setLimits({
                  cpuTimeoutMs: Math.min(30000, Math.max(1000, Math.round((Number(e.target.value) || 10) * 1000))),
                })
              }
              className="px-2.5 py-1.5 rounded font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-600 dark:text-slate-400">STDIN Input Timeout (seconds)</span>
            <input
              type="number"
              min={5}
              max={300}
              value={Math.round(limits.inputTimeoutMs / 1000)}
              onChange={(e) =>
                setLimits({
                  inputTimeoutMs: Math.min(300000, Math.max(5000, Math.round((Number(e.target.value) || 120) * 1000))),
                })
              }
              className="px-2.5 py-1.5 rounded font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
            />
          </label>
        </div>
      </div>

      {/* Keyboard Shortcuts Customizer (Part 27 #41) */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Debugger Keyboard Shortcuts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any shortcut to rebind. Shortcuts never intercept typing inside Monaco Editor or input fields.
            </p>
          </div>
          <button
            type="button"
            onClick={resetShortcuts}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {shortcutLabels.map(([action, label]) => (
            <div key={action} className="py-2 flex items-center justify-between gap-3">
              <span className="text-slate-700 dark:text-slate-300">{label}</span>
              <button
                type="button"
                onClick={() => setCapturingAction(action)}
                className={`px-3 py-1 rounded font-mono text-xs border transition-colors ${
                  capturingAction === action
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100'
                }`}
              >
                {capturingAction === action ? 'Press key…' : formatShortcutLabel(shortcuts[action])}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Host Runtime Capability Table */}
      {runtimes && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Server Execution Runtimes
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
            {Object.entries(runtimes).map(([lang, info]) => (
              <div key={lang} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold uppercase text-slate-800 dark:text-slate-200">
                  {lang}
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  {info.available ? `✓ ${info.version}` : '✕ Not installed'} — {info.mode}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
