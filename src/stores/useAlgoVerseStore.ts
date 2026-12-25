import { create } from 'zustand';
import { detectEntryPoints } from '../../shared/entryPointDetector';
import { detectProgramInputs } from '../../shared/inputDetector';
import {
  buildStartExecutionMessage,
  DEFAULT_EXECUTION_LIMITS,
  sanitizeExecutionLimits,
  type DetectedInput,
  type EntryPointAnalysis,
  type ExecutionLimits,
  type ServerWsMessage,
  type SourceFile,
  type StdinRecord,
  type SupportedLanguage,
} from '../../shared/schema';
import { filterTraceEvents } from '../../shared/stdlibFilter';
import { CODE_TEMPLATES } from '../data/programs';
import {
  buildProgramInputKey,
  clearSavedProgramInputs,
  hydrateFieldValuesForDetectedInputs,
  loadSavedProgramInputs,
  mergeInteractiveStdinIntoSaved,
  resolveExecutionStdin,
  saveProgramInputs,
  serializeFieldValuesForStorage,
} from '../engine/inputPersistence';
import { parseImportedTraceJson } from '../engine/traceExporter';
import {
  HybridTraceEngine,
  computeContinue,
  computeStepInto,
  computeStepOut,
  computeStepOver,
  type RestoredStepState,
} from '../engine/traceStore';

export type VisualizationMode = 'linear' | 'visualizer';

export type AppPage =
  | 'visualizer'
  | 'dashboard'
  | 'linkedlist'
  | 'heap'
  | 'playground'
  | 'sorting'
  | 'datastructures'
  | 'os'
  | 'architecture'
  | 'oop'
  | 'roadmap'
  | 'settings';

export type DiagramLayoutMode =
  | 'auto'
  | 'frames_objects'
  | 'array'
  | 'linked_list'
  | 'tree'
  | 'graph'
  | 'stack'
  | 'queue'
  | 'memory';

export interface ShortcutBindings {
  next: string;
  prev: string;
  playPause: string;
  continueRun: string;
  toggleBreakpoint: string;
  stepOver: string;
  stepInto: string;
  stepOut: string;
  restart: string;
}

export const DEFAULT_SHORTCUTS: ShortcutBindings = {
  next: 'ArrowRight',
  prev: 'ArrowLeft',
  playPause: 'Space',
  continueRun: 'F5',
  toggleBreakpoint: 'F9',
  stepOver: 'F10',
  stepInto: 'F11',
  stepOut: 'Shift+F11',
  restart: 'KeyR',
};

export interface PendingStdinRequest {
  sessionId: string;
  requestId: string;
  file: string;
  line: number;
  prompt: string;
  submitting: boolean;
}

export interface BookmarkItem {
  id: string;
  title: string;
  page: AppPage;
  language?: SupportedLanguage;
  savedAt: string;
}

// Singleton HybridTraceEngine outside React state to keep 5000+ steps fast
export const traceEngine = new HybridTraceEngine();
let activeSocket: WebSocket | null = null;
let playInterval: number | null = null;

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

