import type { AnnotationDataLine } from '../models/annotation-data-line.model';
import type { AnnotationLabelAnchor } from '../models/annotation-label-anchor.types';
import type { LabelCandidate } from '../models/annotation-label-candidate.model';
import type { LabelLayoutInput } from '../models/annotation-label-layout-input.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';
import {
  CALLOUT_ANCHORS,
  CALLOUT_LEADER_PX,
  CALLOUT_LEADER_START_GAP_PX,
  LABEL_EDGE_MARGIN_PX,
  LABEL_GAP_PX,
  LABEL_METRICS,
  SIGNAL_CARD_GAP_PX,
  SIGNAL_STATS_HEIGHT_EM,
  STACKED_ANCHORS,
  SUBTITLE_HEIGHT_EM,
} from './annotation-label-layout.constants';
import {
  estimateLabelSize,
  isImageSizeKnown,
  labelCandidates,
  resolveLabelPlacement,
} from './annotation-label-layout.util';

/** The styles whose label is stacked under, over or beside the marker. */
const STACKED_STYLES: readonly AnnotationLabelStyle[] = ['minimal', 'atlas', 'signal', 'tag'];

/** A data line with both fields. */
const DATA_LINE: AnnotationDataLine = {
  distance: '2,540 ly',
  magnitude: 'mag 4.0',
  magnitudeValue: '4.0',
  text: '2,540 ly · mag 4.0',
};

/**
 * A Minimal label "NGC 7000" under a 20 px ring with a 2 px stroke, in the
 * middle of a 2000 by 1000 image drawn at the base label size; override any
 * field per case.
 */
function layout(overrides: Partial<LabelLayoutInput> = {}): LabelLayoutInput {
  return {
    style: 'minimal',
    tier: 'notable',
    name: 'NGC 7000',
    subtitle: null,
    dataLine: null,
    fontPx: 16,
    scale: 1,
    radius: 20,
    markMargin: 0,
    strokeWidth: 2,
    xPercent: 50,
    yPercent: 50,
    imageWidth: 2000,
    imageHeight: 1000,
    ...overrides,
  };
}

/** The anchors of a label's candidate places, in the order they are tried. */
function anchorsOf(input: LabelLayoutInput): AnnotationLabelAnchor[] {
  return labelCandidates(input).map((candidate) => candidate.anchor);
}

/** The candidate of a label at one anchor. */
function candidateAt(input: LabelLayoutInput, anchor: AnnotationLabelAnchor): LabelCandidate {
  const found = labelCandidates(input).find((candidate) => candidate.anchor === anchor);
  if (!found) {
    throw new Error(`No candidate at "${anchor}"`);
  }
  return found;
}

/** Whether a candidate lies inside the image, the edge margin away from its sides. */
function liesInsideImage(candidate: LabelCandidate, input: LabelLayoutInput): boolean {
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;
  const { left, top, right, bottom } = candidate.rect;
  return (
    left >= margin &&
    top >= margin &&
    right <= input.imageWidth - margin &&
    bottom <= input.imageHeight - margin
  );
}

