import { EditHistory, EditHistoryStep } from '../models/edit-history.model';

/**
 * Builds an empty history.
 */
export function emptyHistory<T>(): EditHistory<T> {
  return { past: [], future: [] };
}

/**
 * Records the state as it was before a change. The redo side is dropped,
 * because a new change after an undo starts a new line of edits.
 * @param history The history to extend.
 * @param before The state before the change.
 * @param limit Most undo steps to keep; the oldest fall away.
 */
export function recordHistory<T>(history: EditHistory<T>, before: T, limit: number): EditHistory<T> {
  const past = [...history.past, before];
  return { past: past.slice(Math.max(0, past.length - limit)), future: [] };
}

/**
 * Steps back once.
 * @param history The history to step through.
 * @param current The state right now, kept so redo can return to it.
 * @returns The new history and the state to restore, or null with nothing to undo.
 */
export function undoHistory<T>(history: EditHistory<T>, current: T): EditHistoryStep<T> | null {
  if (history.past.length === 0) {
    return null;
  }
  const snapshot = history.past[history.past.length - 1];
  return {
    history: { past: history.past.slice(0, -1), future: [...history.future, current] },
    snapshot,
  };
}

/**
 * Steps forward once, re-applying the most recently undone change.
 * @param history The history to step through.
 * @param current The state right now, kept so undo can return to it.
 * @returns The new history and the state to restore, or null with nothing to redo.
 */
export function redoHistory<T>(history: EditHistory<T>, current: T): EditHistoryStep<T> | null {
  if (history.future.length === 0) {
    return null;
  }
  const snapshot = history.future[history.future.length - 1];
  return {
    history: { past: [...history.past, current], future: history.future.slice(0, -1) },
    snapshot,
  };
}
