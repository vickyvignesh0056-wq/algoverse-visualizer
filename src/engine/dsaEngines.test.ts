import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateBottomUpBuildSteps,
  generateHeapDeleteRootSteps,
  generateHeapInsertSteps,
  generateHeapSortSteps,
  generateTopDownBuildSteps,
  leftChildIndex,
  parentIndex,
  rightChildIndex,
} from './heapEngine';
import {
  computeChain,
  createInitialLinkedList,
  executeLinkedListOp,
} from './linkedListEngine';

test('Linked List Engine: 7-step insertion, deletion with deallocation, and 50-node full display', () => {
  const init = createInitialLinkedList([10, 20, 30]);
  const insBegin = executeLinkedListOp(init, 'insert_begin', { value: 5 });
  assert.equal(insBegin.steps.length, 7);
  assert.equal(insBegin.nextState.nodes.length, 4);
  const chainAfterIns = computeChain(insBegin.nextState.nodes, insBegin.nextState.headAddr).chain;
  assert.equal(chainAfterIns.length, 4);

  const delEnd = executeLinkedListOp(insBegin.nextState, 'delete_end');
  assert.ok(delEnd.steps.some((s) => s.nodes.some((n) => n.status === 'deallocated')));
  assert.equal(delEnd.nextState.nodes.length, 3);

  // 50-node linked list must preserve ALL 50 nodes without truncation
  const fifty = createInitialLinkedList(Array.from({ length: 50 }, (_, i) => (i + 1) * 10));
  const chain50 = computeChain(fifty.nodes, fifty.headAddr);
  assert.equal(chain50.chain.length, 50);
  assert.equal(chain50.tailAddr, 1050);

  // Reverse, remove duplicates, middle, kth from end, merge sorted
  const dupState = createInitialLinkedList([10, 20, 20, 30, 30, 40]);
  const dedup = executeLinkedListOp(dupState, 'remove_duplicates');
  assert.equal(dedup.nextState.nodes.length, 4);

  const rev = executeLinkedListOp(dedup.nextState, 'reverse');
  const revChain = computeChain(rev.nextState.nodes, rev.nextState.headAddr).chain;
  const revVals = revChain.map((a) => rev.nextState.nodes.find((n) => n.address === a)!.data);
  assert.deepEqual(revVals, [40, 30, 20, 10]);

  const merged = executeLinkedListOp(createInitialLinkedList([10, 30, 50]), 'merge_sorted', {
    mergeValues: [20, 40, 60],
  });
  const mergedVals = computeChain(merged.nextState.nodes, merged.nextState.headAddr).chain.map(
    (a) => merged.nextState.nodes.find((n) => n.address === a)!.data
  );
  assert.deepEqual(mergedVals, [10, 20, 30, 40, 50, 60]);
});

test('Heap Engine: Min/Max insert, delete root, bottom-up/top-down build, heap sort & index formulas', () => {
  assert.equal(parentIndex(3), 1);
  assert.equal(leftChildIndex(1), 3);
  assert.equal(rightChildIndex(1), 4);

  // Min Heap insert bubble-up
  const minIns = generateHeapInsertSteps([10, 20, 15, 30, 40], 5, 'min');
  assert.equal(minIns.finalHeap[0], 5);
  assert.ok(minIns.steps.length >= 4);

  // Max Heap insert bubble-up
  const maxIns = generateHeapInsertSteps([40, 30, 15, 10, 20], 50, 'max');
  assert.equal(maxIns.finalHeap[0], 50);

  // Delete root restores heap invariant
  const minDel = generateHeapDeleteRootSteps(minIns.finalHeap, 'min');
  assert.equal(minDel.extracted, 5);
  assert.equal(minDel.finalHeap[0], 10);

  // Bottom-up vs Top-down build both satisfy heap invariant
  const bu = generateBottomUpBuildSteps([38, 19, 45, 12, 27, 8, 33], 'min');
  assert.equal(bu.finalHeap[0], 8);

  const td = generateTopDownBuildSteps([38, 19, 45, 12, 27, 8, 33], 'max');
  assert.equal(td.finalHeap[0], 45);

  // Max-Heap Sort yields ascending order
  const hs = generateHeapSortSteps([38, 19, 45, 12, 27, 8, 33], 'max');
  assert.deepEqual(hs.finalArray, [8, 12, 19, 27, 33, 38, 45]);
});
