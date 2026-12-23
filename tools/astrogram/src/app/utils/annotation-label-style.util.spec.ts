import {
  ANNOTATION_LABEL_STYLE_OPTIONS,
  DEFAULT_ANNOTATION_LABEL_STYLE,
} from '../constants/annotation-label-style.constants';
import { isAnnotationLabelStyle } from './annotation-label-style.util';

describe('isAnnotationLabelStyle', () => {
  it('should accept each of the five label styles', () => {
    for (const style of ['minimal', 'atlas', 'callout', 'signal', 'tag']) {
      expect(isAnnotationLabelStyle(style)).withContext(style).toBeTrue();
    }
  });

  it('should accept the value of every entry of the "Label style" dropdown', () => {
    expect(ANNOTATION_LABEL_STYLE_OPTIONS.length).toBe(5);
    for (const option of ANNOTATION_LABEL_STYLE_OPTIONS) {
      expect(isAnnotationLabelStyle(option.value)).withContext(option.label).toBeTrue();
    }
  });

  it('should accept the default label style', () => {
    expect(isAnnotationLabelStyle(DEFAULT_ANNOTATION_LABEL_STYLE)).toBeTrue();
  });

  it('should reject a string that is not a style the app knows', () => {
    for (const value of ['neon', '', ' atlas', 'atlas ', 'Atlas', 'ATLAS', 'Minimal']) {
      expect(isAnnotationLabelStyle(value)).withContext(JSON.stringify(value)).toBeFalse();
    }
  });

  it('should reject the menu name of a style, which is not its value', () => {
    for (const option of ANNOTATION_LABEL_STYLE_OPTIONS) {
      expect(isAnnotationLabelStyle(option.label)).withContext(option.label).toBeFalse();
    }
  });

  it('should reject a missing value and anything that is not a string', () => {
    const values: readonly unknown[] = [undefined, null, 0, 1, true, false, {}, [], ['atlas']];
    for (const value of values) {
      expect(isAnnotationLabelStyle(value)).withContext(JSON.stringify(value)).toBeFalse();
    }
  });
});
