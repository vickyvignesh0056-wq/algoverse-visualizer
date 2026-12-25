import crypto from 'node:crypto';
import type {
  BranchInfo,
  CallFrame,
  ExecutionEvent,
  HeapObject,
  LoopInfo,
  SourceFile,
} from '../../shared/schema';

/**
 * Line-by-line C / C++ Statement & Expression Tracer.
 * Executes C/C++ source code statement-by-statement from the first line of main()
 * through the final return, tracking variables, arrays, std::vector, structs/pointers,
 * functions, recursion, loops, branches, cout/printf, and live cin/scanf STDIN.
 */

type TokKind = 'NUM' | 'STR' | 'CHAR' | 'IDENT' | 'OP' | 'PUNC' | 'EOF';

interface Token {
  kind: TokKind;
  value: string;
  line: number;
}

const TWO_CHAR_OPS = new Set([
  '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '<<', '>>', '->', '::',
]);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '?', ':', '&', '|', '^', '~']);
const PUNCS = new Set(['{', '}', '(', ')', '[', ']', ';', ',', '.']);

function tokenizeCpp(source: string): Token[] {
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
    // Preprocessor directive (#include, #define, etc.)
    if (ch === '#') {
      while (i < len && source[i] !== '\n') i++;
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
          else if (esc === '\\') s += '\\';
          else if (esc === '"') s += '"';
          else s += esc;
          i += 2;
        } else {
          if (source[i] === '\n') line++;
          s += source[i++];
        }
      }
      i++;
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
          const esc = source[i + 1];
          c += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          c += source[i++];
        }
      }
      i++;
      tokens.push({ kind: 'CHAR', value: c, line: startLine });
      continue;
    }
    // Numeric literal
    if (/[0-9]/.test(ch)) {
      const startLine = line;
      let num = '';
      while (i < len && /[0-9._]/.test(source[i])) {
        if (source[i] !== '_') num += source[i];
        i++;
      }
      while (i < len && /[uUlLfF]/.test(source[i])) i++;
      tokens.push({ kind: 'NUM', value: num, line: startLine });
      continue;
    }
    // Identifier
    if (/[a-zA-Z_]/.test(ch)) {
      const startLine = line;
      let id = '';
      while (i < len && /[a-zA-Z0-9_]/.test(source[i])) {
        id += source[i++];
      }
      tokens.push({ kind: 'IDENT', value: id, line: startLine });
      continue;
    }
    // Two-char operator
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
    i++;
  }

  tokens.push({ kind: 'EOF', value: '', line });
  return tokens;
}

// ---------------------------------------------------------------------------
// 2. AST Types
// ---------------------------------------------------------------------------

interface StructDecl {
  name: string;
  fields: Array<{ name: string; type: string; defaultVal?: Expr }>;
  ctor?: { params: Array<{ name: string; type: string }>; body: Stmt[]; line: number };
}

interface FuncDecl {
  name: string;
  returnType: string;
  params: Array<{ name: string; type: string; isRef: boolean }>;
  body: Stmt[];
  file: string;
  line: number;
  endLine: number;
}

type Stmt =
  | { kind: 'Block'; stmts: Stmt[]; line: number }
  | { kind: 'VarDecl'; varType: string; decls: Array<{ name: string; isArray: boolean; arraySize?: Expr; init?: Expr }>; line: number }
  | { kind: 'ExprStmt'; expr: Expr; line: number }
  | { kind: 'If'; test: Expr; testText: string; cons: Stmt; alt?: Stmt; line: number }
  | { kind: 'While'; test: Expr; testText: string; body: Stmt; line: number }
  | { kind: 'DoWhile'; test: Expr; testText: string; body: Stmt; line: number }
  | { kind: 'For'; init?: Stmt; test?: Expr; testText: string; update?: Expr; body: Stmt; line: number }
  | { kind: 'Return'; expr?: Expr; line: number }
  | { kind: 'Break'; line: number }
  | { kind: 'Continue'; line: number };

type Expr =
  | { kind: 'Lit'; value: number | string | boolean | null }
  | { kind: 'Ident'; name: string }
  | { kind: 'Unary'; op: string; arg: Expr; prefix: boolean }
  | { kind: 'Binary'; op: string; left: Expr; right: Expr }
  | { kind: 'Assign'; op: string; target: Expr; value: Expr }
  | { kind: 'Call'; callee: Expr; args: Expr[]; line: number }
  | { kind: 'Member'; obj: Expr; prop: string; isArrow: boolean }
  | { kind: 'Index'; obj: Expr; index: Expr }
  | { kind: 'ArrayInit'; elements: Expr[] }
  | { kind: 'NewStruct'; structName: string; args: Expr[]; line: number }
  | { kind: 'Ternary'; test: Expr; cons: Expr; alt: Expr };

const BASE_TYPES = new Set([
  'int', 'long', 'short', 'float', 'double', 'char', 'bool', 'void', 'string', 'auto', 'size_t', 'unsigned', 'signed', 'const', 'static',
]);

// ---------------------------------------------------------------------------
// 3. Parser
// ---------------------------------------------------------------------------

class CppParser {
  private pos = 0;
  private knownStructs = new Set<string>();

