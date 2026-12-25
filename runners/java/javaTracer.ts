import crypto from 'node:crypto';
import { AUTO_DRIVER_PREFIX, synthesizeAutoDriverIfNeeded } from '../../shared/autoDriver';
import type {
  BranchInfo,
  CallFrame,
  ExecutionEvent,
  HeapObject,
  LoopInfo,
  SourceFile,
} from '../../shared/schema';

// ---------------------------------------------------------------------------
// 1. Lexer
// ---------------------------------------------------------------------------

type TokKind = 'NUM' | 'STR' | 'CHAR' | 'IDENT' | 'OP' | 'PUNC' | 'EOF';

interface Token {
  kind: TokKind;
  value: string;
  line: number;
}

const TWO_CHAR_OPS = new Set([
  '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=',
]);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '?', ':']);
const PUNCS = new Set(['{', '}', '(', ')', '[', ']', ';', ',', '.']);

function tokenizeJava(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // Line comment
    if (ch === '/' && source[i + 1] === '/') {
      while (i < len && source[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    // String literal
    if (ch === '"') {
      const startLine = line;
      i++;
      let s = '';
      while (i < len && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < len) {
          const esc = source[i + 1];
          if (esc === 'n') s += '\n';
          else if (esc === 't') s += '\t';
          else if (esc === 'r') s += '\r';
          else s += esc;
          i += 2;
        } else {
          if (source[i] === '\n') line++;
          s += source[i++];
        }
      }
      i++; // closing "
      tokens.push({ kind: 'STR', value: s, line: startLine });
      continue;
    }
    // Char literal
    if (ch === "'") {
      const startLine = line;
      i++;
      let c = '';
      while (i < len && source[i] !== "'") {
        if (source[i] === '\\' && i + 1 < len) {
          c += source[i + 1];
          i += 2;
        } else {
          c += source[i++];
        }
      }
      i++;
      tokens.push({ kind: 'CHAR', value: c, line: startLine });
      continue;
    }
    // Number literal
    if (/[0-9]/.test(ch)) {
      const startLine = line;
      let num = '';
      while (i < len && /[0-9._]/.test(source[i])) {
        if (source[i] !== '_') num += source[i];
        i++;
      }
      if (i < len && /[lLfFdD]/.test(source[i])) i++;
      tokens.push({ kind: 'NUM', value: num, line: startLine });
      continue;
    }
    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      const startLine = line;
      let id = '';
      while (i < len && /[a-zA-Z0-9_$]/.test(source[i])) {
        id += source[i++];
      }
      tokens.push({ kind: 'IDENT', value: id, line: startLine });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ kind: 'OP', value: two, line });
      i += 2;
      continue;
    }
    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ kind: 'OP', value: ch, line });
      i++;
      continue;
    }
    if (PUNCS.has(ch)) {
      tokens.push({ kind: 'PUNC', value: ch, line });
      i++;
      continue;
    }
    throw new Error(`Syntax error at line ${line}: unexpected character '${ch}'`);
  }

  tokens.push({ kind: 'EOF', value: '', line });
  return tokens;
}

// ---------------------------------------------------------------------------
// 2. AST Definitions
// ---------------------------------------------------------------------------

interface FieldDecl {
  name: string;
  type: string;
  isStatic: boolean;
  init?: ExprNode;
  line: number;
}

interface ParamDecl {
  name: string;
  type: string;
}

interface MethodDecl {
  name: string;
  returnType: string;
  isStatic: boolean;
  isConstructor: boolean;
  params: ParamDecl[];
  body: StmtNode[];
  line: number;
  file: string;
}

interface ClassDecl {
  name: string;
  file: string;
  line: number;
  fields: FieldDecl[];
  constructors: MethodDecl[];
  methods: MethodDecl[];
  nestedClasses: ClassDecl[];
}

type StmtNode =
  | { type: 'Block'; stmts: StmtNode[]; line: number }
  | { type: 'VarDecl'; varType: string; decls: Array<{ name: string; init?: ExprNode }>; line: number }
  | { type: 'ExprStmt'; expr: ExprNode; line: number }
  | { type: 'If'; test: ExprNode; testText: string; consequent: StmtNode; alternate?: StmtNode; line: number }
  | { type: 'While'; test: ExprNode; testText: string; body: StmtNode; line: number }
  | { type: 'For'; init?: StmtNode; test?: ExprNode; testText: string; update?: ExprNode; body: StmtNode; line: number }
  | { type: 'Return'; expr?: ExprNode; line: number }
  | { type: 'Break'; line: number }
  | { type: 'Continue'; line: number }
  | { type: 'Empty'; line: number };

type ExprNode =
  | { type: 'Literal'; value: number | string | boolean | null; line: number }
  | { type: 'Ident'; name: string; line: number }
  | { type: 'This'; line: number }
  | { type: 'Binary'; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: 'Unary'; op: string; arg: ExprNode; prefix: boolean; line: number }
  | { type: 'Assign'; op: string; left: ExprNode; right: ExprNode; line: number }
  | { type: 'Ternary'; test: ExprNode; cons: ExprNode; alt: ExprNode; line: number }
  | { type: 'Member'; object: ExprNode; prop: string; line: number }
  | { type: 'Index'; object: ExprNode; index: ExprNode; line: number }
  | { type: 'Call'; callee: ExprNode; args: ExprNode[]; line: number }
  | { type: 'NewObject'; className: string; args: ExprNode[]; line: number }
  | { type: 'NewArray'; elemType: string; size?: ExprNode; elements?: ExprNode[]; line: number }
  | { type: 'ArrayLiteral'; elements: ExprNode[]; line: number };

const MODIFIERS = new Set([
  'public', 'private', 'protected', 'static', 'final', 'abstract', 'synchronized', 'volatile', 'transient',
]);
const PRIMITIVE_TYPES = new Set([
  'int', 'long', 'short', 'byte', 'double', 'float', 'boolean', 'char', 'void',
]);

class JavaParser {
  private pos = 0;

