import { detectEntryPoints } from './entryPointDetector';
import type { SourceFile, SupportedLanguage } from './schema';

export const AUTO_DRIVER_PREFIX = '__AutoExampleDriver';

export interface AutoDriverResult {
  applied: boolean;
  files: SourceFile[];
  entryFile: string;
  description: string | null;
}

interface ParsedMethod {
  className: string | null;
  name: string;
  returnType: string;
  isStatic: boolean;
  isPublic: boolean;
  params: Array<{ type: string; name: string }>;
  order: number;
}

function stripComments(code: string, language: SupportedLanguage): string {
  if (language === 'python') {
    return code
      .split(/\r?\n/)
      .map((line) => line.replace(/#.*$/, ''))
      .join('\n');
  }
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function chooseSampleListValues(methodName: string): number[] {
  const lower = methodName.toLowerCase();
  if (/sort|quick|merge|partition|heap/.test(lower)) {
    return [30, 10, 50, 20, 40];
  }
  if (/dup|unique|remove/.test(lower)) {
    return [10, 20, 20, 30, 30, 40];
  }
  if (/palin/.test(lower)) {
    return [1, 2, 3, 2, 1];
  }
  return [10, 20, 30, 40];
}

function chooseSampleArrayValues(methodName: string): number[] {
  const lower = methodName.toLowerCase();
  if (/twosum|two_sum/.test(lower)) {
    return [2, 7, 11, 15];
  }
  if (/binary|bsearch|search|find/.test(lower)) {
    return [4, 11, 18, 25, 31, 42];
  }
  if (/dup|unique/.test(lower)) {
    return [1, 1, 2, 2, 3, 4];
  }
  return [30, 10, 50, 20, 40];
}

function chooseSampleInt(paramName: string, methodName: string, arrLen = 5): number {
  const p = paramName.toLowerCase();
  const m = methodName.toLowerCase();
  if (/twosum|two_sum/.test(m) && /target|sum|key|val/.test(p)) return 9;
  if (/binary|search|find/.test(m) && /target|key|val|x/.test(p)) return 25;
  if (/^(low|left|start|lo|l)$/.test(p)) return 0;
  if (/^(high|right|end|hi|r)$/.test(p)) return Math.max(0, arrLen - 1);
  if (/^(k|pos|idx|index)$/.test(p)) return 2;
  if (/^(target|key|val|x)$/.test(p)) return 20;
  if (/^(n|size|len|length|count)$/.test(p)) return arrLen;
  return 5;
}

function chooseSampleString(methodName: string): string {
  const m = methodName.toLowerCase();
  if (/palin/.test(m)) return 'racecar';
  if (/paren|bracket|valid/.test(m)) return '()[]{}';
  return 'algoverse';
}

function isListType(typeName: string): boolean {
  return /^(Node|ListNode|SinglyLinkedListNode|DoublyLinkedListNode)\*?$/i.test(typeName.trim());
}

function isTreeType(typeName: string, allCode: string): boolean {
  const clean = typeName.trim().replace(/\*$/, '');
  if (/^TreeNode$/i.test(clean)) return true;
  if (/^Node$/i.test(clean) && /\.(?:left|right)\b|->(?:left|right)\b/.test(allCode)) {
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. JAVA AUTO-EXAMPLE DRIVER
// ---------------------------------------------------------------------------

function extractJavaMethods(code: string): {
  classes: string[];
  methods: ParsedMethod[];
} {
  const clean = stripComments(code, 'java');
  const classes: string[] = [];
  const methods: ParsedMethod[] = [];

  // Track class blocks with brace depth
  let i = 0;
  const len = clean.length;
  let braceDepth = 0;
  const classStack: Array<{ name: string; depth: number }> = [];
  let order = 0;

  while (i < len) {
    const ch = clean[i];
    if (ch === '{') {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      while (classStack.length > 0 && classStack[classStack.length - 1].depth >= braceDepth) {
        classStack.pop();
      }
      i++;
      continue;
    }

    // Match class declaration
    const classMatch = clean
      .slice(i)
      .match(/^(?:(?:public|private|protected|static|final|abstract)\s+)*class\s+([A-Za-z_$][A-Za-z0-9_$]*)[^{]*\{/);
    if (classMatch) {
      const clsName = classMatch[1];
      classes.push(clsName);
      classStack.push({ name: clsName, depth: braceDepth });
      braceDepth++;
      i += classMatch[0].length;
      continue;
    }

    // Match method inside a class (at direct class body depth)
    const activeClass = classStack[classStack.length - 1];
    if (activeClass && braceDepth === activeClass.depth + 1) {
      const methodMatch = clean
        .slice(i)
        .match(
          /^((?:(?:public|private|protected|static|final|synchronized)\s+)*)([A-Za-z_$][A-Za-z0-9_$.<>\[\]]*)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)\s*(?:throws\s+[^{]+)?\{/
        );
      if (methodMatch) {
        const mods = methodMatch[1];
        const retType = methodMatch[2].trim();
        const name = methodMatch[3].trim();
        const rawParams = methodMatch[4].trim();

        const isControlKeyword = /^(if|for|while|switch|catch|return|new|else|class)$/.test(retType) ||
          /^(if|for|while|switch|catch)$/.test(name);

        if (!isControlKeyword && name !== activeClass.name && name !== 'main') {
          const params: Array<{ type: string; name: string }> = [];
          if (rawParams.length > 0) {
            for (const part of rawParams.split(',')) {
              const tokens = part
                .trim()
                .replace(/\bfinal\s+/g, '')
                .split(/\s+/)
                .filter(Boolean);
              if (tokens.length >= 2) {
                let pName = tokens[tokens.length - 1];
                let pType = tokens.slice(0, -1).join(' ');
                if (pName.endsWith('[]')) {
                  pName = pName.slice(0, -2);
                  pType += '[]';
                }
                params.push({ type: pType, name: pName });
              }
            }
          }

          methods.push({
            className: activeClass.name,
            name,
            returnType: retType,
            isStatic: /\bstatic\b/.test(mods),
            isPublic: /\bpublic\b/.test(mods),
            params,
            order: order++,
          });
        }

        braceDepth++;
        i += methodMatch[0].length;
        continue;
      }
    }

    i++;
  }

  return { classes, methods };
}

function pickBestMethod(methods: ParsedMethod[], allCode: string): ParsedMethod | null {
  if (methods.length === 0) return null;
  if (methods.length === 1) return methods[0];

  const scored = methods.map((m) => {
    let score = 0;
    if (m.isPublic) score += 50;
    if (m.className === 'Solution') score += 20;

    // Count occurrences of `methodName(` across code. Declaration itself is 1 occurrence.
    const escaped = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const occurrences = (allCode.match(new RegExp(`\\b${escaped}\\s*\\(`, 'g')) ?? []).length;
    // Uncalled by other methods => primary entry API (e.g. quickSort calls getTail/sort/partition)
    if (occurrences <= 1) score += 45;

    // Slightly penalize typical internal helper names
    if (/^(helper|partition|merge|swap|dfs|bfs|getTail|getMid|heapify|sift|build|util)/i.test(m.name)) {
      score -= 15;
    }

    // Tie-break: later methods are often the main entry method in GFG/LeetCode code
    score += m.order * 0.5;
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].m;
}

function synthesizeJavaMissingDsaClasses(allCode: string): {
  code: string;
  nodeValueField: string;
  listNodeValueField: string;
  treeNodeValueField: string;
} {
  const parts: string[] = [];
  const usesDataField = /\.data\b/.test(allCode);
  const usesValField = /\.val\b/.test(allCode);
  const usesPrevField = /\.prev\b/.test(allCode);
  const usesTreeChildren = /\.(?:left|right)\b/.test(allCode);

  const nodeValueField = usesDataField || !usesValField ? 'data' : 'val';
  const listNodeValueField = usesValField || !usesDataField ? 'val' : 'data';
  const treeNodeValueField = usesValField || !usesDataField ? 'val' : 'data';

  const hasNodeClass = /\bclass\s+Node\b/.test(allCode);
  if (/\bNode\b/.test(allCode) && !hasNodeClass) {
    if (usesTreeChildren) {
      parts.push(
        `class Node {\n` +
          `    int ${nodeValueField};\n` +
          `    Node left;\n` +
          `    Node right;\n` +
          `    Node(int ${nodeValueField}) {\n` +
          `        this.${nodeValueField} = ${nodeValueField};\n` +
          `        this.left = null;\n` +
          `        this.right = null;\n` +
          `    }\n` +
          `}`
      );
    } else {
      parts.push(
        `class Node {\n` +
          `    int ${nodeValueField};\n` +
          `    Node next;\n` +
          (usesPrevField ? `    Node prev;\n` : '') +
          `    Node(int ${nodeValueField}) {\n` +
          `        this.${nodeValueField} = ${nodeValueField};\n` +
          `        this.next = null;\n` +
          (usesPrevField ? `        this.prev = null;\n` : '') +
          `    }\n` +
          `}`
      );
    }
  }

  const hasListNodeClass = /\bclass\s+ListNode\b/.test(allCode);
  if (/\bListNode\b/.test(allCode) && !hasListNodeClass) {
    parts.push(
      `class ListNode {\n` +
        `    int ${listNodeValueField};\n` +
        `    ListNode next;\n` +
        `    ListNode(int ${listNodeValueField}) {\n` +
        `        this.${listNodeValueField} = ${listNodeValueField};\n` +
        `        this.next = null;\n` +
        `    }\n` +
        `}`
    );
  }

  const hasTreeNodeClass = /\bclass\s+TreeNode\b/.test(allCode);
  if (/\bTreeNode\b/.test(allCode) && !hasTreeNodeClass) {
    parts.push(
      `class TreeNode {\n` +
        `    int ${treeNodeValueField};\n` +
        `    TreeNode left;\n` +
        `    TreeNode right;\n` +
        `    TreeNode(int ${treeNodeValueField}) {\n` +
        `        this.${treeNodeValueField} = ${treeNodeValueField};\n` +
        `        this.left = null;\n` +
        `        this.right = null;\n` +
        `    }\n` +
        `}`
    );
  }

  return {
    code: parts.join('\n\n'),
    nodeValueField,
    listNodeValueField,
    treeNodeValueField,
  };
}

function buildJavaAutoDriver(files: SourceFile[], entryFile: string): AutoDriverResult {
  const allCode = files.map((f) => f.content).join('\n');
  if (allCode.trim().length === 0) {
    return { applied: false, files, entryFile, description: null };
  }

  const { methods } = extractJavaMethods(allCode);
  const target = pickBestMethod(methods, allCode);
  if (!target || !target.className) {
    return { applied: false, files, entryFile, description: null };
  }

  const { code: dsaClasses, nodeValueField, listNodeValueField, treeNodeValueField } =
    synthesizeJavaMissingDsaClasses(allCode);

  const setupLines: string[] = [];
  const callArgs: string[] = [];
  const inputSummaryParts: string[] = [];
  let firstListVar: string | null = null;
  let firstListTailVar: string | null = null;
  let firstListType: string | null = null;
  let firstArrayVar: string | null = null;
  let firstArrayLen = 5;

  const listHelperTypes = new Set<string>();
  let needsTreeHelper = false;
  let treeTypeName = 'TreeNode';

  target.params.forEach((p, idx) => {
    const varName = `arg${idx}`;
    const pType = p.type.trim();
    const pLower = p.name.toLowerCase();

    if (isTreeType(pType, allCode)) {
      needsTreeHelper = true;
      treeTypeName = pType;
      setupLines.push(`        ${pType} ${varName} = new ${pType}(20);`);
      setupLines.push(`        ${varName}.left = new ${pType}(10);`);
      setupLines.push(`        ${varName}.right = new ${pType}(30);`);
      setupLines.push(`        ${varName}.left.left = new ${pType}(5);`);
      setupLines.push(`        ${varName}.left.right = new ${pType}(15);`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}=BST[20, 10, 30, 5, 15]`);
    } else if (isListType(pType)) {
      if (firstListTailVar && /^(end|tail|last)$/.test(pLower) && pType === firstListType) {
        callArgs.push(firstListTailVar);
        inputSummaryParts.push(`${p.name}=tail`);
      } else {
        listHelperTypes.add(pType);
        const vals = firstListVar ? [15, 25, 35] : chooseSampleListValues(target.name);
        const arrInit = `{${vals.join(', ')}}`;
        setupLines.push(`        int[] ${varName}Vals = new int[]${arrInit};`);
        setupLines.push(`        ${pType} ${varName} = buildList_${pType}(${varName}Vals);`);
        const tailName = `${varName}Tail`;
        setupLines.push(`        ${pType} ${tailName} = ${varName};`);
        setupLines.push(`        while (${tailName} != null && ${tailName}.next != null) { ${tailName} = ${tailName}.next; }`);
        if (!firstListVar) {
          firstListVar = varName;
          firstListTailVar = tailName;
          firstListType = pType;
        }
        callArgs.push(varName);
        inputSummaryParts.push(`${p.name}=${vals.join(' -> ')}`);
      }
    } else if (/\[\]$/.test(pType)) {
      const elemType = pType.slice(0, -2);
      if (elemType === 'String') {
        setupLines.push(`        String[] ${varName} = new String[]{"alpha", "beta", "gamma"};`);
        callArgs.push(varName);
        inputSummaryParts.push(`${p.name}=["alpha", "beta", "gamma"]`);
      } else {
        const vals = chooseSampleArrayValues(target.name);
        firstArrayVar = varName;
        firstArrayLen = vals.length;
        setupLines.push(`        ${pType} ${varName} = new ${elemType}[]{${vals.join(', ')}};`);
        callArgs.push(varName);
        inputSummaryParts.push(`${p.name}=[${vals.join(', ')}]`);
      }
    } else if (/^(int|long|short|byte|double|float)$/.test(pType)) {
      const numVal = chooseSampleInt(p.name, target.name, firstArrayLen);
      setupLines.push(`        ${pType} ${varName} = ${numVal};`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}=${numVal}`);
    } else if (pType === 'String') {
      const strVal = chooseSampleString(target.name);
      setupLines.push(`        String ${varName} = "${strVal}";`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}="${strVal}"`);
    } else if (pType === 'boolean') {
      setupLines.push(`        boolean ${varName} = true;`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}=true`);
    } else if (pType === 'char') {
      setupLines.push(`        char ${varName} = 'a';`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}='a'`);
    } else {
      setupLines.push(`        ${pType} ${varName} = null;`);
      callArgs.push(varName);
      inputSummaryParts.push(`${p.name}=null`);
    }
  });

  const helperMethods: string[] = [];
  const usesPrevField = /\.prev\b/.test(allCode);

  for (const lType of listHelperTypes) {
    const valField = lType === 'ListNode' ? listNodeValueField : nodeValueField;
    helperMethods.push(
      `    static ${lType} buildList_${lType}(int[] vals) {\n` +
        `        if (vals.length == 0) return null;\n` +
        `        ${lType} head = new ${lType}(vals[0]);\n` +
        `        ${lType} tail = head;\n` +
        `        for (int i = 1; i < vals.length; i++) {\n` +
        `            ${lType} n = new ${lType}(vals[i]);\n` +
        `            tail.next = n;\n` +
        (usesPrevField && lType === 'Node' ? `            n.prev = tail;\n` : '') +
        `            tail = n;\n` +
        `        }\n` +
        `        return head;\n` +
        `    }\n\n` +
        `    static String formatList_${lType}(${lType} head) {\n` +
        `        String out = "";\n` +
        `        ${lType} curr = head;\n` +
        `        int guard = 0;\n` +
        `        while (curr != null && guard < 40) {\n` +
        `            if (guard > 0) out = out + " -> ";\n` +
        `            out = out + curr.${valField};\n` +
        `            curr = curr.next;\n` +
        `            guard++;\n` +
        `        }\n` +
        `        if (guard == 0) return "null";\n` +
        `        return out;\n` +
        `    }`
    );
  }

  if (needsTreeHelper) {
    const valField = treeTypeName === 'TreeNode' ? treeNodeValueField : nodeValueField;
    helperMethods.push(
      `    static String formatTree(${treeTypeName} root) {\n` +
        `        if (root == null) return "null";\n` +
        `        return "" + root.${valField};\n` +
        `    }`
    );
  }

  const callTarget = target.isStatic
    ? `${target.className}.${target.name}(${callArgs.join(', ')})`
    : `solver.${target.name}(${callArgs.join(', ')})`;

  const invokeLines: string[] = [];
  if (!target.isStatic) {
    invokeLines.push(`        ${target.className} solver = new ${target.className}();`);
  }

  const retType = target.returnType.trim();
  if (retType === 'void') {
    invokeLines.push(`        ${callTarget};`);
    if (firstListVar && firstListType) {
      invokeLines.push(
        `        System.out.println("Output: " + formatList_${firstListType}(${firstListVar}));`
      );
    } else if (firstArrayVar) {
      invokeLines.push(`        System.out.println("Output: " + ${firstArrayVar});`);
    } else {
      invokeLines.push(`        System.out.println("Completed ${target.className}.${target.name}()");`);
    }
  } else if (isListType(retType) && listHelperTypes.has(retType)) {
    invokeLines.push(`        ${retType} result = ${callTarget};`);
    invokeLines.push(`        System.out.println("Output: " + formatList_${retType}(result));`);
  } else if (isListType(retType)) {
    // Return type is a list node even if param wasn't
    const valField = retType === 'ListNode' ? listNodeValueField : nodeValueField;
    helperMethods.push(
      `    static String formatList_${retType}(${retType} head) {\n` +
        `        String out = "";\n` +
        `        ${retType} curr = head;\n` +
        `        int guard = 0;\n` +
        `        while (curr != null && guard < 40) {\n` +
        `            if (guard > 0) out = out + " -> ";\n` +
        `            out = out + curr.${valField};\n` +
        `            curr = curr.next;\n` +
        `            guard++;\n` +
        `        }\n` +
        `        if (guard == 0) return "null";\n` +
        `        return out;\n` +
        `    }`
    );
    invokeLines.push(`        ${retType} result = ${callTarget};`);
    invokeLines.push(`        System.out.println("Output: " + formatList_${retType}(result));`);
  } else {
    invokeLines.push(`        ${retType} result = ${callTarget};`);
    invokeLines.push(`        System.out.println("Output: " + result);`);
  }

  const sigLabel = `${target.className}.${target.name}(${target.params.map((p) => p.name).join(', ')})`;
  const inputBanner = inputSummaryParts.length > 0 ? inputSummaryParts.join(', ') : '(no arguments)';

  const driverCode = [
    dsaClasses,
    `public class ${AUTO_DRIVER_PREFIX} {`,
    ...helperMethods,
    `    public static void main(String[] args) {`,
    `        System.out.println("[Auto Example] Running ${sigLabel}");`,
    `        System.out.println("Input: ${inputBanner.replace(/"/g, '\\"')}");`,
    ...setupLines,
    ...invokeLines,
    `    }`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const driverFile: SourceFile = {
    name: `${AUTO_DRIVER_PREFIX}.java`,
    content: driverCode,
  };

  return {
    applied: true,
    files: [...files, driverFile],
    entryFile: driverFile.name,
    description: `Auto-generated example driver for ${sigLabel} (${inputBanner})`,
  };
}

// ---------------------------------------------------------------------------
// 2. PYTHON AUTO-EXAMPLE DRIVER
// ---------------------------------------------------------------------------

function buildPythonAutoDriver(files: SourceFile[], entryFile: string): AutoDriverResult {
  const entryObj = files.find((f) => f.name === entryFile) ?? files[0];
  if (!entryObj || entryObj.content.trim().length === 0) {
    return { applied: false, files, entryFile, description: null };
  }

  const code = entryObj.content;
  const clean = stripComments(code, 'python');
  const lines = clean.split(/\r?\n/);

  const candidates: ParsedMethod[] = [];
  let currentClass: string | null = null;
  let order = 0;

  for (const rawLine of lines) {
    const classMatch = rawLine.match(/^class\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
    if (classMatch) {
      currentClass = classMatch[1];
      continue;
    }
    if (/^\S/.test(rawLine) && !/^def\s+/.test(rawLine) && !/^@/.test(rawLine)) {
      currentClass = null;
    }
    const topDef = rawLine.match(/^def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/);
    if (topDef) {
      const name = topDef[1];
      if (!name.startsWith('__')) {
        const params = topDef[2]
          .split(',')
          .map((p) => p.trim().split(':')[0].split('=')[0].trim())
          .filter(Boolean)
          .map((p) => ({ type: 'any', name: p }));
        candidates.push({
          className: null,
          name,
          returnType: 'any',
          isStatic: true,
          isPublic: !name.startsWith('_'),
          params,
          order: order++,
        });
      }
      continue;
    }
    const methodDef = rawLine.match(/^\s{2,}def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/);
    if (methodDef && currentClass && currentClass !== 'Node' && currentClass !== 'ListNode' && currentClass !== 'TreeNode') {
      const name = methodDef[1];
      if (!name.startsWith('__')) {
        const rawParams = methodDef[2]
          .split(',')
          .map((p) => p.trim().split(':')[0].split('=')[0].trim())
          .filter(Boolean);
        const isStatic = rawParams[0] !== 'self';
        const filtered = rawParams.filter((p) => p !== 'self' && p !== 'cls');
        candidates.push({
          className: currentClass,
          name,
          returnType: 'any',
          isStatic,
          isPublic: !name.startsWith('_'),
          params: filtered.map((p) => ({ type: 'any', name: p })),
          order: order++,
        });
      }
    }
  }

  const target = pickBestMethod(candidates, clean);
  if (!target) {
    return { applied: false, files, entryFile, description: null };
  }

  const modName = entryObj.name.replace(/\.py$/i, '');
  const listVals = chooseSampleListValues(target.name);
  const arrVals = chooseSampleArrayValues(target.name);
  const usesData = /\.data\b/.test(clean);
  const usesTree = /\.(?:left|right)\b|\bTreeNode\b/.test(clean);

  const argExprs: string[] = [];
  const inputLabels: string[] = [];
  target.params.forEach((p) => {
    const pl = p.name.toLowerCase();
    if (/^(root|tree)$/.test(pl) || usesTree && /node/.test(pl)) {
      argExprs.push('_build_tree()');
      inputLabels.push(`${p.name}=BST[20, 10, 30, 5, 15]`);
    } else if (/^(head|node|l1|l2|list1|list2|ll)$/.test(pl)) {
      argExprs.push(`_build_list([${listVals.join(', ')}])`);
      inputLabels.push(`${p.name}=${listVals.join(' -> ')}`);
    } else if (/^(arr|nums|values|items|data|a|list_vals)$/.test(pl)) {
      argExprs.push(`[${arrVals.join(', ')}]`);
      inputLabels.push(`${p.name}=[${arrVals.join(', ')}]`);
    } else if (/^(s|str|text|word|pattern)$/.test(pl)) {
      const sv = chooseSampleString(target.name);
      argExprs.push(`"${sv}"`);
      inputLabels.push(`${p.name}="${sv}"`);
    } else {
      const iv = chooseSampleInt(p.name, target.name, arrVals.length);
      argExprs.push(String(iv));
      inputLabels.push(`${p.name}=${iv}`);
    }
  });

  const sigLabel = target.className
    ? `${target.className}.${target.name}(${target.params.map((p) => p.name).join(', ')})`
    : `${target.name}(${target.params.map((p) => p.name).join(', ')})`;

  const callCode = target.className
    ? target.isStatic
      ? `_mod.${target.className}.${target.name}(${argExprs.join(', ')})`
      : `_mod.${target.className}().${target.name}(${argExprs.join(', ')})`
    : `_mod.${target.name}(${argExprs.join(', ')})`;

  const driverPy = `import ${modName} as _mod

class _AutoNode:
    def __init__(self, val):
        self.data = val
        self.val = val
        self.next = None
        self.prev = None
        self.left = None
        self.right = None

if not hasattr(_mod, 'Node'):
    _mod.Node = _AutoNode
if not hasattr(_mod, 'ListNode'):
    _mod.ListNode = _AutoNode
if not hasattr(_mod, 'TreeNode'):
    _mod.TreeNode = _AutoNode

def _build_list(vals):
    NodeCls = getattr(_mod, 'Node', _AutoNode)
    head = None
    tail = None
    for v in vals:
        n = NodeCls(v)
        if head is None:
            head = tail = n
        else:
            tail.next = n
            tail = n
    return head

def _build_tree():
    TreeCls = getattr(_mod, 'TreeNode', getattr(_mod, 'Node', _AutoNode))
    r = TreeCls(20)
    r.left = TreeCls(10)
    r.right = TreeCls(30)
    r.left.left = TreeCls(5)
    r.left.right = TreeCls(15)
    return r

def _format_result(res):
    if hasattr(res, 'next') and (hasattr(res, 'data') or hasattr(res, 'val')):
        out = []
        curr = res
        seen = set()
        while curr is not None and id(curr) not in seen and len(out) < 40:
            seen.add(id(curr))
            out.append(str(getattr(curr, '${usesData ? 'data' : 'val'}', getattr(curr, 'data', getattr(curr, 'val', '?')))))
            curr = curr.next
        return ' -> '.join(out)
    return str(res)

print("[Auto Example] Running ${sigLabel}")
print("Input: ${inputLabels.join(', ').replace(/"/g, '\\"')}")
_res = ${callCode}
print("Output:", _format_result(_res))
`;

  const driverFile: SourceFile = {
    name: `${AUTO_DRIVER_PREFIX}.py`,
    content: driverPy,
  };

  return {
    applied: true,
    files: [...files, driverFile],
    entryFile: driverFile.name,
    description: `Auto-generated example driver for ${sigLabel}`,
  };
}

// ---------------------------------------------------------------------------
// 3. C / C++ AUTO-EXAMPLE DRIVER
// ---------------------------------------------------------------------------

function buildCCppAutoDriver(
  files: SourceFile[],
  entryFile: string,
  language: 'c' | 'cpp'
): AutoDriverResult {
  const entryObj = files.find((f) => f.name === entryFile) ?? files[0];
  if (!entryObj || entryObj.content.trim().length === 0) {
    return { applied: false, files, entryFile, description: null };
  }

  const code = entryObj.content;
  const clean = stripComments(code, language);
  const fnRegex =
    /(?:^|\n)\s*(?:static\s+|inline\s+)?(int|long|double|float|void|bool|char\*?|Node\*?|ListNode\*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*\{/g;
  const candidates: ParsedMethod[] = [];
  let m: RegExpExecArray | null;
  let order = 0;

  while ((m = fnRegex.exec(clean)) !== null) {
    const retType = m[1].trim();
    const name = m[2].trim();
    const rawParams = m[3].trim();
    if (name === 'main' || /^(if|for|while|switch)$/.test(name)) continue;

    const params: Array<{ type: string; name: string }> = [];
    if (rawParams && rawParams !== 'void') {
      for (const part of rawParams.split(',')) {
        const cleaned = part.trim().replace(/\bconst\s+/g, '');
        const arrMatch = cleaned.match(/^(.+?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\[\s*\]$/);
        if (arrMatch) {
          params.push({ type: `${arrMatch[1].trim()}[]`, name: arrMatch[2] });
        } else {
          const toks = cleaned.split(/\s+/).filter(Boolean);
          if (toks.length >= 2) {
            let pName = toks[toks.length - 1];
            let pType = toks.slice(0, -1).join(' ');
            if (pName.startsWith('*')) {
              pName = pName.slice(1);
              pType += '*';
            }
            params.push({ type: pType, name: pName });
          }
        }
      }
    }
    candidates.push({
      className: null,
      name,
      returnType: retType,
      isStatic: true,
      isPublic: true,
      params,
      order: order++,
    });
  }

  const target = pickBestMethod(candidates, clean);
  if (!target) {
    return { applied: false, files, entryFile, description: null };
  }

  const setup: string[] = [];
  const args: string[] = [];
  const arrVals = chooseSampleArrayValues(target.name);
  let arrLen = arrVals.length;

  target.params.forEach((p, idx) => {
    const v = `arg${idx}`;
    if (p.type.endsWith('[]') || p.type === 'int*') {
      setup.push(`    int ${v}[] = {${arrVals.join(', ')}};`);
      args.push(v);
    } else {
      const iv = chooseSampleInt(p.name, target.name, arrLen);
      setup.push(`    int ${v} = ${iv};`);
      args.push(v);
    }
  });

  const ext = language === 'cpp' ? 'cpp' : 'c';
  const printHeader =
    language === 'cpp'
      ? `    std::cout << "[Auto Example] Running ${target.name}()" << std::endl;`
      : `    printf("[Auto Example] Running ${target.name}()\\n");`;

  const callAndPrint =
    target.returnType === 'void'
      ? `    ${target.name}(${args.join(', ')});\n` +
        (language === 'cpp'
          ? `    std::cout << "Completed ${target.name}()" << std::endl;`
          : `    printf("Completed ${target.name}()\\n");`)
      : `    int res = ${target.name}(${args.join(', ')});\n` +
        (language === 'cpp'
          ? `    std::cout << "Output: " << res << std::endl;`
          : `    printf("Output: %d\\n", res);`);

  const includes =
    language === 'cpp'
      ? `#include <iostream>\n#include "${entryObj.name}"\n`
      : `#include <stdio.h>\n#include "${entryObj.name}"\n`;

  const driverCode = `${includes}\nint main() {\n${printHeader}\n${setup.join('\n')}\n${callAndPrint}\n    return 0;\n}\n`;

  const driverFile: SourceFile = {
    name: `${AUTO_DRIVER_PREFIX}.${ext}`,
    content: driverCode,
  };

  return {
    applied: true,
    files: [...files, driverFile],
    entryFile: driverFile.name,
    description: `Auto-generated example driver for ${target.name}()`,
  };
}

// ---------------------------------------------------------------------------
// 4. JAVASCRIPT AUTO-EXAMPLE DRIVER
// ---------------------------------------------------------------------------

function buildJsAutoDriver(files: SourceFile[], entryFile: string): AutoDriverResult {
  const entryObj = files.find((f) => f.name === entryFile) ?? files[0];
  if (!entryObj || entryObj.content.trim().length === 0) {
    return { applied: false, files, entryFile, description: null };
  }

  const clean = stripComments(entryObj.content, 'javascript');
  // Check if file already has top-level calls (console.log, function invocations, etc.)
  const lines = clean.split(/\r?\n/);
  let depth = 0;
  let hasTopLevelExecution = false;
  for (const line of lines) {
    const t = line.trim();
    if (depth === 0 && t.length > 0) {
      if (
        !/^(function\s|class\s|const\s+\w+\s*=\s*(?:async\s*)?\(|let\s+\w+\s*=\s*(?:async\s*)?\(|export\s|import\s|\})/.test(t)
      ) {
        hasTopLevelExecution = true;
      }
    }
    for (const ch of line) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
    }
  }

  if (hasTopLevelExecution) {
    return { applied: false, files, entryFile, description: null };
  }

  const fnMatch = clean.match(/function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)/);
  if (!fnMatch) {
    return { applied: false, files, entryFile, description: null };
  }

  const fnName = fnMatch[1];
  const params = fnMatch[2]
    .split(',')
    .map((p) => p.trim().split('=')[0].trim())
    .filter(Boolean);

  const listVals = chooseSampleListValues(fnName);
  const arrVals = chooseSampleArrayValues(fnName);
  const argExprs = params.map((p) => {
    const pl = p.toLowerCase();
    if (/^(head|node|l1|l2)$/.test(pl)) return `__buildList([${listVals.join(', ')}])`;
    if (/^(arr|nums|values|items)$/.test(pl)) return `[${arrVals.join(', ')}]`;
    if (/^(s|str|text)$/.test(pl)) return `"${chooseSampleString(fnName)}"`;
    return String(chooseSampleInt(p, fnName, arrVals.length));
  });

  const needsNode = /\bNode\b/.test(clean) && !/\bclass\s+Node\b/.test(clean);
  const wrapperCode = [
    needsNode
      ? `class Node { constructor(data) { this.data = data; this.val = data; this.next = null; } }`
      : '',
    entryObj.content,
    `function __buildList(vals) { let h = null, t = null; for (const v of vals) { const n = { data: v, val: v, next: null }; if (!h) h = t = n; else { t.next = n; t = n; } } return h; }`,
    `console.log("[Auto Example] Running ${fnName}(${params.join(', ')})");`,
    `const __res = ${fnName}(${argExprs.join(', ')});`,
    `console.log("Output:", __res);`,
  ]
    .filter(Boolean)
    .join('\n');

  const driverFile: SourceFile = {
    name: `${AUTO_DRIVER_PREFIX}.js`,
    content: wrapperCode,
  };

  return {
    applied: true,
    files: [...files, driverFile],
    entryFile: driverFile.name,
    description: `Auto-generated example driver for ${fnName}()`,
  };
}

// ---------------------------------------------------------------------------
// Public Unified Entry Point
// ---------------------------------------------------------------------------

/**
 * Automatically synthesizes a sample example driver when user code defines
 * classes/functions without a main() entry point (e.g. LeetCode / GFG Solution classes).
 * Never mutates user files so source line numbers stay 100% accurate.
 */
export function synthesizeAutoDriverIfNeeded(
  files: SourceFile[],
  language: SupportedLanguage,
  entryFile: string
): AutoDriverResult {
  const analysis = detectEntryPoints(files, language);
  if (language === 'java' && analysis.status === 'none') {
    return buildJavaAutoDriver(files, entryFile);
  }
  if (language === 'python' && analysis.status === 'none') {
    return buildPythonAutoDriver(files, entryFile);
  }
  if ((language === 'c' || language === 'cpp') && analysis.status === 'none') {
    return buildCCppAutoDriver(files, entryFile, language);
  }
  if (language === 'javascript') {
    return buildJsAutoDriver(files, entryFile);
  }
  return { applied: false, files, entryFile, description: null };
}