  constructor(private tokens: Token[], private file: string, private lines: string[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private next(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private match(val: string): boolean {
    if (this.peek().value === val) {
      this.next();
      return true;
    }
    return false;
  }

  private expect(val: string): Token {
    const t = this.peek();
    if (t.value !== val) {
      throw new Error(`Parse error in ${this.file}:${t.line} — expected '${val}', found '${t.value || 'EOF'}'`);
    }
    return this.next();
  }

  private skipStdPrefix() {
    if (this.peek().value === 'std' && this.peek(1).value === '::') {
      this.next();
      this.next();
    }
  }

  private isTypeStart(offset = 0): boolean {
    let idx = offset;
    if (this.peek(idx).value === 'std' && this.peek(idx + 1).value === '::') {
      idx += 2;
    }
    const v = this.peek(idx).value;
    if (BASE_TYPES.has(v) || v === 'vector' || v === 'struct' || this.knownStructs.has(v)) {
      return true;
    }
    return false;
  }

  private parseTypeName(): { typeName: string; isRef: boolean } {
    const parts: string[] = [];
    let isRef = false;

    while (true) {
      this.skipStdPrefix();
      const v = this.peek().value;
      if (v === 'const' || v === 'static' || v === 'unsigned' || v === 'signed' || v === 'struct') {
        this.next();
        continue;
      }
      if (v === 'long' && (this.peek(1).value === 'long' || this.peek(1).value === 'int' || this.peek(1).value === 'double')) {
        parts.push(this.next().value);
        continue;
      }
      if (BASE_TYPES.has(v) || v === 'vector' || this.knownStructs.has(v)) {
        parts.push(this.next().value);
        // Template args like vector<int>
        if (this.peek().value === '<') {
          let depth = 0;
          let tmpl = '';
          do {
            const tk = this.next();
            if (tk.value === '<') depth++;
            else if (tk.value === '>') depth--;
            tmpl += tk.value;
          } while (depth > 0 && this.peek().kind !== 'EOF');
          parts[parts.length - 1] += tmpl;
        }
        break;
      }
      break;
    }

    while (this.peek().value === '*' || this.peek().value === '&') {
      const sym = this.next().value;
      if (sym === '&') isRef = true;
      else parts.push('*');
    }

    return { typeName: parts.join('') || 'int', isRef };
  }

  public parseProgram(): { structs: StructDecl[]; funcs: FuncDecl[]; globals: Stmt[] } {
    const structs: StructDecl[] = [];
    const funcs: FuncDecl[] = [];
    const globals: Stmt[] = [];

    // First pass: collect struct/class names so pointer declarations recognize them
    for (let i = 0; i < this.tokens.length - 1; i++) {
      if ((this.tokens[i].value === 'struct' || this.tokens[i].value === 'class') && this.tokens[i + 1].kind === 'IDENT') {
        this.knownStructs.add(this.tokens[i + 1].value);
      }
    }

    while (this.peek().kind !== 'EOF') {
      // using namespace std;
      if (this.peek().value === 'using') {
        while (this.peek().kind !== 'EOF' && this.peek().value !== ';') this.next();
        this.match(';');
        continue;
      }

      // struct / class definition
      if ((this.peek().value === 'struct' || this.peek().value === 'class') && this.peek(2).value === '{') {
        structs.push(this.parseStruct());
        continue;
      }

      if (this.isTypeStart()) {
        const save = this.pos;
        const startLine = this.peek().line;
        const { typeName } = this.parseTypeName();
        if (this.peek().kind === 'IDENT' && this.peek(1).value === '(') {
          const funcName = this.next().value;
          this.expect('(');
          const params: Array<{ name: string; type: string; isRef: boolean }> = [];
          while (this.peek().value !== ')' && this.peek().kind !== 'EOF') {
            if (this.peek().value === 'void' && this.peek(1).value === ')') {
              this.next();
              break;
            }
            const pt = this.parseTypeName();
            const pname = this.peek().kind === 'IDENT' ? this.next().value : `arg${params.length}`;
            if (this.peek().value === '[') {
              this.next();
              while (this.peek().value !== ']' && this.peek().kind !== 'EOF') this.next();
              this.match(']');
            }
            params.push({ name: pname, type: pt.typeName, isRef: pt.isRef });
            if (!this.match(',')) break;
          }
          this.expect(')');
          // Prototype declaration ending with ;
          if (this.match(';')) {
            continue;
          }
          const bodyBlock = this.parseBlock();
          const endLine = this.tokens[Math.max(0, this.pos - 1)]?.line ?? startLine;
          funcs.push({
            name: funcName,
            returnType: typeName,
            params,
            body: bodyBlock.stmts,
            file: this.file,
            line: startLine,
            endLine,
          });
          continue;
        } else {
          this.pos = save;
          globals.push(this.parseVarDecl(true));
          continue;
        }
      }

      // Skip stray tokens safely
      this.next();
    }

    return { structs, funcs, globals };
  }

  private parseStruct(): StructDecl {
    this.next(); // struct/class
    const name = this.next().value;
    this.knownStructs.add(name);
    this.expect('{');
    const fields: StructDecl['fields'] = [];
    let ctor: StructDecl['ctor'];

    while (this.peek().value !== '}' && this.peek().kind !== 'EOF') {
      if ((this.peek().value === 'public' || this.peek().value === 'private' || this.peek().value === 'protected') && this.peek(1).value === ':') {
        this.next();
        this.next();
        continue;
      }
      // Constructor: Node(int d) : data(d), next(nullptr) { ... }
      if (this.peek().value === name && this.peek(1).value === '(') {
        const line = this.peek().line;
        this.next();
        this.expect('(');
        const params: Array<{ name: string; type: string }> = [];
        while (this.peek().value !== ')' && this.peek().kind !== 'EOF') {
          const pt = this.parseTypeName();
          const pname = this.next().value;
          params.push({ name: pname, type: pt.typeName });
          if (!this.match(',')) break;
        }
        this.expect(')');
        const initStmts: Stmt[] = [];
        if (this.match(':')) {
          while (this.peek().value !== '{' && this.peek().kind !== 'EOF') {
            const fname = this.next().value;
            this.expect('(');
            const valExpr = this.parseExpr();
            this.expect(')');
            initStmts.push({
              kind: 'ExprStmt',
              expr: {
                kind: 'Assign',
                op: '=',
                target: { kind: 'Member', obj: { kind: 'Ident', name: 'this' }, prop: fname, isArrow: true },
                value: valExpr,
              },
              line,
            });
            if (!this.match(',')) break;
          }
        }
        const blk = this.parseBlock();
        ctor = { params, body: [...initStmts, ...blk.stmts], line };
        continue;
      }

      if (this.isTypeStart()) {
        const ft = this.parseTypeName();
        const fname = this.next().value;
        let defVal: Expr | undefined;
        if (this.match('=')) defVal = this.parseExpr();
        this.match(';');
        fields.push({ name: fname, type: ft.typeName, defaultVal: defVal });
        continue;
      }
      this.next();
    }
    this.expect('}');
    this.match(';');
    return { name, fields, ctor };
  }

  private parseBlock(): { kind: 'Block'; stmts: Stmt[]; line: number } {
    const line = this.peek().line;
    this.expect('{');
    const stmts: Stmt[] = [];
    while (this.peek().value !== '}' && this.peek().kind !== 'EOF') {
      stmts.push(this.parseStmt());
    }
    this.expect('}');
    return { kind: 'Block', stmts, line };
  }

  private parseVarDecl(expectSemi: boolean): Stmt {
    const line = this.peek().line;
    const { typeName } = this.parseTypeName();
    const decls: Array<{ name: string; isArray: boolean; arraySize?: Expr; init?: Expr }> = [];

    while (true) {
      while (this.peek().value === '*' || this.peek().value === '&') this.next();
      const name = this.next().value;
      let isArray = typeName.startsWith('vector');
      let arraySize: Expr | undefined;
      let init: Expr | undefined;

      if (this.match('[')) {
        isArray = true;
        if (this.peek().value !== ']') {
          arraySize = this.parseExpr();
        }
        this.expect(']');
      }

      // Constructor style vector<int> a(n) or a(n, 0)
      if (typeName.startsWith('vector') && this.peek().value === '(') {
        this.next();
        const args: Expr[] = [];
        while (this.peek().value !== ')' && this.peek().kind !== 'EOF') {
          args.push(this.parseExpr());
          if (!this.match(',')) break;
        }
        this.expect(')');
        if (args.length >= 1) arraySize = args[0];
        if (args.length >= 2) init = args[1];
      } else if (this.match('=')) {
        if (this.peek().value === '{') {
          init = this.parseArrayInit();
        } else {
          init = this.parseExpr();
        }
      } else if (this.peek().value === '{') {
        init = this.parseArrayInit();
      }

      decls.push({ name, isArray, arraySize, init });
      if (!this.match(',')) break;
    }

    if (expectSemi) this.match(';');
    return { kind: 'VarDecl', varType: typeName, decls, line };
  }

  private parseArrayInit(): Expr {
    this.expect('{');
    const elements: Expr[] = [];
    while (this.peek().value !== '}' && this.peek().kind !== 'EOF') {
      elements.push(this.parseExpr());
      if (!this.match(',')) break;
    }
    this.expect('}');
    return { kind: 'ArrayInit', elements };
  }

  private parseStmt(): Stmt {
    const t = this.peek();

    if (t.value === '{') return this.parseBlock();

    if (t.value === 'if') {
      this.next();
      this.expect('(');
      const startTok = this.pos;
      const test = this.parseExpr();
      const testText = this.tokens.slice(startTok, this.pos).map((tk) => tk.value).join(' ');
      this.expect(')');
      const cons = this.parseStmt();
      let alt: Stmt | undefined;
      if (this.match('else')) {
        alt = this.parseStmt();
      }
      return { kind: 'If', test, testText, cons, alt, line: t.line };
    }

    if (t.value === 'while') {
      this.next();
      this.expect('(');
      const startTok = this.pos;
      const test = this.parseExpr();
      const testText = this.tokens.slice(startTok, this.pos).map((tk) => tk.value).join(' ');
      this.expect(')');
      const body = this.parseStmt();
      return { kind: 'While', test, testText, body, line: t.line };
    }

    if (t.value === 'do') {
      this.next();
      const body = this.parseStmt();
      this.expect('while');
      this.expect('(');
      const startTok = this.pos;
      const test = this.parseExpr();
      const testText = this.tokens.slice(startTok, this.pos).map((tk) => tk.value).join(' ');
      this.expect(')');
      this.match(';');
      return { kind: 'DoWhile', test, testText, body, line: t.line };
    }

    if (t.value === 'for') {
      this.next();
      this.expect('(');
      let init: Stmt | undefined;
      if (this.peek().value !== ';') {
        if (this.isTypeStart()) {
          init = this.parseVarDecl(false);
        } else {
          init = { kind: 'ExprStmt', expr: this.parseExpr(), line: this.peek().line };
        }
      }
      this.expect(';');
      let test: Expr | undefined;
      let testText = 'true';
      if (this.peek().value !== ';') {
        const startTok = this.pos;
        test = this.parseExpr();
        testText = this.tokens.slice(startTok, this.pos).map((tk) => tk.value).join(' ');
      }
      this.expect(';');
      let update: Expr | undefined;
      if (this.peek().value !== ')') {
        update = this.parseExpr();
      }
      this.expect(')');
      const body = this.parseStmt();
      return { kind: 'For', init, test, testText, update, body, line: t.line };
    }

    if (t.value === 'return') {
      this.next();
      let expr: Expr | undefined;
      if (this.peek().value !== ';') {
        expr = this.parseExpr();
      }
      this.match(';');
      return { kind: 'Return', expr, line: t.line };
    }

    if (t.value === 'break') {
      this.next();
      this.match(';');
      return { kind: 'Break', line: t.line };
    }

    if (t.value === 'continue') {
      this.next();
      this.match(';');
      return { kind: 'Continue', line: t.line };
    }

    if (t.value === ';') {
      this.next();
      return { kind: 'Block', stmts: [], line: t.line };
    }

    if (this.isTypeStart()) {
      // Disambiguate `std::cout` vs type declaration
      const look = this.peek().value === 'std' && this.peek(1).value === '::' ? this.peek(2).value : this.peek().value;
      if (look !== 'cout' && look !== 'cin' && look !== 'cerr' && look !== 'endl') {
        return this.parseVarDecl(true);
      }
    }

    const expr = this.parseExpr();
    this.match(';');
    return { kind: 'ExprStmt', expr, line: t.line };
  }

  private parseExpr(): Expr {
    return this.parseAssign();
  }

  private parseAssign(): Expr {
    const left = this.parseTernary();
    const op = this.peek().value;
    if (op === '=' || op === '+=' || op === '-=' || op === '*=' || op === '/=' || op === '%=') {
      this.next();
      const right = this.parseAssign();
      return { kind: 'Assign', op, target: left, value: right };
    }
    return left;
  }

  private parseTernary(): Expr {
    const cond = this.parseOr();
    if (this.match('?')) {
      const cons = this.parseExpr();
      this.expect(':');
      const alt = this.parseTernary();
      return { kind: 'Ternary', test: cond, cons, alt };
    }
    return cond;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek().value === '||') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.peek().value === '&&') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseRelational();
    while (this.peek().value === '==' || this.peek().value === '!=') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseRelational() };
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseShift();
    while (
      this.peek().value === '<' ||
      this.peek().value === '>' ||
      this.peek().value === '<=' ||
      this.peek().value === '>='
    ) {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseShift() };
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdditive();
    while (this.peek().value === '<<' || this.peek().value === '>>') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.peek().value === '+' || this.peek().value === '-') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%') {
      const op = this.next().value;
      left = { kind: 'Binary', op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): Expr {
    const v = this.peek().value;
    if (v === '!' || v === '-' || v === '+' || v === '++' || v === '--' || v === '&' || v === '*') {
      this.next();
      return { kind: 'Unary', op: v, arg: this.parseUnary(), prefix: true };
    }
    if (v === 'sizeof') {
      this.next();
      this.expect('(');
      const inner = this.parseExpr();
      this.expect(')');
      return { kind: 'Call', callee: { kind: 'Ident', name: 'sizeof' }, args: [inner], line: this.peek().line };
    }
    if (v === 'new') {
      const line = this.next().line;
      const structName = this.next().value;
      const args: Expr[] = [];
      if (this.match('(')) {
        while (this.peek().value !== ')' && this.peek().kind !== 'EOF') {
          args.push(this.parseExpr());
          if (!this.match(',')) break;
        }
        this.expect(')');
      }
      return { kind: 'NewStruct', structName, args, line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek().value === '(') {
        const line = this.next().line;
        const args: Expr[] = [];
        while (this.peek().value !== ')' && this.peek().kind !== 'EOF') {
          args.push(this.parseExpr());
          if (!this.match(',')) break;
        }
        this.expect(')');
        expr = { kind: 'Call', callee: expr, args, line };
      } else if (this.peek().value === '[') {
        this.next();
        const index = this.parseExpr();
        this.expect(']');
        expr = { kind: 'Index', obj: expr, index };
      } else if (this.peek().value === '.' || this.peek().value === '->') {
        const isArrow = this.next().value === '->';
        const prop = this.next().value;
        expr = { kind: 'Member', obj: expr, prop, isArrow };
      } else if (this.peek().value === '++' || this.peek().value === '--') {
        const op = this.next().value;
        expr = { kind: 'Unary', op, arg: expr, prefix: false };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    this.skipStdPrefix();
    const t = this.peek();

    if (t.kind === 'NUM') {
      this.next();
      return { kind: 'Lit', value: t.value.includes('.') ? parseFloat(t.value) : parseInt(t.value, 10) };
    }
    if (t.kind === 'STR' || t.kind === 'CHAR') {
      this.next();
      return { kind: 'Lit', value: t.value };
    }
    if (t.value === 'true') {
      this.next();
      return { kind: 'Lit', value: true };
    }
    if (t.value === 'false') {
      this.next();
      return { kind: 'Lit', value: false };
    }
    if (t.value === 'nullptr' || t.value === 'NULL') {
      this.next();
      return { kind: 'Lit', value: null };
    }
    if (t.kind === 'IDENT') {
      this.next();
      return { kind: 'Ident', name: t.value };
    }
    if (t.value === '(') {
      this.next();
      const inner = this.parseExpr();
      this.expect(')');
      return inner;
    }
    throw new Error(`Unexpected token '${t.value || 'EOF'}' at ${this.file}:${t.line}`);
  }
}

// ---------------------------------------------------------------------------
// 4. Interpreter / Line-by-Line Execution Engine
// ---------------------------------------------------------------------------

class ReturnSignal {
  constructor(public value: unknown) {}
}
class BreakSignal {}
class ContinueSignal {}
class StepLimitSignal {}
class StopSignal {}
class CancelSignal {}

interface CppFrame {
  frameId: string;
  functionName: string;
  file: string;
  line: number;
  args: Record<string, unknown>;
  locals: Record<string, unknown>;
  returnValue?: unknown;
}

export interface CppTracerCallbacks {
  onEvent: (evt: ExecutionEvent) => void;
  onStdinWait: (info: { requestId: string; file: string; line: number; prompt: string }) => Promise<string>;
  onLimit: (reason: 'STEP_LIMIT', message: string) => void;
  isStopped: () => boolean;
}

export interface CppTracerResult {
  totalSteps: number;
  exitCode: number;
  summary: string;
  status: 'completed' | 'error' | 'limit_reached' | 'stopped' | 'cancelled';
}

function formatPrintf(fmt: string, args: unknown[]): string {
  let idx = 0;
  return fmt.replace(/%[-+0-9.]*[diufFeEgGxXosc%]/g, (spec) => {
    if (spec === '%%') return '%';
    const val = args[idx++];
    if (val === undefined) return '';
    if (spec.endsWith('f')) {
      const m = spec.match(/\.(\d+)f$/);
      const num = Number(val);
      return m ? num.toFixed(Number(m[1])) : String(num);
    }
    return String(val);
  });
}

export async function runCCppTracer(
  files: SourceFile[],
  entryFile: string,
  language: 'c' | 'cpp',
  maxSteps: number,
  callbacks: CppTracerCallbacks
): Promise<CppTracerResult> {
  const sourceByFile = new Map<string, string[]>();
  const structs = new Map<string, StructDecl>();
  const funcs = new Map<string, FuncDecl>();
  const globalStmts: Array<{ file: string; stmt: Stmt }> = [];

  // Parse all non-header & header files
  for (const f of files) {
    const lines = f.content.split(/\r?\n/);
    sourceByFile.set(f.name, lines);
    const tokens = tokenizeCpp(f.content);
    const parser = new CppParser(tokens, f.name, lines);
    const parsed = parser.parseProgram();
    for (const s of parsed.structs) structs.set(s.name, s);
    for (const fn of parsed.funcs) funcs.set(fn.name, fn);
    for (const g of parsed.globals) globalStmts.push({ file: f.name, stmt: g });
  }

  const mainFn = funcs.get('main');
  if (!mainFn) {
    throw new Error(`No int main() entry point found in ${entryFile}.`);
  }

  const heap: Record<string, HeapObject> = {};
  let nextAddr = 0x20001;
  const allocHeap = (
    type: string,
    fields: Record<string, unknown>,
    elements?: unknown[]
  ): string => {
    const addr = `0x${nextAddr.toString(16)}`;
    nextAddr++;
    heap[addr] = {
      type,
      addressKind: 'LOGICAL',
      address: addr,
      fields,
      ...(elements !== undefined ? { elements } : {}),
      refs: [],
    };
    return `ref:${addr}`;
  };

  const globals: Record<string, unknown> = {};
  const callStack: CppFrame[] = [];
  let stepIndex = 0;
  let stdoutPending = '';
  let stderrPending = '';
  const stdinBuffer: string[] = [];
  const loopCounts = new Map<string, number>();
  let lastExecutedLine = mainFn.line;

  const snapshotHeap = (): Record<string, HeapObject> => {
    const out: Record<string, HeapObject> = {};
    for (const [addr, obj] of Object.entries(heap)) {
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
        ...obj,
        fields: { ...obj.fields },
        ...(obj.elements ? { elements: [...obj.elements] } : {}),
        refs,
      };
    }
    return out;
  };

  const emitEvent = (
    file: string,
    line: number,
    eventType: ExecutionEvent['eventType'],
    explanation: string,
    extra?: { branchInfo?: BranchInfo; loopInfo?: LoopInfo; stdinPrompt?: string; forceEmit?: boolean }
  ) => {
    if (!extra?.forceEmit && callbacks.isStopped()) throw new StopSignal();
    if (!extra?.forceEmit && stepIndex >= maxSteps) {
      callbacks.onLimit('STEP_LIMIT', `Step Limit Reached (${maxSteps} steps).`);
      throw new StepLimitSignal();
    }
    lastExecutedLine = line;
    const frames: CallFrame[] = callStack.map((f) => ({
      frameId: f.frameId,
      functionName: f.functionName,
      file: f.file,
      line: f.line,
      isLibrary: false,
      args: { ...f.args },
      locals: { ...f.locals },
      ...(f.returnValue !== undefined ? { returnValue: f.returnValue } : {}),
    }));

    const evt: ExecutionEvent = {
      stepIndex: stepIndex++,
      file,
      line: Math.max(1, line),
      eventType,
      isLibraryFrame: false,
      callStack: frames,
      heap: snapshotHeap(),
      stdoutDelta: stdoutPending,
      stderrDelta: stderrPending,
      explanation,
      ...(extra?.branchInfo ? { branchInfo: extra.branchInfo } : {}),
      ...(extra?.loopInfo ? { loopInfo: extra.loopInfo } : {}),
      ...(extra?.stdinPrompt ? { stdinPrompt: extra.stdinPrompt } : {}),
    };
    stdoutPending = '';
    stderrPending = '';
    callbacks.onEvent(evt);
  };

  const readStdinToken = async (file: string, line: number, prompt: string): Promise<string> => {
    while (stdinBuffer.length === 0) {
      const requestId = `cpp_stdin_${crypto.randomBytes(4).toString('hex')}`;
      emitEvent(file, line, 'STDIN_WAIT', `Waiting for STDIN at ${file}:${line}`, {
        stdinPrompt: prompt,
        forceEmit: true,
      });
      try {
        const raw = await callbacks.onStdinWait({ requestId, file, line, prompt });
        const parts = raw.trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) {
          stdinBuffer.push('');
        } else {
          stdinBuffer.push(...parts);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'STDIN_CANCELLED') throw new CancelSignal();
        throw new StopSignal();
      }
    }
    return stdinBuffer.shift()!;
  };

