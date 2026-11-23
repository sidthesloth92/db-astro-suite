import type { AnnotationLabelStyleOption } from '../models/annotation-label-style-option.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';

/** Label style of a fresh Stellar map. */
export const DEFAULT_ANNOTATION_LABEL_STYLE: AnnotationLabelStyle = 'minimal';

/**
 * Entries of the "Label style" dropdown, in menu order. Styles are named for
 * their look, not ranked simple to advanced, so more can join later.
 */
export const ANNOTATION_LABEL_STYLE_OPTIONS: readonly AnnotationLabelStyleOption[] = [
  { value: 'minimal', label: 'Minimal', description: 'Thin ring, plain text' },
  { value: 'atlas', label: 'Atlas', description: 'Star-chart symbols, serif names' },
  { value: 'callout', label: 'Callout', description: 'Leader line, name on a shelf' },
  { value: 'signal', label: 'Signal', description: 'Corner brackets, data card' },
  { value: 'tag', label: 'Tag', description: 'Solid colour pill, one line' },
];
