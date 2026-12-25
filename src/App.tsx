import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Boxes,
  Code2,
  Cpu,
  GitFork,
  GripVertical,
  HardDrive,
  LayoutDashboard,
  Link2,
  Menu,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';
import { DebuggerToolbar } from './components/debugger/DebuggerToolbar';
import { ProgramInputDialog } from './components/debugger/ProgramInputDialog';
import { StdinHandshakeBar } from './components/debugger/StdinHandshakeBar';
import { TraceTableExportModal } from './components/debugger/TraceTableExportModal';
import { CodeEditorPane } from './components/editor/CodeEditorPane';
import { InspectorPanels } from './components/panels/InspectorPanels';
import { ProgramOutputPanel } from './components/panels/ProgramOutputPanel';
import { AutomaticDiagramCanvas } from './components/visualization/AutomaticDiagramCanvas';
import { useDebuggerShortcuts } from './hooks/useDebuggerShortcuts';
import { DashboardPage, RoadmapPage, SettingsPage } from './pages/SettingsAndDashboard';
import { type AppPage, type DiagramLayoutMode, useAlgoVerseStore } from './stores/useAlgoVerseStore';
import {
  ArchitectureAndDigitalLab,
  DataStructuresLab,
  OopAndFundamentalsLab,
} from './visualizers/DataStructuresAndArchLab';
import { HeapVisualizerLab } from './visualizers/HeapVisualizerLab';
import { IoPlaygroundLab } from './visualizers/IoPlaygroundLab';
import { LinkedListStudio } from './visualizers/LinkedListStudio';
import { OperatingSystemsLab } from './visualizers/OperatingSystemsLab';
import { SortingSearchingLab } from './visualizers/SortingSearchingLab';

interface NavItem {
  id: AppPage;
  label: string;
  group: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'visualizer', label: 'Code Visualizer', group: 'Workspace', icon: <Code2 className="w-4 h-4" /> },
  { id: 'playground', label: 'I/O Playground', group: 'Workspace', icon: <Terminal className="w-4 h-4" /> },
  { id: 'dashboard', label: 'Dashboard', group: 'Workspace', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'linkedlist', label: 'Linked List Lab', group: 'CS Visualizers', icon: <Link2 className="w-4 h-4" /> },
  { id: 'heap', label: 'Heap Tree+Array', group: 'CS Visualizers', icon: <GitFork className="w-4 h-4" /> },
  { id: 'sorting', label: 'Sorting & Search', group: 'CS Visualizers', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'datastructures', label: 'Data Structures', group: 'CS Visualizers', icon: <Network className="w-4 h-4" /> },
  { id: 'os', label: 'Operating Systems', group: 'CS Visualizers', icon: <HardDrive className="w-4 h-4" /> },
  { id: 'architecture', label: 'Digital & CPU', group: 'CS Visualizers', icon: <Cpu className="w-4 h-4" /> },
  { id: 'oop', label: 'OOP & Basics', group: 'CS Visualizers', icon: <Boxes className="w-4 h-4" /> },
  { id: 'roadmap', label: 'Learning Roadmap', group: 'Learn', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', group: 'Learn', icon: <Settings className="w-4 h-4" /> },
];

const AlgoVerseLogo: React.FC = () => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect width="28" height="28" rx="7" className="fill-violet-600" />
    <path
      d="M8 19L14 8L20 19"
      stroke="white"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M11 15.5H17"
      stroke="#22D3EE"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