  const getVar = (name: string): unknown => {
    const top = callStack[callStack.length - 1];
    if (top && name in top.locals) return top.locals[name];
    if (name in globals) return globals[name];
    if (name === 'endl') return '\n';
    return undefined;
  };

  const setVar = (name: string, val: unknown): void => {
    const top = callStack[callStack.length - 1];
    if (top && name in top.locals) {
      top.locals[name] = val;
      return;
    }
    if (name in globals) {
      globals[name] = val;
      return;
    }
    if (top) top.locals[name] = val;
    else globals[name] = val;
  };

  const isTruthy = (v: unknown): boolean => Boolean(v);

  const stringifyVal = (v: unknown): string => {
    if (v === null) return 'nullptr';
    if (v === undefined) return '';
    if (typeof v === 'boolean') return v ? '1' : '0';
    return String(v);
  };

  const flattenStream = (expr: Expr, op: '<<' | '>>'): { root: string; items: Expr[] } | null => {
    const items: Expr[] = [];
    let curr: Expr = expr;
    while (curr.kind === 'Binary' && curr.op === op) {
      items.unshift(curr.right);
      curr = curr.left;
    }
    if (curr.kind === 'Ident' && (curr.name === 'cout' || curr.name === 'cin' || curr.name === 'cerr')) {
      return { root: curr.name, items };
    }
    return null;
  };

