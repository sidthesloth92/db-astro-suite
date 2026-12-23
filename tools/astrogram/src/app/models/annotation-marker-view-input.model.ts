import type { AnnotationDataLine } from './annotation-data-line.model';
import type { AnnotationKind } from './annotation-kind.model';
import type { AnnotationLabelAnchor } from './annotation-label-anchor.types';
import type { AnnotationLabelTier } from './annotation-label-tier.types';
import type { GlobalAnnotationSettings } from './annotation-settings.models';
import type { ImageAnnotation } from './annotation.models';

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
  /** How much larger than their base size labels are drawn on this image (see `resolveLabelImageScale`). */
  readonly labelScale: number;
  /**
   * Where its label sits, when the labels of the map were laid out together
   * (see `chooseLabelAnchors`). Left out, the label takes its usual place.
   */
  readonly labelAnchor?: AnnotationLabelAnchor;
}
