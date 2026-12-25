import { useEffect } from 'react';
import { useAlgoVerseStore } from '../stores/useAlgoVerseStore';

function buildEventKeySignature(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');

  // Normalize key/code
  if (e.code === 'Space') parts.push('Space');
  else if (e.key.startsWith('F') && /^F\d+$/.test(e.key)) parts.push(e.key);
  else if (e.key.startsWith('Arrow')) parts.push(e.key);
  else parts.push(e.code);

  return parts.join('+');
}

export function formatShortcutLabel(binding: string): string {
  return binding
    .replace('Key', '')
    .replace('ArrowRight', '→')
    .replace('ArrowLeft', '←')
    .replace('Space', 'Space');
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  // Never intercept typing inside Monaco Editor!
  if (target.closest('.monaco-editor')) return true;
  return false;
}

/**
 * Keyboard-First Debugger Hook (Part 27 #41):
 * Listens for customizable IDE debugger shortcuts while never interfering with
 * normal typing inside Monaco Editor or input/textarea controls.
 */
export function useDebuggerShortcuts() {
  const activePage = useAlgoVerseStore((s) => s.activePage);
  const shortcuts = useAlgoVerseStore((s) => s.shortcuts);
  const exportModalOpen = useAlgoVerseStore((s) => s.exportModalOpen);
  const inputDialogOpen = useAlgoVerseStore((s) => s.inputDialogOpen);

  useEffect(() => {
    if (activePage !== 'visualizer' || exportModalOpen || inputDialogOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Allow function keys (F5, F9, F10, F11) even when editor has focus,
      // but NEVER intercept ArrowRight, ArrowLeft, Space, R inside editable inputs or Monaco!
      const isFunctionKey = /^F\d+$/.test(e.key);
      if (isEditableTarget(e.target) && !isFunctionKey) {
        return;
      }

      const sig = buildEventKeySignature(e);
      const store = useAlgoVerseStore.getState();

      if (sig === shortcuts.next) {
        e.preventDefault();
        store.stepNext();
      } else if (sig === shortcuts.prev) {
        e.preventDefault();
        store.stepPrev();
      } else if (sig === shortcuts.playPause) {
        e.preventDefault();
        store.togglePlay();
      } else if (sig === shortcuts.continueRun) {
        e.preventDefault();
        store.continueRun();
      } else if (sig === shortcuts.toggleBreakpoint) {
        e.preventDefault();
        const line = store.restoredState?.event.line ?? store.activeCursorLine;
        store.toggleBreakpoint(store.activeFile, line);
      } else if (sig === shortcuts.stepOver) {
        e.preventDefault();
        store.stepOver();
      } else if (sig === shortcuts.stepInto) {
        e.preventDefault();
        store.stepInto();
      } else if (sig === shortcuts.stepOut) {
        e.preventDefault();
        store.stepOut();
      } else if (sig === shortcuts.restart) {
        e.preventDefault();
        store.restartTrace();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePage, shortcuts, exportModalOpen, inputDialogOpen]);
}
