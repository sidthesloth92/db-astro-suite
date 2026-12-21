/**
 * How many undo steps are kept. Older steps fall off the far end.
 */
export const EDIT_HISTORY_LIMIT = 100;

/**
 * How long a run of changes to the same thing counts as one undo step, in ms.
 *
 * A slider drag arrives as dozens of value changes and a star drag as dozens
 * of moves. Each change of the same kind that lands within this long of the
 * previous one joins its step, so one drag undoes in one go. A pause longer
 * than this in the middle of a drag starts a second step.
 */
export const EDIT_COALESCE_WINDOW_MS = 600;