describe('estimateLabelSize', () => {
  it('should size a name from its number of characters and the font size', () => {
    const size = estimateLabelSize(layout({ name: 'M 31', fontPx: 10 }));

    expect(size.width).toBeCloseTo(4 * LABEL_METRICS.minimal.nameCharEm * 10, 6);
    expect(size.height).toBeCloseTo(LABEL_METRICS.minimal.nameHeightEm * 10, 6);
  });

  it('should be wider for a longer name and no taller', () => {
    const short = estimateLabelSize(layout({ name: 'M 31' }));
    const long = estimateLabelSize(layout({ name: 'Andromeda Galaxy' }));

    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBe(short.height);
  });

  it('should grow in proportion with the font size, in every style', () => {
    for (const style of [...STACKED_STYLES, 'callout'] as const) {
      const base = estimateLabelSize(layout({ style, dataLine: DATA_LINE, fontPx: 16 }));
      const doubled = estimateLabelSize(layout({ style, dataLine: DATA_LINE, fontPx: 32 }));

      expect(doubled.width).withContext(style).toBeCloseTo(base.width * 2, 6);
      expect(doubled.height).withContext(style).toBeCloseTo(base.height * 2, 6);
    }
  });

  it('should add a row for the data line in the styles that draw it under the name', () => {
    for (const style of ['minimal', 'atlas', 'callout', 'signal'] as const) {
      const nameOnly = estimateLabelSize(layout({ style }));
      const withData = estimateLabelSize(layout({ style, dataLine: DATA_LINE }));

      expect(withData.height - nameOnly.height)
        .withContext(style)
        .toBeCloseTo(LABEL_METRICS[style].dataHeightEm * 16, 6);
    }
  });

  it('should be as wide as the wider of the name and the data line', () => {
    const size = estimateLabelSize(layout({ name: 'M 1', dataLine: DATA_LINE, fontPx: 10 }));

    expect(size.width).toBeCloseTo(DATA_LINE.text.length * LABEL_METRICS.minimal.dataCharEm * 10, 6);
  });

  it('should keep a Tag on one line, widened by each field of its data line', () => {
    const distanceOnly: AnnotationDataLine = {
      distance: '2,540 ly',
      magnitude: null,
      magnitudeValue: null,
      text: '2,540 ly',
    };
    const nameOnly = estimateLabelSize(layout({ style: 'tag' }));
    const oneField = estimateLabelSize(layout({ style: 'tag', dataLine: distanceOnly }));
    const twoFields = estimateLabelSize(layout({ style: 'tag', dataLine: DATA_LINE }));

    expect(oneField.height).toBe(nameOnly.height);
    expect(twoFields.height).toBe(nameOnly.height);
    expect(oneField.width).toBeGreaterThan(nameOnly.width);
    expect(twoFields.width).toBeGreaterThan(oneField.width);
  });

  it('should add a row for the subtitle of an Atlas target', () => {
    const target = layout({ style: 'atlas', tier: 'target' });

    const plain = estimateLabelSize(target);
    const withSubtitle = estimateLabelSize({ ...target, subtitle: 'Spiral galaxy' });

    expect(withSubtitle.height - plain.height).toBeCloseTo(SUBTITLE_HEIGHT_EM * 16, 6);
  });

  it('should make room for the stats block of a Signal target card', () => {
    const card = estimateLabelSize(layout({ style: 'signal', tier: 'target', dataLine: DATA_LINE }));
    const nameOnly = estimateLabelSize(layout({ style: 'signal', tier: 'target' }));

    expect(card.height - nameOnly.height).toBeCloseTo(SIGNAL_STATS_HEIGHT_EM * 16, 6);
  });

  it('should make a Signal target card wider for its subtitle', () => {
    const target = layout({ style: 'signal', tier: 'target' });

    expect(estimateLabelSize({ ...target, subtitle: 'Spiral galaxy' }).width).toBeGreaterThan(
      estimateLabelSize(target).width,
    );
  });
});

describe('isImageSizeKnown', () => {
  it('should be true once the image has a width and a height', () => {
    expect(isImageSizeKnown(2000, 1000)).toBeTrue();
    expect(isImageSizeKnown(1, 1)).toBeTrue();
  });

  it('should be false while either side is unknown', () => {
    expect(isImageSizeKnown(0, 0)).toBeFalse();
    expect(isImageSizeKnown(2000, 0)).toBeFalse();
    expect(isImageSizeKnown(0, 1000)).toBeFalse();
  });

  it('should be false for a size that is not a number or is negative', () => {
    expect(isImageSizeKnown(Number.NaN, 1000)).toBeFalse();
    expect(isImageSizeKnown(2000, Number.NaN)).toBeFalse();
    expect(isImageSizeKnown(-1, 1000)).toBeFalse();
  });

  it('should be false exactly when the places of different markers would fall on one point', () => {
    // Without a size every marker is at pixel 0, 0: two labels far apart on the map get the same place.
    const left = layout({ xPercent: 20, yPercent: 30, imageWidth: 0, imageHeight: 0 });
    const right = layout({ xPercent: 80, yPercent: 70, imageWidth: 0, imageHeight: 0 });

    expect(isImageSizeKnown(left.imageWidth, left.imageHeight)).toBeFalse();
    expect(labelCandidates(left)[0].rect).toEqual(labelCandidates(right)[0].rect);
  });
});