  const assignTarget = async (target: Expr, value: unknown): Promise<void> => {
    if (target.kind === 'Ident') {
      setVar(target.name, value);
      return;
    }
    if (target.kind === 'Index') {
      const arrRef = await evalExpr(target.obj);
      const idx = Math.trunc(Number(await evalExpr(target.index)));
      if (typeof arrRef === 'string' && arrRef.startsWith('ref:0x')) {
        const obj = heap[arrRef.slice(4)];
        if (obj?.elements) {
          obj.elements[idx] = value;
          obj.fields.length = obj.elements.length;
        }
      }
      return;
    }
    if (target.kind === 'Member') {
      const ref = await evalExpr(target.obj);
      if (typeof ref === 'string' && ref.startsWith('ref:0x')) {
        const obj = heap[ref.slice(4)];
        if (obj) obj.fields[target.prop] = value;
      }
      return;
    }
  };

  const evalExpr = async (expr: Expr): Promise<unknown> => {
    const top = callStack[callStack.length - 1];
    const curFile = top?.file ?? entryFile;
    const curLine = top?.line ?? 1;

    switch (expr.kind) {
      case 'Lit':
        return expr.value;
      case 'Ident':
        return getVar(expr.name);
      case 'ArrayInit': {
        const vals: unknown[] = [];
        for (const el of expr.elements) vals.push(await evalExpr(el));
        return allocHeap('array', { length: vals.length }, vals);
      }
      case 'Unary': {
        if (expr.op === '&') {
          // Address-of for scanf(&x) — handled inside scanf, otherwise return value
          return await evalExpr(expr.arg);
        }
        if (expr.op === '*') {
          return await evalExpr(expr.arg);
        }
        if (expr.op === '++' || expr.op === '--') {
          const oldVal = Number(await evalExpr(expr.arg));
          const nextVal = expr.op === '++' ? oldVal + 1 : oldVal - 1;
          await assignTarget(expr.arg, nextVal);
          return expr.prefix ? nextVal : oldVal;
        }
        const v = await evalExpr(expr.arg);
        if (expr.op === '!') return !isTruthy(v);
        if (expr.op === '-') return -Number(v);
        if (expr.op === '+') return +Number(v);
        return v;
      }
      case 'Binary': {
        // cout << a << b
        if (expr.op === '<<') {
          const stream = flattenStream(expr, '<<');
          if (stream && (stream.root === 'cout' || stream.root === 'cerr')) {
            let chunk = '';
            for (const item of stream.items) {
              const v = await evalExpr(item);
              chunk += stringifyVal(v);
            }
            if (stream.root === 'cout') stdoutPending += chunk;
            else stderrPending += chunk;
            return true;
          }
        }
        // cin >> a >> b
        if (expr.op === '>>') {
          const stream = flattenStream(expr, '>>');
          if (stream && stream.root === 'cin') {
            for (const item of stream.items) {
              const tok = await readStdinToken(curFile, curLine, 'Enter input (cin)');
              const num = Number(tok);
              await assignTarget(item, tok !== '' && Number.isFinite(num) ? num : tok);
            }
            return true;
          }
        }
        if (expr.op === '&&') {
          const l = await evalExpr(expr.left);
          return isTruthy(l) ? isTruthy(await evalExpr(expr.right)) : false;
        }
        if (expr.op === '||') {
          const l = await evalExpr(expr.left);
          return isTruthy(l) ? true : isTruthy(await evalExpr(expr.right));
        }
        const l = await evalExpr(expr.left);
        const r = await evalExpr(expr.right);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string'
              ? String(l) + String(r)
              : Number(l) + Number(r);
          case '-':
            return Number(l) - Number(r);
          case '*':
            return Number(l) * Number(r);
          case '/': {
            const rn = Number(r);
            if (rn === 0) throw new Error('Division by zero');
            return Number.isInteger(l) && Number.isInteger(r)
              ? Math.trunc(Number(l) / rn)
              : Number(l) / rn;
          }
          case '%':
            return Number(l) % Number(r);
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return Number(l) < Number(r);
          case '>':
            return Number(l) > Number(r);
          case '<=':
            return Number(l) <= Number(r);
          case '>=':
            return Number(l) >= Number(r);
          case '<<':
            return Number(l) << Number(r);
          case '>>':
            return Number(l) >> Number(r);
          default:
            return 0;
        }
      }
      case 'Ternary': {
        return isTruthy(await evalExpr(expr.test))
          ? await evalExpr(expr.cons)
          : await evalExpr(expr.alt);
      }
      case 'Assign': {
        const rv = await evalExpr(expr.value);
        let finalVal = rv;
        if (expr.op !== '=') {
          const cur = await evalExpr(expr.target);
          if (expr.op === '+=')
            finalVal =
              typeof cur === 'string' || typeof rv === 'string'
                ? String(cur) + String(rv)
                : Number(cur) + Number(rv);
          else if (expr.op === '-=') finalVal = Number(cur) - Number(rv);
          else if (expr.op === '*=') finalVal = Number(cur) * Number(rv);
          else if (expr.op === '/=') finalVal = Math.trunc(Number(cur) / Number(rv));
          else if (expr.op === '%=') finalVal = Number(cur) % Number(rv);
        }
        await assignTarget(expr.target, finalVal);
        return finalVal;
      }
      case 'Index': {
        const arrRef = await evalExpr(expr.obj);
        const idx = Math.trunc(Number(await evalExpr(expr.index)));
        if (typeof arrRef === 'string' && arrRef.startsWith('ref:0x')) {
          const obj = heap[arrRef.slice(4)];
          if (obj?.elements) return obj.elements[idx] ?? 0;
        }
        if (typeof arrRef === 'string') return arrRef[idx] ?? '';
        return 0;
      }
      case 'Member': {
        const ref = await evalExpr(expr.obj);
        if (typeof ref === 'string' && ref.startsWith('ref:0x')) {
          const obj = heap[ref.slice(4)];
          if (obj) return obj.fields[expr.prop];
        }
        return undefined;
      }
      case 'NewStruct': {
        const decl = structs.get(expr.structName);
        const fields: Record<string, unknown> = {};
        if (decl) {
          for (const f of decl.fields) {
            fields[f.name] = f.defaultVal ? await evalExpr(f.defaultVal) : f.type.includes('*') ? null : 0;
          }
        }
        const ref = allocHeap(expr.structName, fields);
        if (decl?.ctor) {
          const argVals: unknown[] = [];
          for (const a of expr.args) argVals.push(await evalExpr(a));
          const locals: Record<string, unknown> = { this: ref };
          decl.ctor.params.forEach((p, idx) => {
            locals[p.name] = argVals[idx] ?? 0;
          });
          const frame: CppFrame = {
            frameId: `cf_${callStack.length}_${stepIndex}`,
            functionName: `${decl.name}::${decl.name}`,
            file: curFile,
            line: decl.ctor.line,
            args: { ...locals },
            locals,
          };
          callStack.push(frame);
          for (const st of decl.ctor.body) {
            await execStmt(st);
          }
          callStack.pop();
        }
        return ref;
      }
      case 'Call': {
        // Member method calls like vec.size(), vec.push_back(x), vec.pop_back(), vec.back()
        if (expr.callee.kind === 'Member') {
          const objRef = await evalExpr(expr.callee.obj);
          const method = expr.callee.prop;
          const argVals: unknown[] = [];
          for (const a of expr.args) argVals.push(await evalExpr(a));
          if (typeof objRef === 'string' && objRef.startsWith('ref:0x')) {
            const obj = heap[objRef.slice(4)];
            if (obj?.elements) {
              if (method === 'size' || method === 'length') return obj.elements.length;
              if (method === 'empty') return obj.elements.length === 0;
              if (method === 'push_back') {
                obj.elements.push(argVals[0]);
                obj.fields.length = obj.elements.length;
                return undefined;
              }
              if (method === 'pop_back') {
                const v = obj.elements.pop();
                obj.fields.length = obj.elements.length;
                return v;
              }
              if (method === 'back') return obj.elements[obj.elements.length - 1];
              if (method === 'front') return obj.elements[0];
            }
          }
          if (typeof objRef === 'string' && (method === 'size' || method === 'length')) {
            return objRef.length;
          }
          return undefined;
        }

        if (expr.callee.kind === 'Ident') {
          const fnName = expr.callee.name;
          if (fnName === 'printf') {
            const argVals: unknown[] = [];
            for (const a of expr.args) argVals.push(await evalExpr(a));
            const formatted = formatPrintf(String(argVals[0] ?? ''), argVals.slice(1));
            stdoutPending += formatted;
            return formatted.length;
          }
          if (fnName === 'scanf') {
            const fmt = String(await evalExpr(expr.args[0]));
            const specs = fmt.match(/%[diufFeEgGxXosc]/g) ?? [];
            for (let si = 0; si < specs.length && si + 1 < expr.args.length; si++) {
              const targetArg = expr.args[si + 1];
              const target =
                targetArg.kind === 'Unary' && targetArg.op === '&' ? targetArg.arg : targetArg;
              const tok = await readStdinToken(curFile, curLine, `Enter input (${specs[si]})`);
              const val = specs[si] === '%s' || specs[si] === '%c' ? tok : Number(tok);
              await assignTarget(target, val);
            }
            return specs.length;
          }
          if (fnName === 'sizeof') {
            if (expr.args[0]) {
              const val = await evalExpr(expr.args[0]);
              if (typeof val === 'string' && val.startsWith('ref:0x')) {
                const obj = heap[val.slice(4)];
                if (obj?.elements) return obj.elements.length * 4;
              }
            }
            return 4;
          }
          if (fnName === 'swap' && expr.args.length === 2) {
            const aVal = await evalExpr(expr.args[0]);
            const bVal = await evalExpr(expr.args[1]);
            await assignTarget(expr.args[0], bVal);
            await assignTarget(expr.args[1], aVal);
            return undefined;
          }
          if (fnName === 'max' && expr.args.length === 2) {
            return Math.max(Number(await evalExpr(expr.args[0])), Number(await evalExpr(expr.args[1])));
          }
          if (fnName === 'min' && expr.args.length === 2) {
            return Math.min(Number(await evalExpr(expr.args[0])), Number(await evalExpr(expr.args[1])));
          }
          if (fnName === 'abs' && expr.args.length === 1) {
            return Math.abs(Number(await evalExpr(expr.args[0])));
          }

          const userFn = funcs.get(fnName);
          if (userFn) {
            const argVals: unknown[] = [];
            for (const a of expr.args) argVals.push(await evalExpr(a));
            return await invokeFunction(userFn, argVals);
          }
        }
        return undefined;
      }
    }
  };

  const execStmt = async (stmt: Stmt): Promise<void> => {
    const frame = callStack[callStack.length - 1];
    const file = frame?.file ?? entryFile;
    const srcText = (sourceByFile.get(file)?.[stmt.line - 1] ?? '').trim();

    if (frame) frame.line = stmt.line;

    switch (stmt.kind) {
      case 'Block': {
        for (const s of stmt.stmts) {
          await execStmt(s);
        }
        return;
      }
      case 'VarDecl': {
        for (const d of stmt.decls) {
          let val: unknown = 0;
          if (d.isArray) {
            if (d.init?.kind === 'ArrayInit') {
              val = await evalExpr(d.init);
              if (typeof val === 'string' && val.startsWith('ref:0x')) {
                heap[val.slice(4)].type = stmt.varType.startsWith('vector') ? 'vector' : `${stmt.varType}[]`;
              }
            } else {
              const sz = d.arraySize ? Math.max(0, Math.trunc(Number(await evalExpr(d.arraySize)))) : 0;
              const fillVal = d.init ? await evalExpr(d.init) : 0;
              val = allocHeap(
                stmt.varType.startsWith('vector') ? 'vector' : `${stmt.varType}[]`,
                { length: sz },
                Array.from({ length: sz }, () => fillVal)
              );
            }
          } else if (d.init) {
            val = await evalExpr(d.init);
          } else if (stmt.varType.includes('*')) {
            val = null;
          } else if (stmt.varType === 'string') {
            val = '';
          } else if (stmt.varType === 'bool') {
            val = false;
          }
          if (frame) frame.locals[d.name] = val;
          else globals[d.name] = val;
        }
        emitEvent(file, stmt.line, 'LINE', `Executed ${file}:${stmt.line} — ${srcText}`);
        return;
      }
      case 'ExprStmt': {
        await evalExpr(stmt.expr);
        emitEvent(file, stmt.line, 'LINE', `Executed ${file}:${stmt.line} — ${srcText}`);
        return;
      }
      case 'If': {
        const cond = isTruthy(await evalExpr(stmt.test));
        emitEvent(file, stmt.line, 'LINE', `Evaluated branch (${stmt.testText}) → ${cond ? 'TRUE' : 'FALSE'}`, {
          branchInfo: {
            expression: stmt.testText,
            evaluatedValues: {},
            result: cond,
            branchTaken: cond ? 'then' : stmt.alt ? 'else' : 'skip',
          },
        });
        if (cond) {
          await execStmt(stmt.cons);
        } else if (stmt.alt) {
          await execStmt(stmt.alt);
        }
        return;
      }
      case 'While': {
        const lid = `while_${file}_${stmt.line}`;
        let iter = 0;
        while (true) {
          if (frame) frame.line = stmt.line;
          const cond = isTruthy(await evalExpr(stmt.test));
          iter++;
          loopCounts.set(lid, iter);
          emitEvent(file, stmt.line, 'LINE', `While loop (iteration ${iter}) — ${srcText}`, {
            loopInfo: { loopId: lid, iteration: iter, condition: stmt.testText, continues: cond },
          });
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
      case 'DoWhile': {
        const lid = `dowhile_${file}_${stmt.line}`;
        let iter = 0;
        while (true) {
          iter++;
          try {
            await execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              // continue to test
            } else {
              throw sig;
            }
          }
          if (frame) frame.line = stmt.line;
          const cond = isTruthy(await evalExpr(stmt.test));
          loopCounts.set(lid, iter);
          emitEvent(file, stmt.line, 'LINE', `Do-while check (iteration ${iter}) — ${stmt.testText}`, {
            loopInfo: { loopId: lid, iteration: iter, condition: stmt.testText, continues: cond },
          });
          if (!cond) break;
        }
        return;
      }
      case 'For': {
        if (stmt.init) {
          if (stmt.init.kind === 'VarDecl') {
            for (const d of stmt.init.decls) {
              const val = d.init ? await evalExpr(d.init) : 0;
              if (frame) frame.locals[d.name] = val;
            }
          } else if (stmt.init.kind === 'ExprStmt') {
            await evalExpr(stmt.init.expr);
          }
        }
        const lid = `for_${file}_${stmt.line}`;
        let iter = 0;
        while (true) {
          if (frame) frame.line = stmt.line;
          const cond = stmt.test ? isTruthy(await evalExpr(stmt.test)) : true;
          iter++;
          loopCounts.set(lid, iter);
          emitEvent(file, stmt.line, 'LINE', `For loop (iteration ${iter}) — ${srcText}`, {
            loopInfo: { loopId: lid, iteration: iter, condition: stmt.testText, continues: cond },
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
        emitEvent(file, stmt.line, 'LINE', `Return at ${file}:${stmt.line} — ${srcText}`);
        throw new ReturnSignal(val);
      }
      case 'Break':
        throw new BreakSignal();
      case 'Continue':
        throw new ContinueSignal();
    }
  };

  const invokeFunction = async (fn: FuncDecl, argVals: unknown[]): Promise<unknown> => {
    if (callStack.length >= 120) {
      throw new Error(`Stack overflow calling ${fn.name}()`);
    }
    const argsRec: Record<string, unknown> = {};
    const localsRec: Record<string, unknown> = {};
    fn.params.forEach((p, idx) => {
      const v = idx < argVals.length ? argVals[idx] : 0;
      argsRec[p.name] = v;
      localsRec[p.name] = v;
    });
    const frame: CppFrame = {
      frameId: `cf_${callStack.length}_${stepIndex}`,
      functionName: fn.name,
      file: fn.file,
      line: fn.line,
      args: argsRec,
      locals: localsRec,
    };
    callStack.push(frame);
    emitEvent(fn.file, fn.line, 'CALL', `Entered ${fn.name}() at ${fn.file}:${fn.line}`);

    let retVal: unknown = undefined;
    try {
      for (const s of fn.body) {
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
    const retLine = Math.max(frame.line, lastExecutedLine);
    emitEvent(
      fn.file,
      retLine,
      'RETURN',
      `Returned from ${fn.name}()${retVal !== undefined ? ` with ${stringifyVal(retVal)}` : ''}`
    );
    callStack.pop();
    return retVal;
  };

  let exitCode = 0;
  let summary = '';
  let status: CppTracerResult['status'] = 'completed';

  try {
    // Initialize global declarations
    for (const g of globalStmts) {
      if (g.stmt.kind === 'VarDecl') {
        for (const d of g.stmt.decls) {
          globals[d.name] = d.init ? await evalExpr(d.init) : 0;
        }
      }
    }
    const ret = await invokeFunction(mainFn, []);
    exitCode = typeof ret === 'number' ? ret : 0;
    summary = `Executed ${stepIndex} real ${language.toUpperCase()} steps (compiled with ${language === 'cpp' ? 'G++' : 'GCC'}).`;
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
      emitEvent(entryFile, lastExecutedLine, 'EXCEPTION', msg, { forceEmit: true });
      summary = msg;
    }
  }

  emitEvent(entryFile, Math.max(lastExecutedLine, mainFn.endLine), 'EXIT', summary, { forceEmit: true });
  return { totalSteps: stepIndex, exitCode, summary, status };
}
