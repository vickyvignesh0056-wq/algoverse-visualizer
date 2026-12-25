#!/usr/bin/env python3
"""
AlgoVerse Real Python Execution Tracer
Uses sys.settrace + AST metadata + non-blocking STDIN pipe handshake.
Never fabricates variable values, addresses, or execution events.
"""

import ast
import builtins
import inspect
import io
import json
import os
import sys
import sysconfig
import traceback
import types
import uuid

EVENT_PREFIX = "__ALGOVERSE_EVT__:"
STDIN_WAIT_PREFIX = "__ALGOVERSE_STDIN_WAIT__:"
LIMIT_PREFIX = "__ALGOVERSE_LIMIT__:"
CANCEL_SENTINEL = "__ALGOVERSE_STDIN_CANCEL__"

RAW_STDOUT = sys.stdout
RAW_STDERR = sys.stderr
RAW_STDIN = sys.stdin


def emit_protocol(prefix: str, payload: dict) -> None:
    try:
        RAW_STDOUT.write(prefix + json.dumps(payload, default=str) + "\n")
        RAW_STDOUT.flush()
    except Exception:
        pass


class LineAnalyzer:
    """Extracts source lines, branch expressions, and loop headers via Python AST."""

    def __init__(self, workdir: str, user_files: list[str]):
        self.workdir = os.path.realpath(workdir)
        self.lines_by_file: dict[str, list[str]] = {}
        self.branches_by_loc: dict[tuple[str, int], dict] = {}
        self.loops_by_loc: dict[tuple[str, int], dict] = {}

        for rel_name in user_files:
            abs_path = os.path.realpath(os.path.join(self.workdir, rel_name))
            if not abs_path.startswith(self.workdir + os.sep):
                continue
            if not os.path.isfile(abs_path):
                continue
            try:
                with open(abs_path, "r", encoding="utf-8") as fh:
                    source = fh.read()
                self.lines_by_file[rel_name] = source.splitlines()
                tree = ast.parse(source, filename=rel_name)
                self._walk_ast(tree, rel_name, source)
            except Exception:
                pass

    def _get_segment(self, source: str, node: ast.AST) -> str:
        try:
            seg = ast.get_source_segment(source, node)
            if seg:
                return seg.strip()
        except Exception:
            pass
        return ""

    def _collect_names(self, node: ast.AST) -> list[str]:
        names: list[str] = []
        for child in ast.walk(node):
            if isinstance(child, ast.Name) and child.id not in names:
                names.append(child.id)
        return names

    def _walk_ast(self, tree: ast.AST, rel_name: str, source: str) -> None:
        for node in ast.walk(tree):
            if isinstance(node, ast.If):
                expr = self._get_segment(source, node.test) or "condition"
                self.branches_by_loc[(rel_name, node.lineno)] = {
                    "expression": expr,
                    "names": self._collect_names(node.test),
                    "has_else": len(node.orelse) > 0,
                    "test_node": node.test,
                }
            elif isinstance(node, ast.While):
                expr = self._get_segment(source, node.test) or "while condition"
                self.loops_by_loc[(rel_name, node.lineno)] = {
                    "loopId": f"{rel_name}:L{node.lineno}",
                    "kind": "while",
                    "condition": expr,
                    "names": self._collect_names(node.test),
                    "test_node": node.test,
                }
            elif isinstance(node, ast.For):
                target = self._get_segment(source, node.target) or "item"
                it = self._get_segment(source, node.iter) or "iterable"
                self.loops_by_loc[(rel_name, node.lineno)] = {
                    "loopId": f"{rel_name}:L{node.lineno}",
                    "kind": "for",
                    "condition": f"{target} in {it}",
                    "names": self._collect_names(node.iter),
                    "test_node": None,
                }

    def get_line_text(self, rel_name: str, lineno: int) -> str:
        lines = self.lines_by_file.get(rel_name)
        if lines and 1 <= lineno <= len(lines):
            return lines[lineno - 1].strip()
        return ""


