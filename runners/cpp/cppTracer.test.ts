import test from 'node:test';
import assert from 'node:assert/strict';
import { runCCppTracer } from './cppTracer';
import type { ExecutionEvent } from '../../shared/schema';

test('C++ AST Tracer steps line-by-line from start to end of main() with array, loop, and cout', async () => {
  const code = `#include <iostream>
using namespace std;

int main() {
    int arr[] = {10, 20, 30, 40};
    int sum = 0;
    for (int i = 0; i < 4; i++) {
        sum += arr[i];
    }
    cout << "Sum = " << sum << endl;
    return 0;
}
`;
  const events: ExecutionEvent[] = [];
  const res = await runCCppTracer([{ name: 'main.cpp', content: code }], 'main.cpp', 'cpp', 500, {
    onEvent: (e) => events.push(e),
    onStdinWait: async () => '',
    onLimit: () => {},
    isStopped: () => false,
  });

  assert.equal(res.status, 'completed');
  assert.ok(events.length >= 12, `Expected multi-step trace, got ${events.length}`);
  // Verify lines progress from first statement (line 4/5) through loop (7, 8) to cout (10) and return (11)
  const visitedLines = new Set(events.map((e) => e.line));
  assert.ok(visitedLines.has(5), 'Should step on array declaration line 5');
  assert.ok(visitedLines.has(6), 'Should step on sum declaration line 6');
  assert.ok(visitedLines.has(7), 'Should step on for-loop header line 7');
  assert.ok(visitedLines.has(8), 'Should step inside loop body line 8');
  assert.ok(visitedLines.has(10), 'Should step on cout line 10');
  assert.ok(visitedLines.has(11), 'Should step on return 0 line 11');
  // Final EXIT event should stay at the end of the function (not jump backwards to line 4!)
  assert.ok(events[events.length - 1].line >= 11, 'EXIT should end at or after return line 11');
  const stdout = events.map((e) => e.stdoutDelta).join('');
  assert.ok(stdout.includes('Sum = 100'), `Expected Sum = 100 in stdout, got: ${stdout}`);
});

test('C AST Tracer handles printf, helper functions, and scanf STDIN cleanly', async () => {
  const code = `#include <stdio.h>

int doubleVal(int x) {
    return x * 2;
}

int main() {
    int n = 0;
    scanf("%d", &n);
    int ans = doubleVal(n);
    printf("Answer: %d\\n", ans);
    return 0;
}
`;
  const events: ExecutionEvent[] = [];
  const res = await runCCppTracer([{ name: 'main.c', content: code }], 'main.c', 'c', 500, {
    onEvent: (e) => events.push(e),
    onStdinWait: async () => '21',
    onLimit: () => {},
    isStopped: () => false,
  });

  assert.equal(res.status, 'completed');
  const stdout = events.map((e) => e.stdoutDelta).join('');
  assert.ok(stdout.includes('Answer: 42'), `Expected Answer: 42, got: ${stdout}`);
  assert.ok(events.some((e) => e.line === 4), 'Should step into helper function doubleVal on line 4');
});
