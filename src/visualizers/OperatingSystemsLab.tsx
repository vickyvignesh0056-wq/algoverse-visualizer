import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  computeBankers,
  runCpuScheduling,
  runDiskScheduling,
  runPageReplacement,
  type DiskAlgo,
  type ProcessSpec,
  type SchedAlgo,
} from '../engine/osSimulators';

type OsModule = 'scheduling' | 'bankers' | 'paging' | 'disk' | 'states';
type ProcessLifecycleState = 'New' | 'Ready' | 'Running' | 'Waiting' | 'Terminated';

const LIFECYCLE_TRANSITIONS: Record<
  ProcessLifecycleState,
  Array<{ label: string; target: ProcessLifecycleState }>
> = {
  New: [{ label: 'Admit (Long-term Scheduler)', target: 'Ready' }],
  Ready: [{ label: 'Dispatch (CPU Scheduler)', target: 'Running' }],
  Running: [
    { label: 'Time Quantum Expired (Preempt)', target: 'Ready' },
    { label: 'I/O or Event Wait', target: 'Waiting' },
    { label: 'Exit / Complete', target: 'Terminated' },
  ],
  Waiting: [{ label: 'I/O Event Completed', target: 'Ready' }],
  Terminated: [{ label: 'Spawn New Process', target: 'New' }],
};

