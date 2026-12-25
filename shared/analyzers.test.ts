import assert from 'node:assert/strict';
import test from 'node:test';
import { detectEntryPoints } from './entryPointDetector';
import { detectLanguageFromCode, detectProgramInputs } from './inputDetector';
import { filterTraceEvents, isLibraryFrame } from './stdlibFilter';
import type { ExecutionEvent } from './schema';

test('Entry-point detection: Python single __main__ across multi-file project', () => {
  const analysis = detectEntryPoints(
    [
      { name: 'utils.py', content: 'def helper(x):\n    return x * 2\n' },
      { name: 'main.py', content: 'from utils import helper\nif __name__ == "__main__":\n    print(helper(5))\n' },
    ],
    'python'
  );
  assert.equal(analysis.status, 'single');
  assert.equal(analysis.autoSelected, 'main.py');
  assert.equal(analysis.candidates.length, 1);
  assert.equal(analysis.candidates[0].line, 2);
});

test('Entry-point detection: Python multiple entry points triggers selection dropdown', () => {
  const analysis = detectEntryPoints(
    [
      { name: 'app_a.py', content: 'if __name__ == "__main__":\n    print("A")\n' },
      { name: 'app_b.py', content: 'if __name__ == "__main__":\n    print("B")\n' },
    ],
    'python'
  );
  assert.equal(analysis.status, 'multiple');
  assert.equal(analysis.autoSelected, null);
  assert.equal(analysis.candidates.length, 2);
});

test('Entry-point detection: Java public static void main', () => {
  const analysis = detectEntryPoints(
    [
      { name: 'Node.java', content: 'public class Node { int val; }' },
      { name: 'Main.java', content: 'public class Main {\n  public static void main(String[] args) {\n  }\n}' },
    ],
    'java'
  );
  assert.equal(analysis.status, 'single');
  assert.equal(analysis.autoSelected, 'Main.java');
});

test('Entry-point detection: C/C++ ignores header files and finds int main()', () => {
  const analysis = detectEntryPoints(
    [
      { name: 'math_utils.h', content: 'int main(); // declaration in header\nint add(int a, int b);' },
      { name: 'main.cpp', content: '#include "math_utils.h"\nint main() {\n  return 0;\n}' },
    ],
    'cpp'
  );
  assert.equal(analysis.status, 'single');
  assert.equal(analysis.autoSelected, 'main.cpp');
});

test('Entry-point detection: returns none when no valid entry point exists', () => {
  const analysis = detectEntryPoints(
    [{ name: 'helpers.py', content: 'def square(n):\n    return n * n\n' }],
    'python'
  );
  assert.equal(analysis.status, 'none');
  assert.equal(analysis.autoSelected, null);
});

test('Stdlib filter: filters library frames by default but preserves exceptions', () => {
  assert.equal(isLibraryFrame('python', '/usr/lib/python3.11/json/decoder.py'), true);
  assert.equal(isLibraryFrame('java', 'java/util/ArrayList.java', 'java.util.ArrayList.add'), true);
  assert.equal(isLibraryFrame('cpp', '/usr/include/c++/12/vector', 'std::vector::push_back'), true);
  assert.equal(isLibraryFrame('python', 'main.py', 'solve', new Set(['main.py'])), false);

  const events: ExecutionEvent[] = [
    {
      stepIndex: 0,
      file: 'main.py',
      line: 1,
      eventType: 'LINE',
      isLibraryFrame: false,
      callStack: [],
      heap: {},
      stdoutDelta: '',
      stderrDelta: '',
      explanation: 'user line',
    },
    {
      stepIndex: 1,
      file: 'stdlib/json/decoder.py',
      line: 35,
      eventType: 'LINE',
      isLibraryFrame: true,
      callStack: [],
      heap: {},
      stdoutDelta: '',
      stderrDelta: '',
      explanation: 'stdlib internal line',
    },
    {
      stepIndex: 2,
      file: 'stdlib/json/decoder.py',
      line: 40,
      eventType: 'EXCEPTION',
      isLibraryFrame: true,
      callStack: [],
      heap: {},
      stdoutDelta: '',
      stderrDelta: '',
      explanation: 'JSONDecodeError',
    },
  ];

  const filteredDefault = filterTraceEvents(events, 'python', false, ['main.py']);
  assert.equal(filteredDefault.length, 2);
  assert.equal(filteredDefault[1].eventType, 'EXCEPTION');

  const unfiltered = filterTraceEvents(events, 'python', true, ['main.py']);
  assert.equal(unfiltered.length, 3);
});

test('Input detector: detects Python, C, C++, and Java input calls', () => {
  assert.equal(detectLanguageFromCode('#include <iostream>\nint main(){ int n; std::cin >> n; }'), 'cpp');

  const pyInputs = detectProgramInputs(
    [
      {
        name: 'main.py',
        content: 'n = int(input("Array size: "))\narr = list(map(int, input("Elements: ").split()))\n',
      },
    ],
    'python'
  );
  assert.equal(pyInputs.length, 2);
  assert.equal(pyInputs[0].dataType, 'int');
  assert.equal(pyInputs[0].label, 'Array size');
  assert.equal(pyInputs[1].dataType, 'array');

  const cInputs = detectProgramInputs(
    [{ name: 'main.c', content: 'int a, b;\nscanf("%d %d", &a, &b);\n' }],
    'c'
  );
  assert.equal(cInputs.length, 2);
  assert.equal(cInputs[0].dataType, 'int');
});
