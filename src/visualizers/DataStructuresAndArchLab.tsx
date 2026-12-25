import React, { useMemo, useState } from 'react';
import { Code2, Cpu, RotateCcw, Zap } from 'lucide-react';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';
import { GraphTreeDpLab } from './GraphTreeDpLab';

export const DataStructuresLab: React.FC = () => <GraphTreeDpLab />;

// 3-Variable K-Map cells indexed by minterm m0..m7
// Layout: rows A=0, A=1; cols BC in Gray code order 00, 01, 11, 10
const KMAP_GRID: Array<{ rowLabel: string; cells: Array<{ minterm: number; bc: string; expr: string }> }> = [
  {
    rowLabel: 'A = 0',
    cells: [
      { minterm: 0, bc: '00', expr: "A'B'C'" },
      { minterm: 1, bc: '01', expr: "A'B'C" },
      { minterm: 3, bc: '11', expr: "A'BC" },
      { minterm: 2, bc: '10', expr: "A'BC'" },
    ],
  },
  {
    rowLabel: 'A = 1',
    cells: [
      { minterm: 4, bc: '00', expr: "AB'C'" },
      { minterm: 5, bc: '01', expr: "AB'C" },
      { minterm: 7, bc: '11', expr: 'ABC' },
      { minterm: 6, bc: '10', expr: "ABC'" },
    ],
  },
];

