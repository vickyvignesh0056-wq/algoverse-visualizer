import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExecutionEvent } from '../../shared/schema';
import { computeVariableDiffs, type RestoredStepState } from './traceStore';
import {
  detectLinearVisualizationKind,
  extractLinkedListScene,
  extractStepVisualHighlights,
  getVisibleUserFrames,
} from './linearVisualState';

function makeEvent(overrides: Partial<ExecutionEvent> = {}): ExecutionEvent {
  return {
    stepIndex: 0,
    file: 'Main.java',
    line: 1,
    eventType: 'LINE',
    callStack: [
      {
        frameId: 'f0',
        functionName: 'main',
        file: 'Main.java',
        line: 1,
        args: { args: 'ref:0x10000' },
        locals: { args: 'ref:0x10000' },
      },
    ],
    heap: {
      '0x10000': {
        address: '0x10000',
        addressKind: 'LOGICAL',
        type: 'String[]',
        fields: {},
        elements: [],
      },
    },
    stdoutDelta: '',
    stderrDelta: '',
    explanation: 'Step',
    ...overrides,
  };
}

test('detectLinearVisualizationKind ignores boilerplate empty Java args and shows variable assignments first', () => {
  const ev = makeEvent({
    callStack: [
      {
        frameId: 'f0',
        functionName: 'main',
        file: 'Main.java',
        line: 4,
        args: { args: 'ref:0x10000' },
        locals: { args: 'ref:0x10000', x: 10 },
      },
    ],
  });

  const detected = detectLinearVisualizationKind(ev, true);
  assert.equal(detected.kind, 'memory');
  assert.equal(detected.title, 'Linear Variable Assignments');
});

test('detectLinearVisualizationKind switches to linked_list once a Node is allocated alongside empty args', () => {
  const ev = makeEvent({
    callStack: [
      {
        frameId: 'f0',
        functionName: 'main',
        file: 'Main.java',
        line: 5,
        args: { args: 'ref:0x10000' },
        locals: { args: 'ref:0x10000', head: 'ref:0x10001' },
      },
    ],
    heap: {
      '0x10000': {
        address: '0x10000',
        addressKind: 'LOGICAL',
        type: 'String[]',
        fields: {},
        elements: [],
      },
      '0x10001': {
        address: '0x10001',
        addressKind: 'LOGICAL',
        type: 'Node',
        fields: { data: 10, next: null },
      },
    },
  });

  const detected = detectLinearVisualizationKind(ev, true);
  assert.equal(detected.kind, 'linked_list');
});

test('extractStepVisualHighlights prioritizes newly assigned first values and tracks created/updated heap nodes & array cells', () => {
  const prevEvent = makeEvent({
    stepIndex: 0,
    callStack: [
      {
        frameId: 'f0',
        functionName: 'main',
        file: 'Main.java',
        line: 4,
        args: { args: 'ref:0x10000' },
        locals: { args: 'ref:0x10000', sum: 0, arr: 'ref:0x10002' },
      },
    ],
    heap: {
      '0x10000': {
        address: '0x10000',
        addressKind: 'LOGICAL',
        type: 'String[]',
        fields: {},
        elements: [],
      },
      '0x10002': {
        address: '0x10002',
        addressKind: 'LOGICAL',
        type: 'int[]',
        fields: {},
        elements: [10, 20, 30],
      },
    },
  });

  const currEvent = makeEvent({
    stepIndex: 1,
    callStack: [
      {
        frameId: 'f0',
        functionName: 'main',
        file: 'Main.java',
        line: 5,
        args: { args: 'ref:0x10000' },
        locals: {
          args: 'ref:0x10000',
          sum: 10,
          arr: 'ref:0x10002',
          head: 'ref:0x10003',
        },
      },
    ],
    heap: {
      '0x10000': {
        address: '0x10000',
        addressKind: 'LOGICAL',
        type: 'String[]',
        fields: {},
        elements: [],
      },
      '0x10002': {
        address: '0x10002',
        addressKind: 'LOGICAL',
        type: 'int[]',
        fields: {},
        elements: [10, 99, 30],
      },
      '0x10003': {
        address: '0x10003',
        addressKind: 'LOGICAL',
        type: 'Node',
        fields: { data: 10, next: null },
      },
    },
  });

  const restored: RestoredStepState = {
    event: currEvent,
    cumulativeStdout: '',
    cumulativeStderr: '',
    variableDiffs: computeVariableDiffs(prevEvent, currEvent),
    visitedLinesByFile: { 'Main.java': [4, 5] },
  };

  const highlights = extractStepVisualHighlights(restored, prevEvent);

  // Boilerplate `args` is filtered out when real variables exist
  assert.equal(highlights.assignments.some((a) => a.name === 'args'), false);

  // Newly assigned `head` comes FIRST before updated `sum`, then unchanged `arr`
  assert.equal(highlights.assignments[0].name, 'head');
  assert.equal(highlights.assignments[0].status, 'assigned');
  assert.equal(highlights.assignments[0].isFirstAssignment, true);

  assert.equal(highlights.assignments[1].name, 'sum');
  assert.equal(highlights.assignments[1].status, 'updated');
  assert.equal(highlights.assignments[1].previousDisplay, '0');
  assert.equal(highlights.assignments[1].currentDisplay, '10');

  assert.equal(highlights.createdHeapAddrs.has('0x10003'), true);
  assert.equal(highlights.updatedHeapAddrs.has('0x10002'), true);
  assert.deepEqual(highlights.changedArrayIndices['0x10002'], [1]);
  assert.equal(highlights.activePointerNames.has('head'), true);
  assert.equal(highlights.activePointerNames.has('sum'), true);
});

