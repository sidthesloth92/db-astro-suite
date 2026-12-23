/**
 * One stroked SVG path of an annotation symbol, in a coordinate system centred
 * on the object. Stroke only, never filled.
 */
export interface AnnotationGlyphPath {
  /** SVG path data. */
  readonly d: string;
  /** `stroke-dasharray`, for the dashed symbols. */
  readonly dash?: string;
  /** `stroke-linecap`; the SVG default (butt) when absent. */
  readonly cap?: 'round' | 'square';
  /** `stroke-linejoin`; the SVG default (miter) when absent. */
  readonly join?: 'round';
  /** Own stroke width in px (a leader line), instead of the mark's thickness. */
  readonly width?: number;
  /** Width of the dark under-stroke beneath a path that has its own `width`. */
  readonly underWidth?: number;
}
