import type { AnnotationGlyphPath } from './annotation-glyph.model';

/**
 * Render-ready SVG drawing of one annotation marker: the ring, type symbol or
 * corner brackets, plus a leader line where the style has one. Its colour
 * comes from the marker's `color` (SVG `currentColor`).
 */
export interface AnnotationMarkView {
  /** Paths centred on the object, drawn over a dark under-stroke. */
  readonly paths: readonly AnnotationGlyphPath[];
  /** SVG `viewBox`, centred on the object. */
  readonly viewBox: string;
  /** Width and height of the SVG in px (it is centred on the object). */
  readonly size: number;
  /** Stroke width of the paths in px. */
  readonly strokeWidth: number;
  /** Stroke width of the dark under-stroke in px. */
  readonly underStrokeWidth: number;
  /** Opacity of the whole drawing, 0 to 1. */
  readonly opacity: number;
}
