import { ANNOTATION_LABEL_STYLE_OPTIONS } from '../constants/annotation-label-style.constants';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';

/**
 * Whether a raw value (for example the string a native `<select>` emits) is
 * one of the label styles the app knows.
 *
 * @param value The value to test.
 */
export function isAnnotationLabelStyle(value: unknown): value is AnnotationLabelStyle {
  return ANNOTATION_LABEL_STYLE_OPTIONS.some((option) => option.value === value);
}
