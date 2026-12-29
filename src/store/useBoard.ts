import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board } from '../types';
import { boardReducer, type BoardAction } from './boardReducer';
import { createSeedBoard } from './seed';
import { STORAGE_KEY, backupBoard, loadBoard, saveBoard } from './storage';

const HISTORY_LIMIT = 50;

interface History {
  past: Board[];
  present: Board;
  future: Board[];
}

/** Actions that happen continuously during a drag and should not each create an undo step. */
const TRANSIENT: ReadonlySet<BoardAction['type']> = new Set(['card/move', 'column/move']);

/** Stored data that could not be read; `backupKey` is null if it could not be copied aside. */
export interface Recovery {
  raw: string;
  backupKey: string | null;
  /** Another tab wrote it while this one was open. */
  fromOtherTab?: boolean;
}

/** Runs before anything is saved. Repeatable, because StrictMode calls initialisers twice. */
function openBoard(): { board: Board; isStored: boolean; recovery: Recovery | null } {
  const stored = loadBoard();
  if (stored.status === 'ok') return { board: stored.board, isStored: true, recovery: null };
  const recovery = stored.status === 'unreadable' ? { raw: stored.raw, backupKey: backupBoard(stored.raw) } : null;
  return { board: createSeedBoard(), isStored: false, recovery };
}

export function useBoard() {
  const [opened] = useState(openBoard);
  const initialBoard = opened.board;
  const [recovery, setRecovery] = useState(opened.recovery);
  const [history, setHistory] = useState<History>(() => ({ past: [], present: initialBoard, future: [] }));
  // Without a backup the stored text is the only copy, so it must not be overwritten.
  const readOnly = recovery !== null && recovery.backupKey === null;
  const dragSnapshot = useRef<Board | null>(null);

  // A board that came from storage is not written back, so two tabs cannot ping-pong.
  const fromStorage = useRef(opened.isStored ? initialBoard : null);

  useEffect(() => {
    if (readOnly || history.present === fromStorage.current) return;
    fromStorage.current = null; // Undo may return to that object later, and then it must be saved.
    saveBoard(history.present);
  }, [history.present, readOnly]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY) return;
      // Read what is stored now rather than the event's value, which may already be outdated.
      const stored = loadBoard();
      // Cleared elsewhere: keep showing the board; the next edit saves it again.
      if (stored.status === 'empty') return;
      if (stored.status === 'unreadable') {
        // Possibly a newer version of the app: stop saving rather than overwrite it.
        setRecovery({ raw: stored.raw, backupKey: null, fromOtherTab: true });
        return;
      }
      fromStorage.current = stored.board;
      // A running drag continues on the new board, and cancelling it must not revert the other tab.
      if (dragSnapshot.current) dragSnapshot.current = stored.board;
      setRecovery((r) => (r?.backupKey === null ? null : r));
      // Older undo steps are whole boards without the other tab's changes, so they are dropped.
      setHistory({ past: [], present: stored.board, future: [] });
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const dispatch = useCallback((action: BoardAction) => {
    setHistory((h) => {
      const next = boardReducer(h.present, action);
      if (next === h.present) return h;
      if (TRANSIENT.has(action.type) && dragSnapshot.current) {
        return { ...h, present: next };
      }
      return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };
    });
  }, []);

  /** Call when a drag starts; all moves until `endTransaction` collapse into one undo step. */
  const beginTransaction = useCallback(() => {
    setHistory((h) => {
      dragSnapshot.current = h.present;
      return h;
    });
  }, []);

  const endTransaction = useCallback(() => {
    const snapshot = dragSnapshot.current;
    dragSnapshot.current = null;
    if (!snapshot) return;
    setHistory((h) =>
      h.present === snapshot
        ? h
        : { past: [...h.past, snapshot].slice(-HISTORY_LIMIT), present: h.present, future: [] },
    );
  }, []);

  /** Aborts a drag: restores the board as it was when the transaction began. */
  const cancelTransaction = useCallback(() => {
    const snapshot = dragSnapshot.current;
    dragSnapshot.current = null;
    if (snapshot) setHistory((h) => ({ ...h, present: snapshot }));
  }, []);

  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length === 0
        ? h
        : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] },
    );
  }, []);

  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length === 0
        ? h
        : { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) },
    );
  }, []);

  return {
    board: history.present,
    recovery,
    dispatch,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    beginTransaction,
    endTransaction,
    cancelTransaction,
  };
}
