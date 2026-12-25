import type { ExecutionEvent, SupportedLanguage } from './schema';

const PYTHON_STDLIB_PATTERNS = [
  /^<frozen\s/i,
  /^<string>$/i,
  /^<stdin>$/i,
  /\/lib\/python\d+\.\d+\//i,
  /\\lib\\python\d+\.\d+\\/i,
  /\/site-packages\//i,
  /\/dist-packages\//i,
  /\/usr\/lib\/python/i,
  /\/importlib\//i,
  /tracer\.py$/i,
];

const JAVA_STDLIB_PREFIXES = [
  'java.',
  'javax.',
  'jdk.',
  'sun.',
  'com.sun.',
  'org.ietf.',
  'org.omg.',
  'org.w3c.',
  'org.xml.',
  'org.jcp.',
];

const C_CPP_STDLIB_PATTERNS = [
  /^\/usr\/include\//,
  /^\/usr\/lib\//,
  /^\/lib\//,
  /^\/usr\/local\/include\//,
  /\/bits\//,
  /\/c\+\+\/\d+\//,
  /^__libc_/,
  /^_start$/,
  /^std::/,
  /__algoverse_/,
];

/**
 * Determines whether a frame / file belongs to standard library, third-party
 * dependencies, or internal debugger runtime rather than user source code.
 */
export function isLibraryFrame(
  language: SupportedLanguage,
  filePath: string,
  symbolOrClass?: string,
  userFiles?: Set<string>
): boolean {
  const normalized = filePath.replace(/\\/g, '/').trim();
  const baseName = normalized.split('/').pop() || normalized;

  // Synthesized Auto-Example Driver boilerplate frames are hidden during normal stepping
  // (stdout, stderr, exceptions, and EXIT are still preserved by filterTraceEvents).
  if (baseName.startsWith('__AutoExampleDriver')) {
    return true;
  }

  // Explicitly user-provided files are never filtered as library code
  if (userFiles && (userFiles.has(normalized) || userFiles.has(baseName))) {
    return false;
  }

  switch (language) {
    case 'python': {
      return PYTHON_STDLIB_PATTERNS.some((re) => re.test(normalized));
    }
    case 'java': {
      const target = symbolOrClass || normalized;
      if (JAVA_STDLIB_PREFIXES.some((prefix) => target.startsWith(prefix))) {
        return true;
      }
      if (/^java\/|^javax\/|^jdk\/|^sun\//i.test(normalized)) {
        return true;
      }
      return false;
    }
    case 'c':
    case 'cpp': {
      if (C_CPP_STDLIB_PATTERNS.some((re) => re.test(normalized))) {
        return true;
      }
      if (symbolOrClass && C_CPP_STDLIB_PATTERNS.some((re) => re.test(symbolOrClass))) {
        return true;
      }
      return false;
    }
    case 'javascript': {
      return /^node:|^internal\/|\/node_modules\//i.test(normalized);
    }
  }
}

/**
 * Filters trace events according to "Step Into Library Code" preference.
 * Never silently discards EXCEPTION, STDIN_WAIT, STDOUT, STDERR, or EXIT events.
 */
export function filterTraceEvents(
  events: ExecutionEvent[],
  language: SupportedLanguage,
  stepIntoLibrary: boolean,
  userFileNames: string[]
): ExecutionEvent[] {
  if (stepIntoLibrary) {
    return events;
  }
  const userSet = new Set(userFileNames.map((f) => f.replace(/\\/g, '/')));

  return events.filter((ev) => {
    const baseName = ev.file.replace(/\\/g, '/').trim().split('/').pop() || ev.file;
    if (baseName.startsWith('__AutoExampleDriver')) {
      // Preserve runtime errors and STDIN waits; stdout/stderr is already captured before filtering
      return ev.eventType === 'EXCEPTION' || ev.eventType === 'STDIN_WAIT';
    }

    // Always preserve critical user-facing events
    if (
      ev.eventType === 'EXCEPTION' ||
      ev.eventType === 'STDIN_WAIT' ||
      ev.eventType === 'EXIT' ||
      ev.stdoutDelta.length > 0 ||
      ev.stderrDelta.length > 0
    ) {
      return true;
    }

    if (ev.isLibraryFrame === true) {
      return false;
    }

    const topFrame = ev.callStack[ev.callStack.length - 1];
    const lib = isLibraryFrame(
      language,
      ev.file,
      topFrame?.functionName,
      userSet
    );
    return !lib;
  });
}
