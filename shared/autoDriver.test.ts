import assert from 'node:assert/strict';
import test from 'node:test';
import { runJavaAstTracer } from '../runners/java/javaTracer';
import { synthesizeAutoDriverIfNeeded } from './autoDriver';
import type { ExecutionEvent } from './schema';
import { filterTraceEvents } from './stdlibFilter';

const USER_QUICKSORT_JAVA = `class Solution {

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

test('AutoDriver synthesizes Node + main() for user exact Solution.quickSort without main and traces live linked list', async () => {
  const auto = synthesizeAutoDriverIfNeeded(
    [{ name: 'Main.java', content: USER_QUICKSORT_JAVA }],
    'java',
    'Main.java'
  );
  assert.equal(auto.applied, true);
  assert.ok(auto.description?.includes('Solution.quickSort'));

  const events: ExecutionEvent[] = [];
  const res = await runJavaAstTracer(
    [{ name: 'Main.java', content: USER_QUICKSORT_JAVA }],
    'Main.java',
    600,
    {
      onEvent: (e) => events.push(e),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  // Must have traced substantial user steps inside Main.java (quickSort, getTail, sort, partition)
  const userEvents = filterTraceEvents(events, 'java', false, ['Main.java']);
  assert.ok(userEvents.length > 0);
  assert.equal(userEvents[0].file, 'Main.java');
  assert.ok(userEvents.some((e) => e.file === 'Main.java' && e.explanation.includes('Solution.quickSort')));
  assert.ok(userEvents.some((e) => e.file === 'Main.java' && e.explanation.includes('Solution.getTail')));
  assert.ok(userEvents.some((e) => e.file === 'Main.java' && e.explanation.includes('Solution.partition')));

  // Must capture real sample input banner in stdout
  const fullStdout = events.map((e) => e.stdoutDelta).join('');
  assert.match(fullStdout, /\[Auto Example\] Running Solution\.quickSort\(head\)/);
  assert.match(fullStdout, /Input: head=30 -> 10 -> 50 -> 20 -> 40/);

  // Must have built 5 real Node objects on the Heap
  const partitionEv = userEvents.find((e) => e.explanation.includes('Solution.partition'));
  assert.ok(partitionEv);
  const nodeCount = Object.values(partitionEv!.heap).filter((h) => h.type === 'Node').length;
  assert.equal(nodeCount, 5);

  // Because user's sort(head, pivot) recurses infinitely on left partition, tracer must halt safely (not crash)
  assert.ok(res.status === 'error' || res.status === 'limit_reached');
});

test('AutoDriver executes main-less non-static Java Solution.reverseList to completion and prints reversed list', async () => {
  const code = `class Solution {
    public Node reverseList(Node head) {
        Node prev = null;
        Node curr = head;
        while (curr != null) {
            Node nextNode = curr.next;
            curr.next = prev;
            prev = curr;
            curr = nextNode;
        }
        return prev;
    }
}`;

  const events: ExecutionEvent[] = [];
  const res = await runJavaAstTracer(
    [{ name: 'Main.java', content: code }],
    'Main.java',
    500,
    {
      onEvent: (e) => events.push(e),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(res.status, 'completed');
  assert.equal(res.exitCode, 0);
  const fullStdout = events.map((e) => e.stdoutDelta).join('');
  assert.match(fullStdout, /Input: head=10 -> 20 -> 30 -> 40/);
  assert.match(fullStdout, /Output: 40 -> 30 -> 20 -> 10/);
});

test('AutoDriver executes main-less Java array method Solution.twoSum to completion', async () => {
  const code = `class Solution {
    public int[] twoSum(int[] nums, int target) {
        for (int i = 0; i < nums.length; i++) {
            for (int j = i + 1; j < nums.length; j++) {
                if (nums[i] + nums[j] == target) {
                    return new int[]{i, j};
                }
            }
        }
        return new int[]{-1, -1};
    }
}`;

  const events: ExecutionEvent[] = [];
  const res = await runJavaAstTracer(
    [{ name: 'Main.java', content: code }],
    'Main.java',
    500,
    {
      onEvent: (e) => events.push(e),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(res.status, 'completed');
  const fullStdout = events.map((e) => e.stdoutDelta).join('');
  assert.match(fullStdout, /Output: \[0, 1\]/);
});

test('AutoDriver supports main-less Python, C++, and JavaScript and does not wrap code that already has main()', () => {
  const py = synthesizeAutoDriverIfNeeded(
    [{ name: 'main.py', content: 'class Solution:\n    def reverse_list(self, head):\n        return head\n' }],
    'python',
    'main.py'
  );
  assert.equal(py.applied, true);
  assert.ok(py.entryFile.startsWith('__AutoExampleDriver'));

  const cpp = synthesizeAutoDriverIfNeeded(
    [{ name: 'main.cpp', content: 'int sumArray(int arr[], int n) { int s = 0; for (int i = 0; i < n; i++) s += arr[i]; return s; }\n' }],
    'cpp',
    'main.cpp'
  );
  assert.equal(cpp.applied, true);
  assert.ok(cpp.files[1].content.includes('int main()'));

  const js = synthesizeAutoDriverIfNeeded(
    [{ name: 'main.js', content: 'function doubleArr(arr) { return arr.map(x => x * 2); }\n' }],
    'javascript',
    'main.js'
  );
  assert.equal(js.applied, true);

  // Must NOT wrap Java code that already defines main()
  const javaWithMain = synthesizeAutoDriverIfNeeded(
    [{ name: 'Main.java', content: 'public class Main { public static void main(String[] args) { System.out.println("ok"); } }' }],
    'java',
    'Main.java'
  );
  assert.equal(javaWithMain.applied, false);
});
