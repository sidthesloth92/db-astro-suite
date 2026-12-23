import type { AnnotationLabelAnchor } from '../models/annotation-label-anchor.types';
import type { LabelCandidate, LabelRect } from '../models/annotation-label-candidate.model';
import type { LabelLayoutInput } from '../models/annotation-label-layout-input.model';
import type {
  AnnotationLabelPlacement,
  AnnotationPoint,
} from '../models/annotation-label-placement.model';
import type { PlacedLabel } from '../models/annotation-placed-label.model';
import {
  CALLOUT_ANCHORS,
  CALLOUT_NAME_RISE_EM,
  CALLOUT_DIAGONAL,
  CALLOUT_LEADER_PX,
  CALLOUT_LEADER_START_GAP_PX,
  LABEL_BOTTOM_EDGE_PERCENT,
  LABEL_EDGE_MARGIN_PX,
  LABEL_GAP_PX,
  LABEL_METRICS,
  LABEL_SIDE_EDGE_PERCENT,
  SIGNAL_CARD_GAP_PX,
  SIGNAL_STATS_HEIGHT_EM,
  STACKED_ANCHORS,
  SUBTITLE_HEIGHT_EM,
} from './annotation-label-layout.constants';

/** Rounds a px value to one decimal for the inline styles. */
function px(value: number): string {
  return `${Math.round(value * 10) / 10}px`;
}

/**
 * A rough width and height of a label in px, from the number of characters
 * it holds. Only used to keep labels inside the image, so it errs wide.
 *
 * @param input The label to measure.
 */
export function estimateLabelSize(input: LabelLayoutInput): { width: number; height: number } {
  const metrics = LABEL_METRICS[input.style];
  const line = input.dataLine;
  const nameWidth = input.name.length * metrics.nameCharEm;
  const subtitleWidth = (input.subtitle?.length ?? 0) * metrics.dataCharEm * 0.75;
  let width: number;
  let height: number;
  if (input.style === 'tag') {
    const segments = [line?.distance, line?.magnitude].filter((part): part is string => !!part);
    width =
      metrics.fixedWidthEm +
      nameWidth +
      segments.reduce((sum, part) => sum + part.length * metrics.dataCharEm + 1.3, 0);
    height = metrics.nameHeightEm;
  } else {
    const dataWidth = (line?.text.length ?? 0) * metrics.dataCharEm;
    const isSignalTarget = input.style === 'signal' && input.tier === 'target';
    width = metrics.fixedWidthEm + Math.max(nameWidth + (isSignalTarget ? subtitleWidth : 0), dataWidth, subtitleWidth);
    height =
      metrics.nameHeightEm +
      (line ? (isSignalTarget ? SIGNAL_STATS_HEIGHT_EM : metrics.dataHeightEm) : 0) +
      (input.subtitle && !isSignalTarget ? SUBTITLE_HEIGHT_EM : 0);
  }
  return { width: width * input.fontPx, height: height * input.fontPx };
}

/**
 * Whether the size of the image is known. While it is not (a width or height
 * of 0, before the picture has loaded), a marker has no place in image pixels
 * and the candidate places of every label fall on one point, so the labels
 * cannot be laid out together: each then takes its usual place (see
 * `resolveLabelPlacement`) and no anchors are chosen.
 *
 * @param imageWidth Image width in px, or 0 when unknown.
 * @param imageHeight Image height in px, or 0 when unknown.
 */
export function isImageSizeKnown(imageWidth: number, imageHeight: number): boolean {
  return imageWidth > 0 && imageHeight > 0;
}

/** Whether a rectangle lies inside the image, a margin away from its edges. An unknown image size always fits. */
function fitsInsideImage(rect: LabelRect, input: LabelLayoutInput): boolean {
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;
  const fitsAcross =
    input.imageWidth <= 0 || (rect.left >= margin && rect.right <= input.imageWidth - margin);
  const fitsDown =
    input.imageHeight <= 0 || (rect.top >= margin && rect.bottom <= input.imageHeight - margin);
  return fitsAcross && fitsDown;
}

/**
 * The diagonal a Callout leader leaves the ring on when nothing is in its
 * way: up and to the right. It mirrors to the left near the right edge and
 * downward near the top edge, like the edge flips of the other styles, and
 * also when the label would not fit inside the image.
 */
