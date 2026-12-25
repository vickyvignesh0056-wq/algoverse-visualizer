import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStartExecutionMessage,
  parseClientWsMessage,
  sanitizeExecutionLimits,
} from './schema';

test('buildStartExecutionMessage produces valid START_EXECUTION payload even with out-of-range limits and long title', () => {
  const payload = buildStartExecutionMessage({
    programTitle: 'Very Long Title '.repeat(20),
    language: 'java',
    files: [{ name: 'Main.java', content: 'class Solution { int f() { return 1; } }' }],
    entryFile: 'Main.java',
    prefilledInputs: ['10', '20'],
    stepIntoLibrary: false,
    limits: {
      maxSteps: 999_999,
      cpuTimeoutMs: Number.NaN,
      inputTimeoutMs: 500,
      memoryLimitMb: 4096,
    },
  });

  const parsed = parseClientWsMessage(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.type, 'START_EXECUTION');
    assert.equal(parsed.data.limits?.maxSteps, 20_000);
    assert.equal(parsed.data.limits?.cpuTimeoutMs, 10_000);
    assert.equal(parsed.data.limits?.inputTimeoutMs, 5000);
    assert.equal(parsed.data.limits?.memoryLimitMb, 512);
    assert.ok((parsed.data.programTitle?.length ?? 0) <= 120);
  }
});

test('parseClientWsMessage handles Buffer, ArrayBuffer, double-stringified JSON, and returns descriptive errors on bad schema', () => {
  const validObj = {
    type: 'START_EXECUTION',
    language: 'python',
    files: [{ name: 'main.py', content: 'print(1)' }],
    entryFile: 'main.py',
    limits: { maxSteps: 50_000, cpuTimeoutMs: null },
  };

  // Buffer payload with out-of-range/null limits still clamps and validates cleanly
  const fromBuf = parseClientWsMessage(Buffer.from(JSON.stringify(validObj), 'utf-8'));
  assert.equal(fromBuf.ok, true);
  if (fromBuf.ok && fromBuf.data.type === 'START_EXECUTION') {
    assert.equal(fromBuf.data.limits?.maxSteps, 20_000);
    assert.equal(fromBuf.data.limits?.cpuTimeoutMs, 10_000);
  }

  // ArrayBuffer payload
  const encoded = new TextEncoder().encode(JSON.stringify(validObj));
  const fromAb = parseClientWsMessage(encoded.buffer);
  assert.equal(fromAb.ok, true);

  // Double-stringified JSON payload
  const doubleStr = parseClientWsMessage(JSON.stringify(JSON.stringify(validObj)));
  assert.equal(doubleStr.ok, true);

  // Truly malformed JSON returns invalid_json with descriptive message
  const badJson = parseClientWsMessage('{not json');
  assert.equal(badJson.ok, false);
  if (!badJson.ok) {
    assert.equal(badJson.reason, 'invalid_json');
    assert.match(badJson.message, /Malformed WebSocket JSON/i);
  }

  // Missing type discriminator returns schema_mismatch with field path details
  const missingType = parseClientWsMessage(JSON.stringify({ code: 'print(1)' }));
  assert.equal(missingType.ok, false);
  if (!missingType.ok) {
    assert.equal(missingType.reason, 'schema_mismatch');
    assert.ok((missingType.issues?.length ?? 0) > 0);
  }
});

test('sanitizeExecutionLimits handles NaN, null, strings, and floats cleanly', () => {
  const clean = sanitizeExecutionLimits({
    maxSteps: '2500' as unknown as number,
    cpuTimeoutMs: 1234.6,
    inputTimeoutMs: null as unknown as number,
    memoryLimitMb: undefined,
  });
  assert.deepEqual(clean, {
    maxSteps: 2500,
    cpuTimeoutMs: 1235,
    inputTimeoutMs: 120_000,
    memoryLimitMb: 256,
  });
});
