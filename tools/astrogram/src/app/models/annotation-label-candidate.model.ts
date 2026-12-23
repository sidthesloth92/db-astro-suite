import type { AnnotationLabelAnchor } from './annotation-label-anchor.types';

/** A rectangle on the image, in image pixels. */
export interface LabelRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One place a label could be drawn: the anchor and the area it would cover. */
export interface LabelCandidate {
  /** Where the label would sit relative to its marker. */
  readonly anchor: AnnotationLabelAnchor;
  /** The area the label would cover (an estimate, see `estimateLabelSize`). */
  readonly rect: LabelRect;
}
