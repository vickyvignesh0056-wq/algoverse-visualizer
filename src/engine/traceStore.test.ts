import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExecutionEvent } from '../../shared/schema';
import {
  HybridTraceEngine,
  KEYFRAME_INTERVAL,
  computeContinue,
  computeStepOut,
  computeStepOver,
} from './traceStore';
import { evaluateWatchExpression } from './watchEvaluator';
import {
  buildTraceExportJson,
  exportTraceTableCsv,
  exportTraceTableMarkdown,
  parseImportedTraceJson,
} from './traceExporter';

function makeEvent(i: number, depth = 1, line = (i % 10) + 1): ExecutionEvent {
  const frames = Array.from({ length: depth }, (_, d) => ({
    frameId: `f${d}`,
    functionName: d === 0 ? '<module>' : `fn_${d}`,
    file: 'main.py',
    line,
    args: {},
    locals: {
      i,
      arr: 'ref:0x00001',
    },
  }));

  return {
    stepIndex: i,
    file: 'main.py',
    line,
    eventType: 'LINE',
    isLibraryFrame: false,
    callStack: frames,
    heap: {
      '0x00001': {
        type: 'list',
        addressKind: 'LOGICAL',
        address: '0x00001',
        fields: { length: 3 },
        elements: [i, i + 1, i + 2],
        refs: [],
      },
    },
    stdoutDelta: i % 25 === 0 ? `val=${i}\n` : '',
    stderrDelta: '',
    explanation: `Step ${i}`,
  };
}

test('HybridTraceEngine restores exact state across 160 steps using keyframes every 50 steps', () => {
  const engine = new HybridTraceEngine();
  for (let i = 0; i < 160; i++) {
    engine.appendEvent(makeEvent(i));
  }

  assert.equal(engine.length, 160);
  // Keyframes at 0, 50, 100, 150
  assert.equal(engine.getKeyframes().length, Math.ceil(160 / KEYFRAME_INTERVAL));

  const step127 = engine.restoreFullState(127);
  assert.ok(step127);
  assert.equal(step127.event.stepIndex, 127);
  assert.deepEqual(step127.event.heap['0x00001'].elements, [127, 128, 129]);
  // Previous step restoration (126)
  const step126 = engine.restoreFullState(126);
  assert.ok(step126);
  assert.deepEqual(step126.event.heap['0x00001'].elements, [126, 127, 128]);
  // Diff on step 127 shows i changed 126 -> 127
  const iDiff = step127.variableDiffs.find((d) => d.name === 'i');
  assert.equal(iDiff?.status, 'changed');
  assert.equal(iDiff?.previousDisplay, '126');
  assert.equal(iDiff?.currentDisplay, '127');
});

test('Debugger semantics: Step Over, Step Out, and Breakpoint Continue', () => {
  const engine = new HybridTraceEngine();
  engine.appendEvents([
    makeEvent(0, 1, 1), // main line 1
    makeEvent(1, 2, 10), // inside helper
    makeEvent(2, 2, 11), // inside helper
    makeEvent(3, 1, 2), // back in main line 2
    makeEvent(4, 1, 3), // main line 3 (breakpoint)
  ]);

  const entries = engine.getAllMeta();
  assert.equal(computeStepOver(entries, 0), 3);
  assert.equal(computeStepOut(entries, 1), 3);
  assert.equal(computeContinue(entries, 0, { 'main.py': [3] }), 4);
});

test('Safe watch expression evaluator evaluates indexing, attributes, and comparisons without eval', () => {
  const ev: ExecutionEvent = {
    stepIndex: 5,
    file: 'main.py',
    line: 4,
    eventType: 'LINE',
    callStack: [
      {
        frameId: 'f0',
        functionName: 'binary_search',
        args: {},
        locals: {
          low: 1,
          high: 4,
          mid: 2,
          arr: 'ref:0x00010',
          head: 'ref:0x00020',
        },
      },
    ],
    heap: {
      '0x00010': {
        type: 'list',
        addressKind: 'LOGICAL',
        address: '0x00010',
        fields: { length: 5 },
        elements: [10, 20, 30, 40, 50],
      },
      '0x00020': {
        type: 'Node',
        addressKind: 'LOGICAL',
        address: '0x00020',
        fields: { data: 100, next: 'ref:0x00021' },
      },
      '0x00021': {
        type: 'Node',
        addressKind: 'LOGICAL',
        address: '0x00021',
        fields: { data: 200, next: null },
      },
    },
    stdoutDelta: '',
    stderrDelta: '',
    explanation: '',
  };

  assert.equal(evaluateWatchExpression('arr[mid]', ev).display, '30');
  assert.equal(evaluateWatchExpression('low <= high', ev).display, 'True');
  assert.equal(evaluateWatchExpression('head.next.data', ev).display, '200');
  assert.equal(evaluateWatchExpression('len(arr) - 1', ev).display, '4');
  assert.equal(evaluateWatchExpression('missing_var', ev).ok, false);
});

test('Trace Table Export (Markdown & CSV) and JSON Export/Import round-trip', () => {
  const events = [makeEvent(0, 1, 1), makeEvent(1, 1, 2)];
  const md = exportTraceTableMarkdown({
    programTitle: 'Sum Demo',
    language: 'python',
    entryFile: 'main.py',
    stdinHistory: [{ index: 0, file: 'main.py', line: 1, prompt: 'Enter n', value: '5', source: 'interactive' }],
    events,
    finalResult: 'Completed',
  });
  assert.match(md, /\| Step \| File:Line \| Event \| Variables \| Diff \| Output \|/);
  assert.match(md, /Enter n: `5`/);

  const csv = exportTraceTableCsv({
    programTitle: 'Sum Demo',
    language: 'python',
    entryFile: 'main.py',
    stdinHistory: [],
    events,
    finalResult: 'Completed',
  });
  assert.match(csv, /Step,File,Line,Event,Variables,Diff,Output/);

  const exported = buildTraceExportJson({
    programTitle: 'Sum Demo',
    language: 'python',
    entryFile: 'main.py',
    files: [{ name: 'main.py', content: 'a = 10\n' }],
    stdinHistory: [],
    events,
    checkpoints: [],
    exitStatus: 'completed',
  });
  const imported = parseImportedTraceJson(JSON.stringify(exported));
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.trace.events.length, 2);
  }

  const invalid = parseImportedTraceJson('{"bad": true}');
  assert.equal(invalid.ok, false);
});
