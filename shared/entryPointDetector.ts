import type {
  EntryPointAnalysis,
  EntryPointCandidate,
  SourceFile,
  SupportedLanguage,
} from './schema';

function stripCommentsForScan(code: string, language: SupportedLanguage): string[] {
  const lines = code.split(/\r?\n/);
  if (language === 'python') {
    return lines.map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        const prev = i > 0 ? line[i - 1] : '';
        if (ch === "'" && !inDouble && prev !== '\\') inSingle = !inSingle;
        else if (ch === '"' && !inSingle && prev !== '\\') inDouble = !inDouble;
        else if (ch === '#' && !inSingle && !inDouble) return line.slice(0, i);
      }
      return line;
    });
  }

  let inBlock = false;
  return lines.map((line) => {
    let out = '';
    let i = 0;
    while (i < line.length) {
      if (inBlock) {
        if (line[i] === '*' && line[i + 1] === '/') {
          inBlock = false;
          i += 2;
        } else {
          i++;
        }
      } else {
        if (line[i] === '/' && line[i + 1] === '*') {
          inBlock = true;
          i += 2;
        } else if (line[i] === '/' && line[i + 1] === '/') {
          break;
        } else {
          out += line[i];
          i++;
        }
      }
    }
    return out;
  });
}

function isHeaderFile(name: string): boolean {
  return /\.(h|hpp|hh|hxx)$/i.test(name);
}

function detectPythonEntryPoints(files: SourceFile[]): EntryPointCandidate[] {
  const explicit: EntryPointCandidate[] = [];
  const topLevelExecutable: EntryPointCandidate[] = [];

  for (const file of files) {
    if (!file.name.endsWith('.py') && files.length > 1) continue;
    const lines = stripCommentsForScan(file.content, 'python');

    let foundMainGuard = false;
    let firstExecLine = -1;
    let firstExecStmt = '';

    for (let idx = 0; idx < lines.length; idx++) {
      const raw = lines[idx];
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if (/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(trimmed)) {
        explicit.push({
          file: file.name,
          line: idx + 1,
          signature: trimmed,
          kind: 'explicit_main',
          confidence: 'high',
        });
        foundMainGuard = true;
        break;
      }

      // Check top-level executable statements (not indented, not import/def/class/pass/docstring)
      const isTopLevel = raw.length > 0 && !/^\s/.test(raw);
      if (
        isTopLevel &&
        firstExecLine === -1 &&
        !/^(import\s|from\s|def\s|class\s|@|pass\b|'''|""")/.test(trimmed)
      ) {
        firstExecLine = idx + 1;
        firstExecStmt = trimmed;
      }
    }

    if (!foundMainGuard && firstExecLine !== -1) {
      topLevelExecutable.push({
        file: file.name,
        line: firstExecLine,
        signature: firstExecStmt.slice(0, 64),
        kind: 'top_level_script',
        confidence: 'medium',
      });
    }
  }

  // If any explicit __main__ guards exist, prefer them over imported library modules
  if (explicit.length > 0) {
    return explicit;
  }

  // If multiple files have top-level code, filter out files that are imported by another file
  if (topLevelExecutable.length > 1) {
    const importedModules = new Set<string>();
    for (const file of files) {
      const matches = file.content.matchAll(/^\s*(?:from|import)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gm);
      for (const m of matches) {
        importedModules.add(m[1]);
      }
    }
    const nonImported = topLevelExecutable.filter((c) => {
      const mod = c.file.replace(/\.py$/i, '');
      return !importedModules.has(mod);
    });
    if (nonImported.length > 0) {
      return nonImported;
    }
  }

  return topLevelExecutable;
}

function detectJavaEntryPoints(files: SourceFile[]): EntryPointCandidate[] {
  const candidates: EntryPointCandidate[] = [];
  const mainRegex =
    /\bpublic\s+static\s+void\s+main\s*\(\s*String\s*(?:\[\s*\]|\.\.\.)\s*\w+\s*\)|\bpublic\s+static\s+void\s+main\s*\(\s*String\s+\w+\s*\[\s*\]\s*\)|\bstatic\s+public\s+void\s+main\s*\(/;

  for (const file of files) {
    if (!file.name.endsWith('.java') && files.length > 1) continue;
    const lines = stripCommentsForScan(file.content, 'java');
    for (let idx = 0; idx < lines.length; idx++) {
      if (mainRegex.test(lines[idx])) {
        candidates.push({
          file: file.name,
          line: idx + 1,
          signature: lines[idx].trim().slice(0, 72),
          kind: 'explicit_main',
          confidence: 'high',
        });
        break;
      }
    }
  }
  return candidates;
}

function detectCCppEntryPoints(files: SourceFile[], language: 'c' | 'cpp'): EntryPointCandidate[] {
  const candidates: EntryPointCandidate[] = [];
  const mainRegex = /\b(?:int|signed|auto)\s+main\s*\([^;]*\)(?!\s*;)/;

  for (const file of files) {
    if (isHeaderFile(file.name)) continue;
    const lines = stripCommentsForScan(file.content, language);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (mainRegex.test(line)) {
        candidates.push({
          file: file.name,
          line: idx + 1,
          signature: line.trim().slice(0, 72),
          kind: 'explicit_main',
          confidence: 'high',
        });
        break;
      }
    }
  }
  return candidates;
}

function detectJavaScriptEntryPoints(files: SourceFile[]): EntryPointCandidate[] {
  const candidates: EntryPointCandidate[] = [];
  for (const file of files) {
    if (!/\.(js|mjs|cjs)$/i.test(file.name) && files.length > 1) continue;
    const lines = stripCommentsForScan(file.content, 'javascript');
    for (let idx = 0; idx < lines.length; idx++) {
      const trimmed = lines[idx].trim();
      if (!trimmed) continue;
      if (/^function\s+main\s*\(/.test(trimmed)) {
        candidates.push({
          file: file.name,
          line: idx + 1,
          signature: trimmed.slice(0, 72),
          kind: 'explicit_main',
          confidence: 'high',
        });
        break;
      }
      if (!/^(import\s|export\s)/.test(trimmed)) {
        candidates.push({
          file: file.name,
          line: idx + 1,
          signature: trimmed.slice(0, 64),
          kind: 'top_level_script',
          confidence: 'medium',
        });
        break;
      }
    }
  }
  return candidates;
}

/**
 * Automatically detects valid program entry points across single or multi-file projects.
 * - Exactly 1 candidate -> autoSelected
 * - Multiple candidates -> user chooses via dropdown before execution
 * - 0 candidates -> user chooses via "Select Run File"
 */
export function detectEntryPoints(
  files: SourceFile[],
  language: SupportedLanguage
): EntryPointAnalysis {
  let candidates: EntryPointCandidate[] = [];

  if (language === 'python') {
    candidates = detectPythonEntryPoints(files);
  } else if (language === 'java') {
    candidates = detectJavaEntryPoints(files);
  } else if (language === 'javascript') {
    candidates = detectJavaScriptEntryPoints(files);
  } else {
    candidates = detectCCppEntryPoints(files, language);
  }

  const associatedFiles = files.map((f) => f.name);

  if (candidates.length === 1) {
    return {
      language,
      candidates,
      autoSelected: candidates[0].file,
      status: 'single',
      associatedFiles,
    };
  }
  if (candidates.length > 1) {
    return {
      language,
      candidates,
      autoSelected: null,
      status: 'multiple',
      associatedFiles,
    };
  }
  return {
    language,
    candidates: [],
    autoSelected: null,
    status: 'none',
    associatedFiles,
  };
}
