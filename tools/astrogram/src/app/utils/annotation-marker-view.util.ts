import { DEFAULT_ANNOTATION_LABEL_STYLE } from '../constants/annotation-label-style.constants';
import type { AnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationLabelIcon } from '../models/annotation-label-view.model';
import type { MarkerViewInput } from '../models/annotation-marker-view-input.model';
import type { AnnotationMarkerView } from '../models/annotation-marker-view.model';
import type { GlobalAnnotationSettings } from '../models/annotation-settings.models';
import { LABEL_ICONS } from './annotation-label-icon.constants';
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
  return LABEL_ICONS[kind];
}

/**
 * Builds the render-ready view of one marker: the SVG drawing of its marker
 * in the chosen label style, and, when its label is drawn, the label's
 * content, placement and inline style.
 *
 * The label's size is the font size (the annotation's own, else the global
 * one) times its tier's scale (target 1.6, notable 1, faint 0.8) times the
 * image scale, so raising either font size always grows the label. Faint
 * labels are drawn a little dimmer. Every colour is emitted as plain hex,
 * the form the image exporter captures.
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

  const fontRem = (own.fontSize ?? settings.fontSize) * LABEL_TIER_SCALE[tier] * input.labelScale;
  const thickness = own.thickness ?? settings.thickness;
  const placement = input.showLabel
    ? resolveLabelPlacement({
        style,
        tier,
        name: input.label,
        subtitle,
        dataLine: input.dataLine,
        fontPx: fontRem * ROOT_FONT_SIZE_PX,
        scale: input.labelScale,
        radius,
        markMargin: resolveMarkMargin(style, isFieldStar),
        strokeWidth: thickness,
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
    thickness,
    opacity: own.opacity ?? settings.circleOpacity,
    leader: placement?.leader ?? null,
    labelScale: input.labelScale,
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
    hitSquare: style === 'signal' ? (radius + resolveMarkMargin(style, isFieldStar)) / radius : null,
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
          // Width of the label's lines (shelf, card and pill edges): 1 px at the base size.
          '--ann-line': `${input.labelScale}px`,
          ...placement.style,
        }
      : null,
  };
}
