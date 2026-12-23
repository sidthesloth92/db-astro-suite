import type { AnnotationLabelStyle } from './annotation-label-style.types';

/** One entry of the "Label style" dropdown. */
export interface AnnotationLabelStyleOption {
  /** The style picked by this entry. */
  readonly value: AnnotationLabelStyle;
  /** Menu name, e.g. "Minimal". */
  readonly label: string;
  /** One-line description shown under the dropdown, e.g. "Thin ring, plain text". */
  readonly description: string;
}
