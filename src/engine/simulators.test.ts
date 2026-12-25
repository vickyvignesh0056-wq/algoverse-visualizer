import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBstFromValues,
  generateGraphSteps,
  generateHanoiSteps,
  generateKnapsackSteps,
  generateSearchSteps,
  generateSortSteps,
  generateTreeTraversalSteps,
  type SearchAlgo,
  type SortAlgo,
} from './algorithmGenerators';
import {
  computeBankers,
  runCpuScheduling,
  runDiskScheduling,
  runPageReplacement,
} from './osSimulators';

test('All 9 sorting algorithms sort arbitrary integer arrays accurately', () => {
  const input = [38, 19, 45, 12, 27, 8, 33];
  const expected = [...input].sort((a, b) => a - b);
  const algos: SortAlgo[] = [
    'bubble',
    'selection',
    'insertion',
    'merge',
    'quick',
    'heap',
    'shell',
    'counting',
    'radix',
  ];

  for (const algo of algos) {
    const steps = generateSortSteps(input, algo);
    assert.ok(steps.length >= 2, `${algo} should produce steps`);
    assert.deepEqual(steps[steps.length - 1].array, expected, `${algo} final sorted output`);
  }
});

test('All 4 searching algorithms locate targets accurately', () => {
  const input = [12, 24, 31, 45, 58, 63, 79, 91];
  const algos: SearchAlgo[] = ['linear', 'binary', 'jump', 'interpolation'];

  for (const algo of algos) {
    const found = generateSearchSteps(input, 63, algo);
    assert.equal(found[found.length - 1].foundIndex, 5, `${algo} should find 63 at index 5`);

    const missing = generateSearchSteps(input, 50, algo);
    assert.equal(missing[missing.length - 1].foundIndex, null, `${algo} should return null for 50`);
  }
});

test('Graph algorithms produce accurate Dijkstra shortest paths, Prim MST, and BFS order', () => {
  const dijkstra = generateGraphSteps('dijkstra', 'A');
  const finalDist = dijkstra[dijkstra.length - 1].distances;
  assert.equal(finalDist.A, 0);
  assert.equal(finalDist.C, 2);
  assert.equal(finalDist.B, 3); // A->C(2)->B(1)
  assert.equal(finalDist.D, 5); // A->C(2)->D(3)
  assert.equal(finalDist.E, 7); // A->C(2)->D(3)->E(2)
  assert.equal(finalDist.F, 9); // A->C->D->E->F(2)

  const prim = generateGraphSteps('prim', 'A');
  assert.equal(prim[prim.length - 1].distances.MST_Weight, 10); // 2+1+3+2+2

  const topo = generateGraphSteps('toposort', 'A');
  assert.equal(topo[topo.length - 1].order.length, 6);
  assert.equal(topo[topo.length - 1].order[0], 'A');
});

test('Tree traversals, Tower of Hanoi, and 0/1 Knapsack DP compute exact results', () => {
  const root = buildBstFromValues([40, 20, 60, 10, 30, 50, 70]);
  const inorder = generateTreeTraversalSteps(root, 'inorder');
  assert.deepEqual(inorder[inorder.length - 1].visited, [10, 20, 30, 40, 50, 60, 70]);

  const hanoi = generateHanoiSteps(3);
  assert.equal(hanoi.length, 8); // 2^3 - 1 moves + initial state
  assert.deepEqual(hanoi[hanoi.length - 1].pegs[2], [3, 2, 1]);

  const ks = generateKnapsackSteps([1, 3, 4, 5], [1, 4, 5, 7], 7);
  const lastTable = ks[ks.length - 1].table;
  assert.equal(lastTable[4][7], 9); // items w=3(v=4) + w=4(v=5) = 9
});

test('OS Simulators compute SRTF, Priority, Banker safe state, LRU paging, and SCAN disk seek', () => {
  const procs = [
    { id: 'P1', arrival: 0, burst: 6, priority: 2 },
    { id: 'P2', arrival: 1, burst: 2, priority: 1 },
    { id: 'P3', arrival: 2, burst: 4, priority: 3 },
  ];
  const srtf = runCpuScheduling(procs, 'SRTF', 2);
  assert.equal(srtf.results.find((p) => p.id === 'P2')?.completion, 3);
  assert.equal(srtf.results.find((p) => p.id === 'P3')?.completion, 7);
  assert.equal(srtf.results.find((p) => p.id === 'P1')?.completion, 12);

  const prio = runCpuScheduling(procs, 'PRIORITY', 2);
  assert.equal(prio.results.find((p) => p.id === 'P1')?.completion, 6);
  assert.equal(prio.results.find((p) => p.id === 'P2')?.completion, 8);

  const bankersSafe = computeBankers(
    [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
    [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]],
    [3, 3, 2]
  );
  assert.equal(bankersSafe.safe, true);
  assert.equal(bankersSafe.sequence.length, 5);

  const bankersUnsafe = computeBankers(
    [[0, 1, 0], [2, 0, 0], [3, 0, 2]],
    [[7, 5, 3], [3, 2, 2], [9, 0, 2]],
    [3, 3, 2]
  );
  assert.equal(bankersUnsafe.safe, false);

  const lru = runPageReplacement([7, 0, 1, 2, 0, 3, 0, 4], 3, 'LRU');
  assert.equal(lru.faults, 6);

  const scan = runDiskScheduling([98, 183, 37, 122, 14, 124, 65, 67], 53, 'SCAN', 199);
  assert.equal(scan.totalSeek, 199 - 53 + (199 - 14)); // 146 + 185 = 331
});
