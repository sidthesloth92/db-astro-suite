/** A star in a preset preview. Coordinates are in a 64 × 38 view box. */
export interface PresetGlyphDot {
  kind: 'dot';
  x: number;
  y: number;
  r: number;
  opacity: number;
  /** Whether the star is tinted rather than white. */
  isTinted: boolean;
  /** Whether the star gets a small cross of spikes. */
  hasSpikes: boolean;
}

/** A streak (motion line) in a preset preview. */
export interface PresetGlyphLine {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
}

/** A curved swirl stroke in a preset preview. */
export interface PresetGlyphArc {
  kind: 'arc';
  d: string;
  opacity: number;
}

/** One shape of a preset preview. */
export type PresetGlyphShape = PresetGlyphDot | PresetGlyphLine | PresetGlyphArc;
