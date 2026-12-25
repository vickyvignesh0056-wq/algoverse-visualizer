import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Send, X } from 'lucide-react';
import { useAlgoVerseStore } from '../../stores/useAlgoVerseStore';

/**
 * Non-Blocking Dynamic STDIN Handshake Panel (Part 27 #40):
 * Opens inline when the live runner emits STDIN_WAIT, highlights the exact line,
 * keeps the process alive with CPU timer paused, and prevents double-submission.
 */
export const StdinHandshakeBar: React.FC = () => {
  const pendingStdin = useAlgoVerseStore((s) => s.pendingStdin);
  const submitStdin = useAlgoVerseStore((s) => s.submitStdin);
  const cancelStdin = useAlgoVerseStore((s) => s.cancelStdin);

  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pendingStdin) {
      setValue('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [pendingStdin?.requestId]);

  if (!pendingStdin) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingStdin.submitting) return;
    submitStdin(value);
  };

  return (
    <div
      role="region"
      aria-label="Program Standard Input Prompt"
      className="p-3 rounded-lg border border-cyan-500/60 bg-cyan-50/90 dark:bg-cyan-950/40 flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-cyan-900 dark:text-cyan-200">
          <Keyboard className="w-4 h-4 shrink-0" />
          <span>
            STDIN_WAIT at{' '}
            <code className="font-mono bg-cyan-500/15 px-1.5 py-0.5 rounded">
              {pendingStdin.file}:{pendingStdin.line}
            </code>
          </span>
        </div>
        <span className="text-[11px] font-medium text-cyan-800 dark:text-cyan-300">
          Process paused · CPU timer paused · Non-blocking pipe active
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="algoverse-live-stdin-input"
          className="text-xs font-medium text-slate-800 dark:text-slate-200 shrink-0"
        >
          {pendingStdin.prompt}:
        </label>
        <input
          id="algoverse-live-stdin-input"
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={pendingStdin.submitting}
          placeholder="Type input value and press Enter…"
          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-md font-mono text-xs border border-cyan-500/50 bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={pendingStdin.submitting}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{pendingStdin.submitting ? 'Sending…' : 'Send Input'}</span>
        </button>
        <button
          type="button"
          onClick={cancelStdin}
          disabled={pendingStdin.submitting}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      </form>
    </div>
  );
};
