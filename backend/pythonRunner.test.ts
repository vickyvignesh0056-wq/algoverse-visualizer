import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ExecutionEventSchema, type ExecutionEvent } from '../shared/schema';

const TRACER_PATH = path.resolve(process.cwd(), 'runners/python/tracer.py');

async function runPythonTrace(
  files: Record<string, string>,
  entryFile: string,
  options: {
    inputs?: string[];
    maxSteps?: number;
    stepIntoLibrary?: boolean;
  } = {}
): Promise<{
  events: ExecutionEvent[];
  stdinWaits: Array<{ file: string; line: number; prompt: string }>;
  limitHit: string | null;
  exitCode: number | null;
}> {
  const workdir = await fs.mkdtemp(path.join(os.tmpdir(), 'algoverse-test-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(workdir, name), content, 'utf-8');
    }
    const configPath = path.join(workdir, '_config.json');
    await fs.writeFile(
      configPath,
      JSON.stringify({
        workdir,
        entryFile,
        userFiles: Object.keys(files),
        maxSteps: options.maxSteps ?? 1000,
        stepIntoLibrary: options.stepIntoLibrary ?? false,
      }),
      'utf-8'
    );

    const events: ExecutionEvent[] = [];
    const stdinWaits: Array<{ file: string; line: number; prompt: string }> = [];
    const inputQueue = [...(options.inputs ?? [])];
    let limitHit: string | null = null;

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const child = spawn('python3', ['-u', TRACER_PATH, configPath], {
        cwd: workdir,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let buf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf-8');
        let idx = buf.indexOf('\n');
        while (idx !== -1) {
          const line = buf.slice(0, idx).replace(/\r$/, '');
          buf = buf.slice(idx + 1);
          idx = buf.indexOf('\n');

          if (line.startsWith('__ALGOVERSE_EVT__:')) {
            const parsed = ExecutionEventSchema.parse(
              JSON.parse(line.slice('__ALGOVERSE_EVT__:'.length))
            );
            events.push(parsed);
          } else if (line.startsWith('__ALGOVERSE_STDIN_WAIT__:')) {
            const wait = JSON.parse(line.slice('__ALGOVERSE_STDIN_WAIT__:'.length));
            stdinWaits.push(wait);
            const nextVal = inputQueue.shift() ?? '';
            child.stdin.write(nextVal + '\n');
          } else if (line.startsWith('__ALGOVERSE_LIMIT__:')) {
            const lim = JSON.parse(line.slice('__ALGOVERSE_LIMIT__:'.length));
            limitHit = lim.reason;
          }
        }
      });

      child.on('error', reject);
      child.on('close', (code) => resolve(code));
    });

    return { events, stdinWaits, limitHit, exitCode };
  } finally {
    await fs.rm(workdir, { recursive: true, force: true });
  }
}

test('Real Python runner: traces multi-file execution, loops, branches, and heap objects', async () => {
  const res = await runPythonTrace(
    {
      'helper.py': 'def double_list(nums):\n    return [x * 2 for x in nums]\n',
      'main.py': [
        'from helper import double_list',
        'arr = [1, 2, 3]',
        'if len(arr) > 2:',
        '    res = double_list(arr)',
        'print(res)',
      ].join('\n'),
    },
    'main.py'
  );

  assert.equal(res.exitCode, 0);
  assert.ok(res.events.length >= 6);
  // Verifies branch info on line 3
  const branchEv = res.events.find((e) => e.file === 'main.py' && e.line === 3 && e.branchInfo);
  assert.ok(branchEv);
  assert.equal(branchEv?.branchInfo?.result, true);
  // Verifies multi-file frame entered helper.py
  assert.ok(res.events.some((e) => e.file === 'helper.py'));
  // Verifies real stdout captured
  const totalOut = res.events.map((e) => e.stdoutDelta).join('');
  assert.match(totalOut, /\[2, 4, 6\]/);
});

test('Real Python runner: live non-blocking multi-input STDIN_WAIT handshake without restart', async () => {
  const res = await runPythonTrace(
    {
      'main.py': [
        'n = int(input("Enter count"))',
        'vals = list(map(int, input("Enter numbers").split()))',
        'total = sum(vals[:n])',
        'print("SUM=", total)',
      ].join('\n'),
    },
    'main.py',
    { inputs: ['3', '10 20 30'] }
  );

  assert.equal(res.exitCode, 0);
  assert.equal(res.stdinWaits.length, 2);
  assert.equal(res.stdinWaits[0].line, 1);
  assert.equal(res.stdinWaits[0].prompt, 'Enter count');
  assert.equal(res.stdinWaits[1].line, 2);
  assert.equal(res.stdinWaits[1].prompt, 'Enter numbers');
  const totalOut = res.events.map((e) => e.stdoutDelta).join('');
  assert.match(totalOut, /SUM= 60/);
});

test('Real Python runner: infinite loop halts cleanly at Step Limit Reached', async () => {
  const res = await runPythonTrace(
    {
      'main.py': 'i = 0\nwhile True:\n    i += 1\n',
    },
    'main.py',
    { maxSteps: 40 }
  );

  assert.equal(res.limitHit, 'STEP_LIMIT');
  assert.ok(res.events.length <= 42);
});