export const OperatingSystemsLab: React.FC = () => {
  const [module, setModule] = useState<OsModule>('scheduling');
  const [schedAlgo, setSchedAlgo] = useState<SchedAlgo>('SRTF');
  const [quantum, setQuantum] = useState(2);

  const [processes, setProcesses] = useState<ProcessSpec[]>([
    { id: 'P1', arrival: 0, burst: 6, priority: 2 },
    { id: 'P2', arrival: 1, burst: 3, priority: 1 },
    { id: 'P3', arrival: 2, burst: 4, priority: 3 },
    { id: 'P4', arrival: 3, burst: 2, priority: 2 },
  ]);

  const [available, setAvailable] = useState([3, 3, 2]);
  const allocation = [
    [0, 1, 0],
    [2, 0, 0],
    [3, 0, 2],
    [2, 1, 1],
    [0, 0, 2],
  ];
  const max = [
    [7, 5, 3],
    [3, 2, 2],
    [9, 0, 2],
    [2, 2, 2],
    [4, 3, 3],
  ];

  const [pageAlgo, setPageAlgo] = useState<'FIFO' | 'LRU' | 'OPT'>('LRU');
  const [frameCount, setFrameCount] = useState(3);
  const [refStr, setRefStr] = useState('7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3');

  // Disk Scheduling state
  const [diskAlgo, setDiskAlgo] = useState<DiskAlgo>('SCAN');
  const [diskHead, setDiskHead] = useState(53);
  const [diskReqStr, setDiskReqStr] = useState('98, 183, 37, 122, 14, 124, 65, 67');

  // Process States state
  const [procState, setProcState] = useState<ProcessLifecycleState>('New');
  const [stateLog, setStateLog] = useState<string[]>(['PCB created in New state']);

  const schedOut = useMemo(
    () => runCpuScheduling(processes, schedAlgo, quantum),
    [processes, schedAlgo, quantum]
  );

  const bankersOut = useMemo(() => computeBankers(allocation, max, available), [available]);

  const pageOut = useMemo(() => {
    const pages = refStr
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    return runPageReplacement(pages.length ? pages : [7, 0, 1, 2, 0, 3], frameCount, pageAlgo);
  }, [refStr, frameCount, pageAlgo]);

  const diskOut = useMemo(() => {
    const reqs = diskReqStr
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    return runDiskScheduling(reqs.length ? reqs : [98, 183, 37, 122, 14], diskHead, diskAlgo, 199);
  }, [diskReqStr, diskHead, diskAlgo]);

  const updateProcessField = (index: number, field: 'arrival' | 'burst' | 'priority', val: number) => {
    setProcesses((prev) =>
      prev.map((p, i) =>
        i === index
          ? { ...p, [field]: field === 'burst' ? Math.max(1, val) : Math.max(0, val) }
          : p
      )
    );
  };

  const addProcess = () => {
    if (processes.length >= 8) return;
    const nextNum = processes.length + 1;
    setProcesses((prev) => [
      ...prev,
      { id: `P${nextNum}`, arrival: nextNum, burst: 3, priority: 2 },
    ]);
  };

  const removeProcess = (idx: number) => {
    if (processes.length <= 1) return;
    setProcesses((prev) => prev.filter((_, i) => i !== idx));
  };

  const triggerTransition = (label: string, target: ProcessLifecycleState) => {
    setProcState(target);
    setStateLog((prev) => [`${procState} → ${target} (${label})`, ...prev].slice(0, 8));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Operating Systems Visualizers
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            CPU Scheduling (FCFS/SJF/SRTF/RR/Priority), Banker&apos;s Deadlock Avoidance, Page Replacement, Disk Scheduling, and Process States.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#111827]">
          {(
            [
              ['scheduling', 'CPU Scheduling'],
              ['bankers', "Banker's"],
              ['paging', 'Page Replacement'],
              ['disk', 'Disk Scheduling'],
              ['states', 'Process States'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setModule(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                module === id
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* CPU SCHEDULING */}
      {module === 'scheduling' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['FCFS', 'SJF', 'SRTF', 'RR', 'PRIORITY'] as SchedAlgo[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setSchedAlgo(a)}
                  className={`px-3 py-1.5 rounded-md font-medium ${
                    schedAlgo === a
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {a === 'PRIORITY' ? 'Priority' : a}
                </button>
              ))}
              {schedAlgo === 'RR' && (
                <label className="inline-flex items-center gap-1.5 font-mono ml-2">
                  <span>Quantum:</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={quantum}
                    onChange={(e) => setQuantum(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center gap-3 font-mono">
              <span className="px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300">
                Avg TAT: <strong>{schedOut.avgTat}</strong>
              </span>
              <span className="px-2.5 py-1 rounded bg-violet-500/10 border border-violet-500/30 text-violet-700 dark:text-violet-300">
                Avg WT: <strong>{schedOut.avgWt}</strong>
              </span>
              <button
                type="button"
                onClick={addProcess}
                disabled={processes.length >= 8}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Process</span>
              </button>
            </div>
          </div>

          {/* Gantt Timeline */}
          <div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              Gantt Chart ({schedAlgo})
            </div>
            <div className="flex items-stretch overflow-x-auto pb-2">
              {schedOut.gantt.map((seg, idx) => (
                <div
                  key={idx}
                  style={{ minWidth: `${Math.max(54, (seg.end - seg.start) * 32)}px` }}
                  className="flex flex-col border border-violet-500/40 bg-violet-500/15 first:rounded-l-md last:rounded-r-md px-2 py-2 text-center font-mono"
                >
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {seg.id}
                  </span>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 tabular-nums">
                    {seg.start} → {seg.end}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Editable Process Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Process</th>
                  <th className="py-2 px-3">Arrival</th>
                  <th className="py-2 px-3">Burst</th>
                  <th className="py-2 px-3">Priority (1=High)</th>
                  <th className="py-2 px-3">Completion</th>
                  <th className="py-2 px-3">Turnaround</th>
                  <th className="py-2 px-3">Waiting</th>
                  <th className="py-2 pl-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {schedOut.results.map((r, idx) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold">{r.id}</td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        min={0}
                        max={30}
                        aria-label={`${r.id} arrival time`}
                        value={r.arrival}
                        onChange={(e) => updateProcessField(idx, 'arrival', Number(e.target.value) || 0)}
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        aria-label={`${r.id} burst time`}
                        value={r.burst}
                        onChange={(e) => updateProcessField(idx, 'burst', Number(e.target.value) || 1)}
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        aria-label={`${r.id} priority`}
                        value={r.priority}
                        onChange={(e) => updateProcessField(idx, 'priority', Number(e.target.value) || 1)}
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
                      />
                    </td>
                    <td className="py-2 px-3">{r.completion}</td>
                    <td className="py-2 px-3 text-cyan-700 dark:text-cyan-300">{r.turnaround}</td>
                    <td className="py-2 px-3 text-violet-700 dark:text-violet-300">{r.waiting}</td>
                    <td className="py-2 pl-2">
                      <button
                        type="button"
                        onClick={() => removeProcess(idx)}
                        disabled={processes.length <= 1}
                        aria-label={`Remove ${r.id}`}
                        className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BANKER'S ALGORITHM */}
      {module === 'bankers' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Available Resources (A, B, C):
              </span>
              {available.map((val, idx) => (
                <label key={idx} className="inline-flex items-center gap-1 font-mono">
                  <span>{['A', 'B', 'C'][idx]}:</span>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={val}
                    onChange={(e) => {
                      const next = [...available];
                      next[idx] = Math.max(0, Number(e.target.value) || 0);
                      setAvailable(next);
                    }}
                    className="w-14 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
                  />
                </label>
              ))}
            </div>

            <div
              className={`text-xs font-mono font-semibold px-3 py-1.5 rounded border ${
                bankersOut.safe
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
              }`}
            >
              {bankersOut.safe
                ? `✓ SAFE SEQUENCE: ${bankersOut.sequence.join(' → ')}`
                : '✕ UNSAFE STATE (Potential Deadlock)'}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Process</th>
                  <th className="py-2 px-3">Allocation (A B C)</th>
                  <th className="py-2 px-3">Maximum (A B C)</th>
                  <th className="py-2 px-3">Need = Max − Alloc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {allocation.map((allocRow, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-semibold text-violet-700 dark:text-violet-300">
                      P{i}
                    </td>
                    <td className="py-2 px-3 tabular-nums">{allocRow.join('  ')}</td>
                    <td className="py-2 px-3 tabular-nums">{max[i].join('  ')}</td>
                    <td className="py-2 px-3 tabular-nums text-cyan-700 dark:text-cyan-300 font-semibold">
                      {bankersOut.need[i].join('  ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-1 text-xs font-mono">
            <div className="font-sans font-semibold text-slate-700 dark:text-slate-300">
              Safety Check Steps
            </div>
            {bankersOut.traceSteps.map((s, idx) => (
              <div
                key={idx}
                className="px-3 py-1.5 rounded bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
              >
                {idx + 1}. {s}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAGE REPLACEMENT */}
      {module === 'paging' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {(['FIFO', 'LRU', 'OPT'] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setPageAlgo(a)}
                className={`px-3 py-1.5 rounded-md font-medium ${
                  pageAlgo === a
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {a}
              </button>
            ))}
            <label className="inline-flex items-center gap-1.5 font-mono">
              <span>Frames:</span>
              <input
                type="number"
                min={2}
                max={6}
                value={frameCount}
                onChange={(e) => setFrameCount(Math.max(2, Math.min(6, Number(e.target.value) || 3)))}
                className="w-14 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 flex-1 min-w-[200px]">
              <span>Reference String:</span>
              <input
                type="text"
                value={refStr}
                onChange={(e) => setRefStr(e.target.value)}
                className="flex-1 px-2.5 py-1 rounded font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-red-600 dark:text-red-400 font-semibold">
              Page Faults: {pageOut.faults}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Hits: {pageOut.hits}
            </span>
          </div>

          <div className="flex items-stretch gap-2 overflow-x-auto pb-2 font-mono text-xs">
            {pageOut.history.map((h, idx) => (
              <div
                key={idx}
                className="min-w-[54px] flex flex-col items-center p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]"
              >
                <div className="font-bold text-slate-900 dark:text-slate-100 mb-1.5">{h.page}</div>
                <div className="space-y-1 w-full">
                  {Array.from({ length: frameCount }, (_, fi) => (
                    <div
                      key={fi}
                      className="text-center py-0.5 rounded bg-white dark:bg-[#151D30] border border-slate-200 dark:border-slate-700"
                    >
                      {h.frames[fi] !== undefined ? h.frames[fi] : '—'}
                    </div>
                  ))}
                </div>
                <div
                  className={`mt-1.5 text-[10px] font-bold ${
                    h.hit ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {h.hit ? 'HIT' : 'FAULT'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DISK SCHEDULING */}
      {module === 'disk' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {(['FCFS', 'SSTF', 'SCAN', 'CSCAN'] as DiskAlgo[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setDiskAlgo(a)}
                className={`px-3 py-1.5 rounded-md font-medium ${
                  diskAlgo === a
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {a === 'CSCAN' ? 'C-SCAN' : a}
              </button>
            ))}
            <label className="inline-flex items-center gap-1.5 font-mono">
              <span>Initial Head (0–199):</span>
              <input
                type="number"
                min={0}
                max={199}
                value={diskHead}
                onChange={(e) => setDiskHead(Math.max(0, Math.min(199, Number(e.target.value) || 0)))}
                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 flex-1 min-w-[200px]">
              <span>Track Queue:</span>
              <input
                type="text"
                value={diskReqStr}
                onChange={(e) => setDiskReqStr(e.target.value)}
                className="flex-1 px-2.5 py-1 rounded font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-slate-600 dark:text-slate-300">
              Head Path: <strong className="text-cyan-600 dark:text-cyan-400">{diskOut.sequence.join(' → ')}</strong>
            </span>
            <span className="px-3 py-1 rounded bg-violet-500/15 border border-violet-500/40 text-violet-700 dark:text-violet-300 font-semibold">
              Total Seek Distance: {diskOut.totalSeek} cylinders
            </span>
          </div>

          {/* SVG Head Movement Graph */}
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800">
            <svg viewBox="0 0 640 240" className="w-full h-56">
              {/* Cylinder axis ticks */}
              {[0, 50, 100, 150, 199].map((cyl) => {
                const x = 30 + (cyl / 199) * 580;
                return (
                  <g key={cyl}>
                    <line x1={x} y1={22} x2={x} y2={220} stroke="#334155" strokeDasharray="3 3" opacity={0.45} />
                    <text
                      x={x}
                      y={14}
                      textAnchor="middle"
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                      fill="#94a3b8"
                    >
                      {cyl}
                    </text>
                  </g>
                );
              })}

              {/* Polyline path */}
              <polyline
                fill="none"
                stroke="#22d3ee"
                strokeWidth={2.5}
                points={diskOut.sequence
                  .map((cyl, idx) => {
                    const x = 30 + (cyl / 199) * 580;
                    const y = 32 + (idx / Math.max(1, diskOut.sequence.length - 1)) * 180;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />

              {/* Points */}
              {diskOut.sequence.map((cyl, idx) => {
                const x = 30 + (cyl / 199) * 580;
                const y = 32 + (idx / Math.max(1, diskOut.sequence.length - 1)) * 180;
                return (
                  <g key={idx}>
                    <circle cx={x} cy={y} r={5} fill={idx === 0 ? '#7c3aed' : '#22d3ee'} stroke="#0B0F19" strokeWidth={1.5} />
                    <text
                      x={x + 8}
                      y={y + 4}
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                      fill="#e2e8f0"
                    >
                      {cyl}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* PROCESS 5-STATE LIFECYCLE */}
      {module === 'states' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Active Process Control Block (PCB) State:{' '}
              <span className="font-mono text-violet-600 dark:text-cyan-400">{procState}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {LIFECYCLE_TRANSITIONS[procState].map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => triggerTransition(t.label, t.target)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
                >
                  {t.label} → {t.target}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(['New', 'Ready', 'Running', 'Waiting', 'Terminated'] as ProcessLifecycleState[]).map(
              (st) => {
                const active = procState === st;
                return (
                  <div
                    key={st}
                    className={`p-4 rounded-lg border-2 text-center font-mono transition-all ${
                      active
                        ? 'border-violet-500 bg-violet-600/20 text-violet-700 dark:text-cyan-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] text-slate-500'
                    }`}
                  >
                    <div className="text-sm">{st}</div>
                    <div className="text-[10px] mt-1">{active ? '● ACTIVE PCB' : 'Idle'}</div>
                  </div>
                );
              }
            )}
          </div>

          <div className="space-y-1 text-xs font-mono">
            <div className="font-sans font-semibold text-slate-600 dark:text-slate-300">
              State Transition Log
            </div>
            {stateLog.map((entry, idx) => (
              <div
                key={idx}
                className="px-3 py-1.5 rounded bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
              >
                {entry}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
