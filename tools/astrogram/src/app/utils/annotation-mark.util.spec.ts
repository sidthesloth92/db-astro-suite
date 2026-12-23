import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { MarkInput } from '../models/annotation-mark-input.model';
import type { AnnotationMarkView } from '../models/annotation-mark-view.model';
import {
  ATLAS_SYMBOL_MAX_RADIUS_PX,
  BRACKET_MARGIN_PX,
  FIELD_STAR_BRACKET_MARGIN_PX,
  LEADER_WIDTH_PX,
  UNDER_STROKE_EXTRA_PX,
} from './annotation-glyph.constants';
import { buildBracketGlyph, buildKindGlyph, circlePath } from './annotation-glyph.util';
import { buildAnnotationMark, resolveMarkMargin } from './annotation-mark.util';

/** The styles that draw a plain ring. */
const RING_STYLES: readonly AnnotationLabelStyle[] = ['minimal', 'callout', 'tag'];

/**
 * A notable galaxy with a 20 px ring, 3 px thick and fully opaque, in Minimal
 * on a picture at the base label size; override any field per case.
 */
function markInput(overrides: Partial<MarkInput> = {}): MarkInput {
  return {
    style: 'minimal',
    kind: 'galaxy',
    radius: 20,
    tier: 'notable',
    isFieldStar: false,
    thickness: 3,
    opacity: 1,
    leader: null,
    labelScale: 1,
    ...overrides,
  };
}

/** Half the side of a mark's canvas, read from its `viewBox`. */
function canvasHalf(mark: AnnotationMarkView): number {
  const [minX, minY, width, height] = mark.viewBox.split(' ').map(Number);
  expect(width).toBe(height);
  expect(minX).toBe(-width / 2);
  expect(minY).toBe(-height / 2);
  return width / 2;
}

describe('resolveMarkMargin', () => {
  it('should draw on the radius itself in every style but Signal', () => {
    for (const style of ['minimal', 'atlas', 'callout', 'tag'] as const) {
      expect(resolveMarkMargin(style, false)).withContext(style).toBe(0);
      expect(resolveMarkMargin(style, true)).withContext(`${style}, field star`).toBe(0);
    }
  });

  it('should put the Signal brackets on a square a little outside the ring', () => {
    expect(resolveMarkMargin('signal', false)).toBe(BRACKET_MARGIN_PX);
    expect(BRACKET_MARGIN_PX).toBeGreaterThan(0);
  });

  it('should put the Signal brackets closer for a field star', () => {
    expect(resolveMarkMargin('signal', true)).toBe(FIELD_STAR_BRACKET_MARGIN_PX);
    expect(FIELD_STAR_BRACKET_MARGIN_PX).toBeLessThan(BRACKET_MARGIN_PX);
  });
});

