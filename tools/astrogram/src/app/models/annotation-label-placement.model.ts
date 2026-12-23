import type { AnnotationLabelAlign } from './annotation-label-view.model';

/** A point relative to the centre of an annotation, in image pixels. */
export interface AnnotationPoint {
  readonly x: number;
  readonly y: number;
}

/** Where a label sits around its marker, and the Callout leader that reaches it. */
export interface AnnotationLabelPlacement {
  /** Position class of the label element (`label-top`, `label-callout is-left` and so on). */
  readonly className: string;
  /** How the label's lines line up. */
  readonly align: AnnotationLabelAlign;
  /** Inline position of the label element (gap, edge shift, or the Callout elbow). */
  readonly style: Readonly<Record<string, string>>;
  /** Callout only: the leader from the ring edge to the elbow the name's shelf starts at. */
  readonly leader: { readonly from: AnnotationPoint; readonly to: AnnotationPoint } | null;
}
