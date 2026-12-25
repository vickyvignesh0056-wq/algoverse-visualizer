import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeProgramComplexity } from './complexityAnalyzer';

test('Complexity Analyzer derives O(log n) for Binary Search with halving recurrence', () => {
  const code = `def binary_search(arr, target):
    low = 0
    high = len(arr) - 1
    while low <= high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1
`;
  const res = analyzeProgramComplexity({
    files: [{ name: 'main.py', content: code }],
    language: 'python',
    events: [],
  });
  assert.equal(res.timeComplexity.bigO, 'O(log n)');
  assert.ok(res.calculationSteps.length >= 3);
  assert.ok(res.calculationSteps.some((s) => s.formula.includes('log')));
});

test('Complexity Analyzer derives O(n) Time and O(n) Heap Space for Java Linked List builder', () => {
  const code = `public class Main {
    static class Node {
        int data;
        Node next;
        Node(int d) { this.data = d; this.next = null; }
    }
    public static void main(String[] args) {
        Node head = null, tail = null;
        for (int i = 0; i < 5; i++) {
            Node newNode = new Node(i);
            if (head == null) head = tail = newNode;
            else { tail.next = newNode; tail = newNode; }
        }
    }
}
`;
  const res = analyzeProgramComplexity({
    files: [{ name: 'Main.java', content: code }],
    language: 'java',
    events: [],
  });
  assert.equal(res.timeComplexity.bigO, 'O(n)');
  assert.equal(res.spaceComplexity.bigO, 'O(n)');
  assert.equal(res.spaceComplexity.heapSpace, 'O(n)');
});

test('Complexity Analyzer derives O(n²) for nested loops', () => {
  const code = `for (let i = 0; i < n; i++) {
  for (let j = 0; j < n; j++) {
    sum += arr[i] + arr[j];
  }
}`;
  const res = analyzeProgramComplexity({
    files: [{ name: 'main.js', content: code }],
    language: 'javascript',
    events: [],
  });
  assert.equal(res.timeComplexity.bigO, 'O(n²)');
  assert.ok(res.calculationSteps.some((s) => s.formula.includes('n²')));
});