describe('labelCandidates', () => {
  describe('of a stacked label', () => {
    it('should offer the usual place first: below the marker', () => {
      for (const style of STACKED_STYLES) {
        expect(anchorsOf(layout({ style }))[0]).withContext(style).toBe('below');
      }
    });

    it('should then offer every other anchor, in the order they are tried, where the image has room', () => {
      for (const style of STACKED_STYLES) {
        expect(anchorsOf(layout({ style }))).withContext(style).toEqual([...STACKED_ANCHORS]);
      }
    });

    it('should put the place below a gap under the marker, centred on it', () => {
      const { rect } = candidateAt(layout(), 'below');
      const gap = 2 / 2 + LABEL_GAP_PX;

      expect(rect.top).toBeCloseTo(500 + 20 + gap, 6);
      expect((rect.left + rect.right) / 2).toBeCloseTo(1000, 6);
    });

    it('should put the place above a gap over the marker, centred on it', () => {
      const { rect } = candidateAt(layout(), 'above');
      const gap = 2 / 2 + LABEL_GAP_PX;

      expect(rect.bottom).toBeCloseTo(500 - 20 - gap, 6);
      expect((rect.left + rect.right) / 2).toBeCloseTo(1000, 6);
    });

    it('should put the places beside the marker a gap away from it, level with its centre', () => {
      const gap = 2 / 2 + LABEL_GAP_PX;
      const right = candidateAt(layout(), 'right').rect;
      const left = candidateAt(layout(), 'left').rect;

      expect(right.left).toBeCloseTo(1000 + 20 + gap, 6);
      expect((right.top + right.bottom) / 2).toBeCloseTo(500, 6);
      expect(left.right).toBeCloseTo(1000 - 20 - gap, 6);
      expect((left.top + left.bottom) / 2).toBeCloseTo(500, 6);
    });

    it('should slide the diagonal places half a label to their side', () => {
      const centred = candidateAt(layout(), 'below').rect;

      expect(candidateAt(layout(), 'below-right').rect.left).toBeCloseTo(1000, 6);
      expect(candidateAt(layout(), 'below-left').rect.right).toBeCloseTo(1000, 6);
      expect(candidateAt(layout(), 'above-right').rect.left).toBeCloseTo(1000, 6);
      expect(candidateAt(layout(), 'above-left').rect.right).toBeCloseTo(1000, 6);
      expect(candidateAt(layout(), 'below-right').rect.top).toBe(centred.top);
    });

    it('should offer above first for a marker near the bottom edge', () => {
      expect(anchorsOf(layout({ yPercent: 95 }))[0]).toBe('above');
    });

    it('should offer above first when the label does not fit below the marker', () => {
      // Not near the bottom edge, but the ring is so large that the label would run off the image.
      const input = layout({ yPercent: 85, radius: 120 });

      expect(anchorsOf(input)[0]).toBe('above');
      expect(anchorsOf({ ...input, radius: 20 })[0]).toBe('below');
    });

    it('should stay below when the label fits neither below nor above', () => {
      expect(anchorsOf(layout({ imageHeight: 60 }))[0]).toBe('below');
    });

    it('should offer the right side first for a marker near the left edge', () => {
      expect(anchorsOf(layout({ xPercent: 5 }))[0]).toBe('right');
    });

    it('should offer the left side first for a marker near the right edge', () => {
      expect(anchorsOf(layout({ xPercent: 95 }))[0]).toBe('left');
    });

    it('should leave out the places that would put the label outside the image', () => {
      const nearBottom = anchorsOf(layout({ yPercent: 95 }));
      const nearTop = anchorsOf(layout({ yPercent: 3 }));
      const nearLeft = anchorsOf(layout({ xPercent: 5 }));

      expect(nearBottom.some((anchor) => anchor.startsWith('below'))).toBeFalse();
      expect(nearTop.some((anchor) => anchor.startsWith('above'))).toBeFalse();
      expect(nearLeft).not.toContain('left');
    });

    it('should keep every further candidate inside the image, wherever the marker is', () => {
      const positions = [3, 5, 12, 50, 88, 95, 97];
      for (const style of STACKED_STYLES) {
        for (const xPercent of positions) {
          for (const yPercent of positions) {
            const input = layout({ style, xPercent, yPercent, dataLine: DATA_LINE });
            const [, ...further] = labelCandidates(input);

            for (const candidate of further) {
              expect(liesInsideImage(candidate, input))
                .withContext(`${style} at ${xPercent}%, ${yPercent}%: ${candidate.anchor}`)
                .toBeTrue();
            }
          }
        }
      }
    });

    it('should always offer at least the usual place, and never the same anchor twice', () => {
      for (const xPercent of [0, 5, 50, 95, 100]) {
        for (const yPercent of [0, 5, 50, 95, 100]) {
          const anchors = anchorsOf(layout({ xPercent, yPercent, imageWidth: 300, imageHeight: 200 }));

          expect(anchors.length).withContext(`${xPercent}%, ${yPercent}%`).toBeGreaterThan(0);
          expect(new Set(anchors).size).withContext(`${xPercent}%, ${yPercent}%`).toBe(anchors.length);
        }
      }
    });

    it('should offer every anchor while the image size is unknown', () => {
      expect(anchorsOf(layout({ imageWidth: 0, imageHeight: 0 }))).toEqual([...STACKED_ANCHORS]);
    });
  });

  describe('of a Callout label', () => {
    const callout = (overrides: Partial<LabelLayoutInput> = {}): LabelLayoutInput =>
      layout({ style: 'callout', ...overrides });

    it('should offer the four diagonals, up and to the right first', () => {
      expect(anchorsOf(callout())).toEqual([...CALLOUT_ANCHORS]);
      expect(anchorsOf(callout())[0]).toBe('above-right');
    });

    it('should flip to the left near the right edge', () => {
      expect(anchorsOf(callout({ xPercent: 97 }))[0]).toBe('above-left');
    });

    it('should flip downward near the top edge', () => {
      expect(anchorsOf(callout({ yPercent: 3 }))[0]).toBe('below-right');
    });

    it('should flip both ways in the top right corner', () => {
      expect(anchorsOf(callout({ xPercent: 97, yPercent: 3 }))[0]).toBe('below-left');
    });

    it('should flip to the left when the label would not fit to the right of the marker', () => {
      const wideName = 'A very long popular name of some nebula';
      const input = callout({ xPercent: 85 });

      expect(anchorsOf(input)[0]).toBe('above-right');
      expect(anchorsOf({ ...input, name: wideName })[0]).toBe('above-left');
    });

    it('should flip by how close the marker is to an edge while the image size is unknown', () => {
      const unknown = { imageWidth: 0, imageHeight: 0 };

      expect(anchorsOf(callout(unknown))[0]).toBe('above-right');
      expect(anchorsOf(callout({ ...unknown, xPercent: 95 }))[0]).toBe('above-left');
      expect(anchorsOf(callout({ ...unknown, yPercent: 5 }))[0]).toBe('below-right');
    });

    it('should start the label where its leader ends, on the side the leader points to', () => {
      const reach = (20 + CALLOUT_LEADER_START_GAP_PX + CALLOUT_LEADER_PX.notable) * Math.SQRT1_2;

      expect(candidateAt(callout(), 'above-right').rect.left).toBeCloseTo(1000 + reach, 6);
      expect(candidateAt(callout(), 'below-right').rect.left).toBeCloseTo(1000 + reach, 6);
      expect(candidateAt(callout(), 'above-left').rect.right).toBeCloseTo(1000 - reach, 6);
      expect(candidateAt(callout(), 'below-left').rect.right).toBeCloseTo(1000 - reach, 6);
    });

    it('should keep every further candidate inside the image, wherever the marker is', () => {
      const positions = [3, 12, 50, 88, 97];
      for (const xPercent of positions) {
        for (const yPercent of positions) {
          const input = callout({ xPercent, yPercent, dataLine: DATA_LINE });
          const [, ...further] = labelCandidates(input);

          for (const candidate of further) {
            expect(liesInsideImage(candidate, input))
              .withContext(`${xPercent}%, ${yPercent}%: ${candidate.anchor}`)
              .toBeTrue();
          }
        }
      }
    });

    it('should only ever offer the four diagonals', () => {
      for (const xPercent of [3, 50, 97]) {
        for (const yPercent of [3, 50, 97]) {
          for (const anchor of anchorsOf(callout({ xPercent, yPercent }))) {
            expect(CALLOUT_ANCHORS).withContext(`${xPercent}%, ${yPercent}%`).toContain(anchor);
          }
        }
      }
    });
  });
});

