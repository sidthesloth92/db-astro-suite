import { DEFAULT_ANNOTATION_LABEL_STYLE } from '../constants/annotation-label-style.constants';
import type { AnnotationDataLine } from '../models/annotation-data-line.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';
import type { MarkerViewInput } from '../models/annotation-marker-view-input.model';
import {
  DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
  type GlobalAnnotationSettings,
} from '../models/annotation-settings.models';
import type { ImageAnnotation } from '../models/annotation.models';
import {
  BRACKET_MARGIN_PX,
  FIELD_STAR_BRACKET_MARGIN_PX,
} from './annotation-glyph.constants';
import { LABEL_TIER_PRIORITY } from './annotation-label-declutter.constants';
import { labelCandidates } from './annotation-label-layout.util';
import {
  buildAnnotationMarkerView,
  buildLabelLayoutInput,
  buildLabelLayoutItem,
} from './annotation-marker-view.util';

const TIERS: readonly AnnotationLabelTier[] = ['target', 'notable', 'faint'];

const STYLES: readonly AnnotationLabelStyle[] = ['minimal', 'atlas', 'callout', 'signal', 'tag'];

/** A data line with both fields. */
const DATA_LINE: AnnotationDataLine = {
  distance: '2.5 Mly',
  magnitude: 'mag 3.4',
  magnitudeValue: '3.4',
  text: '2.5 Mly · mag 3.4',
};

/** A catalogue galaxy with a 20 px ring in the middle of the image; override any field per case. */
function galaxy(overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'm31',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 20,
    label: 'M 31',
    name: 'M 31',
    visible: true,
    source: 'local',
    type: 'G',
    ...overrides,
  };
}

/** An anonymous survey star, which is drawn as a small mark. */
function fieldStar(): ImageAnnotation {
  return galaxy({ id: 'gaia', label: 'Gaia DR3 1', name: 'Gaia DR3 1', type: 'Star', radiusDb: 8 });
}

/** The default settings in the given label style, with the given changes. */
function settings(
  labelStyle: AnnotationLabelStyle = 'minimal',
  overrides: Partial<GlobalAnnotationSettings> = {},
): GlobalAnnotationSettings {
  return { ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS, labelStyle, ...overrides };
}

/**
 * A notable galaxy with its label drawn, in Minimal, on a 2000 by 1000 image
 * at the base label size; override any field per case.
 */
function markerInput(overrides: Partial<MarkerViewInput> = {}): MarkerViewInput {
  return {
    annotation: galaxy(),
    kind: 'galaxy',
    tier: 'notable',
    showLabel: true,
    label: 'M 31',
    dataLine: null,
    ringColor: '#ff7ca8',
    textColor: '#f4efe6',
    settings: settings(),
    imageWidth: 2000,
    imageHeight: 1000,
    labelScale: 1,
    ...overrides,
  };
}

