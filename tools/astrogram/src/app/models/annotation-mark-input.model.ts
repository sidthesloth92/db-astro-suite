import type { AnnotationKind } from './annotation-kind.model';
import type { AnnotationPoint } from './annotation-label-placement.model';
import type { AnnotationLabelStyle } from './annotation-label-style.types';
import type { AnnotationLabelTier } from './annotation-label-tier.types';

/** Everything the marker drawing of one annotation depends on. */
export interface MarkInput {
  /** The label style. */
  readonly style: AnnotationLabelStyle;
  /** The kind of the object, which picks the Atlas symbol. */
  readonly kind: AnnotationKind;
  /** The drawn radius in px (the user's size, else the catalogue's). */
  readonly radius: number;
  /** The object's importance tier. */
  readonly tier: AnnotationLabelTier;
  /** True for an anonymous field star, which stays a small mark. */
  readonly isFieldStar: boolean;
  /** Stroke width in px at the base label size; it is drawn times `labelScale`. */
  readonly thickness: number;
  /** Opacity of the marker, 0 to 1. */
  readonly opacity: number;
  /** The Callout leader to draw with the marker, if any. */
  readonly leader: { readonly from: AnnotationPoint; readonly to: AnnotationPoint } | null;
  /** The image scale of the labels, which widens the lines and the leader with them. */
  readonly labelScale: number;
}