describe('buildAnnotationMark', () => {
  describe('line widths', () => {
    it('should draw the line at the thickness on a picture at the base label size', () => {
      expect(buildAnnotationMark(markInput({ thickness: 3 })).strokeWidth).toBe(3);
    });

    it('should thicken the line with the picture, like the labels', () => {
      expect(buildAnnotationMark(markInput({ thickness: 3, labelScale: 2 })).strokeWidth).toBe(6);
      expect(buildAnnotationMark(markInput({ thickness: 2, labelScale: 4.5 })).strokeWidth).toBe(9);
    });

    it('should round the line width to two decimals', () => {
      expect(buildAnnotationMark(markInput({ thickness: 3, labelScale: 1.2345 })).strokeWidth).toBe(3.7);
    });

    it('should lay the line on an under-stroke 2 px wider at the base label size', () => {
      const mark = buildAnnotationMark(markInput({ thickness: 3 }));

      expect(mark.underStrokeWidth).toBe(3 + UNDER_STROKE_EXTRA_PX);
      expect(mark.underStrokeWidth).toBe(5);
    });

    it('should widen the extra of the under-stroke with the picture too', () => {
      const mark = buildAnnotationMark(markInput({ thickness: 3, labelScale: 2 }));

      expect(mark.underStrokeWidth).toBe(6 + UNDER_STROKE_EXTRA_PX * 2);
    });

    it('should draw the same widths in every style', () => {
      for (const style of ['minimal', 'atlas', 'callout', 'signal', 'tag'] as const) {
        const mark = buildAnnotationMark(markInput({ style, thickness: 4, labelScale: 1.5 }));

        expect(mark.strokeWidth).withContext(style).toBe(6);
        expect(mark.underStrokeWidth).withContext(style).toBe(9);
      }
    });
  });

  describe('leader', () => {
    const leader = { from: { x: 15.556, y: -15.556 }, to: { x: 28.284, y: -28.284 } };

    it('should draw no leader when the label has none', () => {
      const mark = buildAnnotationMark(markInput({ style: 'callout' }));

      expect(mark.paths.length).toBe(1);
      expect(mark.paths.some((path) => path.width !== undefined)).toBeFalse();
    });

    it('should add the leader after the marker, from the ring to the label', () => {
      const mark = buildAnnotationMark(markInput({ style: 'callout', leader }));

      expect(mark.paths.length).toBe(2);
      expect(mark.paths[0]).toEqual({ d: circlePath(20) });
      expect(mark.paths[1]).toEqual({
        d: 'M15.56 -15.56L28.28 -28.28',
        cap: 'round',
        width: LEADER_WIDTH_PX,
        underWidth: LEADER_WIDTH_PX + UNDER_STROKE_EXTRA_PX,
      });
    });

    it('should widen the leader and its under-stroke with the picture', () => {
      const mark = buildAnnotationMark(markInput({ style: 'callout', leader, labelScale: 2 }));

      expect(mark.paths[1].width).toBe(LEADER_WIDTH_PX * 2);
      expect(mark.paths[1].underWidth).toBe((LEADER_WIDTH_PX + UNDER_STROKE_EXTRA_PX) * 2);
    });

    it('should keep the leader its own width whatever the thickness of the ring', () => {
      const mark = buildAnnotationMark(markInput({ style: 'callout', leader, thickness: 8 }));

      expect(mark.strokeWidth).toBe(8);
      expect(mark.paths[1].width).toBe(LEADER_WIDTH_PX);
    });
  });

  describe('opacity', () => {
    it("should be the user's for a notable object", () => {
      expect(buildAnnotationMark(markInput({ opacity: 0.6 })).opacity).toBe(0.6);
      expect(buildAnnotationMark(markInput({ opacity: 1 })).opacity).toBe(1);
    });

    it('should soften the ring of a target, so a big ring does not shout over the picture', () => {
      for (const style of ['minimal', 'atlas', 'callout', 'tag'] as const) {
        const mark = buildAnnotationMark(markInput({ style, tier: 'target', opacity: 1 }));

        expect(mark.opacity).withContext(style).toBeCloseTo(0.8, 6);
      }
    });

    it('should not soften the brackets of a Signal target', () => {
      expect(buildAnnotationMark(markInput({ style: 'signal', tier: 'target' })).opacity).toBe(1);
    });

    it('should quiet the symbol of a faint object in Atlas', () => {
      const mark = buildAnnotationMark(markInput({ style: 'atlas', tier: 'faint', opacity: 1 }));

      expect(mark.opacity).toBeCloseTo(0.85, 6);
    });

    it('should leave a faint object at full strength in the other styles', () => {
      for (const style of ['minimal', 'callout', 'signal', 'tag'] as const) {
        const mark = buildAnnotationMark(markInput({ style, tier: 'faint', opacity: 1 }));

        expect(mark.opacity).withContext(style).toBe(1);
      }
    });

    it('should soften in proportion to the opacity the user set', () => {
      const mark = buildAnnotationMark(markInput({ tier: 'target', opacity: 0.6 }));

      expect(mark.opacity).toBeCloseTo(0.48, 6);
    });

    it('should round to three decimals', () => {
      const mark = buildAnnotationMark(markInput({ tier: 'target', opacity: 0.3333 }));

      expect(mark.opacity).toBe(0.267);
    });
  });

  describe('shape', () => {
    it('should draw a full ring in Minimal, Callout and Tag', () => {
      for (const style of RING_STYLES) {
        expect(buildAnnotationMark(markInput({ style })).paths)
          .withContext(style)
          .toEqual([{ d: circlePath(20) }]);
      }
    });

    it('should draw the same ring for every kind of object in those styles', () => {
      for (const style of RING_STYLES) {
        expect(buildAnnotationMark(markInput({ style, kind: 'nebula' })).paths)
          .withContext(style)
          .toEqual(buildAnnotationMark(markInput({ style, kind: 'star' })).paths);
      }
    });

    it('should draw the type symbol of the object in Atlas', () => {
      expect(buildAnnotationMark(markInput({ style: 'atlas', kind: 'galaxy' })).paths).toEqual(
        buildKindGlyph('galaxy', 20),
      );
      expect(buildAnnotationMark(markInput({ style: 'atlas', kind: 'nebula' })).paths).toEqual(
        buildKindGlyph('nebula', 20),
      );
    });

    it('should keep the Atlas symbol up to a 28 px radius and draw a plain ring beyond it', () => {
      const atLimit = markInput({ style: 'atlas', radius: ATLAS_SYMBOL_MAX_RADIUS_PX });
      const pastLimit = markInput({ style: 'atlas', radius: ATLAS_SYMBOL_MAX_RADIUS_PX + 0.5 });

      expect(ATLAS_SYMBOL_MAX_RADIUS_PX).toBe(28);
      expect(buildAnnotationMark(atLimit).paths).toEqual(buildKindGlyph('galaxy', 28));
      expect(buildAnnotationMark(pastLimit).paths).toEqual([{ d: circlePath(28.5) }]);
    });

    it('should draw four corner brackets on a square 6 px outside the ring in Signal', () => {
      const mark = buildAnnotationMark(markInput({ style: 'signal', radius: 20 }));

      // The square is 26 px from the centre; each leg is 0.4 of that.
      expect(mark.paths).toEqual([buildBracketGlyph(26, 10.4)]);
      expect(mark.paths[0].cap).toBe('square');
    });

    it('should keep the Signal bracket legs between 5 and 20 px', () => {
      const small = buildAnnotationMark(markInput({ style: 'signal', radius: 2 }));
      const large = buildAnnotationMark(markInput({ style: 'signal', radius: 100 }));

      expect(small.paths).toEqual([buildBracketGlyph(8, 5)]);
      expect(large.paths).toEqual([buildBracketGlyph(106, 20)]);
    });

    it('should draw closer, shorter Signal brackets for a field star', () => {
      const mark = buildAnnotationMark(markInput({ style: 'signal', radius: 2, isFieldStar: true }));

      expect(mark.paths).toEqual([buildBracketGlyph(5, 2.5)]);
    });
  });

  describe('canvas', () => {
    it('should be a square centred on the object, as large as its viewBox', () => {
      const mark = buildAnnotationMark(markInput());

      expect(mark.size).toBe(canvasHalf(mark) * 2);
      expect(Number.isInteger(mark.size)).toBeTrue();
    });

    it('should hold the ring and the under-stroke around it, whatever the thickness and the scale', () => {
      for (const thickness of [1, 3, 8]) {
        for (const labelScale of [1, 2.5, 5]) {
          const mark = buildAnnotationMark(markInput({ radius: 120, thickness, labelScale }));

          expect(canvasHalf(mark))
            .withContext(`thickness ${thickness}, scale ${labelScale}`)
            .toBeGreaterThanOrEqual(120 + mark.underStrokeWidth / 2);
        }
      }
    });

    it('should hold the corners of the Signal brackets', () => {
      const mark = buildAnnotationMark(markInput({ style: 'signal', radius: 40, thickness: 4 }));
      const corner = (40 + BRACKET_MARGIN_PX) * Math.SQRT2;

      expect(canvasHalf(mark)).toBeGreaterThanOrEqual(corner + mark.underStrokeWidth / 2);
    });

    it('should hold a leader that reaches past the ring', () => {
      const leader = { from: { x: 15, y: -15 }, to: { x: 90, y: -90 } };
      const labelScale = 3;

      const mark = buildAnnotationMark(markInput({ style: 'callout', leader, labelScale }));

      const leaderUnderWidth = (LEADER_WIDTH_PX + UNDER_STROKE_EXTRA_PX) * labelScale;
      expect(canvasHalf(mark)).toBeGreaterThanOrEqual(Math.hypot(90, 90) + leaderUnderWidth / 2);
    });

    it('should grow with the ring', () => {
      const small = buildAnnotationMark(markInput({ radius: 10 }));
      const large = buildAnnotationMark(markInput({ radius: 300 }));

      expect(large.size).toBeGreaterThan(small.size);
      expect(large.size).toBeGreaterThanOrEqual(600);
    });
  });
});
