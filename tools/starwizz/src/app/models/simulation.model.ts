export type RecordingState = 'idle' | 'recording' | 'processing';

/** Which control-panel tab is active: scene/camera/recording vs star options. */
export type PanelSection = 'scene' | 'stars';

export type ControlKey =
  | 'zoomRate'
  | 'rotationRate'
  | 'shootingStarSpeed'
  | 'starSpeed'
  | 'baseStarSize'
  | 'starCount'
  | 'starColorIntensity'
  | 'colorfulStarRatio'
  | 'twinkleStrength'
  | 'spikeAmount';

/**
 * Direction the camera travels through the starfield. Depth directions
 * (`forward`/`backward`) drive both the star motion and the galaxy zoom;
 * lateral directions stream the stars with parallax and pan the galaxy.
 * `path` is the cinematic Custom Path mode where the camera glides between
 * two user-authored keyframes (A → B) instead of a fixed preset vector.
 */
export type TravelDirection =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'path';

/**
 * A single camera framing of the DSO image: a pan offset (in world px,
 * relative to centre) plus a zoom scale. Start (A) and End (B) keyframes of
 * a Custom Path are both `CameraKeyframe`s; the camera lerps between them.
 */
export interface CameraKeyframe {
  /** Horizontal pan offset of the galaxy backdrop, in world px. */
  panX: number;
  /** Vertical pan offset of the galaxy backdrop, in world px. */
  panY: number;
  /** Zoom scale (1 = image just covers the frame). */
  scale: number;
}

/**
 * Radial depth component of the star motion: `none` (flat), `out` (expand from
 * centre — zoom-in feel), or `in` (contract toward centre — zoom-out feel).
 */
export type StarDepth = 'none' | 'out' | 'in';

/**
 * Star-motion preset applied when a travel direction is selected: the radial
 * depth, the lateral drift angle (degrees), and whether lateral drift is active.
 */
export interface StarMotionDefaults {
  /** Radial depth component. */
  depth: StarDepth;
  /** Lateral drift angle in degrees (0 = right, 90 = up, 180 = left, 270 = down). */
  angleDeg: number;
  /** Whether lateral drift along `angleDeg` is active. */
  lateralOn: boolean;
}

export interface ControlMetadata {
  label: string;
  /** Shorter label for the compact inline panel rows, where the tab already gives context. */
  shortLabel?: string;
  description: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  precision: number;
  /** Optional multiplier to convert UI value to internal value (default: 1) */
  internalMultiplier?: number;
  /**
   * Value the slider's filled track starts from. Left out, it fills from the minimum; a
   * control that works both ways from a middle value sets that value here.
   */
  origin?: number;
}

/** The 2D Stars-tab sliders, split into the panel's Field, Look and Motion groups. */
export interface StarFieldGroups {
  field: readonly ControlKey[];
  look: readonly ControlKey[];
  motion: readonly ControlKey[];
}
