/**
 * What the solve-to-annotation mapping needs from the plate solution of one
 * image: a sky-to-pixel projection and the size and scale of the solved image.
 */
export interface SolveProjection {
  /**
   * Projects sky coordinates (J2000 degrees) to 0-based image pixels, or
   * `null` when the position cannot be projected.
   */
  skyToPix(ra: number, dec: number): { x: number; y: number } | null;
  /** Width of the solved image, in pixels. */
  imageWidth: number;
  /** Height of the solved image, in pixels. */
  imageHeight: number;
  /** Plate scale in arcseconds per pixel, or 0 when it is unknown. */
  arcsecPerPixel: number;
}