describe('resolveLabelPlacement', () => {
  describe('without an anchor', () => {
    it('should take the place of the first candidate, wherever the marker is and whatever the style', () => {
      for (const style of [...STACKED_STYLES, 'callout'] as const) {
        for (const xPercent of [3, 50, 97]) {
          for (const yPercent of [3, 50, 97]) {
            const input = layout({ style, xPercent, yPercent });
            const usual = labelCandidates(input)[0].anchor;

            expect(resolveLabelPlacement(input))
              .withContext(`${style} at ${xPercent}%, ${yPercent}%`)
              .toEqual(resolveLabelPlacement(input, usual));
          }
        }
      }
    });

    it('should sit below the marker by default', () => {
      expect(resolveLabelPlacement(layout()).className).toBe('label-below');
    });

    it('should sit above the marker near the bottom edge', () => {
      expect(resolveLabelPlacement(layout({ yPercent: 95 })).className).toBe('label-top');
    });

    it('should sit above the marker when it would not fit below', () => {
      expect(resolveLabelPlacement(layout({ yPercent: 85, radius: 120 })).className).toBe('label-top');
    });

    it('should sit beside the marker near the left and right edges', () => {
      expect(resolveLabelPlacement(layout({ xPercent: 5 })).className).toBe('label-right');
      expect(resolveLabelPlacement(layout({ xPercent: 95 })).className).toBe('label-left');
    });

    it('should lead a Callout up and to the right by default', () => {
      const placement = resolveLabelPlacement(layout({ style: 'callout' }));

      expect(placement.className).toBe('label-callout');
      expect(placement.leader?.to.x).toBeGreaterThan(0);
      expect(placement.leader?.to.y).toBeLessThan(0);
    });
  });

  describe('of a stacked label at an anchor', () => {
    it('should centre it below the marker for "below"', () => {
      expect(resolveLabelPlacement(layout(), 'below')).toEqual({
        className: 'label-below',
        align: 'center',
        style: { '--ann-gap': '8px', '--ann-shift-x': '0px' },
        leader: null,
      });
    });

    it('should centre it above the marker for "above"', () => {
      expect(resolveLabelPlacement(layout(), 'above')).toEqual({
        className: 'label-top',
        align: 'center',
        style: { '--ann-gap': '8px', '--ann-shift-x': '0px' },
        leader: null,
      });
    });

    it('should slide it half its width to the side for the diagonal anchors', () => {
      // "NGC 7000" in Minimal at 16 px is estimated 71.68 px wide.
      const cases: readonly [AnnotationLabelAnchor, string, string][] = [
        ['below-right', 'label-below', '35.8px'],
        ['below-left', 'label-below', '-35.8px'],
        ['above-right', 'label-top', '35.8px'],
        ['above-left', 'label-top', '-35.8px'],
      ];
      for (const [anchor, className, shift] of cases) {
        const placement = resolveLabelPlacement(layout(), anchor);

        expect(placement.className).withContext(anchor).toBe(className);
        expect(placement.align).withContext(anchor).toBe('center');
        expect(placement.style).withContext(anchor).toEqual({ '--ann-gap': '8px', '--ann-shift-x': shift });
      }
    });

    it('should put it right of the marker, lines starting at the marker, for "right"', () => {
      expect(resolveLabelPlacement(layout(), 'right')).toEqual({
        className: 'label-right',
        align: 'start',
        style: { '--ann-gap': '8px' },
        leader: null,
      });
    });

    it('should put it left of the marker, lines ending at the marker, for "left"', () => {
      expect(resolveLabelPlacement(layout(), 'left')).toEqual({
        className: 'label-left',
        align: 'end',
        style: { '--ann-gap': '8px' },
        leader: null,
      });
    });

    it('should place it at the anchor even where its usual place is another', () => {
      // Near the bottom edge the usual place is above; a picked anchor still wins.
      expect(resolveLabelPlacement(layout({ yPercent: 95 }), 'right').className).toBe('label-right');
      expect(resolveLabelPlacement(layout({ xPercent: 5 }), 'above').className).toBe('label-top');
    });

    it('should never give a stacked label a leader', () => {
      for (const style of STACKED_STYLES) {
        for (const anchor of STACKED_ANCHORS) {
          expect(resolveLabelPlacement(layout({ style }), anchor).leader)
            .withContext(`${style} ${anchor}`)
            .toBeNull();
        }
      }
    });
  });

  describe('gap of a stacked label', () => {
    it('should be the usual gap plus half the stroke, which lies outside the ring', () => {
      expect(resolveLabelPlacement(layout({ strokeWidth: 2 })).style['--ann-gap']).toBe(
        `${LABEL_GAP_PX + 1}px`,
      );
      expect(resolveLabelPlacement(layout({ strokeWidth: 10 })).style['--ann-gap']).toBe(
        `${LABEL_GAP_PX + 5}px`,
      );
    });

    it('should grow with the image scale', () => {
      const placement = resolveLabelPlacement(layout({ scale: 2, strokeWidth: 6 }));

      expect(placement.style['--ann-gap']).toBe(`${LABEL_GAP_PX * 2 + 3}px`);
    });

    it('should start past the brackets of a Signal marker', () => {
      const placement = resolveLabelPlacement(layout({ style: 'signal', markMargin: 6 }));

      expect(placement.style['--ann-gap']).toBe(`${6 + 1 + SIGNAL_CARD_GAP_PX}px`);
    });
  });

  describe('a centred label near the left or right edge', () => {
    /** Fifty characters at 10 px: estimated 280 px wide, on an image 1000 px wide. */
    const wide = (xPercent: number, imageWidth = 1000): LabelLayoutInput =>
      layout({ name: 'x'.repeat(50), fontPx: 10, xPercent, imageWidth });

    it('should be slid right until it is back inside the left edge', () => {
      const input = wide(12);

      const placement = resolveLabelPlacement(input);

      // Centred on x = 120 it would start at -20: it moves 24 px to start at the 4 px margin.
      expect(placement.className).toBe('label-below');
      expect(placement.style['--ann-shift-x']).toBe('24px');
      expect(labelCandidates(input)[0].rect.left).toBeCloseTo(LABEL_EDGE_MARGIN_PX, 6);
    });

    it('should be slid left until it is back inside the right edge', () => {
      const input = wide(88);

      const placement = resolveLabelPlacement(input);

      expect(placement.className).toBe('label-below');
      expect(placement.style['--ann-shift-x']).toBe('-24px');
      expect(labelCandidates(input)[0].rect.right).toBeCloseTo(1000 - LABEL_EDGE_MARGIN_PX, 6);
    });

    it('should stay centred where it fits', () => {
      expect(resolveLabelPlacement(wide(50)).style['--ann-shift-x']).toBe('0px');
    });

    it('should stay centred while the image width is unknown', () => {
      expect(resolveLabelPlacement(wide(12, 0)).style['--ann-shift-x']).toBe('0px');
    });

    it('should keep a label above the marker inside too', () => {
      expect(resolveLabelPlacement(wide(12), 'above').style['--ann-shift-x']).toBe('24px');
    });
  });

  describe('of a Callout label at an anchor', () => {
    const callout = (overrides: Partial<LabelLayoutInput> = {}): LabelLayoutInput =>
      layout({ style: 'callout', ...overrides });

    it('should give each diagonal its class and line up the lines on the side of the marker', () => {
      const cases: readonly [AnnotationLabelAnchor, string, 'start' | 'end'][] = [
        ['above-right', 'label-callout', 'start'],
        ['above-left', 'label-callout is-left', 'end'],
        ['below-right', 'label-callout is-down', 'start'],
        ['below-left', 'label-callout is-left is-down', 'end'],
      ];
      for (const [anchor, className, align] of cases) {
        const placement = resolveLabelPlacement(callout(), anchor);

        expect(placement.className).withContext(anchor).toBe(className);
        expect(placement.align).withContext(anchor).toBe(align);
      }
    });

    it('should lead away from the marker in the direction of the anchor', () => {
      const cases: readonly [AnnotationLabelAnchor, number, number][] = [
        ['above-right', 1, -1],
        ['above-left', -1, -1],
        ['below-right', 1, 1],
        ['below-left', -1, 1],
      ];
      for (const [anchor, signX, signY] of cases) {
        const leader = resolveLabelPlacement(callout(), anchor).leader;

        expect(Math.sign(leader?.to.x ?? 0)).withContext(anchor).toBe(signX);
        expect(Math.sign(leader?.to.y ?? 0)).withContext(anchor).toBe(signY);
        // On the diagonal: as far across as up or down.
        expect(Math.abs(leader?.to.x ?? 0)).withContext(anchor).toBeCloseTo(Math.abs(leader?.to.y ?? 1), 6);
      }
    });

    it('should start the leader just outside the ring and run it for the length of its tier', () => {
      const tiers: readonly AnnotationLabelTier[] = ['target', 'notable', 'faint'];
      for (const tier of tiers) {
        const leader = resolveLabelPlacement(callout({ tier }), 'above-right').leader;
        const start = Math.hypot(leader?.from.x ?? 0, leader?.from.y ?? 0);
        const end = Math.hypot(leader?.to.x ?? 0, leader?.to.y ?? 0);

        expect(start).withContext(tier).toBeCloseTo(20 + CALLOUT_LEADER_START_GAP_PX, 6);
        expect(end - start).withContext(tier).toBeCloseTo(CALLOUT_LEADER_PX[tier], 6);
      }
    });

    it('should lengthen the leader with the image scale', () => {
      const leader = resolveLabelPlacement(callout({ scale: 2 }), 'above-right').leader;
      const start = Math.hypot(leader?.from.x ?? 0, leader?.from.y ?? 0);
      const end = Math.hypot(leader?.to.x ?? 0, leader?.to.y ?? 0);

      expect(start).toBeCloseTo(20 + CALLOUT_LEADER_START_GAP_PX * 2, 6);
      expect(end - start).toBeCloseTo(CALLOUT_LEADER_PX.notable * 2, 6);
    });

    it('should put the label where the leader ends', () => {
      // A 20 px ring, a 2 px start gap and an 18 px leader end 40 px out: 28.3 px across and up.
      const placement = resolveLabelPlacement(callout(), 'above-right');

      expect(placement.style).toEqual({
        left: 'calc(50% + 28.3px)',
        top: 'calc(50% + -28.3px)',
      });
    });

    it('should slide a label that would run past the edge back inside along its shelf', () => {
      const input = callout({ xPercent: 97 });

      const placement = resolveLabelPlacement(input, 'above-right');

      // The leader still ends 28.3 px right of the marker; the shelf starts left of that.
      expect(placement.leader?.to.x).toBeCloseTo(40 * Math.SQRT1_2, 6);
      expect(placement.style['left']).toBe('calc(50% + -35.8px)');
      expect(placement.style['top']).toBe('calc(50% + -28.3px)');
    });

    it('should treat an anchor a Callout cannot use as none', () => {
      const unusable: readonly AnnotationLabelAnchor[] = ['below', 'above', 'right', 'left'];
      for (const xPercent of [50, 97]) {
        const input = callout({ xPercent });
        for (const anchor of unusable) {
          expect(resolveLabelPlacement(input, anchor))
            .withContext(`${anchor} at ${xPercent}%`)
            .toEqual(resolveLabelPlacement(input));
        }
      }
    });
  });
});
