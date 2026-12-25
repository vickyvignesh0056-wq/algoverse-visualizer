import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Eraser,
  Play,
  RotateCcw,
  Square,
  Terminal,
} from 'lucide-react';
import {
  buildStartExecutionMessage,
  type ServerWsMessage,
  type SupportedLanguage,
} from '../../shared/schema';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

interface PlaygroundPreset {
  id: string;
  title: string;
  language: SupportedLanguage;
  entryFile: string;
  inputHint: string;
  defaultInput: string;
  code: string;
}

const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: 'py-binary-search',
    title: 'Binary Search (Custom Array & Target)',
    language: 'python',
    entryFile: 'main.py',
    inputHint: 'Line 1: space-separated sorted integers · Line 2: target value',
    defaultInput: '10 20 30 40 50 60 70\n40',
    code: `nums = list(map(int, input().split()))
target = int(input())

low, high = 0, len(nums) - 1
found_idx = -1
step = 1

print(f"Searching for {target} in {nums}")
while low <= high:
    mid = (low + high) // 2
    print(f"Probe {step}: low={low}, high={high}, mid={mid}, arr[mid]={nums[mid]}")
    if nums[mid] == target:
        found_idx = mid
        break
    elif nums[mid] < target:
        low = mid + 1
    else:
        high = mid - 1
    step += 1

if found_idx != -1:
    print(f"RESULT: Found {target} at index {found_idx}")
else:
    print(f"RESULT: {target} not found in array")
`,
  },
  {
    id: 'py-linked-list',
    title: 'Linked List Builder & Reverse',
    language: 'python',
    entryFile: 'main.py',
    inputHint: 'Line 1: space-separated node values',
    defaultInput: '10 20 30 40 50',
    code: `class Node:
    def __init__(self, data):
        self.data = data
        self.next = None

def to_str(head):
    out = []
    curr = head
    while curr:
        out.append(str(curr.data))
        curr = curr.next
    return " -> ".join(out) + " -> NULL"

vals = list(map(int, input().split()))
head = None
tail = None
for v in vals:
    n = Node(v)
    if head is None:
        head = tail = n
    else:
        tail.next = n
        tail = n

print("Original List:", to_str(head))

prev, curr = None, head
while curr:
    nxt = curr.next
    curr.next = prev
    prev = curr
    curr = nxt
head = prev

print("Reversed List:", to_str(head))
`,
  },
  {
    id: 'py-sorting',
    title: 'Merge Sort (Custom Numbers)',
    language: 'python',
    entryFile: 'main.py',
    inputHint: 'Line 1: space-separated unsorted integers',
    defaultInput: '38 27 43 3 9 82 10',
    code: `def merge_sort(arr):
    if len(arr) <= 1:
        return arr
    mid = len(arr) // 2
    left = merge_sort(arr[:mid])
    right = merge_sort(arr[mid:])
    merged = []
    i = j = 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i])
            i += 1
        else:
            merged.append(right[j])
            j += 1
    merged.extend(left[i:])
    merged.extend(right[j:])
    print(f"Merged {left} + {right} -> {merged}")
    return merged

nums = list(map(int, input().split()))
print("Input:", nums)
result = merge_sort(nums)
print("Sorted Result:", result)
`,
  },
  {
    id: 'py-graph-bfs',
    title: 'Graph BFS Traversal (Custom Start Node)',
    language: 'python',
    entryFile: 'main.py',
    inputHint: 'Line 1: start node (A, B, C, D, E, or F)',
    defaultInput: 'A',
    code: `from collections import deque

graph = {
    "A": ["B", "C"],
    "B": ["A", "D", "E"],
    "C": ["A", "F"],
    "D": ["B"],
    "E": ["B", "F"],
    "F": ["C", "E"],
}

start = input().strip().upper()
if start not in graph:
    print(f"Invalid start node '{start}'. Available: {list(graph.keys())}")
else:
    visited = [start]
    q = deque([start])
    print(f"Starting BFS from {start}")
    while q:
        curr = q.popleft()
        print(f"Visit {curr} -> neighbors {graph[curr]}")
        for nb in graph[curr]:
            if nb not in visited:
                visited.append(nb)
                q.append(nb)
    print("BFS Traversal Order:", " -> ".join(visited))
`,
  },
  {
    id: 'java-scanner-sum',
    title: 'Java Scanner Array & Target Search',
    language: 'java',
    entryFile: 'Main.java',
    inputHint: 'Line 1: count N · Next N lines: array elements · Last line: target',
    defaultInput: '5\n12\n24\n36\n48\n60\n36',
    code: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] arr = new int[n];
        for (int i = 0; i < n; i++) {
            arr[i] = sc.nextInt();
        }
        int target = sc.nextInt();
        int found = -1;
        for (int i = 0; i < n; i++) {
            if (arr[i] == target) {
                found = i;
                break;
            }
        }
        System.out.println("Array length: " + n);
        System.out.println("Target " + target + " found at index: " + found);
    }
}
`,
  },
  {
    id: 'cpp-custom-sort',
    title: 'C++ Native Input Sum & Max',
    language: 'cpp',
    entryFile: 'main.cpp',
    inputHint: 'Line 1: count N · Line 2: N space-separated integers',
    defaultInput: '5\n14 3 29 8 17',
    code: `#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> a(n);
    int total = 0;
    for (int i = 0; i < n; i++) {
        cin >> a[i];
        total += a[i];
    }
    sort(a.begin(), a.end());
    cout << "Sorted: ";
    for (int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? "" : " ");
    cout << "\\nSum: " << total << "\\nMax: " << (n > 0 ? a.back() : 0) << "\\n";
    return 0;
}
`,
  },
];

export const IoPlaygroundLab: React.FC = () => {
  const loadCustomCode = useAlgoVerseStore((s) => s.loadCustomCode);
  const setManualStdinText = useAlgoVerseStore((s) => s.setManualStdinText);

  const [presetId, setPresetId] = useState(PLAYGROUND_PRESETS[0].id);
  const [language, setLanguage] = useState<SupportedLanguage>(PLAYGROUND_PRESETS[0].language);
  const [entryFile, setEntryFile] = useState(PLAYGROUND_PRESETS[0].entryFile);
  const [code, setCode] = useState(PLAYGROUND_PRESETS[0].code);
  const [stdinText, setStdinText] = useState(PLAYGROUND_PRESETS[0].defaultInput);

  const [status, setStatus] = useState<'idle' | 'running' | 'completed' | 'error'>('idle');
  const [stdout, setStdout] = useState('');
  const [errorText, setErrorText] = useState('');
  const [summaryNote, setSummaryNote] = useState('');
  const [copied, setCopied] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const activePreset =
    PLAYGROUND_PRESETS.find((p) => p.id === presetId) ?? PLAYGROUND_PRESETS[0];

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleSelectPreset = (id: string) => {
    const found = PLAYGROUND_PRESETS.find((p) => p.id === id);
    if (!found) return;
    setPresetId(found.id);
    setLanguage(found.language);
    setEntryFile(found.entryFile);
    setCode(found.code);
    setStdinText(found.defaultInput);
    setStdout('');
    setErrorText('');
    setSummaryNote('');
    setStatus('idle');
  };

  const handleResetProgram = () => {
    setCode('');
    setStdinText('');
    setStdout('');
    setErrorText('');
    setSummaryNote('');
    setStatus('idle');
  };

  const handleStop = () => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && sessionIdRef.current) {
      ws.send(JSON.stringify({ type: 'STOP_EXECUTION', sessionId: sessionIdRef.current }));
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setStatus('idle');
  };

  const handleRunProgram = () => {
    handleStop();
    setStatus('running');
    setStdout('');
    setErrorText('');
    setSummaryNote('Executing program on real backend runner…');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/execute`);
    wsRef.current = ws;

    const prefilledInputs = stdinText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((_, idx, arr) => !(idx === arr.length - 1 && arr[idx] === ''));

    ws.onopen = () => {
      const payload = buildStartExecutionMessage({
        programTitle: activePreset.title,
        language,
        files: [{ name: entryFile, content: code }],
        entryFile,
        prefilledInputs,
        stepIntoLibrary: false,
        limits: { maxSteps: 5000, cpuTimeoutMs: 10000 },
      });
      ws.send(JSON.stringify(payload));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as ServerWsMessage;
        if (msg.type === 'SESSION_STARTED') {
          sessionIdRef.current = msg.sessionId;
        } else if (msg.type === 'EXECUTION_EVENT') {
          if (msg.event.stdoutDelta) setStdout((prev) => prev + msg.event.stdoutDelta);
          if (msg.event.stderrDelta) setErrorText((prev) => prev + msg.event.stderrDelta);
        } else if (msg.type === 'EXECUTION_EVENTS_BATCH') {
          let outChunk = '';
          let errChunk = '';
          for (const e of msg.events) {
            if (e.stdoutDelta) outChunk += e.stdoutDelta;
            if (e.stderrDelta) errChunk += e.stderrDelta;
          }
          if (outChunk) setStdout((prev) => prev + outChunk);
          if (errChunk) setErrorText((prev) => prev + errChunk);
        } else if (msg.type === 'STDIN_WAIT') {
          // If the program asked for more lines than provided in the input box, send empty line gracefully
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'STDIN_RESPONSE',
                sessionId: msg.sessionId,
                requestId: msg.requestId,
                value: '',
              })
            );
          }
        } else if (msg.type === 'COMPILE_ERROR') {
          setErrorText((prev) => `${prev}${prev ? '\n' : ''}${msg.message}\n${msg.diagnostics}`);
          setStatus('error');
          setSummaryNote('Compilation failed.');
        } else if (msg.type === 'EXECUTION_LIMIT') {
          setErrorText((prev) => `${prev}${prev ? '\n' : ''}${msg.message}`);
          setStatus('error');
          setSummaryNote(msg.message);
        } else if (msg.type === 'ERROR') {
          setErrorText((prev) => `${prev}${prev ? '\n' : ''}${msg.message}`);
          setStatus('error');
          setSummaryNote('Execution error.');
        } else if (msg.type === 'SESSION_COMPLETE') {
          setStatus(msg.status === 'completed' ? 'completed' : 'error');
          setSummaryNote(
            `${msg.summary} · ${msg.totalSteps} trace step(s) · ${msg.cpuTimeMs} ms`
          );
          try {
            ws.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      setStatus('error');
      setErrorText('Failed to connect to the live execution WebSocket.');
    };
  };

  const handleCopyOutput = async () => {
    try {
      await navigator.clipboard.writeText(stdout);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleOpenInVisualizer = () => {
    setManualStdinText(stdinText);
    loadCustomCode(activePreset.title, language, [{ name: entryFile, content: code }]);
  };

  const outputLines = stdout ? stdout.replace(/\r\n/g, '\n').split('\n') : [];
  const finalNonEmptyLine = [...outputLines].reverse().find((l) => l.trim().length > 0) ?? '';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Interactive Input / Output Playground
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Edit program inputs, execute against the real Python, Java, C, and C++ runners, and inspect actual captured standard output &amp; runtime errors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Playground Preset"
            value={presetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="text-xs font-medium px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1524] text-slate-900 dark:text-slate-100"
          >
            {PLAYGROUND_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleOpenInVisualizer}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Step-by-Step Visualize</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left Code Editor | Right Custom Input + Actual Output + Errors */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Source Code Pane */}
        <div className="xl:col-span-7 flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="font-semibold text-violet-600 dark:text-violet-300">{entryFile}</span>
              <span className="text-slate-400">·</span>
              <select
                aria-label="Playground Language"
                value={language}
                onChange={(e) => {
                  const nextLang = e.target.value as SupportedLanguage;
                  const nextFile =
                    nextLang === 'python'
                      ? 'main.py'
                      : nextLang === 'java'
                        ? 'Main.java'
                        : nextLang === 'c'
                          ? 'main.c'
                          : nextLang === 'javascript'
                            ? 'main.js'
                            : 'main.cpp';
                  setLanguage(nextLang);
                  setEntryFile(nextFile);
                  setCode('');
                  setStdinText('');
                  setStdout('');
                  setErrorText('');
                  setSummaryNote('');
                  setStatus('idle');
                }}
                className="text-xs px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19]"
              >
                <option value="python">Python 3.11</option>
                <option value="java">Java (Java 25)</option>
                <option value="c">C (C17 + GNU)</option>
                <option value="cpp">C++ (C++17 + GNU)</option>
                <option value="javascript">JavaScript (ES2025)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetProgram}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Program</span>
              </button>
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunProgram}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Run Program</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            aria-label="Playground Source Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Write or paste your code here..."
            spellCheck={false}
            className="w-full flex-1 min-h-[430px] p-4 font-mono text-xs leading-relaxed bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
          />
        </div>

        {/* Right Column: Input Panel + Actual Output Panel + Error Panel */}
        <div className="xl:col-span-5 flex flex-col gap-4">
          {/* Custom STDIN Input Editor */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Custom Program Input (STDIN)
              </span>
              <button
                type="button"
                onClick={() => setStdinText('')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <Eraser className="w-3 h-3" />
                <span>Clear Input</span>
              </button>
            </div>
            <div className="p-3 space-y-1.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {activePreset.inputHint}
              </div>
              <textarea
                aria-label="Custom Program Input"
                value={stdinText}
                onChange={(e) => setStdinText(e.target.value)}
                rows={4}
                placeholder="Enter STDIN lines here..."
                className="w-full p-2.5 rounded-md font-mono text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          {/* Actual Program Output Panel */}
          <div className="flex-1 flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden min-h-[210px]">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                <span>Actual Program Output</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyOutput}
                  disabled={!stdout}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-cyan-500 disabled:opacity-40"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy Output'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStdout('');
                    setErrorText('');
                    setSummaryNote('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <Eraser className="w-3 h-3" />
                  <span>Clear Output</span>
                </button>
              </div>
            </div>

            <div className="p-3 flex-1 flex flex-col gap-2 bg-slate-50 dark:bg-[#0B0F19] font-mono text-xs overflow-auto">
              {stdout ? (
                <>
                  <div className="space-y-0.5">
                    {outputLines.map((line, i) => (
                      <div key={i} className="flex gap-2">
                        <span className="text-slate-400 select-none w-5 text-right shrink-0">
                          {i + 1}
                        </span>
                        <span className="text-slate-900 dark:text-emerald-300 whitespace-pre-wrap break-all">
                          {line}
                        </span>
                      </div>
                    ))}
                  </div>
                  {finalNonEmptyLine && (
                    <div className="mt-auto pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">
                        Final Result Line
                      </div>
                      <div className="px-2.5 py-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
                        {finalNonEmptyLine}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-slate-500 my-auto text-center py-6">
                  {status === 'running'
                    ? 'Running program on backend…'
                    : 'Click "Run Program" to capture real execution output.'}
                </div>
              )}
            </div>

            {summaryNote && (
              <div className="px-3.5 py-1.5 text-[11px] font-mono text-slate-500 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524]">
                {summaryNote}
              </div>
            )}
          </div>

          {/* Separate Runtime / Compile Error Panel */}
          {errorText && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Runtime / Compile Errors</span>
              </div>
              <pre className="font-mono text-[11px] text-rose-800 dark:text-rose-200 whitespace-pre-wrap break-words max-h-36 overflow-auto">
                {errorText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
