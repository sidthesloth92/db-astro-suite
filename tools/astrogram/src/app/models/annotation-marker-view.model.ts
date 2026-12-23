import type { AnnotationDataLine } from './annotation-data-line.model';
import type { AnnotationKind } from './annotation-kind.model';
import type { AnnotationLabelTier } from './annotation-label-tier.types';
import type { AnnotationLabelView } from './annotation-label-view.model';
import type { AnnotationMarkView } from './annotation-mark-view.model';
import type { ImageAnnotation } from './annotation.models';

/**
 * Render-ready view of one visible annotation on the stellar map: the
 * annotation plus everything derived from its kind, its importance and the
 * label style, computed once per data change instead of on every
 * change-detection pass.
 */
export interface AnnotationMarkerView {
  /** The annotation being drawn. */
  annotation: ImageAnnotation;
  /** Its astronomical kind, which picks its colour and its symbol. */
  kind: AnnotationKind;
  /** True for an anonymous field star, which is drawn as a small mark. */
  isAnonymousStar: boolean;
  /** Its importance, which sizes its label. */
  tier: AnnotationLabelTier;
  /**
   * Inline style of the marker element, which is also the circular hit area:
   * its size (the ring's diameter), the marker colour as plain hex (`color`,
   * drawn by the SVG as `currentColor`) and `--ann-line`, the image scale as
   * a length (1px at the base label size), which sizes the outline of the
   * selected marker.
   */
  markerStyle: Record<string, string>;
  /**
   * Where a Signal marker is clicked: half the size of its bracket square
   * over the ring's radius (see `findHitAnnotationId`). Null for the other
   * styles, which are clicked on the ring.
   */
  hitSquare: number | null;
  /** The SVG drawing of the marker: ring, symbol or brackets, and any leader. */
  mark: AnnotationMarkView;
  /** Whether the text label is drawn. */
  showLabel: boolean;
  /**
   * Text of the label as drawn on the map: the user's own label in full, else
   * the catalogue label with a coordinate-style survey name shortened.
   */
  label: string;
  /** Distance and magnitude under the name, or null when neither is drawn (or no label is). */
  dataLine: AnnotationDataLine | null;
  /** Content of the label, or `null` when the label is not drawn. */
  labelView: AnnotationLabelView | null;
  /** Position class of the label element. */
  labelClass: string;
  /**
   * Inline style of the label element (text colour, opacity, font size and
   * position, colours as plain hex), or `null` when the label is not drawn.
   */
  labelStyle: Record<string, string> | null;
}