test('extractLinkedListScene extracts dummy primary chain, active tail pointer, detached right pending merge node, callout and legend', () => {
  const heapPrev = {
    '0x10009': {
      address: '0x10009',
      addressKind: 'LOGICAL' as const,
      type: 'Node',
      fields: { data: -1, next: 'ref:0x10003' },
    },
    '0x10003': {
      address: '0x10003',
      addressKind: 'LOGICAL' as const,
      type: 'Node',
      fields: { data: 10, next: 'ref:0x10002' },
    },
    '0x10002': {
      address: '0x10002',
      addressKind: 'LOGICAL' as const,
      type: 'Node',
      fields: { data: 30, next: null },
    },
    '0x10004': {
      address: '0x10004',
      addressKind: 'LOGICAL' as const,
      type: 'Node',
      fields: { data: 50, next: null },
    },
  };

  const prevEvent = makeEvent({
    stepIndex: 69,
    line: 36,
    explanation: 'Executed: left = left.next;',
    callStack: [
      {
        frameId: 'f1',
        functionName: 'sortList',
        file: 'Main.java',
        line: 26,
        args: { head: 'ref:0x10002' },
        locals: { head: 'ref:0x10002', slow: 'ref:0x10003' },
      },
      {
        frameId: 'f2',
        functionName: 'merge',
        file: 'Main.java',
        line: 36,
        args: { left: 'ref:0x10002', right: 'ref:0x10004' },
        locals: {
          dummy: 'ref:0x10009',
          tail: 'ref:0x10009',
          left: 'ref:0x10002',
          right: 'ref:0x10004',
        },
      },
    ],
    heap: heapPrev,
  });

  const currEvent = makeEvent({
    stepIndex: 70,
    line: 41,
    explanation: 'Executed: tail = tail.next;',
    callStack: [
      {
        frameId: 'f1',
        functionName: 'sortList',
        file: 'Main.java',
        line: 26,
        args: { head: 'ref:0x10002' },
        locals: { head: 'ref:0x10002', slow: 'ref:0x10003' },
      },
      {
        frameId: 'f2',
        functionName: 'merge',
        file: 'Main.java',
        line: 41,
        args: { left: 'ref:0x10002', right: 'ref:0x10004' },
        locals: {
          dummy: 'ref:0x10009',
          tail: 'ref:0x10003',
          left: 'ref:0x10002',
          right: 'ref:0x10004',
        },
      },
    ],
    heap: heapPrev,
  });

  const restored: RestoredStepState = {
    event: currEvent,
    cumulativeStdout: '',
    cumulativeStderr: '',
    variableDiffs: computeVariableDiffs(prevEvent, currEvent),
    visitedLinesByFile: { 'Main.java': [36, 41] },
  };

  const highlights = extractStepVisualHighlights(restored, prevEvent);
  const visibleFrames = getVisibleUserFrames(currEvent, false);
  const scene = extractLinkedListScene(currEvent, visibleFrames, highlights);

  // Primary chain starts at dummy (-1) -> 10 -> 30
  assert.deepEqual(
    scene.nodes.map((n) => n.dataVal),
    ['-1', '10', '30']
  );
  assert.equal(scene.nodes[1].activePointerName, 'tail');

  // Detached pending node `right` (data=50) @0x10004
  assert.equal(scene.detachedNodes.length, 1);
  assert.equal(scene.detachedNodes[0].addr, '0x10004');
  assert.equal(scene.detachedNodes[0].dataVal, '50');
  assert.deepEqual(scene.detachedNodes[0].pointers, ['right']);
  assert.equal(scene.detachedNodes[0].statusLabel, 'Pending Merge');

  // Execution Info callout & Legend
  assert.match(scene.executionInfo.headline, /`tail` pointer advanced to node data=10 \(0x10003\)/);
  assert.equal(scene.executionInfo.sequence, 'Merged sequence: dummy (-1) → 10 → 30');
  assert.equal(
    scene.legendText,
    '0x10009 (dummy) → 0x10003 (tail, slow) → 0x10002 (left, head)'
  );
});

