import type { DetectedInput, SourceFile, SupportedLanguage } from './schema';

export function detectLanguageFromCode(code: string, filename?: string): SupportedLanguage {
  if (filename) {
    if (filename.endsWith('.py')) return 'python';
    if (filename.endsWith('.java')) return 'java';
    if (/\.(js|mjs|cjs)$/i.test(filename)) return 'javascript';
    if (/\.(cpp|cc|cxx|hpp)$/i.test(filename)) return 'cpp';
    if (/\.(c|h)$/i.test(filename)) return 'c';
  }

  if (/\bpublic\s+class\s+\w+|\bSystem\.out\.print|\bpublic\s+static\s+void\s+main\b/.test(code)) {
    return 'java';
  }
  if (/#include\s*<iostream>|\bstd::cin\b|\bstd::cout\b|\busing\s+namespace\s+std\b/.test(code)) {
    return 'cpp';
  }
  if (/#include\s*<stdio\.h>|\bprintf\s*\(|\bscanf\s*\(/.test(code)) {
    return 'c';
  }
  if (/\bconsole\.log\s*\(|\bconst\s+\w+\s*=|\blet\s+\w+\s*=|\bfunction\s+\w+\s*\(/.test(code)) {
    return 'javascript';
  }
  return 'python';
}

function prettifyVarName(raw: string): string {
  const cleaned = raw.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  if (!cleaned) return 'Input value';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Statically analyzes source files to identify required STDIN statements,
 * expected types, labels, and whether the input happens inside a loop (dynamic).
 */
export function detectProgramInputs(
  files: SourceFile[],
  language: SupportedLanguage
): DetectedInput[] {
  const inputs: DetectedInput[] = [];
  let counter = 0;

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);

    let loopIndentOrDepth = 0;
    const pythonLoopIndents: number[] = [];

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

      if (language === 'python') {
        const indent = rawLine.length - rawLine.trimStart().length;
        while (pythonLoopIndents.length > 0 && indent <= pythonLoopIndents[pythonLoopIndents.length - 1]) {
          pythonLoopIndents.pop();
        }
        if (/^(?:for|while)\s+.*:$/.test(trimmed)) {
          pythonLoopIndents.push(indent);
        }
        const inLoop = pythonLoopIndents.length > 0;

        if (/\binput\s*\(/.test(trimmed)) {
          counter++;
          const promptMatch = trimmed.match(/input\s*\(\s*(['"`])(.*?)\1\s*\)/);
          const promptText = promptMatch ? promptMatch[2] : '';

          const varMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_,\s]*)\s*=/);
          const varName = varMatch ? varMatch[1].trim() : `input_${counter}`;

          let dataType: DetectedInput['dataType'] = 'string';
          if (/list\s*\(\s*map\s*\(|\[.*for\s+.*in\s+input\s*\(/.test(trimmed)) {
            dataType = 'array';
          } else if (/\bint\s*\(\s*input\s*\(/.test(trimmed)) {
            dataType = 'int';
          } else if (/\bfloat\s*\(\s*input\s*\(/.test(trimmed)) {
            dataType = 'float';
          } else if (/map\s*\(\s*int/.test(trimmed)) {
            dataType = 'array';
          }

          inputs.push({
            id: `${file.name}:${i + 1}:${counter}`,
            file: file.name,
            line: i + 1,
            label: promptText ? promptText.replace(/[:\s]+$/, '') : prettifyVarName(varName),
            dataType,
            promptText,
            statement: trimmed,
            isDynamic: inLoop,
          });
        }
      } else if (language === 'c') {
        if (/\b(for|while)\s*\(/.test(trimmed)) loopIndentOrDepth++;
        if (/\bscanf\s*\(/.test(trimmed)) {
          const fmtMatch = trimmed.match(/scanf\s*\(\s*"([^"]+)"\s*(.*)\)/);
          const fmt = fmtMatch ? fmtMatch[1] : '%d';
          const specifiers = fmt.match(/%[diuoxXfFeEgGcsp]/g) || ['%d'];
          const argsPart = fmtMatch ? fmtMatch[2] : '';
          const argNames = argsPart
            .split(',')
            .map((a) => a.replace(/^[&\s]+/, '').trim())
            .filter(Boolean);

          specifiers.forEach((spec, idx) => {
            counter++;
            let dataType: DetectedInput['dataType'] = 'string';
            if (/%[diuoxX]/.test(spec)) dataType = 'int';
            else if (/%[fFeEgG]/.test(spec)) dataType = 'float';

            inputs.push({
              id: `${file.name}:${i + 1}:${counter}`,
              file: file.name,
              line: i + 1,
              label: prettifyVarName(argNames[idx] || `scanf_${counter}`),
              dataType,
              promptText: '',
              statement: trimmed,
              isDynamic: loopIndentOrDepth > 0,
            });
          });
        }
        if (trimmed === '}' && loopIndentOrDepth > 0) loopIndentOrDepth--;
      } else if (language === 'cpp') {
        if (/\b(for|while)\s*\(/.test(trimmed)) loopIndentOrDepth++;
        if (/\b(?:std::)?cin\s*>>/.test(trimmed)) {
          const targets = trimmed
            .replace(/^.*(?:std::)?cin\s*>>/, '')
            .replace(/;.*$/, '')
            .split('>>')
            .map((t) => t.trim())
            .filter(Boolean);

          for (const target of targets) {
            counter++;
            inputs.push({
              id: `${file.name}:${i + 1}:${counter}`,
              file: file.name,
              line: i + 1,
              label: prettifyVarName(target),
              dataType: 'unknown',
              promptText: '',
              statement: trimmed,
              isDynamic: loopIndentOrDepth > 0,
            });
          }
        } else if (/\bgetline\s*\(\s*(?:std::)?cin/.test(trimmed)) {
          counter++;
          inputs.push({
            id: `${file.name}:${i + 1}:${counter}`,
            file: file.name,
            line: i + 1,
            label: `Line input ${counter}`,
            dataType: 'string',
            promptText: '',
            statement: trimmed,
            isDynamic: loopIndentOrDepth > 0,
          });
        }
        if (trimmed === '}' && loopIndentOrDepth > 0) loopIndentOrDepth--;
      } else if (language === 'java') {
        if (/\b(for|while)\s*\(/.test(trimmed)) loopIndentOrDepth++;
        const scannerMatch = trimmed.match(
          /\.(nextInt|nextLong|nextDouble|nextFloat|nextLine|nextBoolean|next)\s*\(\s*\)/
        );
        if (scannerMatch) {
          counter++;
          const method = scannerMatch[1];
          const varMatch = trimmed.match(/(?:\w+\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
          const varName = varMatch ? varMatch[1] : `input_${counter}`;
          let dataType: DetectedInput['dataType'] = 'string';
          if (method === 'nextInt' || method === 'nextLong') dataType = 'int';
          else if (method === 'nextDouble' || method === 'nextFloat') dataType = 'float';

          inputs.push({
            id: `${file.name}:${i + 1}:${counter}`,
            file: file.name,
            line: i + 1,
            label: prettifyVarName(varName),
            dataType,
            promptText: '',
            statement: trimmed,
            isDynamic: loopIndentOrDepth > 0,
          });
        }
        if (trimmed === '}' && loopIndentOrDepth > 0) loopIndentOrDepth--;
      } else if (language === 'javascript') {
        if (/\b(for|while)\s*\(/.test(trimmed)) loopIndentOrDepth++;
        if (/\b(?:prompt|readline)\s*\(/.test(trimmed)) {
          counter++;
          const promptMatch = trimmed.match(/prompt\s*\(\s*(['"`])(.*?)\1/);
          const promptText = promptMatch ? promptMatch[2] : '';
          const varMatch = trimmed.match(/(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=/);
          const varName = varMatch ? varMatch[1] : `input_${counter}`;
          inputs.push({
            id: `${file.name}:${i + 1}:${counter}`,
            file: file.name,
            line: i + 1,
            label: promptText ? promptText.replace(/[:\s]+$/, '') : prettifyVarName(varName),
            dataType: /Number\s*\(|parseInt\s*\(/.test(trimmed) ? 'int' : 'string',
            promptText,
            statement: trimmed,
            isDynamic: loopIndentOrDepth > 0,
          });
        }
        if (trimmed === '}' && loopIndentOrDepth > 0) loopIndentOrDepth--;
      }
    }
  }

  return inputs;
}
