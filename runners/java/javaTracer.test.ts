import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExecutionEvent } from '../../shared/schema';
import { runJavaAstTracer } from './javaTracer';

test('Java AST Tracer executes user nested-static-class linked list and builds real heap chain', async () => {
  const userCode = `public class dupliactes {
     static class Node {
        int data;
        Node next;
        Node(int data){
            this.next=null;
            this.data=data;
        }
        public static Node removedulpiacte(Node head){
            Node curr = head;
            Node dummpy = new Node(-1);
            Node tail = dummpy;
            while(curr!=null && curr.next!=null )
            {
                if(curr.data == curr.next.data){
                    curr = curr.next;
                }
                else{
                    tail.next=curr;
                    tail = tail.next;
                    curr = curr.next;
                }
            }
            tail.next = curr;
            return dummpy.next;
        }
        public static void main(String[] args){
            Node head = new Node(10);
            head.next = new Node(20);
            head.next.next = new Node(20);
            head.next.next.next = new Node(30);
            head = removedulpiacte(head);
            Node p = head;
            while (p != null) {
                System.out.println(p.data);
                p = p.next;
            }
        }
    }
}`;

  const events: ExecutionEvent[] = [];
  const res = await runJavaAstTracer(
    [{ name: 'dupliactes.java', content: userCode }],
    'dupliactes.java',
    500,
    {
      onEvent: (ev) => events.push(ev),
      onStdinWait: async () => '',
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(res.exitCode, 0);
  assert.ok(events.length > 20);
  const totalOut = events.map((e) => e.stdoutDelta).join('');
  assert.equal(totalOut.trim(), '10\n20\n30');
});

test('Java AST Tracer catches infinite loop in unfixed removedulpiacte via Step Limit Reached', async () => {
  const buggyCode = `public class dupliactes {
    static class Node {
        int data;
        Node next;
        Node(int data) { this.data = data; this.next = null; }
        public static Node removedulpiacte(Node head) {
            Node curr = head;
            Node dummpy = new Node(-1);
            Node tail = dummpy;
            while (curr != null && curr.next != null) {
                if (curr.data == curr.next.data) {
                    curr = curr.next;
                } else {
                    tail.next = curr;
                }
            }
            return dummpy.next;
        }
        public static void main(String[] args) {
            Node head = new Node(10);
            head.next = new Node(20);
            removedulpiacte(head);
        }
    }
}`;

  let hitLimit = false;
  const res = await runJavaAstTracer(
    [{ name: 'dupliactes.java', content: buggyCode }],
    'dupliactes.java',
    60,
    {
      onEvent: () => {},
      onStdinWait: async () => '',
      onLimit: () => {
        hitLimit = true;
      },
      isStopped: () => false,
    }
  );

  assert.equal(hitLimit, true);
  assert.equal(res.exitCode, 124);
  assert.equal(res.status, 'limit_reached');
});

test('Java AST Tracer supports live Scanner STDIN_WAIT handshake and multi-file classes', async () => {
  const mainJava = `import java.util.Scanner;
public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int sum = 0;
        for (int i = 1; i <= n; i++) {
            sum += i;
        }
        System.out.println("Sum = " + sum + ", Sq = " + Helper.square(n));
    }
}`;
  const helperJava = `public class Helper {
    public static int square(int x) {
        return x * x;
    }
}`;

  const events: ExecutionEvent[] = [];
  let stdinWaitLine = 0;
  const res = await runJavaAstTracer(
    [
      { name: 'Main.java', content: mainJava },
      { name: 'Helper.java', content: helperJava },
    ],
    'Main.java',
    300,
    {
      onEvent: (ev) => events.push(ev),
      onStdinWait: async (info) => {
        stdinWaitLine = info.line;
        return '5';
      },
      onLimit: () => {},
      isStopped: () => false,
    }
  );

  assert.equal(res.exitCode, 0);
  assert.equal(stdinWaitLine, 5);
  const out = events.map((e) => e.stdoutDelta).join('');
  assert.equal(out.trim(), 'Sum = 15, Sq = 25');
});