function defaultCalloutAnchor(input: LabelLayoutInput): AnnotationLabelAnchor {
  const { width, height } = estimateLabelSize(input);
  const end =
    input.radius + (CALLOUT_LEADER_START_GAP_PX + CALLOUT_LEADER_PX[input.tier]) * input.scale;
  const cx = (input.xPercent / 100) * input.imageWidth;
  const cy = (input.yPercent / 100) * input.imageHeight;
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;

  let isLeft = input.xPercent > 100 - LABEL_SIDE_EDGE_PERCENT;
  if (input.imageWidth > 0) {
    const roomRight = input.imageWidth - margin - (cx + end * CALLOUT_DIAGONAL);
    const roomLeft = cx - end * CALLOUT_DIAGONAL - margin;
    isLeft = roomRight < width && roomLeft > roomRight;
  }
  let isDown = input.yPercent < LABEL_SIDE_EDGE_PERCENT;
  if (input.imageHeight > 0) {
    isDown = cy - end * CALLOUT_DIAGONAL - height * 0.55 < margin;
  }
  return `${isDown ? 'below' : 'above'}-${isLeft ? 'left' : 'right'}`;
}

/**
 * Where a Callout label sits for one diagonal: a leader leaves the ring on
 * it, and the name sits on a shelf that starts at the leader's end (the
 * elbow).
 */
function placeCallout(input: LabelLayoutInput, anchor: AnnotationLabelAnchor): PlacedLabel {
  const { width, height } = estimateLabelSize(input);
  const start = input.radius + CALLOUT_LEADER_START_GAP_PX * input.scale;
  const end = start + CALLOUT_LEADER_PX[input.tier] * input.scale;
  const cx = (input.xPercent / 100) * input.imageWidth;
  const cy = (input.yPercent / 100) * input.imageHeight;
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;
  const isLeft = anchor.endsWith('left');
  const isDown = anchor.startsWith('below');

  const sx = isLeft ? -CALLOUT_DIAGONAL : CALLOUT_DIAGONAL;
  const sy = isDown ? CALLOUT_DIAGONAL : -CALLOUT_DIAGONAL;
  const from: AnnotationPoint = { x: sx * start, y: sy * start };
  const to: AnnotationPoint = { x: sx * end, y: sy * end };
  // A label too wide for either side slides back inside the image along its
  // shelf, so the leader then meets the shelf part way along.
  let x = to.x;
  if (input.imageWidth > 0) {
    x = isLeft
      ? Math.max(x, margin + width - cx)
      : Math.min(x, input.imageWidth - margin - width - cx);
  }
  // The name rides above the elbow (see `.label-callout` in the map's styles).
  const top = cy + to.y - CALLOUT_NAME_RISE_EM * input.fontPx - input.scale;
  const left = isLeft ? cx + x - width : cx + x;
  return {
    placement: {
      className: `label-callout${isLeft ? ' is-left' : ''}${isDown ? ' is-down' : ''}`,
      align: isLeft ? 'end' : 'start',
      style: { left: `calc(50% + ${px(x)})`, top: `calc(50% + ${px(to.y)})` },
      leader: { from, to },
    },
    rect: { left, top, right: left + width, bottom: top + height },
  };
}

/**
 * Gap between the marker's drawn edge and a stacked label. A Signal card sits
 * just past its brackets; every other label keeps the usual gap from the ring
 * or symbol. Half the stroke lies outside the line, so a thick stroke never
 * touches the label.
 */
function stackedGap(input: LabelLayoutInput): number {
  return (
    input.markMargin +
    input.strokeWidth / 2 +
    (input.style === 'signal' ? SIGNAL_CARD_GAP_PX : LABEL_GAP_PX) * input.scale
  );
}

/**
 * Where a stacked label sits when nothing is in its way. Below the marker by
 * default; above it near the bottom edge or when it would not fit below;
 * beside it when the marker is near the left or right edge (the rule the map
 * always had, plus the fit check).
 */
function defaultStackedAnchor(input: LabelLayoutInput): AnnotationLabelAnchor {
  const isNearBottom = input.yPercent > LABEL_BOTTOM_EDGE_PERCENT;
  if (!isNearBottom && input.xPercent < LABEL_SIDE_EDGE_PERCENT) {
    return 'right';
  }
  if (!isNearBottom && input.xPercent > 100 - LABEL_SIDE_EDGE_PERCENT) {
    return 'left';
  }
  const { height } = estimateLabelSize(input);
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;
  const cy = (input.yPercent / 100) * input.imageHeight;
  const reach = input.radius + stackedGap(input) + height;
  const fitsBelow = input.imageHeight <= 0 || cy + reach <= input.imageHeight - margin;
  const fitsAbove = input.imageHeight > 0 && cy - reach >= margin;
  return isNearBottom || (!fitsBelow && fitsAbove) ? 'above' : 'below';
}

