import type { LabelCandidate } from './annotation-label-candidate.model';

/** One label to place among the others (see `chooseLabelAnchors`). */
export interface LabelLayoutItem {
  /** Id of the annotation the label belongs to. */
  readonly id: string;
  /** Importance: a more important label is placed first and keeps its place. */
  readonly priority: number;
  /** The places the label may take, the preferred one first. Never empty. */
  readonly candidates: readonly LabelCandidate[];
  /** Centre of the label's marker, in image pixels. */
  readonly centerX: number;
  /** Centre of the label's marker, in image pixels. */
  readonly centerY: number;
  /** Drawn radius of the marker, in image pixels. */
  readonly markerRadius: number;
  /** How much larger than their base size labels are drawn on this image. */
  readonly scale: number;
}
