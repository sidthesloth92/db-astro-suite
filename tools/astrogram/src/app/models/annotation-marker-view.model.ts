import type { AnnotationKind } from './annotation-kind.model';
import type { ImageAnnotation } from './annotation.models';

/**
 * Render-ready view of one visible annotation on the stellar map: the
 * annotation plus everything derived from its kind, computed once per data
 * change instead of on every change-detection pass.
 */
export interface AnnotationMarkerView {
  /** The annotation being drawn. */
  annotation: ImageAnnotation;
  /** Its astronomical kind, which picks its colour. */
  kind: AnnotationKind;
  /** True for an anonymous field star, which is drawn as a small unlabelled mark. */
  isAnonymousStar: boolean;
  /** Inline ring style: size, stroke and colour as plain hex. */
  markerStyle: Record<string, string>;
  /** Whether the text label is drawn. */
  showLabel: boolean;
  /**
   * Text of the label as drawn on the map: the user's own label in full, else
   * the catalogue label with a coordinate-style survey name shortened.
   */
  label: string;
  /**
   * Magnitude drawn under the label ("14.2 B"), or null when it is not drawn:
   * the label is hidden, magnitudes are off, or the magnitude is unknown.
   */
  magnitudeSubline: string | null;
  /**
   * Distance drawn under the label ("~2.1 Bly"), or null when it is not drawn:
   * the label is hidden, distances are off, or the distance is unknown.
   */
  distanceSubline: string | null;
  /** Inline label style, or `null` when the label is not drawn. */
  labelStyle: Record<string, string> | null;
}