/**
 * Where a stacked label (Minimal, Atlas, Signal, Tag) sits for one anchor.
 * Below or above the marker it is centred, or slid half its width to one
 * side; either way a label that would run past the left or right edge is
 * slid back inside.
 */
function placeStacked(input: LabelLayoutInput, anchor: AnnotationLabelAnchor): PlacedLabel {
  const gap = stackedGap(input);
  const { width, height } = estimateLabelSize(input);
  const cx = (input.xPercent / 100) * input.imageWidth;
  const cy = (input.yPercent / 100) * input.imageHeight;
  if (anchor === 'right' || anchor === 'left') {
    const left = anchor === 'right' ? cx + input.radius + gap : cx - input.radius - gap - width;
    return {
      placement: {
        className: anchor === 'right' ? 'label-right' : 'label-left',
        align: anchor === 'right' ? 'start' : 'end',
        style: { '--ann-gap': px(gap) },
        leader: null,
      },
      rect: { left, top: cy - height / 2, right: left + width, bottom: cy + height / 2 },
    };
  }

  const isAbove = anchor.startsWith('above');
  let shift = anchor.endsWith('-right') ? width / 2 : anchor.endsWith('-left') ? -width / 2 : 0;
  if (input.imageWidth > 0) {
    const margin = LABEL_EDGE_MARGIN_PX * input.scale;
    const left = cx - width / 2 + shift;
    const right = cx + width / 2 + shift;
    if (left < margin) {
      shift += margin - left;
    } else if (right > input.imageWidth - margin) {
      shift += input.imageWidth - margin - right;
    }
  }
  const left = cx - width / 2 + shift;
  const top = isAbove ? cy - input.radius - gap - height : cy + input.radius + gap;
  return {
    placement: {
      className: isAbove ? 'label-top' : 'label-below',
      align: 'center',
      style: { '--ann-gap': px(gap), '--ann-shift-x': px(shift) },
      leader: null,
    },
    rect: { left, top, right: left + width, bottom: top + height },
  };
}

/** The anchors a style can use, in the order they are tried. */
function anchorsOf(input: LabelLayoutInput): readonly AnnotationLabelAnchor[] {
  return input.style === 'callout' ? CALLOUT_ANCHORS : STACKED_ANCHORS;
}

/** The anchor a label takes when nothing is in its way. */
function defaultAnchor(input: LabelLayoutInput): AnnotationLabelAnchor {
  return input.style === 'callout' ? defaultCalloutAnchor(input) : defaultStackedAnchor(input);
}

/** Places a label at an anchor its style can use. */
function place(input: LabelLayoutInput, anchor: AnnotationLabelAnchor): PlacedLabel {
  return input.style === 'callout' ? placeCallout(input, anchor) : placeStacked(input, anchor);
}

/**
 * The places a label may take, the preferred one first: where it sits when
 * nothing is in its way (see `resolveLabelPlacement`), then every other
 * anchor of its style that keeps it inside the image. The areas are
 * estimates (see `estimateLabelSize`). `chooseLabelAnchors` picks one per
 * label so that labels overlap as little as possible.
 *
 * @param input The label and its marker.
 */
export function labelCandidates(input: LabelLayoutInput): LabelCandidate[] {
  const preferred = defaultAnchor(input);
  const candidates: LabelCandidate[] = [{ anchor: preferred, rect: place(input, preferred).rect }];
  for (const anchor of anchorsOf(input)) {
    if (anchor === preferred) {
      continue;
    }
    const { rect } = place(input, anchor);
    if (fitsInsideImage(rect, input)) {
      candidates.push({ anchor, rect });
    }
  }
  return candidates;
}

/**
 * Where an annotation's label sits around its marker. Without an anchor it
 * takes the place it has when nothing is in its way: below the marker by
 * default; above it near the bottom edge or when it would not fit below;
 * beside it when the marker is near the left or right edge. A centred label
 * that would run past the left or right edge is slid back inside. Callout has
 * its own leader-and-shelf layout (see `placeCallout`), up and to the right
 * by default.
 *
 * With an anchor (one of `labelCandidates`) the label is placed there
 * instead. An anchor the style cannot use counts as none.
 *
 * @param input The label and its marker.
 * @param anchor The anchor picked for the label, when the labels were laid out together.
 */
export function resolveLabelPlacement(
  input: LabelLayoutInput,
  anchor?: AnnotationLabelAnchor,
): AnnotationLabelPlacement {
  const isUsable = anchor !== undefined && anchorsOf(input).includes(anchor);
  return place(input, isUsable ? anchor : defaultAnchor(input)).placement;
}