describe('buildLabelLayoutInput', () => {
  describe('font size', () => {
    it('should be the global font size, in px, for a notable label on an image at the base size', () => {
      expect(buildLabelLayoutInput(markerInput()).fontPx).toBeCloseTo(16, 6);
    });

    it('should scale with the tier: a target 1.6 times and a faint label 0.8 times the normal size', () => {
      expect(buildLabelLayoutInput(markerInput({ tier: 'target' })).fontPx).toBeCloseTo(25.6, 6);
      expect(buildLabelLayoutInput(markerInput({ tier: 'notable' })).fontPx).toBeCloseTo(16, 6);
      expect(buildLabelLayoutInput(markerInput({ tier: 'faint' })).fontPx).toBeCloseTo(12.8, 6);
    });

    it('should scale with the image', () => {
      expect(buildLabelLayoutInput(markerInput({ labelScale: 2.5 })).fontPx).toBeCloseTo(40, 6);
    });

    it('should multiply the global font size by the tier scale and the image scale', () => {
      const input = markerInput({
        settings: settings('minimal', { fontSize: 1.5 }),
        tier: 'target',
        labelScale: 2,
      });

      expect(buildLabelLayoutInput(input).fontPx).toBeCloseTo(1.5 * 1.6 * 2 * 16, 6);
    });

    it("should multiply the object's own font size the same way, in place of the global one", () => {
      const own = markerInput({
        annotation: galaxy({ style: { fontSize: 2 } }),
        settings: settings('minimal', { fontSize: 1.5 }),
        tier: 'faint',
        labelScale: 2,
      });
      const global = markerInput({
        settings: settings('minimal', { fontSize: 2 }),
        tier: 'faint',
        labelScale: 2,
      });

      expect(buildLabelLayoutInput(own).fontPx).toBeCloseTo(2 * 0.8 * 2 * 16, 6);
      expect(buildLabelLayoutInput(own).fontPx).toBeCloseTo(buildLabelLayoutInput(global).fontPx, 6);
    });

    it('should grow the label whenever either font size is raised, in every tier', () => {
      for (const tier of TIERS) {
        const base = buildLabelLayoutInput(markerInput({ tier })).fontPx;
        const globalRaised = buildLabelLayoutInput(
          markerInput({ tier, settings: settings('minimal', { fontSize: 1.25 }) }),
        ).fontPx;
        const ownRaised = buildLabelLayoutInput(
          markerInput({ tier, annotation: galaxy({ style: { fontSize: 1.25 } }) }),
        ).fontPx;

        expect(globalRaised).withContext(tier).toBeGreaterThan(base);
        expect(ownRaised).withContext(tier).toBeGreaterThan(base);
      }
    });
  });

  describe('stroke width', () => {
    it('should be the global thickness on an image at the base label size', () => {
      const input = markerInput({ settings: settings('minimal', { thickness: 3 }) });

      expect(buildLabelLayoutInput(input).strokeWidth).toBe(3);
    });

    it('should be the thickness times the image scale, as the ring is drawn', () => {
      const input = markerInput({ settings: settings('minimal', { thickness: 3 }), labelScale: 2 });

      expect(buildLabelLayoutInput(input).strokeWidth).toBe(6);
    });

    it("should use the object's own thickness in place of the global one", () => {
      const input = markerInput({
        annotation: galaxy({ style: { thickness: 5 } }),
        settings: settings('minimal', { thickness: 3 }),
        labelScale: 2,
      });

      expect(buildLabelLayoutInput(input).strokeWidth).toBe(10);
    });
  });

  describe('subtitle', () => {
    const barredSpiral = galaxy({ morphType: 'SBc' });

    it('should name the kind of a target in Atlas and Signal', () => {
      for (const style of ['atlas', 'signal'] as const) {
        const input = markerInput({
          annotation: barredSpiral,
          tier: 'target',
          settings: settings(style),
        });

        expect(buildLabelLayoutInput(input).subtitle).withContext(style).toBe('Barred spiral galaxy');
      }
    });

    it('should have none in Minimal, Callout and Tag', () => {
      for (const style of ['minimal', 'callout', 'tag'] as const) {
        const input = markerInput({
          annotation: barredSpiral,
          tier: 'target',
          settings: settings(style),
        });

        expect(buildLabelLayoutInput(input).subtitle).withContext(style).toBeNull();
      }
    });

    it('should have none for an object that is not a target', () => {
      for (const tier of ['notable', 'faint'] as const) {
        for (const style of ['atlas', 'signal'] as const) {
          const input = markerInput({ annotation: barredSpiral, tier, settings: settings(style) });

          expect(buildLabelLayoutInput(input).subtitle).withContext(`${style} ${tier}`).toBeNull();
        }
      }
    });

    it('should have none while the label is not drawn', () => {
      const input = markerInput({
        annotation: barredSpiral,
        tier: 'target',
        settings: settings('atlas'),
        showLabel: false,
      });

      expect(buildLabelLayoutInput(input).subtitle).toBeNull();
    });

    it('should have none for a target whose type has no words, such as a custom circle', () => {
      const input = markerInput({
        annotation: galaxy({ source: 'custom', type: undefined }),
        kind: 'other',
        tier: 'target',
        settings: settings('atlas'),
      });

      expect(buildLabelLayoutInput(input).subtitle).toBeNull();
    });
  });

  describe('marker', () => {
    it('should take the catalogue radius of the object', () => {
      expect(buildLabelLayoutInput(markerInput()).radius).toBe(20);
    });

    it("should take the user's own radius when the ring was resized", () => {
      const input = markerInput({ annotation: galaxy({ style: { radiusOverride: 75 } }) });

      expect(buildLabelLayoutInput(input).radius).toBe(75);
    });

    it('should halve the radius of an anonymous field star, which stays a small mark', () => {
      const input = markerInput({ annotation: fieldStar(), kind: 'star' });

      expect(buildLabelLayoutInput(input).radius).toBe(4);
    });

    it('should reach past the ring only in Signal, whose brackets sit outside it', () => {
      for (const style of STYLES) {
        const input = markerInput({ settings: settings(style) });

        expect(buildLabelLayoutInput(input).markMargin)
          .withContext(style)
          .toBe(style === 'signal' ? BRACKET_MARGIN_PX : 0);
      }
    });

    it('should reach less far past a field star in Signal', () => {
      const input = markerInput({
        annotation: fieldStar(),
        kind: 'star',
        settings: settings('signal'),
      });

      expect(buildLabelLayoutInput(input).markMargin).toBe(FIELD_STAR_BRACKET_MARGIN_PX);
    });

    it('should reach further past the ring on a larger photo, as the brackets are drawn there', () => {
      const input = markerInput({ settings: settings('signal'), labelScale: 4 });
      const star = markerInput({
        annotation: fieldStar(),
        kind: 'star',
        settings: settings('signal'),
        labelScale: 4,
      });

      expect(buildLabelLayoutInput(input).markMargin).toBe(BRACKET_MARGIN_PX * 4);
      expect(buildLabelLayoutInput(star).markMargin).toBe(FIELD_STAR_BRACKET_MARGIN_PX * 4);
    });
  });

  it('should pass on the label text, the data line, the position and the image', () => {
    const input = markerInput({
      annotation: galaxy({ xPercent: 25, yPercent: 40 }),
      label: 'Andromeda Galaxy',
      dataLine: DATA_LINE,
      settings: settings('tag'),
      tier: 'faint',
      imageWidth: 6000,
      imageHeight: 4000,
      labelScale: 3.7,
    });

    const layout = buildLabelLayoutInput(input);

    expect(layout.style).toBe('tag');
    expect(layout.tier).toBe('faint');
    expect(layout.name).toBe('Andromeda Galaxy');
    expect(layout.dataLine).toBe(DATA_LINE);
    expect(layout.xPercent).toBe(25);
    expect(layout.yPercent).toBe(40);
    expect(layout.imageWidth).toBe(6000);
    expect(layout.imageHeight).toBe(4000);
    expect(layout.scale).toBe(3.7);
  });

  it('should fall back to the default label style for settings saved before there was one', () => {
    const { labelStyle: _removed, ...older } = settings();
    // An older saved state lacks the key, which the type cannot express.
    const legacy = older as GlobalAnnotationSettings;

    expect(buildLabelLayoutInput(markerInput({ settings: legacy })).style).toBe(
      DEFAULT_ANNOTATION_LABEL_STYLE,
    );
  });
});

