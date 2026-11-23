import { DEFAULT_ANNOTATION_LABEL_STYLE } from '../constants/annotation-label-style.constants';
import type { AnnotationDataLine } from '../models/annotation-data-line.model';
import type { AnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';
import type { AnnotationLabelIcon } from '../models/annotation-label-view.model';
import type { AnnotationMarkerView } from '../models/annotation-marker-view.model';
import type { GlobalAnnotationSettings } from '../models/annotation-settings.models';
import type { ImageAnnotation } from '../models/annotation.models';
import { LABEL_ICON_GLYPH_RADIUS, LABEL_ICON_HALF } from './annotation-glyph.constants';
import { buildKindGlyph } from './annotation-glyph.util';
import {
  CALLOUT_SHELF_ALPHA,
  FAINT_LABEL_OPACITY_SCALE,
  LABEL_TIER_SCALE,
  TAG_DARK_INK_MIN_LUMINANCE,
} from './annotation-label.constants';
import { ROOT_FONT_SIZE_PX } from './annotation-label-layout.constants';
import { resolveLabelPlacement } from './annotation-label-layout.util';
import { isAnnotationLabelStyle } from './annotation-label-style.util';
import { buildAnnotationMark, resolveMarkMargin } from './annotation-mark.util';
import { isAnonymousStar, resolveAnnotationRadius } from './annotation-star.util';
import { resolveAnnotationSubtitle } from './annotation-subtitle.util';
import { withHexAlpha } from './hex-color.util';
import { isLightColor } from './light-color.util';

/** Everything one marker of the map is drawn from. */
export interface MarkerViewInput {
  /** The annotation. */
  readonly annotation: ImageAnnotation;
  /** Its kind, from `classifyAnnotationKind`. */
  readonly kind: AnnotationKind;
  /** Its importance tier (`'notable'` while labels are not sized by importance). */
  readonly tier: AnnotationLabelTier;
  /** Whether its label is drawn. */
  readonly showLabel: boolean;
  /** The text of its label, as drawn on the map. */
  readonly label: string;
  /** Its data line, or null when none is drawn. */
  readonly dataLine: AnnotationDataLine | null;
  /** Its resolved marker colour, plain hex. */
  readonly ringColor: string;
  /** Its resolved label colour, plain hex. */
  readonly textColor: string;
  /** The global annotation settings. */
  readonly settings: GlobalAnnotationSettings;
  /** Image width in px, or 0 when unknown. */
  readonly imageWidth: number;
  /** Image height in px, or 0 when unknown. */
  readonly imageHeight: number;
}

/**
 * The label style to draw, falling back to the default for a settings object
 * that predates the setting.
 */
function resolveLabelStyle(settings: GlobalAnnotationSettings): AnnotationLabelStyle {
  return isAnnotationLabelStyle(settings.labelStyle)
    ? settings.labelStyle
    : DEFAULT_ANNOTATION_LABEL_STYLE;
}

/** The small type icon of a Signal card or a Tag pill, or null where the style has none. */
function resolveLabelIcon(style: AnnotationLabelStyle, kind: AnnotationKind): AnnotationLabelIcon | null {
  if ((style !== 'signal' && style !== 'tag') || kind === 'other') {
    return null;
  }
  const half = LABEL_ICON_HALF;
  return {
    viewBox: `${-half} ${-half} ${half * 2} ${half * 2}`,
    paths: buildKindGlyph(kind, LABEL_ICON_GLYPH_RADIUS),
  };
}

/**
 * Builds the render-ready view of one marker: the SVG drawing of its marker
 * in the chosen label style, and, when its label is drawn, the label's
 * content, placement and inline style.
 *
 * The label's size is the font size times its tier's scale (target 1.6,
 * notable 1, faint 0.8); a font size set on the annotation itself wins over
 * the tier. Faint labels are drawn a little dimmer. Every colour is emitted
 * as plain hex, the form the image exporter captures.
 *
 * @param input The marker to describe.
 */
export function buildAnnotationMarkerView(input: MarkerViewInput): AnnotationMarkerView {
  const { annotation, kind, tier, settings } = input;
  const style = resolveLabelStyle(settings);
  const own = annotation.style ?? {};
  const isFieldStar = isAnonymousStar(annotation, kind);
  const radius = resolveAnnotationRadius(annotation, kind);
  const subtitle =
    input.showLabel && tier === 'target' && (style === 'atlas' || style === 'signal')
      ? resolveAnnotationSubtitle(annotation, kind)
      : null;

  const fontRem = own.fontSize ?? settings.fontSize * LABEL_TIER_SCALE[tier];
  const placement = input.showLabel
    ? resolveLabelPlacement({
        style,
        tier,
        name: input.label,
        subtitle,
        dataLine: input.dataLine,
        fontPx: fontRem * ROOT_FONT_SIZE_PX,
        radius,
        markMargin: resolveMarkMargin(style, isFieldStar),
        xPercent: annotation.xPercent,
        yPercent: annotation.yPercent,
        imageWidth: input.imageWidth,
        imageHeight: input.imageHeight,
      })
    : null;

  const mark = buildAnnotationMark({
    style,
    kind,
    radius,
    tier,
    isFieldStar,
    thickness: own.thickness ?? settings.thickness,
    opacity: own.opacity ?? settings.circleOpacity,
    leader: placement?.leader ?? null,
  });

  const labelOpacity =
    (own.labelOpacity ?? settings.labelOpacity) * (tier === 'faint' ? FAINT_LABEL_OPACITY_SCALE : 1);

  return {
    annotation,
    kind,
    isAnonymousStar: isFieldStar,
    tier,
    // Centred with negative margins rather than a transform, so the marker
    // is not a stacking context and its label can rise above other markers.
    markerStyle: {
      width: radius * 2 + 'px',
      height: radius * 2 + 'px',
      'margin-left': -radius + 'px',
      'margin-top': -radius + 'px',
      color: input.ringColor,
    },
    mark,
    showLabel: input.showLabel,
    label: input.label,
    dataLine: input.showLabel ? input.dataLine : null,
    labelView: placement
      ? {
          style,
          tier,
          name: input.label,
          subtitle,
          dataLine: input.dataLine,
          icon: resolveLabelIcon(style, kind),
          accent: input.ringColor,
          shelfColor: withHexAlpha(input.ringColor, CALLOUT_SHELF_ALPHA),
          isAccentDark: !isLightColor(input.ringColor, TAG_DARK_INK_MIN_LUMINANCE),
          align: placement.align,
        }
      : null,
    labelClass: placement ? `${placement.className} label-${style} tier-${tier}` : '',
    labelStyle: placement
      ? {
          color: input.textColor,
          opacity: String(Math.round(labelOpacity * 1000) / 1000),
          'font-size': `${Math.round(fontRem * 1000) / 1000}rem`,
          ...placement.style,
        }
      : null,
  };
}
