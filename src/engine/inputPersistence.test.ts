import test from 'node:test';
import assert from 'node:assert/strict';
import type { DetectedInput } from '../../shared/schema';
import {
  buildProgramInputKey,
  hydrateFieldValuesForDetectedInputs,
  loadSavedProgramInputs,
  mergeInteractiveStdinIntoSaved,
  resolveExecutionStdin,
  saveProgramInputs,
  serializeFieldValuesForStorage,
  type StorageLike,
} from './inputPersistence';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const SAMPLE_INPUTS: DetectedInput[] = [
  {
    id: 'main.py:2:1',
    file: 'main.py',
    line: 2,
    label: 'Enter number of scores',
    dataType: 'int',
    promptText: 'Enter number of scores',
    statement: 'count = int(input("Enter number of scores"))',
    isDynamic: false,
  },
  {
    id: 'main.py:3:2',
    file: 'main.py',
    line: 3,
    label: 'Enter space-separated integers',
    dataType: 'string',
    promptText: 'Enter space-separated integers',
    statement: 'raw = input("Enter space-separated integers")',
    isDynamic: false,
  },
];

test('inputPersistence saves and reloads previous inputs even when line numbers shift', () => {
  const storage = createMemoryStorage();
  const key = buildProgramInputKey('python', 'Score Analyzer', SAMPLE_INPUTS);

  const serialized = serializeFieldValuesForStorage(SAMPLE_INPUTS, {
    'main.py:2:1': '3',
    'main.py:3:2': '10 20 30',
  });
  saveProgramInputs(key, serialized, '', storage);

  // User inserts blank lines at top of file, shifting line numbers from 2,3 to 5,6
  const shiftedInputs: DetectedInput[] = [
    { ...SAMPLE_INPUTS[0], id: 'main.py:5:1', line: 5 },
    { ...SAMPLE_INPUTS[1], id: 'main.py:6:2', line: 6 },
  ];
  const keyAfterShift = buildProgramInputKey('python', 'Score Analyzer', shiftedInputs);
  assert.equal(keyAfterShift, key);

  const loaded = loadSavedProgramInputs(keyAfterShift, storage);
  assert.ok(loaded);
  const hydrated = hydrateFieldValuesForDetectedInputs(shiftedInputs, loaded);
  assert.equal(hydrated['main.py:5:1'], '3');
  assert.equal(hydrated['main.py:6:2'], '10 20 30');
});

test('resolveExecutionStdin produces ordered lines and supports editing one value', () => {
  const lines = resolveExecutionStdin(
    SAMPLE_INPUTS,
    { 'main.py:2:1': '3', 'main.py:3:2': '10 20 40' },
    ''
  );
  assert.deepEqual(lines, ['3', '10 20 40']);

  // Dynamic loop extra lines appended after structured inputs
  const withExtra = resolveExecutionStdin(
    SAMPLE_INPUTS,
    { 'main.py:2:1': '3', 'main.py:3:2': '10 20 40' },
    '50\n60'
  );
  assert.deepEqual(withExtra, ['3', '10 20 40', '50', '60']);
});

test('mergeInteractiveStdinIntoSaved maps interactive STDIN entries back to detected slots and extra lines', () => {
  const merged = mergeInteractiveStdinIntoSaved(SAMPLE_INPUTS, ['4', '5 10 15 20', '99']);
  assert.equal(merged.uiFieldValues['main.py:2:1'], '4');
  assert.equal(merged.uiFieldValues['main.py:3:2'], '5 10 15 20');
  assert.equal(merged.extraStdinText, '99');
});