class CapturedStream(io.TextIOBase):
    def __init__(self, target_list: list[str]):
        self._buf = target_list

    def write(self, s: str) -> int:
        if s:
            self._buf.append(str(s))
        return len(s)

    def flush(self) -> None:
        pass


class AlgoVerseTracer:
    def __init__(self, config: dict):
        self.workdir = os.path.realpath(config["workdir"])
        self.entry_file = config["entryFile"]
        self.user_files = set(config.get("userFiles", [self.entry_file]))
        self.max_steps = int(config.get("maxSteps", 5000))
        self.step_into_library = bool(config.get("stepIntoLibrary", False))
        self.stdlib_dir = os.path.realpath(sysconfig.get_paths().get("stdlib", ""))
        self.tracer_file = os.path.realpath(__file__)

        self.analyzer = LineAnalyzer(self.workdir, list(self.user_files))
        self.step_index = 0
        self.limit_reached = False
        self.cancelled = False
        self.in_tracer = False

        self.stdout_pending: list[str] = []
        self.stderr_pending: list[str] = []
        self.loop_counts: dict[str, int] = {}
        self.last_user_loc: tuple[str, int] = (self.entry_file, 1)

    def _rel_filename(self, filename: str) -> tuple[str, bool]:
        if not filename:
            return ("<unknown>", True)
        if filename.startswith("<"):
            return (filename, True)
        real = os.path.realpath(filename)
        if real == self.tracer_file:
            return ("tracer.py", True)
        if real.startswith(self.workdir + os.sep):
            rel = os.path.relpath(real, self.workdir).replace("\\", "/")
            return (rel, False)
        # Library or external module
        if self.stdlib_dir and real.startswith(self.stdlib_dir):
            rel_lib = os.path.relpath(real, self.stdlib_dir).replace("\\", "/")
            return (f"stdlib/{rel_lib}", True)
        if "site-packages" in real or "dist-packages" in real:
            return (f"site-packages/{os.path.basename(real)}", True)
        return (os.path.basename(real), True)

    def _is_internal_var(self, name: str, val) -> bool:
        if name.startswith("__") and name.endswith("__"):
            return True
        if name.startswith("_algoverse_"):
            return True
        if isinstance(
            val,
            (
                types.ModuleType,
                types.FunctionType,
                types.BuiltinFunctionType,
                types.MethodType,
                type,
            ),
        ):
            return True
        return False

    def _serialize_value(self, val, heap: dict, visited: set[int], depth: int = 0):
        if val is None or isinstance(val, (bool, int, float)):
            return val
        if isinstance(val, str):
            return val if len(val) <= 240 else val[:237] + "..."
        if depth > 4:
            return repr(val)[:80]

        obj_id = id(val)
        addr = f"0x{(obj_id & 0xFFFFF):05x}"
        ref_key = f"ref:{addr}"

        if isinstance(val, (list, tuple, set)):
            if obj_id not in visited:
                visited.add(obj_id)
                items = list(val)[:64]
                ser_elements = []
                refs = []
                for item in items:
                    sv = self._serialize_value(item, heap, visited, depth + 1)
                    ser_elements.append(sv)
                    if isinstance(sv, str) and sv.startswith("ref:0x"):
                        refs.append(sv[4:])
                heap[addr] = {
                    "type": type(val).__name__,
                    "addressKind": "LOGICAL",
                    "address": addr,
                    "fields": {"length": len(val)},
                    "elements": ser_elements,
                    "refs": refs,
                }
            return ref_key

        if isinstance(val, dict):
            if obj_id not in visited:
                visited.add(obj_id)
                fields = {}
                refs = []
                for idx, (k, v) in enumerate(val.items()):
                    if idx >= 48:
                        fields["..."] = f"+{len(val) - 48} more"
                        break
                    sk = str(k)
                    sv = self._serialize_value(v, heap, visited, depth + 1)
                    fields[sk] = sv
                    if isinstance(sv, str) and sv.startswith("ref:0x"):
                        refs.append(sv[4:])
                heap[addr] = {
                    "type": "dict",
                    "addressKind": "LOGICAL",
                    "address": addr,
                    "fields": fields,
                    "refs": refs,
                }
            return ref_key

        # User-defined object / instance (LinkedList Node, TreeNode, OOP classes)
        if hasattr(val, "__dict__"):
            if obj_id not in visited:
                visited.add(obj_id)
                fields = {}
                refs = []
                for k, v in list(vars(val).items())[:32]:
                    if k.startswith("__"):
                        continue
                    sv = self._serialize_value(v, heap, visited, depth + 1)
                    fields[k] = sv
                    if isinstance(sv, str) and sv.startswith("ref:0x"):
                        refs.append(sv[4:])
                heap[addr] = {
                    "type": type(val).__name__,
                    "addressKind": "LOGICAL",
                    "address": addr,
                    "fields": fields,
                    "refs": refs,
                }
            return ref_key

        return repr(val)[:120]

    def _build_call_stack_and_heap(self, frame, return_val=None, is_return=False):
        frames = []
        curr = frame
        while curr is not None:
            rel_file, is_lib = self._rel_filename(curr.f_code.co_filename)
            if rel_file == "tracer.py":
                curr = curr.f_back
                continue
            if not self.step_into_library and is_lib:
                curr = curr.f_back
                continue
            frames.append((curr, rel_file, is_lib))
            curr = curr.f_back

        frames.reverse()
        heap: dict = {}
        visited: set[int] = set()
        call_stack = []

        for idx, (f, rel_file, is_lib) in enumerate(frames):
            code = f.f_code
            arg_count = code.co_argcount + code.co_kwonlyargcount
            arg_names = set(code.co_varnames[:arg_count])
            args_dict = {}
            locals_dict = {}

            for k, v in list(f.f_locals.items()):
                if self._is_internal_var(k, v):
                    continue
                sv = self._serialize_value(v, heap, visited)
                if k in arg_names:
                    args_dict[k] = sv
                locals_dict[k] = sv

            entry = {
                "frameId": f"f{idx}_{id(f) & 0xFFFF:04x}",
                "functionName": "<module>" if code.co_name == "<module>" else code.co_name,
                "file": rel_file,
                "line": max(1, f.f_lineno),
                "isLibrary": is_lib,
                "args": args_dict,
                "locals": locals_dict,
            }
            if is_return and idx == len(frames) - 1:
                entry["returnValue"] = self._serialize_value(return_val, heap, visited)

            call_stack.append(entry)

        return call_stack, heap

    def _safe_eval_condition(self, test_node, frame):
        """Safely evaluates simple AST comparison/boolean expressions using current frame locals without arbitrary exec."""
        if test_node is None:
            return None

        def eval_node(node):
            if isinstance(node, ast.Constant):
                return node.value
            if isinstance(node, ast.Name):
                if node.id in frame.f_locals:
                    return frame.f_locals[node.id]
                if node.id in frame.f_globals:
                    return frame.f_globals[node.id]
                raise KeyError(node.id)
            if isinstance(node, ast.UnaryOp):
                v = eval_node(node.operand)
                if isinstance(node.op, ast.Not):
                    return not v
                if isinstance(node.op, ast.USub):
                    return -v
                if isinstance(node.op, ast.UAdd):
                    return +v
                raise ValueError("unsupported unary")
            if isinstance(node, ast.BinOp):
                l = eval_node(node.left)
                r = eval_node(node.right)
                if isinstance(node.op, ast.Add): return l + r
                if isinstance(node.op, ast.Sub): return l - r
                if isinstance(node.op, ast.Mult): return l * r
                if isinstance(node.op, ast.Div): return l / r
                if isinstance(node.op, ast.FloorDiv): return l // r
                if isinstance(node.op, ast.Mod): return l % r
                raise ValueError("unsupported binop")
            if isinstance(node, ast.Subscript):
                container = eval_node(node.value)
                index = eval_node(node.slice)
                return container[index]
            if isinstance(node, ast.Attribute):
                obj = eval_node(node.value)
                return getattr(obj, node.attr)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "len":
                if len(node.args) == 1:
                    return len(eval_node(node.args[0]))
                raise ValueError("unsupported call")
            if isinstance(node, ast.BoolOp):
                vals = [eval_node(v) for v in node.values]
                return all(vals) if isinstance(node.op, ast.And) else any(vals)
            if isinstance(node, ast.Compare):
                left = eval_node(node.left)
                for op, comp in zip(node.ops, node.comparators):
                    right = eval_node(comp)
                    ok = False
                    if isinstance(op, ast.Eq): ok = left == right
                    elif isinstance(op, ast.NotEq): ok = left != right
                    elif isinstance(op, ast.Lt): ok = left < right
                    elif isinstance(op, ast.LtE): ok = left <= right
                    elif isinstance(op, ast.Gt): ok = left > right
                    elif isinstance(op, ast.GtE): ok = left >= right
                    elif isinstance(op, ast.In): ok = left in right
                    elif isinstance(op, ast.NotIn): ok = left not in right
                    elif isinstance(op, ast.Is): ok = left is right
                    elif isinstance(op, ast.IsNot): ok = left is not right
                    else: raise ValueError("unsupported compare")
                    if not ok:
                        return False
                    left = right
                return True
            raise ValueError("unsupported node")

        try:
            return bool(eval_node(test_node))
        except Exception:
            return None

    def _flush_outputs(self) -> tuple[str, str]:
        out = "".join(self.stdout_pending)
        err = "".join(self.stderr_pending)
        self.stdout_pending.clear()
        self.stderr_pending.clear()
        return out, err

    def _emit_event(
        self,
        rel_file: str,
        lineno: int,
        event_type: str,
        call_stack: list,
        heap: dict,
        explanation: str,
        is_library: bool = False,
        branch_info: dict | None = None,
        loop_info: dict | None = None,
        stdin_prompt: str | None = None,
    ) -> None:
        stdout_delta, stderr_delta = self._flush_outputs()
        evt = {
            "stepIndex": self.step_index,
            "file": rel_file,
            "line": max(1, int(lineno)),
            "eventType": event_type,
            "isLibraryFrame": is_library,
            "callStack": call_stack,
            "heap": heap,
            "stdoutDelta": stdout_delta,
            "stderrDelta": stderr_delta,
            "explanation": explanation,
        }
        if branch_info is not None:
            evt["branchInfo"] = branch_info
        if loop_info is not None:
            evt["loopInfo"] = loop_info
        if stdin_prompt is not None:
            evt["stdinPrompt"] = stdin_prompt

        emit_protocol(EVENT_PREFIX, evt)
        self.step_index += 1

    def interactive_input(self, prompt: str = "") -> str:
        """Non-blocking protocol hook for builtins.input()."""
        prev_trace = sys.gettrace()
        sys.settrace(None)
        try:
            # Find calling user frame
            caller = inspect.currentframe().f_back
            rel_file, lineno = self.last_user_loc
            call_frame = caller
            while caller is not None:
                rf, is_lib = self._rel_filename(caller.f_code.co_filename)
                if not is_lib:
                    rel_file, lineno = rf, max(1, caller.f_lineno)
                    call_frame = caller
                    break
                caller = caller.f_back

            prompt_str = str(prompt) if prompt is not None else ""
            if prompt_str:
                self.stdout_pending.append(prompt_str)

            call_stack, heap = self._build_call_stack_and_heap(call_frame)
            request_id = f"req_{uuid.uuid4().hex[:10]}"

            # Emit STDIN_WAIT execution event first
            self._emit_event(
                rel_file=rel_file,
                lineno=lineno,
                event_type="STDIN_WAIT",
                call_stack=call_stack,
                heap=heap,
                explanation=f"Paused at {rel_file}:{lineno} waiting for STDIN"
                + (f' ("{prompt_str.strip()}")' if prompt_str.strip() else ""),
                is_library=False,
                stdin_prompt=prompt_str.strip() or f"Enter input for line {lineno}",
            )

            # Notify Node backend to pause CPU accounting and prompt user over WebSocket
            emit_protocol(
                STDIN_WAIT_PREFIX,
                {
                    "requestId": request_id,
                    "file": rel_file,
                    "line": lineno,
                    "prompt": prompt_str.strip() or f"Enter input (line {lineno})",
                },
            )

            # Wait on stdin pipe for backend STDIN_RESPONSE
            raw_line = RAW_STDIN.readline()
            if raw_line == "" or raw_line.strip() == CANCEL_SENTINEL:
                self.cancelled = True
                raise KeyboardInterrupt("Input cancelled by user")

            value = raw_line.rstrip("\r\n")
            if prompt_str:
                sep = "" if prompt_str[-1].isspace() else " "
                self.stdout_pending.append(f"{sep}{value}\n")
            return value
        finally:
            if not self.cancelled and not self.limit_reached:
                sys.settrace(prev_trace)

    def trace_dispatch(self, frame, event: str, arg):
        if self.in_tracer or self.limit_reached or self.cancelled:
            return None

        rel_file, is_lib = self._rel_filename(frame.f_code.co_filename)
        if rel_file == "tracer.py":
            return None

        # Standard library filtering (Part 27 #39)
        if is_lib and not self.step_into_library:
            if event != "exception":
                return None

        self.in_tracer = True
        try:
            if self.step_index >= self.max_steps:
                self.limit_reached = True
                emit_protocol(
                    LIMIT_PREFIX,
                    {
                        "reason": "STEP_LIMIT",
                        "message": f"Step Limit Reached ({self.max_steps} steps). Stopped safely to prevent infinite execution.",
                    },
                )
                sys.settrace(None)
                raise SystemExit(124)

            lineno = max(1, frame.f_lineno)
            if not is_lib:
                self.last_user_loc = (rel_file, lineno)

            src_text = self.analyzer.get_line_text(rel_file, lineno)
            fn_name = frame.f_code.co_name

            if event == "call":
                call_stack, heap = self._build_call_stack_and_heap(frame)
                label = f"Entered module {rel_file}" if fn_name == "<module>" else f"Called {fn_name}() at {rel_file}:{lineno}"
                self._emit_event(rel_file, lineno, "CALL", call_stack, heap, label, is_library=is_lib)
                return self.trace_dispatch

            if event == "line":
                call_stack, heap = self._build_call_stack_and_heap(frame)
                branch_info = None
                loop_info = None

                b_meta = self.analyzer.branches_by_loc.get((rel_file, lineno))
                if b_meta:
                    res = self._safe_eval_condition(b_meta["test_node"], frame)
                    if res is not None:
                        eval_vals = {}
                        for nm in b_meta["names"]:
                            if nm in frame.f_locals:
                                eval_vals[nm] = repr(frame.f_locals[nm])[:60]
                        branch_info = {
                            "expression": b_meta["expression"],
                            "evaluatedValues": eval_vals,
                            "result": res,
                            "branchTaken": "IF / TRUE" if res else ("ELSE / ELIF" if b_meta["has_else"] else "SKIP"),
                        }

                l_meta = self.analyzer.loops_by_loc.get((rel_file, lineno))
                if l_meta:
                    lid = l_meta["loopId"]
                    self.loop_counts[lid] = self.loop_counts.get(lid, 0) + 1
                    continues = True
                    if l_meta["kind"] == "while":
                        res = self._safe_eval_condition(l_meta["test_node"], frame)
                        if res is not None:
                            continues = res
                    loop_info = {
                        "loopId": lid,
                        "iteration": self.loop_counts[lid],
                        "condition": l_meta["condition"],
                        "continues": continues,
                    }

                expl = f"Executing {rel_file}:{lineno}" + (f" — {src_text}" if src_text else "")
                self._emit_event(
                    rel_file,
                    lineno,
                    "LINE",
                    call_stack,
                    heap,
                    expl,
                    is_library=is_lib,
                    branch_info=branch_info,
                    loop_info=loop_info,
                )
                return self.trace_dispatch

            if event == "return":
                call_stack, heap = self._build_call_stack_and_heap(frame, return_val=arg, is_return=True)
                ret_repr = repr(arg)[:80]
                label = (
                    f"Finished module {rel_file}"
                    if fn_name == "<module>"
                    else f"Returned from {fn_name}() with {ret_repr}"
                )
                self._emit_event(rel_file, lineno, "RETURN", call_stack, heap, label, is_library=is_lib)
                return self.trace_dispatch

            if event == "exception":
                exc_type, exc_val, _ = arg
                # Do not swallow normal StopIteration inside for-loops
                if issubclass(exc_type, StopIteration):
                    return self.trace_dispatch
                call_stack, heap = self._build_call_stack_and_heap(frame)
                msg = f"{exc_type.__name__}: {exc_val}"
                self._emit_event(
                    rel_file,
                    lineno,
                    "EXCEPTION",
                    call_stack,
                    heap,
                    f"Exception at {rel_file}:{lineno} — {msg}",
                    is_library=is_lib,
                )
                return self.trace_dispatch

            return self.trace_dispatch
        finally:
            self.in_tracer = False