describe('buildLabelLayoutItem', () => {
  it('should carry the id of its annotation', () => {
    expect(buildLabelLayoutItem(markerInput({ annotation: galaxy({ id: 'ngc-224' }) })).id).toBe('ngc-224');
  });

  it('should rank a target over a notable object and a notable object over a faint one', () => {
    const priority = (tier: AnnotationLabelTier): number => buildLabelLayoutItem(markerInput({ tier })).priority;

    expect(priority('target')).toBeGreaterThan(priority('notable'));
    expect(priority('notable')).toBeGreaterThan(priority('faint'));
    for (const tier of TIERS) {
      expect(priority(tier)).withContext(tier).toBe(LABEL_TIER_PRIORITY[tier]);
    }
  });

  it('should give the centre of the marker in image pixels', () => {
    const item = buildLabelLayoutItem(
      markerInput({ annotation: galaxy({ xPercent: 25, yPercent: 40 }) }),
    );

    expect(item.centerX).toBe(500);
    expect(item.centerY).toBe(400);
  });

  it('should give the drawn radius of the marker, brackets included', () => {
    expect(buildLabelLayoutItem(markerInput()).markerRadius).toBe(20);
    expect(buildLabelLayoutItem(markerInput({ settings: settings('signal') })).markerRadius).toBe(
      20 + BRACKET_MARGIN_PX,
    );
  });

  it('should count the brackets where they are drawn on a larger photo', () => {
    const item = buildLabelLayoutItem(markerInput({ settings: settings('signal'), labelScale: 3 }));

    expect(item.markerRadius).toBe(20 + BRACKET_MARGIN_PX * 3);
  });

  it('should carry the image scale of the labels', () => {
    expect(buildLabelLayoutItem(markerInput({ labelScale: 4.2 })).scale).toBe(4.2);
  });

  it('should offer the candidate places of its label, the usual one first', () => {
    const input = markerInput({ dataLine: DATA_LINE });

    const item = buildLabelLayoutItem(input);

    expect(item.candidates.length).toBeGreaterThan(1);
    expect(item.candidates[0].anchor).toBe('below');
    expect(item.candidates).toEqual(labelCandidates(buildLabelLayoutInput(input)));
  });

  it('should offer the diagonals of a Callout', () => {
    const item = buildLabelLayoutItem(markerInput({ settings: settings('callout') }));

    expect(item.candidates[0].anchor).toBe('above-right');
  });
});

