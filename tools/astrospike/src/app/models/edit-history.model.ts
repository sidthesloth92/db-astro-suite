/**
 * An undo and redo history of snapshots of type `T`.
 */
export interface EditHistory<T> {
  /** States to return to on undo, oldest first. */
  past: readonly T[];
  /** States to return to on redo, most recently undone last. */
  future: readonly T[];
}

/**
 * The outcome of one undo or redo step.
 */
export interface EditHistoryStep<T> {
  /** The history after the step. */
  history: EditHistory<T>;
  /** The state to restore. */
  snapshot: T;
}
