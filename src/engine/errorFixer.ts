import type { SupportedLanguage } from '../../shared/schema';

export interface ErrorDiagnosis {
  title: string;
  cause: string;
  suggestion: string;
  fixedCode: string | null;
  summaryOfChanges: string[];
}

/**
 * Attempts to fix the classic Linked List QuickSort bug where `sort(head, pivot)`
 * passes `pivot` itself instead of the node *before* `pivot`, causing infinite recursion
 * whenever `pivot` ends up as the largest element in `[head..pivot]`.
 */
function tryFixLinkedListQuickSort(
  sourceCode: string,
  language: SupportedLanguage
): ErrorDiagnosis | null {
  if (language === 'java' || language === 'cpp' || language === 'c') {
    const hasPartition = /\bpartition\s*\(/.test(sourceCode);
    const sortCallMatch = sourceCode.match(/\bsort\s*\(\s*head\s*,\s*pivot\s*\)\s*;/);
    if (hasPartition && sortCallMatch) {
      let fixed = sourceCode;

      // 1. Replace unsafe base case if needed
      fixed = fixed.replace(
        /if\s*\(\s*head\s*==\s*null\s*\|\|\s*head\s*==\s*end\s*\)/,
        'if (head == null || end == null || head == end || head == end.next)'
      );
      fixed = fixed.replace(
        /if\s*\(\s*head\s*==\s*nullptr\s*\|\|\s*head\s*==\s*end\s*\)/,
        'if (head == nullptr || end == nullptr || head == end || head == end->next)'
      );

      // 2. Replace recursive calls sort(head, pivot); sort(pivot.next, end);
      const isJava = language === 'java';
      const nullLit = isJava ? 'null' : language === 'cpp' ? 'nullptr' : 'NULL';
      const arrow = isJava ? '.' : '->';
      const nodeType = isJava ? 'Node' : 'Node*';
      const staticPrefix = isJava ? 'static ' : '';

      const helperMethod =
        `\n    ${staticPrefix}${nodeType} getPrev(${nodeType} head, ${nodeType} target) {\n` +
        `        ${nodeType} prev = ${nullLit};\n` +
        `        while (head != ${nullLit} && head != target) {\n` +
        `            prev = head;\n` +
        `            head = head${arrow}next;\n` +
        `        }\n` +
        `        return prev;\n` +
        `    }\n`;

      const replacementCalls =
        `${nodeType} prev = getPrev(head, pivot);\n` +
        `        if (prev != ${nullLit}) {\n` +
        `            sort(head, prev);\n` +
        `        }\n` +
        `        if (pivot != ${nullLit} && pivot != end) {\n` +
        `            sort(pivot${arrow}next, end);\n` +
        `        }`;

      fixed = fixed.replace(
        /\bsort\s*\(\s*head\s*,\s*pivot\s*\)\s*;\s*\n?\s*\bsort\s*\(\s*pivot(?:\.|->)next\s*,\s*end\s*\)\s*;/,
        replacementCalls
      );

      // Inject getPrev right before `sort(` if not already present in original source
      if (!/\bgetPrev\s*\(/.test(sourceCode)) {
        fixed = fixed.replace(
          /([ \t]*(?:(?:public|private|protected)\s+)?(?:static\s+)?void\s+sort\s*\()/,
          `${helperMethod}\n$1`
        );
      }

      if (fixed !== sourceCode) {
        return {
          title: 'Infinite Recursion in Linked List QuickSort',
          cause:
            'Calling sort(head, pivot) includes the pivot node itself in the left partition. When pivot is already the largest element in that range, partition(head, pivot) returns the same pivot node again forever, causing a StackOverflowError.',
          suggestion:
            'Pass the node immediately BEFORE pivot (prev) to the left recursive call sort(head, prev), and only recurse right when pivot != end.',
          fixedCode: fixed,
          summaryOfChanges: [
            'Added getPrev(head, pivot) to find the node strictly before pivot.',
            'Changed sort(head, pivot) to sort(head, prev) when prev != null.',
            'Guarded right recursion with if (pivot != null && pivot != end) and tightened base case.',
          ],
        };
      }
    }
  }

  return null;
}

/**
 * Attempts to fix a classic Linked List loop bug where `else { tail.next = curr; }`
 * forgets to advance `tail` and `curr`, causing an infinite loop / Step Limit Reached.
 */
function tryFixLinkedListInfiniteLoop(
  sourceCode: string,
  errorMessage: string
): ErrorDiagnosis | null {
  if (!/step limit|infinite loop|timeout/i.test(errorMessage)) return null;

  const missingAdvanceRe =
    /else\s*\{\s*tail(?:\.|->)next\s*=\s*curr\s*;\s*\}/;
  if (missingAdvanceRe.test(sourceCode)) {
    const isCpp = sourceCode.includes('->');
    const arrow = isCpp ? '->' : '.';
    let fixed = sourceCode.replace(
      missingAdvanceRe,
      `else {\n                    tail${arrow}next = curr;\n                    tail = tail${arrow}next;\n                    curr = curr${arrow}next;\n                }`
    );
    // Also terminate tail.next = null after loop if return dummy.next exists
    const nullLit = isCpp ? 'nullptr' : 'null';
    fixed = fixed.replace(
      /(\}\s*\n\s*return\s+\w+(?:\.|->)next\s*;)/,
      `}\n            if (curr != ${nullLit}) { tail${arrow}next = curr; tail = tail${arrow}next; }\n            tail${arrow}next = ${nullLit};\n            return dummy${arrow}next;`.replace(
        'dummy',
        (sourceCode.match(/return\s+(\w+)(?:\.|->)next/)?.[1] ?? 'dummy')
      )
    );
    return {
      title: 'Infinite Loop: Missing Pointer Advance',
      cause:
        'Inside the else branch, tail.next = curr never advances curr or tail, so the while condition stays true forever.',
      suggestion:
        'Advance both tail = tail.next and curr = curr.next inside the else branch, and terminate tail.next = null after the loop.',
      fixedCode: fixed,
      summaryOfChanges: [
        'Added tail = tail.next and curr = curr.next inside the else branch.',
        'Attached remaining last node and terminated tail.next = null before returning.',
      ],
    };
  }

  return null;
}

/**
 * Attempts to fix missing closing braces or missing semicolons in Java/C/C++ syntax errors.
 */
function tryFixSyntaxError(
  sourceCode: string,
  errorMessage: string,
  language: SupportedLanguage
): ErrorDiagnosis | null {
  if (language === 'python') return null;

  // Missing semicolon on a specific line
  const semiMatch = errorMessage.match(/expected\s+['"]?;['"]?|missing\s+semicolon/i);
  const lineMatch = errorMessage.match(/:(\d+)/);
  if (semiMatch && lineMatch) {
    const lineNum = Number(lineMatch[1]);
    const lines = sourceCode.split('\n');
    const idx = Math.max(0, Math.min(lines.length - 1, lineNum - 1));
    const targetIdx = idx > 0 && lines[idx].trim() === '' ? idx - 1 : idx;
    const prevIdx = targetIdx > 0 && !lines[targetIdx - 1].trim().endsWith(';') && !lines[targetIdx - 1].trim().endsWith('{') && !lines[targetIdx - 1].trim().endsWith('}') ? targetIdx - 1 : targetIdx;
    if (lines[prevIdx] && !lines[prevIdx].trim().endsWith(';')) {
      const updated = [...lines];
      updated[prevIdx] = `${updated[prevIdx]};`;
      return {
        title: `Syntax Error: Missing Semicolon (Line ${prevIdx + 1})`,
        cause: errorMessage.trim(),
        suggestion: `Add a semicolon (;) at the end of line ${prevIdx + 1}.`,
        fixedCode: updated.join('\n'),
        summaryOfChanges: [`Inserted missing ';' at line ${prevIdx + 1}.`],
      };
    }
  }

  // Unmatched braces (extra '}' or missing '}')
  const opens = (sourceCode.match(/\{/g) || []).length;
  const closes = (sourceCode.match(/\}/g) || []).length;
  if (opens > closes && /syntax|expected|eof|brace/i.test(errorMessage)) {
    const missing = opens - closes;
    const fixed = `${sourceCode.trimEnd()}\n${'}\n'.repeat(missing)}`;
    return {
      title: `Syntax Error: Missing ${missing} Closing Brace${missing > 1 ? 's' : ''}`,
      cause: `Your code has ${opens} opening '{' braces but only ${closes} closing '}' braces.`,
      suggestion: `Add ${missing} closing '}' brace${missing > 1 ? 's' : ''} at the end of the file.`,
      fixedCode: fixed,
      summaryOfChanges: [`Appended ${missing} missing closing '}' brace${missing > 1 ? 's' : ''}.`],
    };
  }

  return null;
}

export function isTransportOrProtocolError(errorMessage: string): boolean {
  return /invalid websocket message|malformed websocket|websocket connection|failed to process websocket|protocol error/i.test(
    errorMessage
  );
}

/**
 * Diagnoses a compilation or runtime error from the user's code and produces
 * an explanation plus an actionable auto-corrected version whenever safely possible.
 * Returns null for internal WebSocket/transport/protocol errors so they are never
 * misclassified as user syntax/code bugs.
 */
export function diagnoseAndFixCode(
  sourceCode: string,
  errorMessage: string,
  language: SupportedLanguage
): ErrorDiagnosis | null {
  const err = errorMessage.trim();
  if (!err || isTransportOrProtocolError(err)) return null;

  // 1. Specific high-confidence auto-fixes
  const qsFix = tryFixLinkedListQuickSort(sourceCode, language);
  if (qsFix && /StackOverflow|recursion|step limit/i.test(err)) {
    return qsFix;
  }

  const llLoopFix = tryFixLinkedListInfiniteLoop(sourceCode, err);
  if (llLoopFix) {
    return llLoopFix;
  }

  const syntaxFix = tryFixSyntaxError(sourceCode, err, language);
  if (syntaxFix) {
    return syntaxFix;
  }

  // 2. General diagnostic fallbacks (clear cause + concrete guidance)
  if (/StackOverflowError|RecursionError|maximum recursion depth/i.test(err)) {
    return {
      title: 'Infinite Recursion (Stack Overflow)',
      cause: err,
      suggestion:
        'Check your base case and make sure every recursive call moves strictly closer to the base case (for example, excluding the pivot node or decrementing the range).',
      fixedCode: null,
      summaryOfChanges: [],
    };
  }

  if (/NullPointerException|NoneType|Cannot read properties of null|Segmentation fault/i.test(err)) {
    return {
      title: 'Null Reference Access',
      cause: err,
      suggestion:
        'Check that a node or object reference is not null before accessing its fields (e.g., add `if (node == null) return;` or check `curr != null && curr.next != null`).',
      fixedCode: null,
      summaryOfChanges: [],
    };
  }

  if (/step limit|infinite loop|timed out|timeout/i.test(err)) {
    return {
      title: 'Infinite Loop Detected',
      cause: err,
      suggestion:
        'Verify that your loop variable or pointer (e.g., `i++`, `curr = curr.next`, `left++`, `right--`) advances on every branch so the loop condition eventually becomes false.',
      fixedCode: null,
      summaryOfChanges: [],
    };
  }

  if (/ZeroDivision|division by zero|ArithmeticException/i.test(err)) {
    return {
      title: 'Division by Zero',
      cause: err,
      suggestion: 'Guard the divisor before dividing (e.g., `if (divisor != 0)`).',
      fixedCode: null,
      summaryOfChanges: [],
    };
  }

  if (/IndexOutOfBounds|IndexError|out of bounds/i.test(err)) {
    return {
      title: 'Array Index Out of Bounds',
      cause: err,
      suggestion:
        'Ensure array indices stay within `0 <= index < length` (for loops usually use `< arr.length`, not `<= arr.length`).',
      fixedCode: null,
      summaryOfChanges: [],
    };
  }

  return {
    title: 'Execution / Syntax Error',
    cause: err,
    suggestion: 'Review the error line above, fix the syntax or logic issue, and click Run Visualization again.',
    fixedCode: null,
    summaryOfChanges: [],
  };
}
