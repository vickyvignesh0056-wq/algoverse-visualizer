import type { DetectedInput, SupportedLanguage } from '../../shared/schema';

export interface SavedProgramInputs {
  fieldValues: Record<string, string>;
  extraStdinText: string;
  updatedAt: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

const STORAGE_PREFIX = 'algoverse_saved_inputs_v1:';

function normalizeSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

/**
 * Generates a stable key for a program's inputs so small code edits
 * (like fixing a loop or print statement) still preserve the user's previously entered inputs.
 */
export function buildProgramInputKey(
  language: SupportedLanguage,
  programTitle: string,
  detectedInputs: DetectedInput[]
): string {
  const titlePart = normalizeSegment(programTitle) || 'untitled';
  const schemaPart =
    detectedInputs.length > 0
      ? detectedInputs.map((d) => `${normalizeSegment(d.label)}_${d.dataType}`).join('|')
      : 'manual';
  return `${STORAGE_PREFIX}${language}:${titlePart}:${schemaPart}`;
}

/**
 * Maps detected inputs to stable field identifiers (by index + normalized label)
 * so shifting a line number during code editing does not break saved values.
 */
export function getStableInputSlotKey(input: DetectedInput, index: number): string {
  const norm = normalizeSegment(input.label) || `input_${index + 1}`;
  return `${index}:${norm}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage blocked
  }
  return null;
}

export function loadSavedProgramInputs(
  storageKey: string,
  storage: StorageLike | null = getDefaultStorage()
): SavedProgramInputs | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProgramInputs>;
    if (!parsed || typeof parsed !== 'object') return null;
    const fieldValues: Record<string, string> = {};
    if (parsed.fieldValues && typeof parsed.fieldValues === 'object') {
      for (const [k, v] of Object.entries(parsed.fieldValues)) {
        if (typeof v === 'string') fieldValues[k] = v;
      }
    }
    return {
      fieldValues,
      extraStdinText: typeof parsed.extraStdinText === 'string' ? parsed.extraStdinText : '',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveProgramInputs(
  storageKey: string,
  fieldValues: Record<string, string>,
  extraStdinText: string,
  storage: StorageLike | null = getDefaultStorage()
): SavedProgramInputs {
  const payload: SavedProgramInputs = {
    fieldValues: { ...fieldValues },
    extraStdinText,
    updatedAt: Date.now(),
  };
  if (storage) {
    try {
      storage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }
  return payload;
}

export function clearSavedProgramInputs(
  storageKey: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    if (storage.removeItem) {
      storage.removeItem(storageKey);
    } else {
      storage.setItem(storageKey, JSON.stringify({ fieldValues: {}, extraStdinText: '', updatedAt: Date.now() }));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Hydrates field values keyed by `DetectedInput.id` from a saved slot-keyed payload.
 */
export function hydrateFieldValuesForDetectedInputs(
  detectedInputs: DetectedInput[],
  saved: SavedProgramInputs | null
): Record<string, string> {
  if (!saved) return {};
  const result: Record<string, string> = {};
  detectedInputs.forEach((inp, idx) => {
    const slotKey = getStableInputSlotKey(inp, idx);
    if (slotKey in saved.fieldValues) {
      result[inp.id] = saved.fieldValues[slotKey];
    } else if (inp.id in saved.fieldValues) {
      result[inp.id] = saved.fieldValues[inp.id];
    }
  });
  return result;
}

/**
 * Converts UI field values keyed by `DetectedInput.id` into stable slot-keyed storage values.
 */
export function serializeFieldValuesForStorage(
  detectedInputs: DetectedInput[],
  uiFieldValues: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  detectedInputs.forEach((inp, idx) => {
    const slotKey = getStableInputSlotKey(inp, idx);
    const val = uiFieldValues[inp.id];
    if (val !== undefined) {
      out[slotKey] = val;
    }
  });
  return out;
}

/**
 * Builds the exact ordered STDIN line queue to send to the backend runner.
 * - Combines structured detected input fields (in program order)
 * - Appends any extra/dynamic lines from `extraStdinText` (useful for inputs inside loops)
 * - Stops at the first completely blank structured field so interactive STDIN_WAIT can still kick in if desired.
 */
export function resolveExecutionStdin(
  detectedInputs: DetectedInput[],
  uiFieldValues: Record<string, string>,
  extraStdinText: string
): string[] {
  const extraLines = extraStdinText
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

  if (detectedInputs.length === 0) {
    return extraLines;
  }

  const ordered: string[] = [];
  for (const inp of detectedInputs) {
    const raw = (uiFieldValues[inp.id] ?? '').trimEnd();
    if (raw.length > 0) {
      ordered.push(raw);
    } else {
      break;
    }
  }

  if (ordered.length === detectedInputs.length && extraLines.length > 0) {
    return [...ordered, ...extraLines];
  }
  if (ordered.length === 0 && extraLines.length > 0) {
    return extraLines;
  }
  return ordered;
}

/**
 * Records interactively typed STDIN values back into the saved slot structure
 * so the user's next Run automatically pre-fills them as defaults.
 */
export function mergeInteractiveStdinIntoSaved(
  detectedInputs: DetectedInput[],
  stdinValues: string[]
): { uiFieldValues: Record<string, string>; extraStdinText: string } {
  const uiFieldValues: Record<string, string> = {};
  const extra: string[] = [];

  stdinValues.forEach((val, idx) => {
    if (idx < detectedInputs.length) {
      uiFieldValues[detectedInputs[idx].id] = val;
    } else {
      extra.push(val);
    }
  });

  return {
    uiFieldValues,
    extraStdinText: extra.join('\n'),
  };
}
