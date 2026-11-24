import type { LabelLayoutInput } from '../models/annotation-label-layout-input.model';
import type {
  AnnotationLabelPlacement,
  AnnotationPoint,
} from '../models/annotation-label-placement.model';
import {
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
 * Where a Callout label sits: a leader leaves the ring on the diagonal, up
 * and to the right by default, and the name sits on a shelf that starts at
 * the leader's end (the elbow). Mirrors to the left near the right edge and
 * downward near the top edge, like the edge flips of the other styles, and
 * also when the label would not fit inside the image.
 */
function placeCallout(input: LabelLayoutInput): AnnotationLabelPlacement {
  const { width, height } = estimateLabelSize(input);
  const start = input.radius + CALLOUT_LEADER_START_GAP_PX * input.scale;
  const end = start + CALLOUT_LEADER_PX[input.tier] * input.scale;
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
  return {
    className: `label-callout${isLeft ? ' is-left' : ''}${isDown ? ' is-down' : ''}`,
    align: isLeft ? 'end' : 'start',
    style: { left: `calc(50% + ${px(x)})`, top: `calc(50% + ${px(to.y)})` },
    leader: { from, to },
  };
}

/**
 * Where an annotation's label sits around its marker. Below it by default;
 * above it near the bottom edge or when it would not fit below; beside it
 * when the marker is near the left or right edge (the rule the map always
 * had, plus the fit check). A centred label that would
 * run past the left or right edge is slid back inside. Callout has its own
 * leader-and-shelf layout (see `placeCallout`).
 *
 * @param input The label and its marker.
 */
export function resolveLabelPlacement(input: LabelLayoutInput): AnnotationLabelPlacement {
  if (input.style === 'callout') {
    return placeCallout(input);
  }
  // A Signal card sits just past its brackets; every other label keeps the
  // usual gap from the ring or symbol. Half the stroke lies outside the line,
  // so a thick stroke never touches the label.
  const gap =
    input.markMargin +
    input.strokeWidth / 2 +
    (input.style === 'signal' ? SIGNAL_CARD_GAP_PX : LABEL_GAP_PX) * input.scale;
  const isNearBottom = input.yPercent > LABEL_BOTTOM_EDGE_PERCENT;
  if (!isNearBottom && input.xPercent < LABEL_SIDE_EDGE_PERCENT) {
    return { className: 'label-right', align: 'start', style: { '--ann-gap': px(gap) }, leader: null };
  }
  if (!isNearBottom && input.xPercent > 100 - LABEL_SIDE_EDGE_PERCENT) {
    return { className: 'label-left', align: 'end', style: { '--ann-gap': px(gap) }, leader: null };
  }

  const { width, height } = estimateLabelSize(input);
  const margin = LABEL_EDGE_MARGIN_PX * input.scale;
  const cx = (input.xPercent / 100) * input.imageWidth;
  const cy = (input.yPercent / 100) * input.imageHeight;
  const reach = input.radius + gap + height;
  const fitsBelow = input.imageHeight <= 0 || cy + reach <= input.imageHeight - margin;
  const fitsAbove = input.imageHeight > 0 && cy - reach >= margin;
  const isAbove = isNearBottom || (!fitsBelow && fitsAbove);

  let shift = 0;
  if (input.imageWidth > 0) {
    const left = cx - width / 2;
    const right = cx + width / 2;
    if (left < margin) {
      shift = margin - left;
    } else if (right > input.imageWidth - margin) {
      shift = input.imageWidth - margin - right;
    }
  }
  return {
    className: isAbove ? 'label-top' : 'label-below',
    align: 'center',
    style: { '--ann-gap': px(gap), '--ann-shift-x': px(shift) },
    leader: null,
  };
}
