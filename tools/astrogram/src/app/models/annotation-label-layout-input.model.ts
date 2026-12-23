import type { AnnotationDataLine } from './annotation-data-line.model';
import type { AnnotationLabelStyle } from './annotation-label-style.types';
import type { AnnotationLabelTier } from './annotation-label-tier.types';

/** Everything the placement of one label depends on. */
export interface LabelLayoutInput {
  /** The label style. */
  readonly style: AnnotationLabelStyle;
  /** The label's importance tier. */
  readonly tier: AnnotationLabelTier;
  /** The name as drawn. */
  readonly name: string;
  /** The target subtitle, when drawn. */
  readonly subtitle: string | null;
  /** The data line, when drawn. */
  readonly dataLine: AnnotationDataLine | null;
  /** The label's font size in px, tier and image scale applied. */
  readonly fontPx: number;
  /** The image scale of the labels (see `resolveLabelImageScale`), which also widens their gaps and leaders. */
  readonly scale: number;
  /** Radius of the marker, px. */
  readonly radius: number;
  /** How far beyond the radius the marker is drawn, px (the Signal brackets). */
  readonly markMargin: number;
  /** Stroke width of the marker as drawn, px: half of it lies outside the drawn line. */
  readonly strokeWidth: number;
  /** Centre of the marker, as a percentage of the image width. */
  readonly xPercent: number;
  /** Centre of the marker, as a percentage of the image height. */
  readonly yPercent: number;
  /** Image width in px, or 0 when unknown. */
  readonly imageWidth: number;
  /** Image height in px, or 0 when unknown. */
  readonly imageHeight: number;
}
