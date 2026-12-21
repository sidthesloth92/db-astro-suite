/**
 * Whether a brush stroke adds to the hidden area or takes away from it.
 */
export type ExcludeStrokeMode = 'paint' | 'erase';

/**
 * A point on a brush stroke, in full-resolution image pixels.
 */
export interface ExcludeStrokePoint {
  /** Image x. */
  x: number;
  /** Image y. */
  y: number;
}

/**
 * One brush stroke over the image. A painted stroke hides the spikes and glow
 * of every star under it; an erasing stroke gives them back. Strokes apply in
 * order, so a later stroke wins where two overlap.
 */
export interface ExcludeStroke {
  /** Paint (hide) or erase (show again). */
  mode: ExcludeStrokeMode;
  /** Brush radius in full-resolution image pixels. */
  radius: number;
  /** The path the brush travelled, in order. A single point is a dab. */
  points: readonly ExcludeStrokePoint[];
}
