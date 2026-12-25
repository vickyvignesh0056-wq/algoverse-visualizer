import type { ExecutionEvent, HeapObject } from '../../shared/schema';
import { formatRuntimeValue } from './traceStore';

export interface WatchResult {
  expression: string;
  ok: boolean;
  display: string;
  raw?: unknown;
  error?: string;
}

type TokenType = 'NUM' | 'STR' | 'IDENT' | 'OP' | 'PUNC' | 'EOF';
interface Token {
  type: TokenType;
  value: string;
}

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '//', '&&', '||']);
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '<', '>', '!']);
const PUNCS = new Set(['(', ')', '[', ']', '.', ',']);

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < input.length && /[0-9.]/.test(input[i])) {
        num += input[i++];
      }
      tokens.push({ type: 'NUM', value: num });
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        str += input[i++];
      }
      if (input[i] === quote) i++;
      tokens.push({ type: 'STR', value: str });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        ident += input[i++];
      }
      if (ident === 'and' || ident === 'or' || ident === 'not') {
        tokens.push({ type: 'OP', value: ident });
      } else {
        tokens.push({ type: 'IDENT', value: ident });
      }
      continue;
    }
    const two = input.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }
    if (PUNCS.has(ch)) {
      tokens.push({ type: 'PUNC', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected token '${ch}'`);
  }
  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

class SafeWatchParser {
  private pos = 0;
  constructor(
    private tokens: Token[],
    private scope: Record<string, unknown>,
    private heap: Record<string, HeapObject>
  ) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  public parse(): unknown {
    const val = this.parseOr();
    if (this.peek().type !== 'EOF') {
      throw new Error(`Unexpected token '${this.peek().value}'`);
    }
    return val;
  }

  private parseOr(): unknown {
    let left = this.parseAnd();
    while (this.peek().type === 'OP' && (this.peek().value === 'or' || this.peek().value === '||')) {
      this.consume();
      const right = this.parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseComparison();
    while (this.peek().type === 'OP' && (this.peek().value === 'and' || this.peek().value === '&&')) {
      this.consume();
      const right = this.parseComparison();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  private parseComparison(): unknown {
    let left = this.parseAddSub();
    while (
      this.peek().type === 'OP' &&
      ['==', '!=', '<', '<=', '>', '>='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAddSub();
      if (op === '==') left = left === right;
      else if (op === '!=') left = left !== right;
      else if (op === '<') left = Number(left) < Number(right);
      else if (op === '<=') left = Number(left) <= Number(right);
      else if (op === '>') left = Number(left) > Number(right);
      else if (op === '>=') left = Number(left) >= Number(right);
    }
    return left;
  }

  private parseAddSub(): unknown {
    let left = this.parseMulDiv();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume().value;
      const right = this.parseMulDiv();
      if (op === '+') {
        left = typeof left === 'string' || typeof right === 'string'
          ? String(left) + String(right)
          : Number(left) + Number(right);
      } else {
        left = Number(left) - Number(right);
      }
    }
    return left;
  }

  private parseMulDiv(): unknown {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '//', '%'].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      if (op === '*') left = Number(left) * Number(right);
      else if (op === '/') left = Number(left) / Number(right);
      else if (op === '//') left = Math.floor(Number(left) / Number(right));
      else if (op === '%') left = Number(left) % Number(right);
    }
    return left;
  }

  private parseUnary(): unknown {
    if (this.peek().type === 'OP' && (this.peek().value === 'not' || this.peek().value === '!')) {
      this.consume();
      return !this.parseUnary();
    }
    if (this.peek().type === 'OP' && this.peek().value === '-') {
      this.consume();
      return -Number(this.parseUnary());
    }
    return this.parsePostfix();
  }

  private resolveObject(val: unknown): HeapObject | null {
    if (typeof val === 'string' && val.startsWith('ref:0x')) {
      return this.heap[val.slice(4)] ?? null;
    }
    return null;
  }

  private parsePostfix(): unknown {
    let val = this.parsePrimary();
    while (true) {
      if (this.peek().type === 'PUNC' && this.peek().value === '.') {
        this.consume();
        const prop = this.consume();
        if (prop.type !== 'IDENT') throw new Error('Expected property name');
        const obj = this.resolveObject(val);
        if (!obj) throw new Error(`Cannot access '.${prop.value}' on ${String(val)}`);
        if (!(prop.value in obj.fields)) {
          throw new Error(`Attribute '${prop.value}' not found on ${obj.type}`);
        }
        val = obj.fields[prop.value];
      } else if (this.peek().type === 'PUNC' && this.peek().value === '[') {
        this.consume();
        const idxVal = this.parseOr();
        if (this.peek().value !== ']') throw new Error("Expected ']'");
        this.consume();

        const obj = this.resolveObject(val);
        if (obj && obj.elements) {
          let idx = Number(idxVal);
          if (idx < 0) idx = obj.elements.length + idx;
          if (idx < 0 || idx >= obj.elements.length) {
            throw new Error(`Index ${String(idxVal)} out of bounds (len ${obj.elements.length})`);
          }
          val = obj.elements[idx];
        } else if (obj && obj.type === 'dict') {
          const key = String(idxVal);
          if (!(key in obj.fields)) throw new Error(`Key '${key}' not found`);
          val = obj.fields[key];
        } else if (typeof val === 'string') {
          let idx = Number(idxVal);
          if (idx < 0) idx = val.length + idx;
          if (idx < 0 || idx >= val.length) throw new Error(`String index ${String(idxVal)} out of bounds`);
          val = val[idx];
        } else {
          throw new Error('Value is not subscriptable');
        }
      } else {
        break;
      }
    }
    return val;
  }

  private parsePrimary(): unknown {
    const tok = this.peek();
    if (tok.type === 'NUM') {
      this.consume();
      return Number(tok.value);
    }
    if (tok.type === 'STR') {
      this.consume();
      return tok.value;
    }
    if (tok.type === 'PUNC' && tok.value === '(') {
      this.consume();
      const inner = this.parseOr();
      if (this.peek().value !== ')') throw new Error("Expected ')'");
      this.consume();
      return inner;
    }
    if (tok.type === 'IDENT') {
      this.consume();
      if (tok.value === 'True' || tok.value === 'true') return true;
      if (tok.value === 'False' || tok.value === 'false') return false;
      if (tok.value === 'None' || tok.value === 'null') return null;

      // Safe built-in len(x)
      if (tok.value === 'len' && this.peek().value === '(') {
        this.consume();
        const arg = this.parseOr();
        if (this.peek().value !== ')') throw new Error("Expected ')'");
        this.consume();
        const obj = this.resolveObject(arg);
        if (obj?.elements) return obj.elements.length;
        if (obj?.type === 'dict') return Object.keys(obj.fields).length;
        if (typeof arg === 'string') return arg.length;
        throw new Error('Object has no len()');
      }

      if (tok.value in this.scope) {
        return this.scope[tok.value];
      }
      throw new Error(`'${tok.value}' is not defined in current scope`);
    }
    throw new Error(`Unexpected expression token '${tok.value}'`);
  }
}

/**
 * Safely evaluates debugger watch expressions (e.g., arr[mid], low <= high, head.next.val)
 * against the recorded trace snapshot without ever calling eval() or Function().
 */
export function evaluateWatchExpression(
  expression: string,
  event: ExecutionEvent | null
): WatchResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { expression, ok: false, display: '—', error: 'Empty expression' };
  }
  if (!event || event.callStack.length === 0) {
    return { expression, ok: false, display: 'Unavailable', error: 'No active stack frame' };
  }

  // Merge globals (frame 0) + active frame locals
  const scope: Record<string, unknown> = {
    ...event.callStack[0].locals,
    ...event.callStack[event.callStack.length - 1].locals,
  };

  try {
    const tokens = tokenize(trimmed);
    const parser = new SafeWatchParser(tokens, scope, event.heap);
    const raw = parser.parse();
    return {
      expression: trimmed,
      ok: true,
      raw,
      display: formatRuntimeValue(raw, event.heap),
    };
  } catch (err) {
    return {
      expression: trimmed,
      ok: false,
      display: 'Unavailable',
      error: err instanceof Error ? err.message : 'Evaluation failed',
    };
  }
}
