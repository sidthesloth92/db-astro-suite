import type { AnnotationLabelAnchor } from '../models/annotation-label-anchor.types';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { LabelMetrics } from '../models/annotation-label-metrics.model';
import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';

/** Root font size the label `rem` sizes resolve against, in px. */
export const ROOT_FONT_SIZE_PX = 16;

/**
 * Short side of the image, in px, at which labels are drawn at their base
 * size (an Instagram post is 1080 px wide). Larger images draw them larger
 * in proportion, so a label takes the same share of every picture.
 */
export const LABEL_BASE_IMAGE_SHORT_SIDE_PX = 1080;

/** Labels never get smaller than their base size on a smaller image. */
export const LABEL_MIN_IMAGE_SCALE = 1;

/** Gap between a marker's drawn edge and its label, in px. */
export const LABEL_GAP_PX = 7;

/** Extra gap of a Signal card beyond its brackets, in px. */
export const SIGNAL_CARD_GAP_PX = 4;

/** Keep labels at least this far inside the image edges, in px. */
export const LABEL_EDGE_MARGIN_PX = 4;

/** Centres closer than this to the left or right edge (percent) put the label beside the marker. */
export const LABEL_SIDE_EDGE_PERCENT = 10;

/** Centres closer than this to the bottom edge (percent) put the label above the marker. */
export const LABEL_BOTTOM_EDGE_PERCENT = 90;

/** Length of the Callout leader from the ring edge to the elbow, in px, by tier. */
export const CALLOUT_LEADER_PX: Readonly<Record<AnnotationLabelTier, number>> = {
  target: 24,
  notable: 18,
  faint: 16,
};

/** Cosine of 45 degrees: the Callout leader leaves the ring on the diagonal. */
export const CALLOUT_DIAGONAL = Math.SQRT1_2;

/** The Callout leader starts this far outside the ring, in px. */
export const CALLOUT_LEADER_START_GAP_PX = 2;

/**
 * How far the name of a Callout label rides above the elbow, in em: the
 * label element is raised by this much (see `.label-callout` in the map's
 * styles), so the shelf under the name meets the leader.
 */
export const CALLOUT_NAME_RISE_EM = 1.373;

/**
 * The anchors of a stacked label (Minimal, Atlas, Signal, Tag), in the order
 * they are tried when its usual place is taken: centred below or above, then
 * slid half a label to one side, then beside the marker.
 */
export const STACKED_ANCHORS: readonly AnnotationLabelAnchor[] = [
  'below',
  'above',
  'below-right',
  'below-left',
  'above-right',
  'above-left',
  'right',
  'left',
];

/** The diagonals a Callout leader can leave the ring on, in the order they are tried. */
export const CALLOUT_ANCHORS: readonly AnnotationLabelAnchor[] = [
  'above-right',
  'above-left',
  'below-right',
  'below-left',
];

/** Label size estimate of each style (see `LabelMetrics`). */
export const LABEL_METRICS: Readonly<Record<AnnotationLabelStyle, LabelMetrics>> = {
  minimal: { nameCharEm: 0.56, dataCharEm: 0.46, fixedWidthEm: 0, nameHeightEm: 1.15, dataHeightEm: 1.15 },
  atlas: { nameCharEm: 0.65, dataCharEm: 0.56, fixedWidthEm: 0, nameHeightEm: 1.4, dataHeightEm: 1.2 },
  callout: { nameCharEm: 0.68, dataCharEm: 0.48, fixedWidthEm: 0.3, nameHeightEm: 1.4, dataHeightEm: 1.25 },
  signal: { nameCharEm: 0.57, dataCharEm: 0.5, fixedWidthEm: 3.1, nameHeightEm: 2.2, dataHeightEm: 1.3 },
  tag: { nameCharEm: 0.56, dataCharEm: 0.48, fixedWidthEm: 2.8, nameHeightEm: 1.7, dataHeightEm: 0 },
};

/**
 * Extra height of a target's subtitle row in Atlas, in em. Signal draws the
 * subtitle beside the name, so it adds width there and no row.
 */
export const SUBTITLE_HEIGHT_EM = 0.9;

/** Height of the stats block of Signal's large target card, in em. */
export const SIGNAL_STATS_HEIGHT_EM = 1.6;