def main():
    if len(sys.argv) < 2:
        RAW_STDERR.write("Missing tracer config path\n")
        sys.exit(2)

    config_path = sys.argv[1]
    with open(config_path, "r", encoding="utf-8") as fh:
        config = json.load(fh)

    # Optional memory limit on Linux
    try:
        import resource
        mem_mb = int(config.get("memoryLimitMb", 256))
        mem_bytes = mem_mb * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
    except Exception:
        pass

    workdir = os.path.realpath(config["workdir"])
    entry_file = config["entryFile"]
    entry_path = os.path.realpath(os.path.join(workdir, entry_file))

    if not entry_path.startswith(workdir + os.sep) or not os.path.isfile(entry_path):
        RAW_STDERR.write(f"Entry file not found: {entry_file}\n")
        sys.exit(2)

    os.chdir(workdir)
    if workdir not in sys.path:
        sys.path.insert(0, workdir)

    tracer = AlgoVerseTracer(config)

    # Read and compile source cleanly first to catch SyntaxError with real line numbers
    with open(entry_path, "r", encoding="utf-8") as fh:
        source_code = fh.read()

    try:
        compiled = compile(source_code, entry_path, "exec")
    except SyntaxError as se:
        RAW_STDERR.write(f"SyntaxError in {entry_file} at line {se.lineno}: {se.msg}\n")
        if se.text:
            RAW_STDERR.write(f"  {se.text.rstrip()}\n")
        sys.exit(1)

    orig_input = builtins.input
    sys.stdout = CapturedStream(tracer.stdout_pending)
    sys.stderr = CapturedStream(tracer.stderr_pending)
    builtins.input = tracer.interactive_input

    exec_globals = {
        "__name__": "__main__",
        "__file__": entry_path,
        "__builtins__": builtins,
    }

    exit_code = 0
    exit_msg = "Program completed normally."
    try:
        sys.settrace(tracer.trace_dispatch)
        exec(compiled, exec_globals, exec_globals)
    except SystemExit as se:
        sys.settrace(None)
        if tracer.limit_reached:
            exit_code = 124
            exit_msg = f"Step Limit Reached ({tracer.max_steps} steps)."
        else:
            exit_code = se.code if isinstance(se.code, int) else 0
            exit_msg = f"Program exited with code {exit_code}."
    except KeyboardInterrupt:
        sys.settrace(None)
        exit_code = 130
        exit_msg = "Execution cancelled while waiting for input."
    except Exception as exc:
        sys.settrace(None)
        exit_code = 1
        tb_str = traceback.format_exc()
        tracer.stderr_pending.append(tb_str)
        exit_msg = f"Unhandled {type(exc).__name__}: {exc}"
    finally:
        sys.settrace(None)
        builtins.input = orig_input
        sys.stdout = RAW_STDOUT
        sys.stderr = RAW_STDERR

        # Emit final EXIT event capturing any trailing stdout/stderr
        rel_file, lineno = tracer.last_user_loc
        tracer._emit_event(
            rel_file=rel_file,
            lineno=lineno,
            event_type="EXIT",
            call_stack=[],
            heap={},
            explanation=exit_msg,
            is_library=False,
        )

    sys.exit(exit_code)


if __name__ == "__main__":
    main()
