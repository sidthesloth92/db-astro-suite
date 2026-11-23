import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';

/** Root font size the label `rem` sizes resolve against, in px. */
export const ROOT_FONT_SIZE_PX = 16;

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

/** The Callout leader starts this far outside the ring, in px. */
export const CALLOUT_LEADER_START_GAP_PX = 2;

/**
 * Rough size of a label, in em of its font size, used only to keep labels
 * inside the image: average width of one character of the name and of the
 * data line, fixed width (padding, icon), and the height of the name row and
 * of the data row. Generous, since a label clipped at the edge is worse than
 * one moved a little early.
 */
export interface LabelMetrics {
  readonly nameCharEm: number;
  readonly dataCharEm: number;
  readonly fixedWidthEm: number;
  readonly nameHeightEm: number;
  readonly dataHeightEm: number;
}

/** Label size estimate of each style (see `LabelMetrics`). */
export const LABEL_METRICS: Readonly<Record<AnnotationLabelStyle, LabelMetrics>> = {
  minimal: { nameCharEm: 0.56, dataCharEm: 0.46, fixedWidthEm: 0, nameHeightEm: 1.15, dataHeightEm: 1.15 },
  atlas: { nameCharEm: 0.58, dataCharEm: 0.5, fixedWidthEm: 0, nameHeightEm: 1.4, dataHeightEm: 1.2 },
  callout: { nameCharEm: 0.68, dataCharEm: 0.48, fixedWidthEm: 0.3, nameHeightEm: 1.4, dataHeightEm: 1.25 },
  signal: { nameCharEm: 0.57, dataCharEm: 0.5, fixedWidthEm: 3.1, nameHeightEm: 2.2, dataHeightEm: 1.3 },
  tag: { nameCharEm: 0.56, dataCharEm: 0.48, fixedWidthEm: 2.8, nameHeightEm: 1.7, dataHeightEm: 0 },
};

/** Extra height of a target's subtitle row in Atlas and Signal, in em. */
export const SUBTITLE_HEIGHT_EM = 0.9;

/** Height of the stats block of Signal's large target card, in em. */
export const SIGNAL_STATS_HEIGHT_EM = 1.6;