  constructor(private tokens: Token[], private file: string, private sourceLines: string[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private expect(val: string): Token {
    const t = this.peek();
    if (t.value !== val) {
      throw new Error(`Syntax error in ${this.file}:${t.line}: expected '${val}', found '${t.value || 'EOF'}'`);
    }
    return this.consume();
  }

  private match(val: string): boolean {
    if (this.peek().value === val) {
      this.consume();
      return true;
    }
    return false;
  }

  public parseFile(): ClassDecl[] {
    const classes: ClassDecl[] = [];
    while (this.peek().kind !== 'EOF') {
      if (this.peek().value === 'package' || this.peek().value === 'import') {
        while (this.peek().kind !== 'EOF' && this.peek().value !== ';') this.consume();
        this.match(';');
        continue;
      }
      if (this.peek().value === ';') {
        this.consume();
        continue;
      }
      classes.push(this.parseClass());
    }
    return classes;
  }

  private skipModifiers(): { isStatic: boolean } {
    let isStatic = false;
    while (this.peek().kind === 'IDENT' && MODIFIERS.has(this.peek().value)) {
      if (this.peek().value === 'static') isStatic = true;
      this.consume();
    }
    return { isStatic };
  }

  private parseTypeName(): string {
    const first = this.consume();
    let name = first.value;
    while (this.peek().value === '.') {
      this.consume();
      name += '.' + this.consume().value;
    }
    // Optional generics <...>
    if (this.peek().value === '<') {
      let depth = 0;
      do {
        const t = this.consume();
        if (t.value === '<') depth++;
        else if (t.value === '>') depth--;
      } while (depth > 0 && this.peek().kind !== 'EOF');
    }
    while (this.peek().value === '[' && this.peek(1).value === ']') {
      this.consume();
      this.consume();
      name += '[]';
    }
    if (this.peek().value === '.' && this.peek(1).value === '.' && this.peek(2).value === '.') {
      this.consume(); this.consume(); this.consume();
      name += '[]';
    }
    return name;
  }

  private parseClass(): ClassDecl {
    const startLine = this.peek().line;
    this.skipModifiers();
    if (this.peek().value !== 'class' && this.peek().value !== 'interface') {
      throw new Error(`Syntax error in ${this.file}:${this.peek().line}: expected 'class', found '${this.peek().value}'`);
    }
    this.consume(); // class
    const name = this.consume().value;

    // Optional extends / implements
    while (this.peek().kind !== 'EOF' && this.peek().value !== '{') {
      this.consume();
    }
    this.expect('{');

    const cls: ClassDecl = {
      name,
      file: this.file,
      line: startLine,
      fields: [],
      constructors: [],
      methods: [],
      nestedClasses: [],
    };

    while (this.peek().kind !== 'EOF' && this.peek().value !== '}') {
      if (this.peek().value === ';') {
        this.consume();
        continue;
      }
      const memberLine = this.peek().line;
      const { isStatic } = this.skipModifiers();

      if (this.peek().value === 'class') {
        cls.nestedClasses.push(this.parseClass());
        continue;
      }

      // Constructor: ClassName(...)
      if (this.peek().value === name && this.peek(1).value === '(') {
        this.consume();
        const params = this.parseParamList();
        const body = this.parseBlockStatements();
        cls.constructors.push({
          name,
          returnType: name,
          isStatic: false,
          isConstructor: true,
          params,
          body,
          line: memberLine,
          file: this.file,
        });
        continue;
      }

      const memberType = this.parseTypeName();
      const memberName = this.consume().value;

      if (this.peek().value === '(') {
        const params = this.parseParamList();
        // Optional throws clause
        while (this.peek().value !== '{' && this.peek().value !== ';' && this.peek().kind !== 'EOF') {
          this.consume();
        }
        const body = this.peek().value === '{' ? this.parseBlockStatements() : (this.match(';'), []);
        cls.methods.push({
          name: memberName,
          returnType: memberType,
          isStatic,
          isConstructor: false,
          params,
          body,
          line: memberLine,
          file: this.file,
        });
      } else {
        // Field(s)
        let init: ExprNode | undefined;
        if (this.match('=')) {
          init = this.parseExpr();
        }
        cls.fields.push({ name: memberName, type: memberType, isStatic, init, line: memberLine });
        while (this.match(',')) {
          const nextName = this.consume().value;
          let nextInit: ExprNode | undefined;
          if (this.match('=')) nextInit = this.parseExpr();
          cls.fields.push({ name: nextName, type: memberType, isStatic, init: nextInit, line: memberLine });
        }
        this.expect(';');
      }
    }

    this.expect('}');
    return cls;
  }

  private parseParamList(): ParamDecl[] {
    this.expect('(');
    const params: ParamDecl[] = [];
    if (this.peek().value !== ')') {
      do {
        this.skipModifiers();
        const type = this.parseTypeName();
        const name = this.consume().value;
        // Support C-style array param `String args[]`
        if (this.peek().value === '[' && this.peek(1).value === ']') {
          this.consume();
          this.consume();
        }
        params.push({ name, type });
      } while (this.match(','));
    }
    this.expect(')');
    return params;
  }

  private parseBlockStatements(): StmtNode[] {
    this.expect('{');
    const stmts: StmtNode[] = [];
    while (this.peek().kind !== 'EOF' && this.peek().value !== '}') {
      stmts.push(this.parseStmt());
    }
    this.expect('}');
    return stmts;
  }

  private looksLikeVarDecl(): boolean {
    let idx = 0;
    while (this.peek(idx).kind === 'IDENT' && MODIFIERS.has(this.peek(idx).value)) {
      idx++;
    }
    const first = this.peek(idx);
    if (first.kind !== 'IDENT') return false;
    if (PRIMITIVE_TYPES.has(first.value)) return true;
    // Skip potential generic / array brackets
    idx++;
    while (this.peek(idx).value === '[' && this.peek(idx + 1).value === ']') {
      idx += 2;
    }
    if (this.peek(idx).value === '<') {
      let depth = 0;
      do {
        const v = this.peek(idx++).value;
        if (v === '<') depth++;
        else if (v === '>') depth--;
      } while (depth > 0 && idx < 40);
    }
    const afterType = this.peek(idx);
    if (afterType.kind !== 'IDENT') return false;
    const afterName = this.peek(idx + 1);
    return (
      afterName.value === '=' ||
      afterName.value === ';' ||
      afterName.value === ',' ||
      afterName.value === '['
    );
  }

  private parseVarDecl(expectSemi: boolean): StmtNode {
    const line = this.peek().line;
    this.skipModifiers();
    const varType = this.parseTypeName();
    const decls: Array<{ name: string; init?: ExprNode }> = [];
    do {
      const name = this.consume().value;
      if (this.peek().value === '[' && this.peek(1).value === ']') {
        this.consume();
        this.consume();
      }
      let init: ExprNode | undefined;
      if (this.match('=')) {
        init = this.peek().value === '{' ? this.parseArrayLiteral() : this.parseExpr();
      }
      decls.push({ name, init });
    } while (this.match(','));
    if (expectSemi) this.expect(';');
    return { type: 'VarDecl', varType, decls, line };
  }

  private parseStmt(): StmtNode {
    const tok = this.peek();
    if (tok.value === ';') {
      this.consume();
      return { type: 'Empty', line: tok.line };
    }
    if (tok.value === '{') {
      return { type: 'Block', stmts: this.parseBlockStatements(), line: tok.line };
    }
    if (tok.value === 'if') {
      this.consume();
      this.expect('(');
      const startPos = this.pos;
      const test = this.parseExpr();
      const testText = this.tokens.slice(startPos, this.pos).map((t) => t.value).join(' ');
      this.expect(')');
      const consequent = this.parseStmt();
      let alternate: StmtNode | undefined;
      if (this.match('else')) {
        alternate = this.parseStmt();
      }
      return { type: 'If', test, testText, consequent, alternate, line: tok.line };
    }
    if (tok.value === 'while') {
      this.consume();
      this.expect('(');
      const startPos = this.pos;
      const test = this.parseExpr();
      const testText = this.tokens.slice(startPos, this.pos).map((t) => t.value).join(' ');
      this.expect(')');
      const body = this.parseStmt();
      return { type: 'While', test, testText, body, line: tok.line };
    }
    if (tok.value === 'for') {
      this.consume();
      this.expect('(');
      let init: StmtNode | undefined;
      if (this.peek().value !== ';') {
        init = this.looksLikeVarDecl()
          ? this.parseVarDecl(false)
          : { type: 'ExprStmt', expr: this.parseExpr(), line: this.peek().line };
      }
      this.expect(';');
      let test: ExprNode | undefined;
      let testText = 'true';
      if (this.peek().value !== ';') {
        const startPos = this.pos;
        test = this.parseExpr();
        testText = this.tokens.slice(startPos, this.pos).map((t) => t.value).join(' ');
      }
      this.expect(';');
      let update: ExprNode | undefined;
      if (this.peek().value !== ')') {
        update = this.parseExpr();
      }
      this.expect(')');
      const body = this.parseStmt();
      return { type: 'For', init, test, testText, update, body, line: tok.line };
    }
    if (tok.value === 'return') {
      this.consume();
      let expr: ExprNode | undefined;
      if (this.peek().value !== ';') {
        expr = this.parseExpr();
      }
      this.expect(';');
      return { type: 'Return', expr, line: tok.line };
    }
    if (tok.value === 'break') {
      this.consume();
      this.expect(';');
      return { type: 'Break', line: tok.line };
    }
    if (tok.value === 'continue') {
      this.consume();
      this.expect(';');
      return { type: 'Continue', line: tok.line };
    }
    if (this.looksLikeVarDecl()) {
      return this.parseVarDecl(true);
    }

    const expr = this.parseExpr();
    this.expect(';');
    return { type: 'ExprStmt', expr, line: tok.line };
  }

  private parseArrayLiteral(): ExprNode {
    const line = this.peek().line;
    this.expect('{');
    const elements: ExprNode[] = [];
    if (this.peek().value !== '}') {
      do {
        if (this.peek().value === '}') break;
        elements.push(this.peek().value === '{' ? this.parseArrayLiteral() : this.parseExpr());
      } while (this.match(','));
    }
    this.expect('}');
    return { type: 'ArrayLiteral', elements, line };
  }

  private parseExpr(): ExprNode {
    return this.parseAssign();
  }

  private parseAssign(): ExprNode {
    const left = this.parseTernary();
    const op = this.peek().value;
    if (['=', '+=', '-=', '*=', '/=', '%='].includes(op)) {
      const line = this.consume().line;
      const right = this.parseAssign();
      return { type: 'Assign', op, left, right, line };
    }
    return left;
  }

  private parseTernary(): ExprNode {
    const test = this.parseOr();
    if (this.match('?')) {
      const cons = this.parseExpr();
      this.expect(':');
      const alt = this.parseTernary();
      return { type: 'Ternary', test, cons, alt, line: test.line };
    }
    return test;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.peek().value === '||') {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseAnd(), line: op.line };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.peek().value === '&&') {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseEquality(), line: op.line };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseRelational();
    while (this.peek().value === '==' || this.peek().value === '!=') {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseRelational(), line: op.line };
    }
    return left;
  }

  private parseRelational(): ExprNode {
    let left = this.parseAdditive();
    while (['<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseAdditive(), line: op.line };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (this.peek().value === '+' || this.peek().value === '-') {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseMultiplicative(), line: op.line };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (['*', '/', '%'].includes(this.peek().value)) {
      const op = this.consume();
      left = { type: 'Binary', op: op.value, left, right: this.parseUnary(), line: op.line };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const tok = this.peek();
    if (['!', '-', '+', '++', '--'].includes(tok.value)) {
      this.consume();
      return { type: 'Unary', op: tok.value, arg: this.parseUnary(), prefix: true, line: tok.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ExprNode {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('.')) {
        const prop = this.consume();
        expr = { type: 'Member', object: expr, prop: prop.value, line: prop.line };
      } else if (this.match('[')) {
        const index = this.parseExpr();
        this.expect(']');
        expr = { type: 'Index', object: expr, index, line: index.line };
      } else if (this.match('(')) {
        const args: ExprNode[] = [];
        if (this.peek().value !== ')') {
          do {
            args.push(this.parseExpr());
          } while (this.match(','));
        }
        this.expect(')');
        expr = { type: 'Call', callee: expr, args, line: expr.line };
      } else if (this.peek().value === '++' || this.peek().value === '--') {
        const op = this.consume();
        expr = { type: 'Unary', op: op.value, arg: expr, prefix: false, line: op.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): ExprNode {
    const tok = this.peek();
    if (tok.kind === 'NUM') {
      this.consume();
      return { type: 'Literal', value: Number(tok.value), line: tok.line };
    }
    if (tok.kind === 'STR' || tok.kind === 'CHAR') {
      this.consume();
      return { type: 'Literal', value: tok.value, line: tok.line };
    }
    if (tok.value === 'true') {
      this.consume();
      return { type: 'Literal', value: true, line: tok.line };
    }
    if (tok.value === 'false') {
      this.consume();
      return { type: 'Literal', value: false, line: tok.line };
    }
    if (tok.value === 'null') {
      this.consume();
      return { type: 'Literal', value: null, line: tok.line };
    }
    if (tok.value === 'this') {
      this.consume();
      return { type: 'This', line: tok.line };
    }
    if (tok.value === 'new') {
      this.consume();
      const typeBase = this.consume().value;
      // Optional generics <>
      if (this.peek().value === '<') {
        let depth = 0;
        do {
          const t = this.consume();
          if (t.value === '<') depth++;
          else if (t.value === '>') depth--;
        } while (depth > 0 && this.peek().kind !== 'EOF');
      }
      if (this.match('[')) {
        if (this.match(']')) {
          const lit = this.parseArrayLiteral();
          return {
            type: 'NewArray',
            elemType: typeBase,
            elements: lit.type === 'ArrayLiteral' ? lit.elements : [],
            line: tok.line,
          };
        }
        const size = this.parseExpr();
        this.expect(']');
        return { type: 'NewArray', elemType: typeBase, size, line: tok.line };
      }
      this.expect('(');
      const args: ExprNode[] = [];
      if (this.peek().value !== ')') {
        do {
          args.push(this.parseExpr());
        } while (this.match(','));
      }
      this.expect(')');
      return { type: 'NewObject', className: typeBase, args, line: tok.line };
    }
    if (this.match('(')) {
      const inner = this.parseExpr();
      this.expect(')');
      return inner;
    }
    if (tok.kind === 'IDENT') {
      this.consume();
      return { type: 'Ident', name: tok.value, line: tok.line };
    }
    throw new Error(`Syntax error in ${this.file}:${tok.line}: unexpected token '${tok.value || 'EOF'}'`);
  }
}

// ---------------------------------------------------------------------------
// 3. Java AST Interpreter & Canonical Event Tracer
// ---------------------------------------------------------------------------

interface RuntimeObject {
  addr: string;
  className: string;
  fields: Record<string, unknown>;
  elements?: unknown[];
}

interface RuntimeFrame {
  frameId: string;
  functionName: string;
  classDecl: ClassDecl;
  file: string;
  line: number;
  thisRef?: string;
  args: Record<string, unknown>;
  locals: Record<string, unknown>;
  returnValue?: unknown;
}

class ReturnSignal {
  constructor(public value: unknown) {}
}
class BreakSignal {}
class ContinueSignal {}
class StepLimitSignal {}
class StopSignal {}
class CancelSignal {}

export interface JavaTraceCallbacks {
  onEvent: (event: ExecutionEvent) => void;
  onStdinWait: (info: { requestId: string; file: string; line: number; prompt: string }) => Promise<string>;
  onLimit: (reason: 'STEP_LIMIT', message: string) => void;
  isStopped: () => boolean;
}

export async function runJavaAstTracer(
  files: SourceFile[],
  entryFile: string,
  maxSteps: number,
  callbacks: JavaTraceCallbacks
): Promise<{ totalSteps: number; exitCode: number; summary: string; status: 'completed' | 'error' | 'limit_reached' | 'stopped' | 'cancelled' }> {
  const classMap = new Map<string, ClassDecl>();
  const linesByFile = new Map<string, string[]>();

  const registerClass = (cls: ClassDecl) => {
    classMap.set(cls.name, cls);
    for (const nested of cls.nestedClasses) {
      registerClass(nested);
    }
  };

  let effectiveFiles = files;
  let effectiveEntry = entryFile;

  const parseAllFiles = (srcFiles: SourceFile[]) => {
    classMap.clear();
    linesByFile.clear();
    for (const f of srcFiles) {
      if (!f.name.endsWith('.java') && srcFiles.length > 1) continue;
      linesByFile.set(f.name, f.content.split(/\r?\n/));
      const tokens = tokenizeJava(f.content);
      const parser = new JavaParser(tokens, f.name, linesByFile.get(f.name)!);
      const parsedClasses = parser.parseFile();
      for (const cls of parsedClasses) {
        registerClass(cls);
      }
    }
  };

  const findMain = (targetEntry: string): { cls: ClassDecl | null; method: MethodDecl | null } => {
    let foundCls: ClassDecl | null = null;
    let foundMethod: MethodDecl | null = null;
    for (const cls of classMap.values()) {
      const found = cls.methods.find((m) => m.name === 'main' && m.isStatic);
      if (found) {
        if (cls.file === targetEntry || !foundMethod) {
          foundCls = cls;
          foundMethod = found;
          if (cls.file === targetEntry) break;
        }
      }
    }
    return { cls: foundCls, method: foundMethod };
  };

  parseAllFiles(effectiveFiles);

  // Locate main(String[] args) — searches entryFile classes AND nested static classes!
  let { cls: mainClass, method: mainMethod } = findMain(effectiveEntry);

  // If no main() exists, automatically synthesize an example driver for the class/method
  if (!mainClass || !mainMethod) {
    const auto = synthesizeAutoDriverIfNeeded(files, 'java', entryFile);
    if (auto.applied) {
      effectiveFiles = auto.files;
      effectiveEntry = auto.entryFile;
      parseAllFiles(effectiveFiles);
      const retry = findMain(effectiveEntry);
      mainClass = retry.cls;
      mainMethod = retry.method;
    }
  }

  if (!mainClass || !mainMethod) {
    throw new Error(`No executable class or 'main(String[] args)' method found in ${entryFile}.`);
  }

  let stepIndex = 0;
  let nextAddrNum = 0x10000;
  const heapMap = new Map<string, RuntimeObject>();
  const callStack: RuntimeFrame[] = [];
  let stdoutPending = '';
  let stderrPending = '';
  const loopCounts = new Map<string, number>();
  const stdinTokens: string[] = [];

  const allocObject = (className: string, fields: Record<string, unknown>, elements?: unknown[]): string => {
    const addr = `0x${(nextAddrNum++).toString(16)}`;
    heapMap.set(addr, { addr, className, fields, elements });
    return `ref:${addr}`;
  };

  const buildHeapSnapshot = (): Record<string, HeapObject> => {
    const out: Record<string, HeapObject> = {};
    for (const [addr, obj] of heapMap.entries()) {
      const refs: string[] = [];
      for (const v of Object.values(obj.fields)) {
        if (typeof v === 'string' && v.startsWith('ref:0x')) refs.push(v.slice(4));
      }
      if (obj.elements) {
        for (const el of obj.elements) {
          if (typeof el === 'string' && el.startsWith('ref:0x')) refs.push(el.slice(4));
        }
      }
      out[addr] = {
        type: obj.className,
        addressKind: 'LOGICAL',
        address: addr,
        fields: { ...obj.fields },
        elements: obj.elements ? [...obj.elements] : undefined,
        refs,
      };
    }
    return out;
  };

  const buildStackSnapshot = (): CallFrame[] =>
    callStack.map((f) => ({
      frameId: f.frameId,
      functionName: `${f.classDecl.name}.${f.functionName}`,
      file: f.file,
      line: f.line,
      isLibrary: false,
      args: { ...f.args },
      locals: { ...f.locals },
      returnValue: f.returnValue,
    }));

  const getLineText = (file: string, line: number): string => {
    const arr = linesByFile.get(file);
    if (arr && line >= 1 && line <= arr.length) return arr[line - 1].trim();
    return '';
  };

  const emitEvent = (
    file: string,
    line: number,
    eventType: ExecutionEvent['eventType'],
    explanation: string,
    extra?: { branchInfo?: BranchInfo; loopInfo?: LoopInfo; stdinPrompt?: string; forceEmit?: boolean }
  ) => {
    if (!extra?.forceEmit) {
      if (callbacks.isStopped()) throw new StopSignal();
      if (stepIndex >= maxSteps) {
        callbacks.onLimit(
          'STEP_LIMIT',
          `Step Limit Reached (${maxSteps} steps). Stopped safely — check for an infinite loop (e.g. missing pointer advance in while loop).`
        );
        throw new StepLimitSignal();
      }
    }

    const isDriverFrame = file.startsWith(AUTO_DRIVER_PREFIX);
    const evt: ExecutionEvent = {
      stepIndex: stepIndex++,
      file,
      line: Math.max(1, line),
      eventType,
      isLibraryFrame: isDriverFrame,
      callStack: buildStackSnapshot(),
      heap: buildHeapSnapshot(),
      stdoutDelta: stdoutPending,
      stderrDelta: stderrPending,
      explanation,
      branchInfo: extra?.branchInfo,
      loopInfo: extra?.loopInfo,
      stdinPrompt: extra?.stdinPrompt,
    };
    stdoutPending = '';
    stderrPending = '';
    callbacks.onEvent(evt);
  };

  const currentFrame = () => callStack[callStack.length - 1];

  const defaultForType = (t: string): unknown => {
    if (['int', 'long', 'short', 'byte', 'double', 'float'].includes(t)) return 0;
    if (t === 'boolean') return false;
    if (t === 'char') return '';
    return null;
  };

  const stringifyJava = (val: unknown): string => {
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'string' && val.startsWith('ref:0x')) {
      const obj = heapMap.get(val.slice(4));
      if (!obj) return val;
      if (obj.elements) return `[${obj.elements.map(stringifyJava).join(', ')}]`;
      return `${obj.className}@${obj.addr}`;
    }
    return String(val);
  };

  const readStdinLine = async (file: string, line: number, prompt: string): Promise<string> => {
    const requestId = `req_${crypto.randomBytes(5).toString('hex')}`;
    emitEvent(file, line, 'STDIN_WAIT', `Paused at ${file}:${line} waiting for Scanner input`, {
      stdinPrompt: prompt,
    });
    try {
      return await callbacks.onStdinWait({ requestId, file, line, prompt });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'STDIN_CANCELLED') throw new CancelSignal();
      if (msg === 'EXECUTION_STOPPED') throw new StopSignal();
      throw err;
    }
  };

  const readNextScannerToken = async (file: string, line: number, prompt: string): Promise<string> => {
    while (stdinTokens.length === 0) {
      const raw = await readStdinLine(file, line, prompt);
      const parts = raw.trim().split(/\s+/).filter(Boolean);
      if (parts.length > 0) stdinTokens.push(...parts);
      else return '';
    }
    return stdinTokens.shift()!;
  };

  const evalExpr = async (expr: ExprNode): Promise<unknown> => {
    const frame = currentFrame();

    switch (expr.type) {
      case 'Literal':
        return expr.value;
      case 'This':
        return frame.thisRef ?? null;
      case 'Ident': {
        if (expr.name in frame.locals) return frame.locals[expr.name];
        if (frame.thisRef) {
          const thisObj = heapMap.get(frame.thisRef.slice(4));
          if (thisObj && expr.name in thisObj.fields) return thisObj.fields[expr.name];
        }
        if (expr.name === 'System' || expr.name === 'Math' || expr.name === 'Integer') {
          return `__builtin:${expr.name}`;
        }
        if (classMap.has(expr.name)) {
          return `__class:${expr.name}`;
        }
        throw new Error(`Undefined identifier '${expr.name}' at ${frame.file}:${expr.line}`);
      }
      case 'ArrayLiteral': {
        const elems: unknown[] = [];
        for (const el of expr.elements) elems.push(await evalExpr(el));
        return allocObject('Array', { length: elems.length }, elems);
      }
      case 'NewArray': {
        if (expr.elements) {
          const elems: unknown[] = [];
          for (const el of expr.elements) elems.push(await evalExpr(el));
          return allocObject(`${expr.elemType}[]`, { length: elems.length }, elems);
        }
        const sz = Math.max(0, Math.min(256, Number(await evalExpr(expr.size!)) || 0));
        const elems = Array.from({ length: sz }, () => defaultForType(expr.elemType));
        return allocObject(`${expr.elemType}[]`, { length: sz }, elems);
      }
      case 'NewObject': {
        if (expr.className === 'Scanner') {
          return allocObject('Scanner', { source: 'System.in' });
        }
        const cls = classMap.get(expr.className);
        if (!cls) {
          throw new Error(`Unknown class '${expr.className}' at ${frame.file}:${expr.line}`);
        }
        const fields: Record<string, unknown> = {};
        for (const fd of cls.fields) {
          if (!fd.isStatic) {
            fields[fd.name] = fd.init ? await evalExpr(fd.init) : defaultForType(fd.type);
          }
        }
        const ref = allocObject(cls.name, fields);
        const argVals: unknown[] = [];
        for (const a of expr.args) argVals.push(await evalExpr(a));

        const ctor = cls.constructors.find((c) => c.params.length === argVals.length);
        if (ctor) {
          await invokeMethod(cls, ctor, argVals, ref);
        }
        return ref;
      }
      case 'Member': {
        const objVal = await evalExpr(expr.object);
        if (objVal === '__builtin:System' && expr.prop === 'out') return '__builtin:System.out';
        if (objVal === '__builtin:System' && expr.prop === 'in') return '__builtin:System.in';
        if (typeof objVal === 'string' && objVal.startsWith('__class:')) {
          return `${objVal}.${expr.prop}`;
        }
        if (typeof objVal === 'string' && objVal.startsWith('ref:0x')) {
          const obj = heapMap.get(objVal.slice(4));
          if (!obj) throw new Error(`NullPointerException at ${frame.file}:${expr.line}`);
          if (expr.prop === 'length' && obj.elements) return obj.elements.length;
          return obj.fields[expr.prop] ?? null;
        }
        if (objVal === null) {
          throw new Error(`NullPointerException accessing '.${expr.prop}' at ${frame.file}:${expr.line}`);
        }
        throw new Error(`Cannot access '.${expr.prop}' at ${frame.file}:${expr.line}`);
      }
      case 'Index': {
        const arrVal = await evalExpr(expr.object);
        const idx = Number(await evalExpr(expr.index));
        if (typeof arrVal === 'string' && arrVal.startsWith('ref:0x')) {
          const obj = heapMap.get(arrVal.slice(4));
          if (obj?.elements) {
            if (idx < 0 || idx >= obj.elements.length) {
              throw new Error(`ArrayIndexOutOfBoundsException: index ${idx} at ${frame.file}:${expr.line}`);
            }
            return obj.elements[idx];
          }
        }
        throw new Error(`Target is not an array at ${frame.file}:${expr.line}`);
      }
      case 'Unary': {
        if (expr.op === '++' || expr.op === '--') {
          const delta = expr.op === '++' ? 1 : -1;
          const prev = Number(await evalExpr(expr.arg));
          const next = prev + delta;
          await assignTarget(expr.arg, next);
          return expr.prefix ? next : prev;
        }
        const v = await evalExpr(expr.arg);
        if (expr.op === '!') return !Boolean(v);
        if (expr.op === '-') return -Number(v);
        return +Number(v);
      }
      case 'Binary': {
        if (expr.op === '&&') {
          const l = await evalExpr(expr.left);
          if (!l) return false;
          return Boolean(await evalExpr(expr.right));
        }
        if (expr.op === '||') {
          const l = await evalExpr(expr.left);
          if (l) return true;
          return Boolean(await evalExpr(expr.right));
        }
        const l = await evalExpr(expr.left);
        const r = await evalExpr(expr.right);
        switch (expr.op) {
          case '+':
            if (typeof l === 'string' && !l.startsWith('ref:0x')) return l + stringifyJava(r);
            if (typeof r === 'string' && !r.startsWith('ref:0x')) return stringifyJava(l) + r;
            return Number(l) + Number(r);
          case '-': return Number(l) - Number(r);
          case '*': return Number(l) * Number(r);
          case '/': {
            const rn = Number(r);
            if (rn === 0) throw new Error(`ArithmeticException: / by zero at ${frame.file}:${expr.line}`);
            const res = Number(l) / rn;
            return Number.isInteger(l) && Number.isInteger(r) ? Math.trunc(res) : res;
          }
          case '%': return Number(l) % Number(r);
          case '==': return l === r;
          case '!=': return l !== r;
          case '<': return Number(l) < Number(r);
          case '<=': return Number(l) <= Number(r);
          case '>': return Number(l) > Number(r);
          case '>=': return Number(l) >= Number(r);
          default: return null;
        }
      }
      case 'Ternary': {
        const cond = Boolean(await evalExpr(expr.test));
        return cond ? evalExpr(expr.cons) : evalExpr(expr.alt);
      }
      case 'Assign': {
        let val = await evalExpr(expr.right);
        if (expr.op !== '=') {
          const cur = Number(await evalExpr(expr.left));
          const rhs = Number(val);
          if (expr.op === '+=') val = cur + rhs;
          else if (expr.op === '-=') val = cur - rhs;
          else if (expr.op === '*=') val = cur * rhs;
          else if (expr.op === '/=') val = Math.trunc(cur / rhs);
          else if (expr.op === '%=') val = cur % rhs;
        }
        await assignTarget(expr.left, val);
        return val;
      }
      case 'Call': {
        const argVals: unknown[] = [];
        for (const a of expr.args) argVals.push(await evalExpr(a));

        if (expr.callee.type === 'Member') {
          const objVal = await evalExpr(expr.callee.object);
          const method = expr.callee.prop;

          if (objVal === '__builtin:System.out') {
            const text = argVals.map(stringifyJava).join(' ');
            stdoutPending += method === 'println' ? text + '\n' : text;
            return null;
          }
          if (objVal === '__builtin:Math') {
            if (method === 'max') return Math.max(Number(argVals[0]), Number(argVals[1]));
            if (method === 'min') return Math.min(Number(argVals[0]), Number(argVals[1]));
            if (method === 'abs') return Math.abs(Number(argVals[0]));
            if (method === 'sqrt') return Math.sqrt(Number(argVals[0]));
            if (method === 'pow') return Math.pow(Number(argVals[0]), Number(argVals[1]));
          }
          if (typeof objVal === 'string' && objVal.startsWith('ref:0x')) {
            const obj = heapMap.get(objVal.slice(4));
            if (obj?.className === 'Scanner') {
              if (method === 'nextInt' || method === 'nextLong') {
                const tok = await readNextScannerToken(frame.file, expr.line, `Scanner.${method}()`);
                return Number.parseInt(tok, 10) || 0;
              }
              if (method === 'nextDouble' || method === 'nextFloat') {
                const tok = await readNextScannerToken(frame.file, expr.line, `Scanner.${method}()`);
                return Number.parseFloat(tok) || 0;
              }
              if (method === 'nextLine') {
                return readStdinLine(frame.file, expr.line, 'Scanner.nextLine()');
              }
              if (method === 'next') {
                return readNextScannerToken(frame.file, expr.line, 'Scanner.next()');
              }
            }
            if (obj) {
              const cls = classMap.get(obj.className);
              const mDecl = cls?.methods.find((m) => m.name === method && m.params.length === argVals.length);
              if (cls && mDecl) {
                return invokeMethod(cls, mDecl, argVals, objVal);
              }
            }
          }
          if (typeof objVal === 'string' && objVal.startsWith('__class:')) {
            const cName = objVal.slice('__class:'.length);
            const cls = classMap.get(cName);
            const mDecl = cls?.methods.find((m) => m.name === method && m.params.length === argVals.length);
            if (cls && mDecl) {
              return invokeMethod(cls, mDecl, argVals);
            }
          }
          if (typeof objVal === 'string' && !objVal.startsWith('ref:0x')) {
            if (method === 'length') return objVal.length;
            if (method === 'charAt') return objVal.charAt(Number(argVals[0]));
            if (method === 'equals') return objVal === String(argVals[0]);
          }
        }

        if (expr.callee.type === 'Ident') {
          const fnName = expr.callee.name;
          // Search current class first, then any loaded class
          let targetCls: ClassDecl | undefined = frame.classDecl;
          let mDecl = targetCls.methods.find((m) => m.name === fnName && m.params.length === argVals.length);
          if (!mDecl) {
            for (const c of classMap.values()) {
              const cand = c.methods.find((m) => m.name === fnName && m.params.length === argVals.length);
              if (cand) {
                targetCls = c;
                mDecl = cand;
                break;
              }
            }
          }
          if (targetCls && mDecl) {
            return invokeMethod(targetCls, mDecl, argVals, mDecl.isStatic ? undefined : frame.thisRef);
          }
        }

        throw new Error(`Unsupported or undefined method call at ${frame.file}:${expr.line}`);
      }
    }
  };

  const assignTarget = async (target: ExprNode, value: unknown): Promise<void> => {
    const frame = currentFrame();
    if (target.type === 'Ident') {
      if (target.name in frame.locals) {
        frame.locals[target.name] = value;
        return;
      }
      if (frame.thisRef) {
        const obj = heapMap.get(frame.thisRef.slice(4));
        if (obj && target.name in obj.fields) {
          obj.fields[target.name] = value;
          return;
        }
      }
      frame.locals[target.name] = value;
      return;
    }
    if (target.type === 'Member') {
      const objVal = await evalExpr(target.object);
      if (typeof objVal !== 'string' || !objVal.startsWith('ref:0x')) {
        throw new Error(`NullPointerException assigning '.${target.prop}' at ${frame.file}:${target.line}`);
      }
      const obj = heapMap.get(objVal.slice(4));
      if (!obj) throw new Error(`NullPointerException at ${frame.file}:${target.line}`);
      obj.fields[target.prop] = value;
      return;
    }
    if (target.type === 'Index') {
      const arrVal = await evalExpr(target.object);
      const idx = Number(await evalExpr(target.index));
      if (typeof arrVal === 'string' && arrVal.startsWith('ref:0x')) {
        const obj = heapMap.get(arrVal.slice(4));
        if (obj?.elements) {
          obj.elements[idx] = value;
          return;
        }
      }
      throw new Error(`Target is not an array at ${frame.file}:${target.line}`);
    }
  };

  const execStmt = async (stmt: StmtNode): Promise<void> => {
    const frame = currentFrame();
    frame.line = stmt.line;
    const srcText = getLineText(frame.file, stmt.line);

    switch (stmt.type) {
      case 'Empty':
        return;
      case 'Block':
        for (const s of stmt.stmts) {
          await execStmt(s);
        }
        return;
      case 'VarDecl':
        for (const d of stmt.decls) {
          frame.locals[d.name] = d.init ? await evalExpr(d.init) : defaultForType(stmt.varType);
        }
        emitEvent(frame.file, stmt.line, 'LINE', `Executed ${frame.file}:${stmt.line} — ${srcText}`);
        return;
      case 'ExprStmt':
        await evalExpr(stmt.expr);
        emitEvent(frame.file, stmt.line, 'LINE', `Executed ${frame.file}:${stmt.line} — ${srcText}`);
        return;
      case 'If': {
        const res = Boolean(await evalExpr(stmt.test));
        emitEvent(frame.file, stmt.line, 'LINE', `Evaluated condition at ${frame.file}:${stmt.line} — ${srcText}`, {
          branchInfo: {
            expression: stmt.testText,
            evaluatedValues: {},
            result: res,
            branchTaken: res ? 'IF / TRUE' : stmt.alternate ? 'ELSE' : 'SKIP',
          },
        });
        if (res) {
          await execStmt(stmt.consequent);
        } else if (stmt.alternate) {
          await execStmt(stmt.alternate);
        }
        return;
      }
      case 'While': {
        const lid = `${frame.file}:L${stmt.line}`;
        while (true) {
          const cond = Boolean(await evalExpr(stmt.test));
          const iter = (loopCounts.get(lid) ?? 0) + 1;
          loopCounts.set(lid, iter);
          emitEvent(frame.file, stmt.line, 'LINE', `Loop check (iteration ${iter}) — ${srcText}`, {
            loopInfo: {
              loopId: lid,
              iteration: iter,
              condition: stmt.testText,
              continues: cond,
            },
          });
          if (iter % 25 === 0) {
            await new Promise((r) => setImmediate(r));
          }
          if (!cond) break;
          try {
            await execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'For': {
        const lid = `${frame.file}:L${stmt.line}`;
        if (stmt.init) await execStmt(stmt.init);
        while (true) {
          const cond = stmt.test ? Boolean(await evalExpr(stmt.test)) : true;
          const iter = (loopCounts.get(lid) ?? 0) + 1;
          loopCounts.set(lid, iter);
          emitEvent(frame.file, stmt.line, 'LINE', `For loop (iteration ${iter}) — ${srcText}`, {
            loopInfo: {
              loopId: lid,
              iteration: iter,
              condition: stmt.testText,
              continues: cond,
            },
          });
          if (iter % 25 === 0) {
            await new Promise((r) => setImmediate(r));
          }
          if (!cond) break;
          try {
            await execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              if (stmt.update) await evalExpr(stmt.update);
              continue;
            }
            throw sig;
          }
          if (stmt.update) await evalExpr(stmt.update);
        }
        return;
      }
      case 'Return': {
        const val = stmt.expr ? await evalExpr(stmt.expr) : undefined;
        emitEvent(frame.file, stmt.line, 'LINE', `Return at ${frame.file}:${stmt.line} — ${srcText}`);
        throw new ReturnSignal(val);
      }
      case 'Break':
        throw new BreakSignal();
      case 'Continue':
        throw new ContinueSignal();
    }
  };

  const invokeMethod = async (
    cls: ClassDecl,
    method: MethodDecl,
    argVals: unknown[],
    thisRef?: string
  ): Promise<unknown> => {
    if (callStack.length >= 60) {
      throw new Error(
        `StackOverflowError: maximum recursion depth (60) reached in ${cls.name}.${method.name}() — check base case or recursive arguments.`
      );
    }

    const argsRecord: Record<string, unknown> = {};
    const localsRecord: Record<string, unknown> = {};
    if (thisRef) localsRecord['this'] = thisRef;
    method.params.forEach((p, idx) => {
      const val = idx < argVals.length ? argVals[idx] : defaultForType(p.type);
      argsRecord[p.name] = val;
      localsRecord[p.name] = val;
    });

    const frame: RuntimeFrame = {
      frameId: `jf_${callStack.length}_${stepIndex}`,
      functionName: method.isConstructor ? `<init>` : method.name,
      classDecl: cls,
      file: method.file,
      line: method.line,
      thisRef,
      args: argsRecord,
      locals: localsRecord,
    };

    callStack.push(frame);
    emitEvent(
      method.file,
      method.line,
      'CALL',
      `Called ${cls.name}.${method.isConstructor ? cls.name : method.name}() at ${method.file}:${method.line}`
    );

    let retVal: unknown = undefined;
    try {
      for (const s of method.body) {
        await execStmt(s);
      }
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        retVal = sig.value;
      } else {
        throw sig;
      }
    }

    frame.returnValue = retVal;
    emitEvent(
      method.file,
      frame.line,
      'RETURN',
      `Returned from ${cls.name}.${method.name}()${retVal !== undefined ? ` with ${stringifyJava(retVal)}` : ''}`
    );
    callStack.pop();
    return retVal;
  };

  let exitCode = 0;
  let summary = '';
  let status: 'completed' | 'error' | 'limit_reached' | 'stopped' | 'cancelled' = 'completed';
  try {
    await invokeMethod(mainClass, mainMethod, [allocObject('String[]', { length: 0 }, [])]);
    summary = `Executed ${stepIndex} real Java steps (${mainClass.name}.main).`;
  } catch (err) {
    if (err instanceof StepLimitSignal) {
      exitCode = 124;
      status = 'limit_reached';
      summary = `Step Limit Reached (${maxSteps} steps).`;
    } else if (err instanceof StopSignal) {
      exitCode = 130;
      status = 'stopped';
      summary = 'Execution stopped by user.';
    } else if (err instanceof CancelSignal) {
      exitCode = 130;
      status = 'cancelled';
      summary = 'Execution cancelled during STDIN input wait.';
    } else {
      exitCode = 1;
      status = 'error';
      const msg = err instanceof Error ? err.message : String(err);
      stderrPending += msg + '\n';
      const last = callStack[callStack.length - 1];
      emitEvent(last?.file ?? entryFile, last?.line ?? 1, 'EXCEPTION', msg, { forceEmit: true });
      summary = msg;
    }
  }

  const lastMainStmtLine =
    mainMethod.body.length > 0
      ? mainMethod.body[mainMethod.body.length - 1].line
      : mainMethod.line;
  emitEvent(entryFile, Math.max(mainMethod.line, lastMainStmtLine), 'EXIT', summary, { forceEmit: true });
  return { totalSteps: stepIndex, exitCode, summary, status };
}
