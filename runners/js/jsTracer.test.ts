import test from 'node:test';
import assert from 'node:assert/strict';
import { runJavaScriptTracer } from './jsTracer';
import type { ExecutionEvent } from '../../shared/schema';

test('JavaScript ES2025 tracer steps line-by-line through linked list nodes on heap and prints stdout', async () => {
  const code = `class Node {
  constructor(data) {
    this.data = data;
    this.next = null;
  }
}

let head = null;
let tail = null;
const vals = [10, 20, 30];
for (let i = 0; i < vals.length; i++) {
  const newNode = new Node(vals[i]);
  if (head === null) {
    head = newNode;
    tail = newNode;
  } else {
    tail.next = newNode;
    tail = newNode;
  }
}
console.log("Head:", head.data, "Tail:", tail.data);
`;

  const events: ExecutionEvent[] = [];
  const res = await runJavaScriptTracer(
    [{ name: 'main.js', content: code }],
    'main.js',
    500,
    {
      onEvent: (e) => events.push(e),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(res.status, 'completed');
  assert.ok(events.length >= 10, `Expected >= 10 trace steps, got ${events.length}`);

  const fullStdout = events.map((e) => e.stdoutDelta).join('');
  assert.ok(fullStdout.includes('Head: 10 Tail: 30'), `Unexpected stdout: ${fullStdout}`);

  const finalEvt = events[events.length - 1];
  const nodeObjs = Object.values(finalEvt.heap).filter((o) => o.type === 'Node');
  assert.equal(nodeObjs.length, 3, 'Should capture all 3 Node heap instances');
  assert.ok(
    nodeObjs.some((n) => n.fields.data === 10 && typeof n.fields.next === 'string' && n.fields.next.startsWith('ref:0x')),
    'Head Node should hold a ref:0x pointer to the next Node on the heap'
  );
});
