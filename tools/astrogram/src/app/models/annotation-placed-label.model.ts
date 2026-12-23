import type { LabelRect } from './annotation-label-candidate.model';
import type { AnnotationLabelPlacement } from './annotation-label-placement.model';

/** A label's placement together with the area it covers on the image. */
export interface PlacedLabel {
  /** Where the label element sits (class and inline position). */
  readonly placement: AnnotationLabelPlacement;
  /** The area it covers, in image pixels (an estimate, see `estimateLabelSize`). */
  readonly rect: LabelRect;
}