export const ArchitectureAndDigitalLab: React.FC = () => {
  const [tab, setTab] = useState<'datapath' | 'kmap' | 'sequential' | 'combinational'>('datapath');

  // Combinational state
  const [bitA, setBitA] = useState(1);
  const [bitB, setBitB] = useState(1);
  const [carryIn, setCarryIn] = useState(0);
  const [decimalInput, setDecimalInput] = useState('42');

  // Single-Bus CPU Datapath RTL state
  const [rtlStep, setRtlStep] = useState(0);

  // 3-Variable K-Map state (default: majority function m3, m5, m6, m7)
  const [kmapBits, setKmapBits] = useState<number[]>([0, 0, 0, 1, 0, 1, 1, 1]);

  // Sequential: Ring / Johnson Counter & Flip-Flop
  const [counterMode, setCounterMode] = useState<'ring' | 'johnson'>('johnson');
  const [counterBits, setCounterBits] = useState<number[]>([1, 0, 0, 0]);
  const [clockCount, setClockCount] = useState(0);
  const [counterHistory, setCounterHistory] = useState<string[]>(['T0: 1000']);

  const sumBit = bitA ^ bitB ^ carryIn;
  const carryOut = (bitA & bitB) | (carryIn & (bitA ^ bitB));
  const decVal = Math.max(0, Math.min(65535, Number.parseInt(decimalInput, 10) || 0));

  const rtlSteps = [
    {
      stage: 'T1 · Fetch',
      rtl: 'MAR ← PC',
      activeNodes: ['PC', 'BUS', 'MAR'],
      controls: ['PC_out', 'MAR_in'],
      desc: 'Program Counter places instruction address onto internal single bus and latches it into MAR.',
    },
    {
      stage: 'T2 · Memory Read',
      rtl: 'MDR ← M[MAR]; PC ← PC + 4',
      activeNodes: ['MAR', 'MEM', 'MDR', 'PC'],
      controls: ['MEM_Read', 'MDR_in', 'PC_Inc'],
      desc: 'Main Memory reads word at MAR into MDR while PC increments to the next instruction.',
    },
    {
      stage: 'T3 · Decode',
      rtl: 'IR ← MDR',
      activeNodes: ['MDR', 'BUS', 'IR', 'CU'],
      controls: ['MDR_out', 'IR_in', 'Decode'],
      desc: 'Instruction Register loads opcode; Control Unit decodes ADD R1, R2.',
    },
    {
      stage: 'T4 · Execute',
      rtl: 'ALU_Out ← R1 + R2',
      activeNodes: ['REGS', 'BUS', 'ALU'],
      controls: ['R1_out', 'R2_sel', 'ALU_ADD'],
      desc: 'ALU computes R1 + R2 using Control Unit ALU_ADD signal.',
    },
    {
      stage: 'T5 · Writeback',
      rtl: 'R1 ← ALU_Out',
      activeNodes: ['ALU', 'BUS', 'REGS'],
      controls: ['ALU_out', 'R1_in'],
      desc: 'Computed sum travels back over the bus and writes into destination register R1.',
    },
  ];

  const activeRtl = rtlSteps[rtlStep];

  const sopExpression = useMemo(() => {
    const terms: string[] = [];
    for (const row of KMAP_GRID) {
      for (const c of row.cells) {
        if (kmapBits[c.minterm] === 1) terms.push(c.expr);
      }
    }
    return terms.length > 0 ? terms.join(' + ') : '0';
  }, [kmapBits]);

  const activeMinterms = useMemo(
    () => kmapBits.map((b, i) => (b === 1 ? i : -1)).filter((i) => i >= 0),
    [kmapBits]
  );

  const pulseClock = () => {
    const next = [...counterBits];
    const last = next[next.length - 1];
    const feedback = counterMode === 'ring' ? last : last === 1 ? 0 : 1;
    const shifted = [feedback, ...next.slice(0, next.length - 1)];
    const nextTick = clockCount + 1;
    setCounterBits(shifted);
    setClockCount(nextTick);
    setCounterHistory((prev) => [`T${nextTick}: ${shifted.join('')}`, ...prev].slice(0, 8));
  };

  const resetCounter = (mode: 'ring' | 'johnson') => {
    setCounterMode(mode);
    const init = mode === 'ring' ? [1, 0, 0, 0] : [0, 0, 0, 0];
    setCounterBits(init);
    setClockCount(0);
    setCounterHistory([`T0: ${init.join('')}`]);
  };

  const isNodeActive = (id: string) => activeRtl.activeNodes.includes(id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Computer Organization &amp; Digital Electronics
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Single-Bus CPU Datapath SVG, 3-Variable Karnaugh Map, Ring/Johnson Shift Counters, Full Adder &amp; Base Converter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#111827]">
          {(
            [
              ['datapath', 'CPU Datapath'],
              ['kmap', 'K-Map'],
              ['sequential', 'Counters & Clock'],
              ['combinational', 'Adder & Bases'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                tab === id
                  ? 'bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SINGLE-BUS CPU DATAPATH SVG */}
      {tab === 'datapath' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Cpu className="w-4 h-4 text-violet-500" />
              <span>Single-Bus CPU Instruction Cycle (ADD R1, R2)</span>
            </div>
            <div className="flex items-center gap-1.5">
              {rtlSteps.map((s, idx) => (
                <button
                  key={s.stage}
                  type="button"
                  onClick={() => setRtlStep(idx)}
                  className={`px-2.5 py-1 rounded text-xs font-mono ${
                    rtlStep === idx
                      ? 'bg-violet-600 text-white font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  T{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B0F19] rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center">
            <svg viewBox="0 0 640 245" className="w-full max-w-[640px] h-60">
              {/* Central Internal System Bus */}
              <rect
                x={40}
                y={108}
                width={560}
                height={20}
                rx={4}
                fill={isNodeActive('BUS') ? '#0891b2' : '#1e293b'}
                stroke={isNodeActive('BUS') ? '#67e8f9' : '#475569'}
                strokeWidth={2}
              />
              <text
                x={320}
                y={122}
                textAnchor="middle"
                fontSize={11}
                fontWeight="bold"
                fontFamily="JetBrains Mono, monospace"
                fill="#ffffff"
              >
                INTERNAL CPU DATA / ADDRESS BUS
              </text>

              {/* Top row: PC, MAR, MEM, MDR */}
              {[
                { id: 'PC', label: 'PC', sub: '0x0040', x: 50, y: 20, w: 105 },
                { id: 'MAR', label: 'MAR', sub: 'Addr Latch', x: 195, y: 20, w: 105 },
                { id: 'MEM', label: 'RAM / Memory', sub: 'M[MAR]', x: 340, y: 20, w: 120 },
                { id: 'MDR', label: 'MDR', sub: 'Data Buffer', x: 495, y: 20, w: 100 },
              ].map((b) => (
                <g key={b.id}>
                  <line
                    x1={b.x + b.w / 2}
                    y1={76}
                    x2={b.x + b.w / 2}
                    y2={108}
                    stroke={isNodeActive(b.id) ? '#22d3ee' : '#475569'}
                    strokeWidth={isNodeActive(b.id) ? 3 : 1.5}
                  />
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={56}
                    rx={6}
                    fill={isNodeActive(b.id) ? '#4c1d95' : '#111827'}
                    stroke={isNodeActive(b.id) ? '#a78bfa' : '#334155'}
                    strokeWidth={isNodeActive(b.id) ? 2.5 : 1.5}
                  />
                  <text x={b.x + b.w / 2} y={b.y + 24} textAnchor="middle" fontSize={12} fontWeight="bold" fontFamily="JetBrains Mono, monospace" fill="#f8fafc">
                    {b.label}
                  </text>
                  <text x={b.x + b.w / 2} y={b.y + 42} textAnchor="middle" fontSize={10} fontFamily="JetBrains Mono, monospace" fill="#94a3b8">
                    {b.sub}
                  </text>
                </g>
              ))}

              {/* Bottom row: IR, Control Unit, Registers, ALU */}
              {[
                { id: 'IR', label: 'IR', sub: 'ADD R1, R2', x: 50, y: 162, w: 115 },
                { id: 'CU', label: 'Control Unit', sub: 'Micro-signals', x: 195, y: 162, w: 125 },
                { id: 'REGS', label: 'R0 – R3', sub: 'Register File', x: 350, y: 162, w: 115 },
                { id: 'ALU', label: 'ALU', sub: 'R1 + R2', x: 495, y: 162, w: 100 },
              ].map((b) => (
                <g key={b.id}>
                  <line
                    x1={b.x + b.w / 2}
                    y1={128}
                    x2={b.x + b.w / 2}
                    y2={162}
                    stroke={isNodeActive(b.id) ? '#22d3ee' : '#475569'}
                    strokeWidth={isNodeActive(b.id) ? 3 : 1.5}
                  />
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={56}
                    rx={6}
                    fill={isNodeActive(b.id) ? '#4c1d95' : '#111827'}
                    stroke={isNodeActive(b.id) ? '#a78bfa' : '#334155'}
                    strokeWidth={isNodeActive(b.id) ? 2.5 : 1.5}
                  />
                  <text x={b.x + b.w / 2} y={b.y + 24} textAnchor="middle" fontSize={12} fontWeight="bold" fontFamily="JetBrains Mono, monospace" fill="#f8fafc">
                    {b.label}
                  </text>
                  <text x={b.x + b.w / 2} y={b.y + 42} textAnchor="middle" fontSize={10} fontFamily="JetBrains Mono, monospace" fill="#94a3b8">
                    {b.sub}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-sm font-bold text-violet-700 dark:text-cyan-300">
                {activeRtl.stage}: {activeRtl.rtl}
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                Active Control Signals: <strong className="text-emerald-600 dark:text-emerald-400">{activeRtl.controls.join(', ')}</strong>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{activeRtl.desc}</p>
          </div>
        </div>
      )}

      {/* 3-VARIABLE KARNAUGH MAP */}
      {tab === 'kmap' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Interactive 3-Variable Karnaugh Map F(A, B, C)
              </h2>
              <p className="text-xs text-slate-500">
                Click any Gray-coded cell to toggle between 0 and 1. Canonical SOP updates live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setKmapBits([0, 0, 0, 0, 0, 0, 0, 0])}
              className="px-2.5 py-1.5 rounded-md text-xs border border-slate-200 dark:border-slate-700"
            >
              Clear All
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full max-w-md border-collapse font-mono text-xs text-center">
              <thead>
                <tr className="text-slate-500">
                  <th className="p-2 border border-slate-200 dark:border-slate-800">A \ BC</th>
                  <th className="p-2 border border-slate-200 dark:border-slate-800">00</th>
                  <th className="p-2 border border-slate-200 dark:border-slate-800">01</th>
                  <th className="p-2 border border-slate-200 dark:border-slate-800">11</th>
                  <th className="p-2 border border-slate-200 dark:border-slate-800">10</th>
                </tr>
              </thead>
              <tbody>
                {KMAP_GRID.map((row) => (
                  <tr key={row.rowLabel}>
                    <td className="p-2 font-semibold border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      {row.rowLabel}
                    </td>
                    {row.cells.map((c) => {
                      const val = kmapBits[c.minterm];
                      return (
                        <td key={c.minterm} className="p-1 border border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              setKmapBits((prev) =>
                                prev.map((b, i) => (i === c.minterm ? (b ? 0 : 1) : b))
                              )
                            }
                            className={`w-full py-3 rounded font-bold text-sm transition-colors ${
                              val
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-100 dark:bg-[#0B0F19] text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div>{val}</div>
                            <div className="text-[10px] opacity-70 font-normal">m{c.minterm}</div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 font-mono text-xs space-y-1.5">
            <div>
              Minterms: <strong className="text-cyan-600 dark:text-cyan-400">Σm({activeMinterms.join(', ') || 'none'})</strong>
            </div>
            <div>
              Canonical SOP: <strong className="text-violet-600 dark:text-violet-300">F(A, B, C) = {sopExpression}</strong>
            </div>
          </div>
        </div>
      )}

      {/* RING & JOHNSON SHIFT COUNTERS */}
      {tab === 'sequential' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => resetCounter('johnson')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  counterMode === 'johnson'
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                4-Bit Johnson Counter (Mod-8)
              </button>
              <button
                type="button"
                onClick={() => resetCounter('ring')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  counterMode === 'ring'
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                4-Bit Ring Counter (Mod-4)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={pulseClock}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Clock Pulse (CLK ↑)</span>
              </button>
              <button
                type="button"
                onClick={() => resetCounter(counterMode)}
                aria-label="Reset shift counter"
                className="p-2 rounded-md border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 max-w-lg">
            {counterBits.map((bit, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-lg border-2 text-center font-mono ${
                  bit === 1
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] text-slate-500'
                }`}
              >
                <div className="text-[11px]">FF Q{idx}</div>
                <div className="text-2xl font-bold mt-1">{bit}</div>
              </div>
            ))}
          </div>

          <div className="text-xs font-mono text-slate-600 dark:text-slate-300 space-y-1">
            <div>
              Feedback rule:{' '}
              <strong>{counterMode === 'ring' ? 'D0 = Q3 (Ring)' : "D0 = Q3' (Twisted Ring / Johnson)"}</strong> · Clock Cycle T{clockCount}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {counterHistory.map((h, i) => (
                <span
                  key={i}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800"
                >
                  {h}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* COMBINATIONAL: FULL ADDER & BASE CONVERTER */}
      {tab === 'combinational' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1-Bit Full Adder &amp; Logic Gates
            </h2>
            <div className="flex items-center gap-3">
              {[
                { label: 'Input A', val: bitA, toggle: () => setBitA((v) => (v ? 0 : 1)) },
                { label: 'Input B', val: bitB, toggle: () => setBitB((v) => (v ? 0 : 1)) },
                { label: 'Carry In', val: carryIn, toggle: () => setCarryIn((v) => (v ? 0 : 1)) },
              ].map((inp) => (
                <button
                  key={inp.label}
                  type="button"
                  onClick={inp.toggle}
                  className={`px-3 py-2 rounded-md font-mono text-xs font-semibold border transition-colors ${
                    inp.val
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {inp.label}: {inp.val}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="text-slate-500">Sum = A ⊕ B ⊕ Cin</div>
                <div className="text-lg font-bold text-cyan-600 dark:text-cyan-400 mt-1">{sumBit}</div>
              </div>
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="text-slate-500">Cout = (A·B) + Cin·(A⊕B)</div>
                <div className="text-lg font-bold text-violet-600 dark:text-violet-400 mt-1">{carryOut}</div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
              <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                AND: <strong>{bitA & bitB}</strong>
              </div>
              <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                OR: <strong>{bitA | bitB}</strong>
              </div>
              <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                XOR: <strong>{bitA ^ bitB}</strong>
              </div>
              <div className="p-2 rounded border border-slate-200 dark:border-slate-800">
                NAND: <strong>{bitA & bitB ? 0 : 1}</strong>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Number System Conversion
            </h2>
            <label className="block text-xs text-slate-600 dark:text-slate-300">
              Decimal Integer (0 – 65535):
              <input
                type="number"
                min={0}
                max={65535}
                value={decimalInput}
                onChange={(e) => setDecimalInput(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded font-mono text-sm border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]"
              />
            </label>
            <div className="grid grid-cols-3 gap-2 font-mono text-xs">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="text-slate-500">Binary (Base 2)</div>
                <div className="font-semibold mt-1 break-all">{decVal.toString(2)}</div>
              </div>
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="text-slate-500">Octal (Base 8)</div>
                <div className="font-semibold mt-1">{decVal.toString(8)}</div>
              </div>
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]">
                <div className="text-slate-500">Hex (Base 16)</div>
                <div className="font-semibold mt-1">0x{decVal.toString(16).toUpperCase()}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const OopAndFundamentalsLab: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);

  const modules = [
    {
      title: 'Inheritance & Method Overriding (Python)',
      language: 'python' as const,
      file: 'main.py',
      summary: 'Trace constructors, super() calls, and dynamic method dispatch across class hierarchies.',
      code: `class Shape:
    def __init__(self, name):
        self.name = name
    def area(self):
        return 0

class Rectangle(Shape):
    def __init__(self, w, h):
        super().__init__("Rectangle")
        self.w = w
        self.h = h
    def area(self):
        return self.w * self.h

if __name__ == "__main__":
    shapes = [Rectangle(4, 5), Rectangle(3, 7)]
    areas = [s.area() for s in shapes]
    print("Areas:", areas)
`,
    },
    {
      title: 'Java Classes, Constructors & Encapsulation',
      language: 'java' as const,
      file: 'BankAccount.java',
      summary: 'Traces Java object allocation on the heap, constructor initialization, and method calls.',
      code: `public class BankAccount {
    int balance;

    BankAccount(int initial) {
        this.balance = initial;
    }

    void deposit(int amount) {
        this.balance += amount;
    }

    public static void main(String[] args) {
        BankAccount acc = new BankAccount(100);
        acc.deposit(50);
        acc.deposit(25);
        System.out.println("Final Balance: " + acc.balance);
    }
}
`,
    },
    {
      title: 'Recursion Call Stack — Factorial & Unwinding',
      language: 'python' as const,
      file: 'main.py',
      summary: 'Watch each recursive stack frame push arguments and unwind return values.',
      code: `def factorial(n):
    if n <= 1:
        return 1
    sub = factorial(n - 1)
    return n * sub

if __name__ == "__main__":
    ans = factorial(5)
    print("5! =", ans)
`,
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          OOP &amp; Programming Fundamentals
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
          Inspect real object instantiation, encapsulation, inheritance, and recursion call stacks in Python and Java.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {modules.map((m) => (
          <div
            key={m.title}
            className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{m.title}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">{m.summary}</p>
              <pre className="p-3 rounded bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                {m.code}
              </pre>
            </div>
            <button
              type="button"
              onClick={() =>
                loadCustomCode(m.title, m.language, [{ name: m.file, content: m.code }])
              }
              className="self-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Trace in Code Visualizer</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