describe('buildAnnotationMarkerView', () => {
  it('should describe the annotation it was given', () => {
    const annotation = galaxy();

    const view = buildAnnotationMarkerView(markerInput({ annotation, tier: 'target' }));

    expect(view.annotation).toBe(annotation);
    expect(view.kind).toBe('galaxy');
    expect(view.tier).toBe('target');
    expect(view.label).toBe('M 31');
    expect(view.showLabel).toBeTrue();
  });

  describe('marker', () => {
    it('should size the marker element to the ring and centre it on the object', () => {
      const view = buildAnnotationMarkerView(markerInput());

      expect(view.markerStyle['width']).toBe('40px');
      expect(view.markerStyle['height']).toBe('40px');
      expect(view.markerStyle['margin-left']).toBe('-20px');
      expect(view.markerStyle['margin-top']).toBe('-20px');
    });

    it('should carry the image scale as a length, which sizes the outline of the selected marker', () => {
      expect(buildAnnotationMarkerView(markerInput()).markerStyle['--ann-line']).toBe('1px');
      expect(
        buildAnnotationMarkerView(markerInput({ labelScale: 5.785 })).markerStyle['--ann-line'],
      ).toBe('5.785px');
    });

    it('should carry that length whether or not the label is drawn', () => {
      const view = buildAnnotationMarkerView(markerInput({ showLabel: false, labelScale: 2 }));

      expect(view.markerStyle['--ann-line']).toBe('2px');
    });

    it('should flag an anonymous field star and no other object', () => {
      const star = buildAnnotationMarkerView(markerInput({ annotation: fieldStar(), kind: 'star' }));

      expect(star.isAnonymousStar).toBeTrue();
      expect(buildAnnotationMarkerView(markerInput()).isAnonymousStar).toBeFalse();
    });

    it('should draw the line at the thickness times the image scale', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ settings: settings('minimal', { thickness: 3 }), labelScale: 2 }),
      );

      expect(view.mark.strokeWidth).toBe(6);
    });

    it("should draw the line at the object's own thickness when it has one", () => {
      const view = buildAnnotationMarkerView(
        markerInput({ annotation: galaxy({ style: { thickness: 5 } }) }),
      );

      expect(view.mark.strokeWidth).toBe(5);
    });

    it("should draw the marker at the global opacity, or the object's own", () => {
      const global = buildAnnotationMarkerView(
        markerInput({ settings: settings('minimal', { circleOpacity: 0.6 }) }),
      );
      const own = buildAnnotationMarkerView(
        markerInput({
          annotation: galaxy({ style: { opacity: 0.3 } }),
          settings: settings('minimal', { circleOpacity: 0.6 }),
        }),
      );

      expect(global.mark.opacity).toBe(0.6);
      expect(own.mark.opacity).toBe(0.3);
    });

    it('should be clicked on the bracket square in Signal and on the ring in the other styles', () => {
      for (const style of STYLES) {
        const view = buildAnnotationMarkerView(markerInput({ settings: settings(style) }));

        if (style === 'signal') {
          expect(view.hitSquare).toBeCloseTo((20 + BRACKET_MARGIN_PX) / 20, 6);
        } else {
          expect(view.hitSquare).withContext(style).toBeNull();
        }
      }
    });

    it('should be clicked on the bracket square where it is drawn on a larger photo', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ settings: settings('signal'), labelScale: 4 }),
      );
      const star = buildAnnotationMarkerView(
        markerInput({
          annotation: fieldStar(),
          kind: 'star',
          settings: settings('signal'),
          labelScale: 4,
        }),
      );

      // A 20 px ring with brackets 24 px outside it; a 4 px star mark with brackets 12 px outside it.
      expect(view.hitSquare).toBeCloseTo((20 + BRACKET_MARGIN_PX * 4) / 20, 6);
      expect(star.hitSquare).toBeCloseTo((4 + FIELD_STAR_BRACKET_MARGIN_PX * 4) / 4, 6);
    });

    it('should draw the Signal brackets on the square the marker is clicked on', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ settings: settings('signal'), labelScale: 4 }),
      );
      const reach = Math.max(
        ...(view.mark.paths[0].d.match(/-?\d+(\.\d+)?/g) ?? []).map((value) => Math.abs(Number(value))),
      );

      expect(reach).toBeCloseTo(20 * (view.hitSquare ?? 0), 6);
    });

    it('should draw the Callout leader with the marker only while the label is drawn', () => {
      const withLabel = buildAnnotationMarkerView(markerInput({ settings: settings('callout') }));
      const withoutLabel = buildAnnotationMarkerView(
        markerInput({ settings: settings('callout'), showLabel: false }),
      );

      expect(withLabel.mark.paths.length).toBe(2);
      expect(withLabel.mark.paths[1].width).toBeDefined();
      expect(withoutLabel.mark.paths.length).toBe(1);
    });
  });

  describe('label placement', () => {
    /** The classes of a marker's label element. */
    const labelClasses = (overrides: Partial<MarkerViewInput>): string[] =>
      buildAnnotationMarkerView(markerInput(overrides)).labelClass.split(' ');

    it('should put the label at its usual place when no anchor was picked', () => {
      const view = buildAnnotationMarkerView(markerInput());

      expect(labelClasses({})).toContain('label-below');
      expect(view.labelView?.align).toBe('center');
    });

    it('should put the label at the anchor picked for it', () => {
      const right = buildAnnotationMarkerView(markerInput({ labelAnchor: 'right' }));

      expect(labelClasses({ labelAnchor: 'above' })).toContain('label-top');
      expect(labelClasses({ labelAnchor: 'above' })).not.toContain('label-below');
      expect(labelClasses({ labelAnchor: 'right' })).toContain('label-right');
      expect(labelClasses({ labelAnchor: 'left' })).toContain('label-left');
      expect(right.labelView?.align).toBe('start');
    });

    it('should carry the position of the label in its inline style', () => {
      const centred = buildAnnotationMarkerView(markerInput({ labelAnchor: 'below' }));
      const slid = buildAnnotationMarkerView(markerInput({ labelAnchor: 'below-left' }));

      expect(centred.labelStyle?.['--ann-gap']).toBe('8.5px');
      expect(centred.labelStyle?.['--ann-shift-x']).toBe('0px');
      expect(slid.labelStyle?.['--ann-shift-x']).toMatch(/^-\d/);
    });

    it('should lead a Callout label to the picked diagonal', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ settings: settings('callout'), labelAnchor: 'below-left' }),
      );

      const classes = view.labelClass.split(' ');
      expect(classes).toContain('label-callout');
      expect(classes).toContain('is-left');
      expect(classes).toContain('is-down');
      expect(view.labelView?.align).toBe('end');
    });

    it('should name the style and the tier in the class of the label', () => {
      for (const style of STYLES) {
        for (const tier of TIERS) {
          const view = buildAnnotationMarkerView(markerInput({ settings: settings(style), tier }));
          const classes = view.labelClass.split(' ');

          expect(classes).withContext(`${style} ${tier}`).toContain(`label-${style}`);
          expect(classes).withContext(`${style} ${tier}`).toContain(`tier-${tier}`);
        }
      }
    });
  });

  describe('label not drawn', () => {
    it('should give no label view, style, class or data line', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ showLabel: false, dataLine: DATA_LINE, labelAnchor: 'above' }),
      );

      expect(view.showLabel).toBeFalse();
      expect(view.labelView).toBeNull();
      expect(view.labelStyle).toBeNull();
      expect(view.labelClass).toBe('');
      expect(view.dataLine).toBeNull();
    });

    it('should still draw the marker', () => {
      const view = buildAnnotationMarkerView(markerInput({ showLabel: false }));

      expect(view.mark.paths.length).toBeGreaterThan(0);
      expect(view.markerStyle['width']).toBe('40px');
    });
  });

  describe('label content', () => {
    it('should carry the name, the data line, the style and the tier', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ label: 'Andromeda Galaxy', dataLine: DATA_LINE, tier: 'faint' }),
      );

      expect(view.dataLine).toBe(DATA_LINE);
      expect(view.labelView?.name).toBe('Andromeda Galaxy');
      expect(view.labelView?.dataLine).toBe(DATA_LINE);
      expect(view.labelView?.style).toBe('minimal');
      expect(view.labelView?.tier).toBe('faint');
    });

    it('should carry the subtitle of an Atlas target', () => {
      const view = buildAnnotationMarkerView(
        markerInput({
          annotation: galaxy({ morphType: 'Sb' }),
          tier: 'target',
          settings: settings('atlas'),
        }),
      );

      expect(view.labelView?.subtitle).toBe('Spiral galaxy');
    });

    it('should give a Signal card and a Tag pill the icon of the type', () => {
      for (const style of ['signal', 'tag'] as const) {
        const icon = buildAnnotationMarkerView(markerInput({ settings: settings(style) })).labelView?.icon;

        expect(icon?.paths.length).withContext(style).toBeGreaterThan(0);
        expect(icon?.viewBox).withContext(style).toMatch(/^-?\d+ -?\d+ \d+ \d+$/);
      }
    });

    it('should give the other styles no icon', () => {
      for (const style of ['minimal', 'atlas', 'callout'] as const) {
        const view = buildAnnotationMarkerView(markerInput({ settings: settings(style) }));

        expect(view.labelView?.icon).withContext(style).toBeNull();
      }
    });

    it('should give a custom circle no icon, even in Signal and Tag', () => {
      for (const style of ['signal', 'tag'] as const) {
        const view = buildAnnotationMarkerView(
          markerInput({
            annotation: galaxy({ source: 'custom', type: undefined }),
            kind: 'other',
            settings: settings(style),
          }),
        );

        expect(view.labelView?.icon).withContext(style).toBeNull();
      }
    });
  });

  describe('label size and opacity', () => {
    it('should set the font size in rem: the font size times the tier and image scales', () => {
      const fontSize = (overrides: Partial<MarkerViewInput>): string | undefined =>
        buildAnnotationMarkerView(markerInput(overrides)).labelStyle?.['font-size'];

      expect(fontSize({})).toBe('1rem');
      expect(fontSize({ tier: 'target' })).toBe('1.6rem');
      expect(fontSize({ tier: 'faint' })).toBe('0.8rem');
      expect(fontSize({ tier: 'target', labelScale: 2 })).toBe('3.2rem');
      expect(fontSize({ annotation: galaxy({ style: { fontSize: 1.5 } }), tier: 'target' })).toBe('2.4rem');
    });

    it('should draw the lines of the label 1 px wide at the base size, wider with the image', () => {
      expect(buildAnnotationMarkerView(markerInput()).labelStyle?.['--ann-line']).toBe('1px');
      expect(buildAnnotationMarkerView(markerInput({ labelScale: 2.5 })).labelStyle?.['--ann-line']).toBe(
        '2.5px',
      );
    });

    it('should draw a faint label dimmer than the others', () => {
      const opacity = (tier: AnnotationLabelTier): number =>
        Number(
          buildAnnotationMarkerView(
            markerInput({ tier, settings: settings('minimal', { labelOpacity: 1 }) }),
          ).labelStyle?.['opacity'],
        );

      expect(opacity('target')).toBe(1);
      expect(opacity('notable')).toBe(1);
      expect(opacity('faint')).toBe(0.85);
    });

    it("should use the object's own label opacity in place of the global one", () => {
      const view = buildAnnotationMarkerView(
        markerInput({
          annotation: galaxy({ style: { labelOpacity: 0.5 } }),
          settings: settings('minimal', { labelOpacity: 1 }),
        }),
      );

      expect(view.labelStyle?.['opacity']).toBe('0.5');
    });
  });

  describe('colours', () => {
    it('should pass the marker and label colours through as the hex given', () => {
      const view = buildAnnotationMarkerView(
        markerInput({ ringColor: '#ff7ca8', textColor: '#f4efe6' }),
      );

      expect(view.markerStyle['color']).toBe('#ff7ca8');
      expect(view.labelStyle?.['color']).toBe('#f4efe6');
      expect(view.labelView?.accent).toBe('#ff7ca8');
    });

    it('should give the Callout shelf the marker colour at 85% opacity, as plain hex', () => {
      const view = buildAnnotationMarkerView(markerInput({ ringColor: '#ff7ca8' }));

      expect(view.labelView?.shelfColor).toBe('#ff7ca8d9');
    });

    it('should mark a dark marker colour as too dark for dark ink', () => {
      const dark = buildAnnotationMarkerView(markerInput({ ringColor: '#101010' }));
      const light = buildAnnotationMarkerView(markerInput({ ringColor: '#ffffff' }));

      expect(dark.labelView?.isAccentDark).toBeTrue();
      expect(light.labelView?.isAccentDark).toBeFalse();
    });
  });
});
