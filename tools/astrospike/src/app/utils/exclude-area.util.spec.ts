import { DetectedStar } from '../models/detected-star.model';
import { ExcludeStroke, ExcludeStrokeMode } from '../models/exclude-area.model';
import {
  applyStrokeToHidden,
  drawExcludedArea,
  isSameIdSet,
  isUnderStroke,
  starsInExcludedArea,
} from './exclude-area.util';

/** Builds a star with the given id at (x, y). */
function makeStar(id: number, x: number, y: number): DetectedStar {
  return {
    id,
    x,
    y,
    flux: 100,
    peak: 10,
    area: 4,
    elongation: 1,
    color: { r: 255, g: 255, b: 255 },
    haloColor: { r: 255, g: 255, b: 255 },
  };
}

/** Builds a stroke through the given points. */
function stroke(mode: ExcludeStrokeMode, radius: number, ...points: [number, number][]): ExcludeStroke {
  return { mode, radius, points: points.map(([x, y]) => ({ x, y })) };
}

/** Sorted ids of a set, for readable comparisons. */
function ids(set: ReadonlySet<number>): number[] {
  return [...set].sort((a, b) => a - b);
}

describe('exclude-area.util', () => {
  describe('isUnderStroke', () => {
    it('should find nothing under a stroke without points', () => {
      expect(isUnderStroke(stroke('paint', 10), 0, 0)).toBeFalse();
    });

    it('should cover a disc around a single dab, edge included', () => {
      const dab = stroke('paint', 10, [50, 50]);
      expect(isUnderStroke(dab, 50, 50)).toBeTrue();
      expect(isUnderStroke(dab, 56, 58)).toBeTrue();
      expect(isUnderStroke(dab, 60, 50)).toBeTrue();
      expect(isUnderStroke(dab, 61, 50)).toBeFalse();
    });

    it('should cover a band along the path the brush travelled', () => {
      const line = stroke('paint', 5, [0, 0], [100, 0]);
      expect(isUnderStroke(line, 50, 5)).toBeTrue();
      expect(isUnderStroke(line, 50, -4)).toBeTrue();
      expect(isUnderStroke(line, 50, 6)).toBeFalse();
    });

    it('should round off the ends of the path', () => {
      const line = stroke('paint', 5, [0, 0], [100, 0]);
      expect(isUnderStroke(line, 103, 4)).toBeTrue();
      expect(isUnderStroke(line, 104, 4)).toBeFalse();
      expect(isUnderStroke(line, -5, 0)).toBeTrue();
    });

    it('should follow every segment of a bent path', () => {
      const bent = stroke('paint', 3, [0, 0], [50, 0], [50, 50]);
      expect(isUnderStroke(bent, 52, 40)).toBeTrue();
      expect(isUnderStroke(bent, 20, 20)).toBeFalse();
    });

    it('should treat repeated points as a dab', () => {
      const still = stroke('paint', 4, [10, 10], [10, 10]);
      expect(isUnderStroke(still, 13, 10)).toBeTrue();
      expect(isUnderStroke(still, 15, 10)).toBeFalse();
    });
  });

  describe('starsInExcludedArea', () => {
    const stars = [makeStar(0, 10, 10), makeStar(1, 50, 50), makeStar(2, 52, 50), makeStar(3, 90, 90)];

    it('should hide nothing without strokes', () => {
      expect(starsInExcludedArea(stars, []).size).toBe(0);
    });

    it('should hide the stars whose centres sit under a painted stroke', () => {
      const hidden = starsInExcludedArea(stars, [stroke('paint', 5, [45, 50], [55, 50])]);
      expect(ids(hidden)).toEqual([1, 2]);
    });

    it('should not hide a star whose centre is just outside the brush', () => {
      expect(starsInExcludedArea(stars, [stroke('paint', 5, [50, 44])]).size).toBe(0);
    });

    it('should show stars again under a later erasing stroke', () => {
      const hidden = starsInExcludedArea(stars, [
        stroke('paint', 5, [45, 50], [55, 50]),
        stroke('erase', 1, [52, 50]),
      ]);
      expect(ids(hidden)).toEqual([1]);
    });

    it('should let a painted stroke win over an earlier erasing one', () => {
      const hidden = starsInExcludedArea(stars, [
        stroke('paint', 5, [50, 50]),
        stroke('erase', 5, [50, 50]),
        stroke('paint', 5, [50, 50]),
      ]);
      expect(ids(hidden)).toEqual([1, 2]);
    });

    it('should hide nothing with only erasing strokes', () => {
      expect(starsInExcludedArea(stars, [stroke('erase', 100, [50, 50])]).size).toBe(0);
    });

    it('should hide stars under separate painted strokes', () => {
      const hidden = starsInExcludedArea(stars, [stroke('paint', 2, [10, 10]), stroke('paint', 2, [90, 90])]);
      expect(ids(hidden)).toEqual([0, 3]);
    });
  });

  describe('applyStrokeToHidden', () => {
    const stars = [makeStar(0, 10, 10), makeStar(1, 50, 50), makeStar(2, 52, 50), makeStar(3, 90, 90)];

    it('should add the stars under a painted stroke without touching the set it was given', () => {
      const before: ReadonlySet<number> = new Set([0]);
      const after = applyStrokeToHidden(stars, before, stroke('paint', 5, [50, 50]));
      expect(ids(after)).toEqual([0, 1, 2]);
      expect(ids(before)).toEqual([0]);
    });

    it('should remove the stars under an erasing stroke', () => {
      const after = applyStrokeToHidden(stars, new Set([0, 1, 2]), stroke('erase', 1, [50, 50]));
      expect(ids(after)).toEqual([0, 2]);
    });

    it('should hand back the same set when the stroke changes nothing', () => {
      const hidden: ReadonlySet<number> = new Set([1, 2]);
      expect(applyStrokeToHidden(stars, hidden, stroke('paint', 5, [30, 30]))).toBe(hidden);
      expect(applyStrokeToHidden(stars, hidden, stroke('paint', 5, [50, 50]))).toBe(hidden);
      expect(applyStrokeToHidden(stars, hidden, stroke('erase', 5, [90, 90]))).toBe(hidden);
    });

    it('should agree with working the hidden set out from every stroke', () => {
      const field = Array.from({ length: 60 }, (_, i) => makeStar(i, (i * 37) % 100, (i * 53) % 100));
      const strokes = [
        stroke('paint', 15, [10, 10], [80, 20], [60, 70]),
        stroke('erase', 8, [50, 30], [55, 45]),
        stroke('paint', 6, [20, 90]),
        stroke('erase', 20, [70, 60]),
        stroke('paint', 4, [65, 55], [75, 65]),
      ];
      let hidden: ReadonlySet<number> = new Set();
      strokes.forEach((next, index) => {
        hidden = applyStrokeToHidden(field, hidden, next);
        expect(ids(hidden))
          .withContext(`after stroke ${index}`)
          .toEqual(ids(starsInExcludedArea(field, strokes.slice(0, index + 1))));
      });
    });
  });

  describe('isSameIdSet', () => {
    it('should match a set with itself', () => {
      const set = new Set([1, 2]);
      expect(isSameIdSet(set, set)).toBeTrue();
    });

    it('should match two sets holding the same ids in any order', () => {
      expect(isSameIdSet(new Set([1, 2, 3]), new Set([3, 1, 2]))).toBeTrue();
      expect(isSameIdSet(new Set(), new Set())).toBeTrue();
    });

    it('should tell apart sets of different sizes or different ids', () => {
      expect(isSameIdSet(new Set([1, 2]), new Set([1, 2, 3]))).toBeFalse();
      expect(isSameIdSet(new Set([1, 2]), new Set([1, 3]))).toBeFalse();
    });
  });

  describe('drawExcludedArea', () => {
    const SIZE = 100;
    const PAINT = 'rgb(255, 0, 0)';

    /** A transparent canvas context to draw on. */
    function makeContext(): CanvasRenderingContext2D {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      if (ctx === null) {
        throw new Error('2D context unavailable in test');
      }
      return ctx;
    }

    /** RGBA of the pixel at (x, y). */
    function pixel(ctx: CanvasRenderingContext2D, x: number, y: number): number[] {
      return Array.from(ctx.getImageData(x, y, 1, 1).data);
    }

    it('should fill the painted area in the given colour and leave the rest clear', () => {
      const ctx = makeContext();
      drawExcludedArea(ctx, [stroke('paint', 10, [20, 50], [80, 50])], 1, 0, 0, PAINT);
      expect(pixel(ctx, 50, 50)).toEqual([255, 0, 0, 255]);
      expect(pixel(ctx, 50, 57)).toEqual([255, 0, 0, 255]);
      expect(pixel(ctx, 15, 50)).toEqual([255, 0, 0, 255]);
      expect(pixel(ctx, 50, 70)[3]).toBe(0);
    });

    it('should cut erased parts back out of the painted area', () => {
      const ctx = makeContext();
      drawExcludedArea(
        ctx,
        [stroke('paint', 10, [20, 50], [80, 50]), stroke('erase', 5, [50, 50])],
        1,
        0,
        0,
        PAINT,
      );
      expect(pixel(ctx, 50, 50)[3]).toBe(0);
      expect(pixel(ctx, 30, 50)).toEqual([255, 0, 0, 255]);
    });

    it('should place strokes through the canvas scale and offset', () => {
      const ctx = makeContext();
      drawExcludedArea(ctx, [stroke('paint', 2, [10, 10])], 2, 10, 5, PAINT);
      // Image (10, 10) lands on canvas (30, 25) with a 4 px radius.
      expect(pixel(ctx, 30, 25)).toEqual([255, 0, 0, 255]);
      expect(pixel(ctx, 32, 25)).toEqual([255, 0, 0, 255]);
      expect(pixel(ctx, 10, 10)[3]).toBe(0);
      expect(pixel(ctx, 36, 25)[3]).toBe(0);
    });

    it('should skip a stroke without points and restore the context it was given', () => {
      const ctx = makeContext();
      drawExcludedArea(ctx, [stroke('paint', 10), stroke('erase', 5, [50, 50])], 1, 0, 0, PAINT);
      expect(ctx.globalCompositeOperation).toBe('source-over');
      expect(pixel(ctx, 50, 50)[3]).toBe(0);
    });
  });
});