function applyThemeToDom(theme: 'dark' | 'light') {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

const EMPTY_LANGUAGE_WORKSPACE: Record<
  SupportedLanguage,
  { title: string; files: SourceFile[]; watches: string[] }
> = {
  python: {
    title: 'Untitled Python Program',
    watches: [],
    files: [{ name: 'main.py', content: '' }],
  },
  java: {
    title: 'Untitled Java Program',
    watches: [],
    files: [{ name: 'Main.java', content: '' }],
  },
  cpp: {
    title: 'Untitled C++ Program',
    watches: [],
    files: [{ name: 'main.cpp', content: '' }],
  },
  c: {
    title: 'Untitled C Program',
    watches: [],
    files: [{ name: 'main.c', content: '' }],
  },
  javascript: {
    title: 'Untitled JavaScript Program',
    watches: [],
    files: [{ name: 'main.js', content: '' }],
  },
};

const initialLanguage: SupportedLanguage = 'java';
const initialWorkspace = EMPTY_LANGUAGE_WORKSPACE[initialLanguage];
const initialFiles = initialWorkspace.files.map((f) => ({ ...f }));
const initialEntryAnalysis = detectEntryPoints(initialFiles, initialLanguage);
const initialInputs = detectProgramInputs(initialFiles, initialLanguage);
const initialTheme = loadJson<'dark' | 'light'>('algoverse_theme', 'dark');
applyThemeToDom(initialTheme);

function getNextStepLocation(stepIndex: number): { nextStepLine: number | null; nextStepFile: string | null } {
  if (stepIndex < 0) return { nextStepLine: null, nextStepFile: null };
  const nextMeta = traceEngine.getEntryMeta(stepIndex + 1);
  if (!nextMeta || nextMeta.eventType === 'EXIT') {
    return { nextStepLine: null, nextStepFile: null };
  }
  return { nextStepLine: nextMeta.line, nextStepFile: nextMeta.file };
}

interface AlgoVerseState {
  activePage: AppPage;
  sidebarCollapsed: boolean;
  theme: 'dark' | 'light';
  globalSearch: string;

  // Workspace code
  programTitle: string;
  language: SupportedLanguage;
  files: SourceFile[];
  activeFile: string;
  entryAnalysis: EntryPointAnalysis;
  selectedEntryFile: string;
  detectedInputs: DetectedInput[];
  prefilledInputValues: Record<string, string>;
  manualStdinText: string;

  // Debugger config
  breakpoints: Record<string, number[]>;
  watchExpressions: string[];
  stepIntoLibrary: boolean;
  limits: ExecutionLimits;
  shortcuts: ShortcutBindings;
  visualizationMode: VisualizationMode;
  diagramMode: DiagramLayoutMode;
  activeCursorLine: number;
  inputDialogOpen: boolean;

  // Execution & Trace state
  sessionId: string | null;
  executionStatus:
    | 'idle'
    | 'running'
    | 'waiting_stdin'
    | 'completed'
    | 'error'
    | 'limit_reached'
    | 'stopped'
    | 'cancelled'
    | 'unsupported';
  runnerMode: string;
  statusSummary: string;
  compileDiagnostics: string;
  systemError: string;
  fullProgramStdout: string;
  fullProgramStderr: string;
  isOutputStale: boolean;
  pendingStdin: PendingStdinRequest | null;
  stdinHistory: StdinRecord[];
  currentStepIndex: number;
  totalSteps: number;
  nextStepLine: number | null;
  nextStepFile: string | null;
  restoredState: RestoredStepState | null;
  isPlaying: boolean;
  playSpeedMs: number;
  exportModalOpen: boolean;
  dryRunOpen: boolean;
  selectedMemoryAddr: string | null;
  traceVersion: number;

  // Bookmarks & Recent
  bookmarks: BookmarkItem[];
  recentlyViewed: BookmarkItem[];

  // Actions
  setActivePage: (page: AppPage) => void;
  toggleSidebar: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  setGlobalSearch: (q: string) => void;
  setProgramTitle: (title: string) => void;
  setLanguage: (lang: SupportedLanguage) => void;
  resetCodeToLanguageStarter: () => void;
  loadTemplate: (templateId: string) => void;
  loadCustomCode: (title: string, language: SupportedLanguage, files: SourceFile[], watches?: string[]) => void;
  setActiveFile: (name: string) => void;
  updateFileContent: (name: string, content: string) => void;
  addSourceFile: (name: string, content?: string) => void;
  deleteSourceFile: (name: string) => void;
  setSelectedEntryFile: (file: string) => void;
  setPrefilledInputValue: (id: string, val: string) => void;
  setManualStdinText: (text: string) => void;
  clearCurrentProgramInputs: () => void;
  setInputDialogOpen: (open: boolean) => void;
  toggleBreakpoint: (file: string, line: number) => void;
  setActiveCursorLine: (line: number) => void;
  addWatchExpression: (expr: string) => void;
  removeWatchExpression: (expr: string) => void;
  setStepIntoLibrary: (enabled: boolean) => void;
  setLimits: (partial: Partial<ExecutionLimits>) => void;
  setShortcut: (action: keyof ShortcutBindings, keyCombo: string) => void;
  resetShortcuts: () => void;
  setVisualizationMode: (mode: VisualizationMode) => void;
  setDiagramMode: (mode: DiagramLayoutMode) => void;
  setPlaySpeedMs: (ms: number) => void;
  setExportModalOpen: (open: boolean) => void;
  setDryRunOpen: (open: boolean) => void;
  setSelectedMemoryAddr: (addr: string | null) => void;
  clearDisplayedOutput: () => void;

  // Execution & Time-Travel actions
  requestRunVisualization: () => void;
  startExecution: (options?: { skipPrefill?: boolean }) => void;
  submitStdin: (value: string) => void;
  cancelStdin: () => void;
  stopExecution: () => void;
  jumpToStep: (index: number) => void;
  stepNext: () => void;
  stepPrev: () => void;
  stepInto: () => void;
  stepOver: () => void;
  stepOut: () => void;
  continueRun: () => void;
  restartTrace: () => void;
  togglePlay: () => void;
  pausePlay: () => void;
  importOfflineTrace: (rawJson: string) => { ok: boolean; error?: string };

  // Bookmarks
  toggleBookmark: (item: Omit<BookmarkItem, 'savedAt'>) => void;
}

function stopPlaybackTimer() {
  if (playInterval !== null) {
    window.clearInterval(playInterval);
    playInterval = null;
  }
}

export const useAlgoVerseStore = create<AlgoVerseState>((set, get) => ({
  activePage: 'visualizer',
  sidebarCollapsed: true,
  theme: initialTheme,
  globalSearch: '',

  programTitle: initialWorkspace.title,
  language: initialLanguage,
  files: initialFiles,
  activeFile: initialFiles[0].name,
  entryAnalysis: initialEntryAnalysis,
  selectedEntryFile: initialEntryAnalysis.autoSelected ?? initialFiles[0].name,
  detectedInputs: initialInputs,
  prefilledInputValues: {},
  manualStdinText: '',

  breakpoints: {},
  watchExpressions: [],
  stepIntoLibrary: Boolean(loadJson<boolean>('algoverse_step_into_lib', false)),
  limits: sanitizeExecutionLimits(
    loadJson<Partial<ExecutionLimits>>('algoverse_limits', DEFAULT_EXECUTION_LIMITS)
  ),
  shortcuts: loadJson<ShortcutBindings>('algoverse_shortcuts', DEFAULT_SHORTCUTS),
  visualizationMode: (() => {
    const saved = loadJson<string>('algoverse_vis_mode', 'linear');
    return saved === 'visualizer' ? 'visualizer' : 'linear';
  })(),
  diagramMode: 'auto',
  activeCursorLine: 1,
  inputDialogOpen: false,

  sessionId: null,
  executionStatus: 'idle',
  runnerMode: '',
  statusSummary: 'Write or paste your Java code (with or without main), or load a sample program.',
  compileDiagnostics: '',
  systemError: '',
  fullProgramStdout: '',
  fullProgramStderr: '',
  isOutputStale: false,
  pendingStdin: null,
  stdinHistory: [],
  currentStepIndex: -1,
  totalSteps: 0,
  nextStepLine: null,
  nextStepFile: null,
  restoredState: null,
  isPlaying: false,
  playSpeedMs: 550,
  exportModalOpen: false,
  dryRunOpen: false,
  selectedMemoryAddr: null,
  traceVersion: 0,

  bookmarks: loadJson<BookmarkItem[]>('algoverse_bookmarks', [
    { id: 'py-binary-search', title: 'Binary Search & Array Pointers', page: 'visualizer', language: 'python', savedAt: '2026-12-24' },
  ]),
  recentlyViewed: loadJson<BookmarkItem[]>('algoverse_recent', []),

  setActivePage: (page) => {
    set((s) => {
      const rec: BookmarkItem = {
        id: `page-${page}`,
        title: page.charAt(0).toUpperCase() + page.slice(1),
        page,
        savedAt: new Date().toLocaleTimeString(),
      };
      const nextRecent = [rec, ...s.recentlyViewed.filter((r) => r.id !== rec.id)].slice(0, 8);
      saveJson('algoverse_recent', nextRecent);
      return { activePage: page, recentlyViewed: nextRecent };
    });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  setTheme: (theme) => {
    applyThemeToDom(theme);
    saveJson('algoverse_theme', theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setGlobalSearch: (globalSearch) => set({ globalSearch }),
  setProgramTitle: (programTitle) => set({ programTitle }),

  setLanguage: (language) => {
    const emptyWs = EMPTY_LANGUAGE_WORKSPACE[language];
    get().loadCustomCode(
      emptyWs.title,
      language,
      emptyWs.files.map((f) => ({ ...f })),
      emptyWs.watches
    );
  },

  resetCodeToLanguageStarter: () => {
    const lang = get().language;
    const emptyWs = EMPTY_LANGUAGE_WORKSPACE[lang];
    get().loadCustomCode(
      emptyWs.title,
      lang,
      emptyWs.files.map((f) => ({ ...f })),
      emptyWs.watches
    );
  },

  loadTemplate: (templateId) => {
    const tpl = CODE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    get().loadCustomCode(
      tpl.title,
      tpl.language,
      tpl.files.map((f) => ({ ...f })),
      tpl.defaultWatches ?? []
    );
  },

  loadCustomCode: (title, language, files, watches) => {
    stopPlaybackTimer();
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      const sid = get().sessionId;
      if (sid) {
        activeSocket.send(JSON.stringify({ type: 'STOP_EXECUTION', sessionId: sid }));
      }
    }
    traceEngine.clear();
    const entryAnalysis = detectEntryPoints(files, language);
    const detectedInputs = detectProgramInputs(files, language);
    const isEmpty = files.every((f) => f.content.trim().length === 0);
    const inputKey = buildProgramInputKey(language, title, detectedInputs);
    const saved = loadSavedProgramInputs(inputKey);
    const hydratedPrefill = hydrateFieldValuesForDetectedInputs(detectedInputs, saved);

    set({
      activePage: 'visualizer',
      programTitle: title,
      language,
      files,
      activeFile: files[0]?.name ?? 'main.py',
      entryAnalysis,
      selectedEntryFile: entryAnalysis.autoSelected ?? files[0]?.name ?? '',
      detectedInputs,
      prefilledInputValues: hydratedPrefill,
      manualStdinText: saved?.extraStdinText ?? '',
      inputDialogOpen: false,
      breakpoints: {},
      watchExpressions: watches ?? get().watchExpressions,
      executionStatus: 'idle',
      sessionId: null,
      pendingStdin: null,
      stdinHistory: [],
      compileDiagnostics: '',
      systemError: '',
      fullProgramStdout: '',
      fullProgramStderr: '',
      isOutputStale: false,
      statusSummary: isEmpty
        ? 'Editor cleared. Write or paste your code, or load a sample program.'
        : 'Code loaded. Click Run Visualization to execute.',
      currentStepIndex: -1,
      totalSteps: 0,
      nextStepLine: null,
      nextStepFile: null,
      restoredState: null,
      isPlaying: false,
      traceVersion: get().traceVersion + 1,
    });
  },

  setActiveFile: (activeFile) => set({ activeFile }),

  updateFileContent: (name, content) => {
    const state = get();
    const files = state.files.map((f) => (f.name === name ? { ...f, content } : f));
    const lang = state.language;
    const entryAnalysis = detectEntryPoints(files, lang);
    const detectedInputs = detectProgramInputs(files, lang);
    const currentSelected = state.selectedEntryFile;
    const stillExists = files.some((f) => f.name === currentSelected);

    // Preserve any already-typed values mapped cleanly to the updated input slots
    const prevKey = buildProgramInputKey(lang, state.programTitle, state.detectedInputs);
    const nextKey = buildProgramInputKey(lang, state.programTitle, detectedInputs);
    let nextPrefill = { ...state.prefilledInputValues };
    let nextManual = state.manualStdinText;

    if (detectedInputs.length > 0) {
      const saved = loadSavedProgramInputs(nextKey) ?? loadSavedProgramInputs(prevKey);
      const fromSaved = hydrateFieldValuesForDetectedInputs(detectedInputs, saved);
      // Also preserve by index if user shifted lines while editing
      const byIndex: Record<string, string> = {};
      state.detectedInputs.forEach((oldInp, idx) => {
        const oldVal = state.prefilledInputValues[oldInp.id];
        if (oldVal !== undefined && idx < detectedInputs.length) {
          byIndex[detectedInputs[idx].id] = oldVal;
        }
      });
      nextPrefill = { ...fromSaved, ...byIndex, ...nextPrefill };
      if (!nextManual && saved?.extraStdinText) {
        nextManual = saved.extraStdinText;
      }
    }

    set({
      files,
      entryAnalysis,
      selectedEntryFile:
        entryAnalysis.status === 'single' && entryAnalysis.autoSelected
          ? entryAnalysis.autoSelected
          : stillExists
            ? currentSelected
            : files[0]?.name ?? '',
      detectedInputs,
      prefilledInputValues: nextPrefill,
      manualStdinText: nextManual,
      isOutputStale: state.totalSteps > 0 || state.fullProgramStdout.length > 0 || state.fullProgramStderr.length > 0,
    });
  },

  addSourceFile: (name, content = '') => {
    const clean = name.trim().replace(/^\/+/, '');
    if (!clean) return;
    const existing = get().files;
    if (existing.some((f) => f.name === clean)) {
      set({ activeFile: clean });
      return;
    }
    const files = [...existing, { name: clean, content }];
    const entryAnalysis = detectEntryPoints(files, get().language);
    const detectedInputs = detectProgramInputs(files, get().language);
    set({
      files,
      activeFile: clean,
      entryAnalysis,
      selectedEntryFile: entryAnalysis.autoSelected ?? get().selectedEntryFile,
      detectedInputs,
      isOutputStale: get().totalSteps > 0,
    });
  },

  deleteSourceFile: (name) => {
    const existing = get().files;
    if (existing.length <= 1) return;
    const files = existing.filter((f) => f.name !== name);
    const entryAnalysis = detectEntryPoints(files, get().language);
    const detectedInputs = detectProgramInputs(files, get().language);
    set({
      files,
      activeFile: get().activeFile === name ? files[0].name : get().activeFile,
      entryAnalysis,
      selectedEntryFile:
        entryAnalysis.autoSelected ??
        (get().selectedEntryFile === name ? files[0].name : get().selectedEntryFile),
      detectedInputs,
      isOutputStale: get().totalSteps > 0,
    });
  },

  setSelectedEntryFile: (selectedEntryFile) => set({ selectedEntryFile }),

  setPrefilledInputValue: (id, val) => {
    set((s) => {
      const next = { ...s.prefilledInputValues, [id]: val };
      const key = buildProgramInputKey(s.language, s.programTitle, s.detectedInputs);
      saveProgramInputs(key, serializeFieldValuesForStorage(s.detectedInputs, next), s.manualStdinText);
      return {
        prefilledInputValues: next,
        isOutputStale: s.totalSteps > 0 || s.fullProgramStdout.length > 0,
      };
    });
  },

  setManualStdinText: (manualStdinText) => {
    set((s) => {
      const key = buildProgramInputKey(s.language, s.programTitle, s.detectedInputs);
      saveProgramInputs(
        key,
        serializeFieldValuesForStorage(s.detectedInputs, s.prefilledInputValues),
        manualStdinText
      );
      return {
        manualStdinText,
        isOutputStale: s.totalSteps > 0 || s.fullProgramStdout.length > 0,
      };
    });
  },

  clearCurrentProgramInputs: () => {
    const s = get();
    const key = buildProgramInputKey(s.language, s.programTitle, s.detectedInputs);
    clearSavedProgramInputs(key);
    set({ prefilledInputValues: {}, manualStdinText: '' });
  },

  setInputDialogOpen: (inputDialogOpen) => set({ inputDialogOpen }),

  toggleBreakpoint: (file, line) =>
    set((s) => {
      const current = s.breakpoints[file] ?? [];
      const exists = current.includes(line);
      const next = exists
        ? current.filter((l) => l !== line)
        : [...current, line].sort((a, b) => a - b);
      return { breakpoints: { ...s.breakpoints, [file]: next } };
    }),

  setActiveCursorLine: (activeCursorLine) => set({ activeCursorLine }),

  addWatchExpression: (expr) => {
    const clean = expr.trim();
    if (!clean) return;
    set((s) => ({
      watchExpressions: s.watchExpressions.includes(clean)
        ? s.watchExpressions
        : [...s.watchExpressions, clean],
    }));
  },

  removeWatchExpression: (expr) =>
    set((s) => ({
      watchExpressions: s.watchExpressions.filter((e) => e !== expr),
    })),

  setStepIntoLibrary: (stepIntoLibrary) => {
    saveJson('algoverse_step_into_lib', stepIntoLibrary);
    set({ stepIntoLibrary });
  },

  setLimits: (partial) =>
    set((s) => {
      const next = sanitizeExecutionLimits({ ...s.limits, ...partial });
      saveJson('algoverse_limits', next);
      return { limits: next };
    }),

  setShortcut: (action, keyCombo) =>
    set((s) => {
      const next = { ...s.shortcuts, [action]: keyCombo };
      saveJson('algoverse_shortcuts', next);
      return { shortcuts: next };
    }),

  resetShortcuts: () => {
    saveJson('algoverse_shortcuts', DEFAULT_SHORTCUTS);
    set({ shortcuts: { ...DEFAULT_SHORTCUTS } });
  },

  setVisualizationMode: (visualizationMode) => {
    saveJson('algoverse_vis_mode', visualizationMode);
    set({ visualizationMode });
  },
  setDiagramMode: (diagramMode) => set({ diagramMode }),
  setPlaySpeedMs: (playSpeedMs) => set({ playSpeedMs }),
  setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
  setDryRunOpen: (dryRunOpen) => set({ dryRunOpen }),
  setSelectedMemoryAddr: (selectedMemoryAddr) => set({ selectedMemoryAddr }),
  clearDisplayedOutput: () =>
    set({ fullProgramStdout: '', fullProgramStderr: '', compileDiagnostics: '', systemError: '' }),

  requestRunVisualization: () => {
    const state = get();
    if (state.files.every((f) => f.content.trim().length === 0)) {
      set({
        executionStatus: 'error',
        compileDiagnostics: 'Editor is empty. Write or paste code before running.',
        fullProgramStdout: '',
        fullProgramStderr: 'Editor is empty. Write or paste code before running.',
        statusSummary: 'Editor is empty. Write or paste code before running.',
      });
      return;
    }

    // Re-hydrate saved inputs for this program so previously entered values appear as defaults
    const inputKey = buildProgramInputKey(state.language, state.programTitle, state.detectedInputs);
    const saved = loadSavedProgramInputs(inputKey);
    const hasSavedOrManual =
      state.manualStdinText.trim().length > 0 ||
      Object.values(state.prefilledInputValues).some((v) => v.trim().length > 0) ||
      Boolean(saved && (saved.extraStdinText.trim().length > 0 || Object.values(saved.fieldValues).some((v) => v.trim().length > 0)));

    if (state.detectedInputs.length > 0 || hasSavedOrManual) {
      if (saved) {
        const hydrated = hydrateFieldValuesForDetectedInputs(state.detectedInputs, saved);
        set((s) => ({
          prefilledInputValues: { ...hydrated, ...s.prefilledInputValues },
          manualStdinText: s.manualStdinText || saved.extraStdinText,
          inputDialogOpen: true,
        }));
      } else {
        set({ inputDialogOpen: true });
      }
      return;
    }

    state.startExecution();
  },

  startExecution: (options) => {
    stopPlaybackTimer();
    traceEngine.clear();

    const state = get();
    const entryFile = state.selectedEntryFile || state.files[0]?.name;
    if (!entryFile) return;

    if (state.files.every((f) => f.content.trim().length === 0)) {
      set({
        executionStatus: 'error',
        compileDiagnostics: 'Editor is empty. Write or paste code before running.',
        fullProgramStdout: '',
        fullProgramStderr: 'Editor is empty. Write or paste code before running.',
        statusSummary: 'Editor is empty. Write or paste code before running.',
      });
      return;
    }

    // Persist inputs before running so the next run always pre-fills them
    const inputKey = buildProgramInputKey(state.language, state.programTitle, state.detectedInputs);
    if (!options?.skipPrefill) {
      saveProgramInputs(
        inputKey,
        serializeFieldValuesForStorage(state.detectedInputs, state.prefilledInputValues),
        state.manualStdinText
      );
    }

    const prefilled = options?.skipPrefill
      ? []
      : resolveExecutionStdin(
          state.detectedInputs,
          state.prefilledInputValues,
          state.manualStdinText
        );

    set({
      inputDialogOpen: false,
      executionStatus: 'running',
      sessionId: null,
      compileDiagnostics: '',
      systemError: '',
      fullProgramStdout: '',
      fullProgramStderr: '',
      isOutputStale: false,
      pendingStdin: null,
      stdinHistory: [],
      currentStepIndex: -1,
      totalSteps: 0,
      nextStepLine: null,
      nextStepFile: null,
      restoredState: null,
      isPlaying: false,
      statusSummary: `Running ${state.language.toUpperCase()} (${entryFile})…`,
      traceVersion: state.traceVersion + 1,
    });

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/execute`;

    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore
      }
    }

    const ws = new WebSocket(wsUrl);
    activeSocket = ws;

    ws.onopen = () => {
      const payload = buildStartExecutionMessage({
        programTitle: state.programTitle,
        language: state.language,
        files: state.files,
        entryFile,
        prefilledInputs: prefilled,
        stepIntoLibrary: state.stepIntoLibrary,
        limits: state.limits,
      });
      ws.send(JSON.stringify(payload));
    };

    ws.onmessage = (msgEvt) => {
      try {
        const msg = JSON.parse(msgEvt.data) as ServerWsMessage;
        const curr = get();

        if (msg.type === 'SESSION_STARTED') {
          set({
            sessionId: msg.sessionId,
            runnerMode: msg.runnerMode,
            statusSummary: `Running ${msg.entryFile} — ${msg.runnerMode}`,
          });
        } else if (msg.type === 'EXECUTION_EVENT' || msg.type === 'EXECUTION_EVENTS_BATCH') {
          const incoming = msg.type === 'EXECUTION_EVENT' ? [msg.event] : msg.events;
          // Capture stdout/stderr deltas from ALL incoming events before filtering so nothing is ever lost
          let batchStdout = '';
          let batchStderr = '';
          for (const rawEv of incoming) {
            if (rawEv.stdoutDelta) batchStdout += rawEv.stdoutDelta;
            if (rawEv.stderrDelta) batchStderr += rawEv.stderrDelta;
          }

          const filtered = filterTraceEvents(
            incoming,
            curr.language,
            curr.stepIntoLibrary,
            curr.files.map((f) => f.name)
          );
          if (filtered.length > 0) {
            const wasEmpty = traceEngine.length === 0;
            traceEngine.appendEvents(filtered);
            const nextTotal = traceEngine.length;
            const hasStdinWait = filtered.some((e) => e.eventType === 'STDIN_WAIT');
            const targetIdx = hasStdinWait
              ? nextTotal - 1
              : wasEmpty
                ? 0
                : curr.currentStepIndex < 0
                  ? 0
                  : curr.currentStepIndex;

            const restored = traceEngine.restoreFullState(targetIdx);
            const nextLoc = getNextStepLocation(targetIdx);
            const nextFile =
              restored && curr.files.some((f) => f.name === restored.event.file)
                ? restored.event.file
                : curr.activeFile;

            set({
              totalSteps: nextTotal,
              currentStepIndex: targetIdx,
              nextStepLine: nextLoc.nextStepLine,
              nextStepFile: nextLoc.nextStepFile,
              restoredState: restored,
              activeFile: nextFile,
              fullProgramStdout: curr.fullProgramStdout + batchStdout,
              fullProgramStderr: curr.fullProgramStderr + batchStderr,
              traceVersion: curr.traceVersion + 1,
            });
          } else if (batchStdout || batchStderr) {
            set({
              fullProgramStdout: curr.fullProgramStdout + batchStdout,
              fullProgramStderr: curr.fullProgramStderr + batchStderr,
            });
          }
        } else if (msg.type === 'STDIN_WAIT') {
          stopPlaybackTimer();
          const lastIdx = Math.max(0, traceEngine.length - 1);
          const restored = traceEngine.restoreFullState(lastIdx);
          const nextLoc = getNextStepLocation(lastIdx);
          const matchFile = curr.files.some((f) => f.name === msg.file) ? msg.file : curr.activeFile;

          set({
            executionStatus: 'waiting_stdin',
            isPlaying: false,
            activeFile: matchFile,
            currentStepIndex: traceEngine.length > 0 ? lastIdx : -1,
            nextStepLine: nextLoc.nextStepLine,
            nextStepFile: nextLoc.nextStepFile,
            restoredState: restored,
            pendingStdin: {
              sessionId: msg.sessionId,
              requestId: msg.requestId,
              file: msg.file,
              line: msg.line,
              prompt: msg.prompt,
              submitting: false,
            },
            statusSummary: `Paused at ${msg.file}:${msg.line} — Waiting for input`,
          });
        } else if (msg.type === 'STDIN_ACCEPTED') {
          set((s) => {
            const nextHistory: StdinRecord[] = [
              ...s.stdinHistory,
              {
                index: s.stdinHistory.length,
                file: s.pendingStdin?.file ?? s.selectedEntryFile,
                line: s.pendingStdin?.line ?? 1,
                prompt: s.pendingStdin?.prompt ?? 'STDIN',
                value: msg.value,
                source: s.pendingStdin ? 'interactive' : 'prefill',
              },
            ];
            return {
              executionStatus: 'running',
              pendingStdin: null,
              stdinHistory: nextHistory,
              statusSummary: `Delivered input "${msg.value}" — Resumed execution…`,
            };
          });
        } else if (msg.type === 'COMPILE_ERROR') {
          set((s) => ({
            executionStatus: 'error',
            compileDiagnostics: msg.diagnostics,
            fullProgramStderr: msg.diagnostics || msg.message || s.fullProgramStderr,
            statusSummary: msg.message,
          }));
        } else if (msg.type === 'EXECUTION_LIMIT') {
          set({
            executionStatus: 'limit_reached',
            statusSummary: msg.message,
          });
        } else if (msg.type === 'SESSION_COMPLETE') {
          const finalTotal = traceEngine.length;
          const idx =
            curr.currentStepIndex >= 0 && curr.currentStepIndex < finalTotal
              ? curr.currentStepIndex
              : finalTotal > 0
                ? 0
                : -1;
          const restored = idx >= 0 ? traceEngine.restoreFullState(idx) : null;
          const nextLoc = getNextStepLocation(idx);
          const finalHistory = msg.stdinHistory.length > 0 ? msg.stdinHistory : curr.stdinHistory;

          // Persist any interactive inputs entered during this run so next run auto-loads them
          let nextPrefill = curr.prefilledInputValues;
          let nextManual = curr.manualStdinText;
          if (finalHistory.length > 0) {
            const merged = mergeInteractiveStdinIntoSaved(
              curr.detectedInputs,
              finalHistory.map((h) => h.value)
            );
            nextPrefill = { ...curr.prefilledInputValues, ...merged.uiFieldValues };
            if (merged.extraStdinText) {
              nextManual = merged.extraStdinText;
            }
            const persistKey = buildProgramInputKey(curr.language, curr.programTitle, curr.detectedInputs);
            saveProgramInputs(
              persistKey,
              serializeFieldValuesForStorage(curr.detectedInputs, nextPrefill),
              nextManual
            );
          }

          const finalStdout = curr.fullProgramStdout || traceEngine.getFullStdout();
          const finalStderr =
            curr.compileDiagnostics ||
            curr.fullProgramStderr ||
            traceEngine.getFullStderr() ||
            (msg.status === 'error' ? msg.summary : '');

          set({
            executionStatus: msg.status,
            pendingStdin: null,
            statusSummary: msg.summary,
            stdinHistory: finalHistory,
            prefilledInputValues: nextPrefill,
            manualStdinText: nextManual,
            fullProgramStdout: finalStdout,
            fullProgramStderr: finalStderr,
            totalSteps: finalTotal,
            currentStepIndex: idx,
            nextStepLine: nextLoc.nextStepLine,
            nextStepFile: nextLoc.nextStepFile,
            restoredState: restored,
          });
        } else if (msg.type === 'ERROR') {
          const isSystemTransportError =
            msg.errorCategory === 'protocol' ||
            msg.errorCategory === 'transport' ||
            msg.errorCategory === 'server' ||
            /websocket|invalid websocket message|malformed websocket/i.test(msg.message);

          if (isSystemTransportError) {
            set({
              executionStatus: 'error',
              pendingStdin: null,
              systemError: msg.message,
              statusSummary: msg.message,
            });
          } else {
            set((s) => ({
              executionStatus: 'error',
              pendingStdin: null,
              fullProgramStderr: msg.message || s.fullProgramStderr,
              statusSummary: msg.message,
            }));
          }
        }
      } catch {
        // Ignore non-JSON frame
      }
    };

    ws.onerror = () => {
      const msg = 'WebSocket connection error while talking to the execution server. Please retry.';
      set({
        executionStatus: 'error',
        pendingStdin: null,
        systemError: msg,
        statusSummary: msg,
      });
    };

    ws.onclose = () => {
      const s = get();
      if (s.executionStatus === 'running' || s.executionStatus === 'waiting_stdin') {
        set({
          executionStatus: 'stopped',
          pendingStdin: null,
          statusSummary: 'Execution WebSocket disconnected cleanly.',
        });
      }
    };
  },

  submitStdin: (value) => {
    const pending = get().pendingStdin;
    if (!pending || pending.submitting) return;
    if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return;

    // Prevent accidental double-submission
    set({ pendingStdin: { ...pending, submitting: true } });

    activeSocket.send(
      JSON.stringify({
        type: 'STDIN_RESPONSE',
        sessionId: pending.sessionId,
        requestId: pending.requestId,
        value,
      })
    );
  },

  cancelStdin: () => {
    const pending = get().pendingStdin;
    if (!pending) return;
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      activeSocket.send(
        JSON.stringify({
          type: 'STDIN_CANCEL',
          sessionId: pending.sessionId,
        })
      );
    }
    set({
      pendingStdin: null,
      executionStatus: 'cancelled',
      statusSummary: 'Input cancelled by user.',
    });
  },

  stopExecution: () => {
    stopPlaybackTimer();
    const sid = get().sessionId;
    if (sid && activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      activeSocket.send(JSON.stringify({ type: 'STOP_EXECUTION', sessionId: sid }));
    }
    set({
      isPlaying: false,
      pendingStdin: null,
      executionStatus: 'stopped',
      statusSummary: 'Execution stopped.',
    });
  },

  jumpToStep: (index) => {
    if (traceEngine.length === 0) return;
    const clamped = Math.max(0, Math.min(traceEngine.length - 1, index));
    const restored = traceEngine.restoreFullState(clamped);
    if (!restored) return;
    const nextLoc = getNextStepLocation(clamped);
    const files = get().files;
    const activeFile = files.some((f) => f.name === restored.event.file)
      ? restored.event.file
      : get().activeFile;
    set({
      currentStepIndex: clamped,
      nextStepLine: nextLoc.nextStepLine,
      nextStepFile: nextLoc.nextStepFile,
      restoredState: restored,
      activeFile,
    });
  },

  stepNext: () => {
    const { currentStepIndex, totalSteps } = get();
    if (totalSteps === 0) return;
    if (currentStepIndex < totalSteps - 1) {
      get().jumpToStep(currentStepIndex + 1);
    }
  },

  stepPrev: () => {
    const { currentStepIndex, totalSteps } = get();
    if (totalSteps === 0) return;
    if (currentStepIndex > 0) {
      get().jumpToStep(currentStepIndex - 1);
    }
  },

  stepInto: () => {
    const entries = traceEngine.getAllMeta();
    const nextIdx = computeStepInto(entries, get().currentStepIndex);
    if (nextIdx >= 0) get().jumpToStep(nextIdx);
  },

  stepOver: () => {
    const entries = traceEngine.getAllMeta();
    const nextIdx = computeStepOver(entries, get().currentStepIndex);
    if (nextIdx >= 0) get().jumpToStep(nextIdx);
  },

  stepOut: () => {
    const entries = traceEngine.getAllMeta();
    const nextIdx = computeStepOut(entries, get().currentStepIndex);
    if (nextIdx >= 0) get().jumpToStep(nextIdx);
  },

  continueRun: () => {
    const entries = traceEngine.getAllMeta();
    const nextIdx = computeContinue(entries, get().currentStepIndex, get().breakpoints);
    if (nextIdx >= 0) get().jumpToStep(nextIdx);
  },

  restartTrace: () => {
    stopPlaybackTimer();
    set({ isPlaying: false });
    if (traceEngine.length > 0) {
      get().jumpToStep(0);
    } else {
      get().startExecution();
    }
  },

  togglePlay: () => {
    const state = get();
    if (state.totalSteps === 0) {
      state.startExecution();
      return;
    }
    if (state.isPlaying) {
      stopPlaybackTimer();
      set({ isPlaying: false });
      return;
    }
    if (state.currentStepIndex >= state.totalSteps - 1) {
      state.jumpToStep(0);
    }
    set({ isPlaying: true });
    playInterval = window.setInterval(() => {
      const s = get();
      if (!s.isPlaying || s.currentStepIndex >= s.totalSteps - 1) {
        stopPlaybackTimer();
        set({ isPlaying: false });
        return;
      }
      // Pause automatically if next step hits a breakpoint
      const nextIdx = s.currentStepIndex + 1;
      const nextMeta = traceEngine.getEntryMeta(nextIdx);
      s.jumpToStep(nextIdx);
      if (nextMeta) {
        const bps = s.breakpoints[nextMeta.file];
        if (bps && bps.includes(nextMeta.line) && nextMeta.eventType === 'LINE') {
          stopPlaybackTimer();
          set({ isPlaying: false, statusSummary: `Paused at breakpoint ${nextMeta.file}:${nextMeta.line}` });
        }
      }
    }, state.playSpeedMs);
  },

  pausePlay: () => {
    stopPlaybackTimer();
    set({ isPlaying: false });
  },

  importOfflineTrace: (rawJson) => {
    const parsed = parseImportedTraceJson(rawJson);
    if (!parsed.ok) return { ok: false, error: parsed.error };

    stopPlaybackTimer();
    traceEngine.clear();
    const trace = parsed.trace;
    traceEngine.appendEvents(trace.events);
    const entryAnalysis = detectEntryPoints(trace.files, trace.language);
    const detectedInputs = detectProgramInputs(trace.files, trace.language);
    const restored = traceEngine.length > 0 ? traceEngine.restoreFullState(0) : null;
    const nextLoc = traceEngine.length > 0 ? getNextStepLocation(0) : { nextStepLine: null, nextStepFile: null };

    set({
      activePage: 'visualizer',
      programTitle: trace.programTitle,
      language: trace.language,
      files: trace.files,
      activeFile: trace.entryFile,
      entryAnalysis,
      selectedEntryFile: trace.entryFile,
      detectedInputs,
      stdinHistory: trace.stdinHistory,
      executionStatus: 'completed',
      runnerMode: trace.metadata.runnerMode || 'Offline Imported Trace',
      statusSummary: `Imported offline trace (${trace.events.length} steps, schema v${trace.schemaVersion}).`,
      compileDiagnostics: '',
      fullProgramStdout: traceEngine.getFullStdout(),
      fullProgramStderr: traceEngine.getFullStderr(),
      isOutputStale: false,
      pendingStdin: null,
      totalSteps: traceEngine.length,
      currentStepIndex: traceEngine.length > 0 ? 0 : -1,
      nextStepLine: nextLoc.nextStepLine,
      nextStepFile: nextLoc.nextStepFile,
      restoredState: restored,
      isPlaying: false,
      traceVersion: get().traceVersion + 1,
    });
    return { ok: true };
  },

  toggleBookmark: (item) =>
    set((s) => {
      const exists = s.bookmarks.some((b) => b.id === item.id);
      const next = exists
        ? s.bookmarks.filter((b) => b.id !== item.id)
        : [{ ...item, savedAt: new Date().toISOString().slice(0, 10) }, ...s.bookmarks];
      saveJson('algoverse_bookmarks', next);
      return { bookmarks: next };
    }),
}));
