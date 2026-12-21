import { EDIT_HISTORY_LIMIT } from '../constants/edit-history.constants';
import { EditHistory } from '../models/edit-history.model';
import { emptyHistory, recordHistory, redoHistory, undoHistory } from './edit-history.util';

/** Records each state in turn, as a run of edits would. */
function recordAll(states: readonly number[], limit = EDIT_HISTORY_LIMIT): EditHistory<number> {
  return states.reduce((history, state) => recordHistory(history, state, limit), emptyHistory<number>());
}

describe('edit-history.util', () => {
  describe('emptyHistory', () => {
    it('should start with nothing to undo or redo', () => {
      expect(emptyHistory<number>()).toEqual({ past: [], future: [] });
    });
  });

  describe('recordHistory', () => {
    it('should add the state before a change to the undo side, oldest first', () => {
      expect(recordAll([1, 2, 3]).past).toEqual([1, 2, 3]);
    });

    it('should drop the redo side when a new change follows an undo', () => {
      const history: EditHistory<number> = { past: [1], future: [3, 2] };
      expect(recordHistory(history, 5, EDIT_HISTORY_LIMIT)).toEqual({ past: [1, 5], future: [] });
    });

    it('should let the oldest steps fall away past the limit', () => {
      const states = Array.from({ length: EDIT_HISTORY_LIMIT + 5 }, (_, i) => i);
      const history = recordAll(states);
      expect(history.past.length).toBe(EDIT_HISTORY_LIMIT);
      expect(history.past[0]).toBe(5);
      expect(history.past[history.past.length - 1]).toBe(EDIT_HISTORY_LIMIT + 4);
    });

    it('should honour a smaller limit', () => {
      expect(recordAll([1, 2, 3, 4], 2).past).toEqual([3, 4]);
    });

    it('should leave the history it was given untouched', () => {
      const history: EditHistory<number> = { past: [1], future: [2] };
      recordHistory(history, 3, EDIT_HISTORY_LIMIT);
      expect(history).toEqual({ past: [1], future: [2] });
    });
  });

  describe('undoHistory', () => {
    it('should return null with nothing to undo', () => {
      expect(undoHistory(emptyHistory<number>(), 0)).toBeNull();
    });

    it('should restore the most recent state and keep the current one for redo', () => {
      const step = undoHistory(recordAll([1, 2]), 3);
      expect(step).toEqual({ history: { past: [1], future: [3] }, snapshot: 2 });
    });

    it('should leave the history it was given untouched', () => {
      const history = recordAll([1, 2]);
      undoHistory(history, 3);
      expect(history).toEqual({ past: [1, 2], future: [] });
    });
  });

  describe('redoHistory', () => {
    it('should return null with nothing to redo', () => {
      expect(redoHistory(recordAll([1]), 2)).toBeNull();
    });

    it('should re-apply the most recently undone state and keep the current one for undo', () => {
      const history: EditHistory<number> = { past: [1], future: [4, 3] };
      expect(redoHistory(history, 2)).toEqual({ history: { past: [1, 2], future: [4] }, snapshot: 3 });
    });

    it('should walk back to the latest state after undoing twice and redoing twice', () => {
      // States 1 -> 2 -> 3, with 3 on screen.
      let history = recordAll([1, 2]);
      let current = 3;
      for (const step of [undoHistory, undoHistory]) {
        const result = step(history, current);
        if (result === null) {
          fail('expected an undo step');
          return;
        }
        ({ history, snapshot: current } = result);
      }
      expect(current).toBe(1);
      for (const step of [redoHistory, redoHistory]) {
        const result = step(history, current);
        if (result === null) {
          fail('expected a redo step');
          return;
        }
        ({ history, snapshot: current } = result);
      }
      expect(current).toBe(3);
      expect(history).toEqual({ past: [1, 2], future: [] });
    });
  });
});