export default function App() {
  useDebuggerShortcuts();

  const {
    activePage,
    sidebarCollapsed,
    theme,
    globalSearch,
    programTitle,
    visualizationMode,
    diagramMode,
    setActivePage,
    toggleSidebar,
    toggleTheme,
    setGlobalSearch,
    setProgramTitle,
    setVisualizationMode,
    setDiagramMode,
  } = useAlgoVerseStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSplitViewport, setIsSplitViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  // Resizable horizontal split pane for simultaneous 50/50 Code Editor + Visual Stage (>=900px)
  const [editorWidthPct, setEditorWidthPct] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => setIsSplitViewport(e.matches);
    setIsSplitViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setEditorWidthPct(Math.max(30, Math.min(70, Math.round(pct))));
    };
    const handleUp = () => setIsDraggingSplit(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDraggingSplit]);

  const filteredNav = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [globalSearch]);

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const handleSelectPage = (page: AppPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen min-[900px]:h-screen min-[900px]:overflow-hidden flex bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Primary Navigation"
        className={`hidden lg:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1220] transition-all shrink-0 ${
          sidebarCollapsed ? 'w-14' : 'w-52 xl:w-56'
        }`}
      >
        <div className="h-10 flex items-center justify-between px-2.5 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelectPage('visualizer')}
            className="flex items-center gap-2.5 min-w-0"
          >
            <AlgoVerseLogo />
            {!sidebarCollapsed && (
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                AlgoVerse
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Filter modules…"
                aria-label="Filter navigation modules"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredNav.map((item) => {
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPage(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0D1220] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AlgoVerseLogo />
                <span className="font-bold text-base">AlgoVerse</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPage(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium ${
                    item.id === activePage
                      ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-[900px]:min-h-0">
        {/* Clean 3-zone Top Bar */}
        <header className="h-10 flex items-center justify-between gap-4 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1220] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {activeNavItem.label}
              </span>
              {activePage === 'visualizer' && (
                <>
                  <span aria-hidden="true">/</span>
                  <input
                    type="text"
                    value={programTitle}
                    onChange={(e) => setProgramTitle(e.target.value)}
                    aria-label="Program Title"
                    className="bg-transparent font-medium text-slate-700 dark:text-slate-200 border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-violet-500 focus:outline-none truncate max-w-[280px]"
                  />
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 min-h-0 p-2 overflow-y-auto min-[900px]:overflow-hidden flex flex-col">
          {activePage === 'visualizer' && (
            <div className="flex flex-col gap-1.5 flex-1 min-h-0">
              <DebuggerToolbar />
              <StdinHandshakeBar />

              {/* Compact Visualization Mode Selector Bar */}
              <div
                role="tablist"
                aria-label="Visualization Mode Selector"
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 bg-white dark:bg-[#0F1524] border border-slate-200 dark:border-slate-800 rounded-lg shrink-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Mode:
                  </span>
                  <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-[#0B0F19] p-0.5">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={visualizationMode === 'linear' && diagramMode === 'auto'}
                      onClick={() => {
                        setVisualizationMode('linear');
                        setDiagramMode('auto');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                        visualizationMode === 'linear' && diagramMode === 'auto'
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Linear Visualizer</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={visualizationMode === 'visualizer' && diagramMode === 'auto'}
                      onClick={() => {
                        setVisualizationMode('visualizer');
                        setDiagramMode('auto');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                        visualizationMode === 'visualizer' && diagramMode === 'auto'
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <Workflow className="w-3.5 h-3.5" />
                      <span>Horizontal Visualizer</span>
                    </button>
                  </div>

                  {/* Quick Data-Structure Modes beside Linear & Horizontal Visualizer */}
                  <div className="inline-flex flex-wrap items-center gap-1 pl-1 border-l border-slate-200 dark:border-slate-800">
                    {(
                      [
                        { id: 'linked_list', label: 'Linked List' },
                        { id: 'frames_objects', label: 'Frames & Heap' },
                        { id: 'array', label: 'Array' },
                        { id: 'tree', label: 'Tree' },
                        { id: 'stack', label: 'Stack' },
                        { id: 'queue', label: 'Queue' },
                        { id: 'memory', label: 'Memory' },
                      ] as Array<{ id: DiagramLayoutMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="tab"
                        aria-selected={diagramMode === m.id}
                        onClick={() => setDiagramMode(m.id)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                          diagramMode === m.id
                            ? 'bg-cyan-600/20 text-cyan-800 dark:text-cyan-300 border border-cyan-500/40 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden xl:inline">
                  {visualizationMode === 'linear'
                    ? 'Side-by-side code + live variable assignments & linear structures'
                    : 'Frames → Heap Objects pointer graph & live memory layout'}
                </span>
              </div>

              {!isSplitViewport ? (
                /* Mobile / Narrow Tablet Stacked View (< 900px) */
                <div className="flex flex-col gap-2.5 flex-1 min-h-[580px]">
                  <div className="flex flex-col min-h-[300px]">
                    <CodeEditorPane />
                  </div>
                  <ProgramOutputPanel />
                  <div className="flex flex-col gap-2.5 min-h-[420px]">
                    <AutomaticDiagramCanvas />
                    <InspectorPanels />
                  </div>
                </div>
              ) : (
                /* Simultaneous Side-by-Side Workspace (>= 900px) — Zero Outer Scroll */
                <div
                  ref={splitContainerRef}
                  data-testid="simultaneous-split-workspace"
                  className={`flex flex-1 min-h-0 items-stretch overflow-hidden ${
                    isDraggingSplit ? 'select-none cursor-col-resize' : ''
                  }`}
                >
                  {/* Left Pane (50%): Full-Height Code Editor + Sleek Collapsible Output Drawer */}
                  <div
                    data-testid="editor-split-pane"
                    style={{ width: `${editorWidthPct}%` }}
                    className="flex flex-col gap-1.5 min-w-0 min-h-0 pr-1 overflow-hidden"
                  >
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      <CodeEditorPane />
                    </div>
                    <ProgramOutputPanel defaultCollapsed />
                  </div>

                  {/* Draggable Divider */}
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize code editor and visualization panels"
                    tabIndex={0}
                    onMouseDown={() => setIsDraggingSplit(true)}
                    onDoubleClick={() => setEditorWidthPct(50)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setEditorWidthPct((w) => Math.max(30, w - 3));
                      if (e.key === 'ArrowRight') setEditorWidthPct((w) => Math.min(70, w + 3));
                    }}
                    title="Drag to resize panels (double-click to reset 50/50)"
                    className="w-2 shrink-0 flex items-center justify-center cursor-col-resize group"
                  >
                    <div className="w-1 h-16 rounded-full bg-slate-300 dark:bg-slate-700/80 group-hover:bg-violet-500 transition-colors flex items-center justify-center">
                      <GripVertical className="w-3 h-3 text-slate-500 group-hover:text-white" />
                    </div>
                  </div>

                  {/* Right Pane (50%): Full-Height Massive Visual Stage + Collapsible Inspector Drawer */}
                  <div
                    data-testid="visualizer-split-pane"
                    style={{ width: `${100 - editorWidthPct}%` }}
                    className="flex flex-col gap-1.5 min-w-0 min-h-0 pl-1 overflow-hidden"
                  >
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      <AutomaticDiagramCanvas fillHeight />
                    </div>
                    <InspectorPanels defaultCollapsed />
                  </div>
                </div>
              )}
            </div>
          )}

          {activePage !== 'visualizer' && (
            <div className="flex-1 min-h-0 overflow-y-auto">
              {activePage === 'playground' && <IoPlaygroundLab />}
              {activePage === 'linkedlist' && <LinkedListStudio />}
              {activePage === 'heap' && <HeapVisualizerLab />}
              {activePage === 'dashboard' && <DashboardPage />}
              {activePage === 'sorting' && <SortingSearchingLab />}
              {activePage === 'datastructures' && <DataStructuresLab />}
              {activePage === 'os' && <OperatingSystemsLab />}
              {activePage === 'architecture' && <ArchitectureAndDigitalLab />}
              {activePage === 'oop' && <OopAndFundamentalsLab />}
              {activePage === 'roadmap' && <RoadmapPage />}
              {activePage === 'settings' && <SettingsPage />}
            </div>
          )}
        </main>
      </div>

      <ProgramInputDialog />
      <TraceTableExportModal />
    </div>
  );
}
