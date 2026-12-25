import assert from 'node:assert/strict';
import test from 'node:test';
import { runJavaAstTracer } from '../../runners/java/javaTracer';
import type { ExecutionEvent } from '../../shared/schema';
import { diagnoseAndFixCode } from './errorFixer';

const BUGGY_QUICKSORT_JAVA = `class Solution {

    static Node partition(Node head, Node end) {

        int pivot = end.data;

        Node i = head;
        Node j = head;

        while (j != end) {

            if (j.data <= pivot) {

                int temp = i.data;
                i.data = j.data;
                j.data = temp;

                i = i.next;
            }

            j = j.next;
        }

        int temp = i.data;
        i.data = end.data;
        end.data = temp;

        return i;
    }

    static void sort(Node head, Node end) {

        if (head == null || head == end)
            return;

        Node pivot = partition(head, end);

        sort(head, pivot);

        sort(pivot.next, end);
    }

    static Node getTail(Node head) {

        while (head != null && head.next != null) {
            head = head.next;
        }

        return head;
    }

    public static Node quickSort(Node head) {

        if (head == null || head.next == null)
            return head;

        Node tail = getTail(head);

        sort(head, tail);

        return head;
    }
}`;

test('diagnoseAndFixCode detects QuickSort StackOverflowError and produces working sorted code (10 -> 20 -> 30 -> 40 -> 50)', async () => {
  const diag = diagnoseAndFixCode(
    BUGGY_QUICKSORT_JAVA,
    'StackOverflowError: maximum recursion depth (60) reached in Solution.partition() — check base case or recursive arguments.',
    'java'
  );

  assert.ok(diag);
  assert.ok(diag.fixedCode, 'Expected an auto-generated corrected Java program');
  assert.match(diag.title, /QuickSort/i);
  assert.match(diag.fixedCode!, /getPrev/);
  assert.match(diag.fixedCode!, /sort\(head,\s*prev\)/);

  // Execute the corrected code with real Java AST tracer + AutoDriver to prove it sorts cleanly!
  const events: ExecutionEvent[] = [];
  const result = await runJavaAstTracer(
    [{ name: 'Main.java', content: diag.fixedCode! }],
    'Main.java',
    800,
    {
      onEvent: (e) => events.push(e),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(result.status, 'completed', `Expected completed, got ${result.status}: ${result.summary}`);
  assert.equal(result.exitCode, 0);
  const fullStdout = events.map((e) => e.stdoutDelta).join('');
  assert.match(fullStdout, /Input: head=30 -> 10 -> 50 -> 20 -> 40/);
  assert.match(fullStdout, /Output: 10 -> 20 -> 30 -> 40 -> 50/);
});

test('diagnoseAndFixCode detects missing closing brace syntax error', () => {
  const diag = diagnoseAndFixCode(
    'class Main {\n  public static void main(String[] args) {\n    System.out.println(1);\n  }\n',
    'Syntax error in Main.java:4: unexpected EOF',
    'java'
  );
  assert.ok(diag);
  assert.ok(diag.fixedCode?.trimEnd().endsWith('}'));
});

test('diagnoseAndFixCode never classifies WebSocket/protocol transport errors as user syntax errors', () => {
  const diag = diagnoseAndFixCode(
    'class Main { public static void main(String[] args) {} }',
    'Invalid WebSocket message format',
    'java'
  );
  assert.equal(diag, null);
});
