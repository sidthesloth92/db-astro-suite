/**
 * Annotation Style Models
 *
 * Architecture:
 *  ┌─────────────────────────────────────────────────────────────────┐
 *  │  GlobalAnnotationSettings  ← baseline visual theme for ALL      │
 *  │  AnnotationStyle           ← per-annotation overrides           │
 *  │  Cascade: global → per-annotation (undefined = fall to global)  │
 *  └─────────────────────────────────────────────────────────────────┘
 *
 *  Colours have one more layer in between: global → per-kind colour
 *  (`StellarMapData.kindStyles`) → per-annotation. See
 *  `resolveAnnotationColor`.
 *
 *  fontFamily is kept in the model but is not drawn: each label style
 *  sets its own typefaces (see `labelStyle`).
 */

import { DEFAULT_ANNOTATION_LABEL_STYLE } from '../constants/annotation-label-style.constants';
import type { AnnotationLabelStyle } from './annotation-label-style.types';

/**
 * Per-annotation style overrides. Every field is optional.
 * Absent (undefined) means "inherit from GlobalAnnotationSettings".
 */
export interface AnnotationStyle {
  /** Circle border colour. Overrides the object's kind colour and the global colour. */
  color?: string;
  /** Circle border thickness in px on a 1080 px photo (see the global one). Overrides global thickness. */
  thickness?: number;
  /** Absolute radius in px. When set, replaces the WCS-derived radiusDb. */
  radiusOverride?: number;
  /** Circle opacity 0.0–1.0. Overrides global circleOpacity. */
  opacity?: number;
  /** Label text colour. Overrides the object's kind colour and the global labelColor. */
  labelColor?: string;
  /** Label opacity 0.0–1.0. Overrides global labelOpacity. */
  labelOpacity?: number;
  /** Per-annotation label visibility toggle. Overrides global showLabels. */
  showLabel?: boolean;
  /** Replace the displayed label text (e.g. "Orion Nebula" instead of "M 42"). */
  customLabel?: string;
  /**
   * Label font size in rem, before the importance tier is applied, like the
   * global one. Overrides global fontSize.
   */
  fontSize?: number;
  /** Show magnitude value below the label text. Overrides global showMagnitude. */
  showMagnitude?: boolean;
  /** Show distance (light-years) below the label text. Overrides global showDistance. */
  showDistance?: boolean;
  // fontFamily?: string;
}

/** Global visual settings applied to every annotation on the map. */
export interface GlobalAnnotationSettings {
  /**
   * Circle colour (hex / rgb / named) of custom circles and unclassified
   * objects. Starts on the label style's starting colour (see
   * `AnnotationStyleColorsService`); `'#00f3ff'` only when its token cannot be read.
   */
  color: string;
  /**
   * Circle border thickness in px on a photo 1080 px across its short side.
   * A larger photo draws it thicker in proportion, like the labels. Default 3.
   */
  thickness: number;
  /** Circle opacity (0.0–1.0). Default 0.85. */
  circleOpacity: number;
  /**
   * Label text colour of custom circles and unclassified objects. Starts on
   * the label style's starting colour; `'#00f3ff'` only when its token cannot
   * be read.
   */
  labelColor: string;
  /** Label font size in rem, before the importance tier is applied. Default 1. */
  fontSize: number;
  /** Label opacity (0.0–1.0). Default 0.85. */
  labelOpacity: number;
  /**
   * Label font family. Not drawn since the label styles: each style sets its
   * own typefaces.
   */
  fontFamily: string;
  /** Master visibility for all annotation labels. Default true. */
  showLabels: boolean;
  /**
   * Whether anonymous field stars (for example Gaia) carry their label like
   * any other object. Off, they are bare marks that only show a label while
   * selected. Default false.
   */
  showFieldStarLabels: boolean;
  /** Show magnitude value below the label text. Default true. */
  showMagnitude: boolean;
  /** Show distance (light-years) below the label text. Default true. */
  showDistance: boolean;
  /** Look of every label on the map (the "Label style" dropdown). Default `'atlas'`. */
  labelStyle: AnnotationLabelStyle;
  /**
   * Whether labels are drawn in three sizes by importance (the main target
   * largest, faint objects smallest). Off, every label is the normal size.
   * Default true.
   */
  sizeLabelsByImportance: boolean;
}

export const DEFAULT_GLOBAL_ANNOTATION_SETTINGS: GlobalAnnotationSettings = {
  color: '#00f3ff',
  thickness: 3,
  circleOpacity: 0.85,
  labelColor: '#00f3ff',
  fontSize: 1,
  labelOpacity: 0.85,
  fontFamily: 'monospace',
  showLabels: true,
  showFieldStarLabels: false,
  showMagnitude: true,
  showDistance: true,
  labelStyle: DEFAULT_ANNOTATION_LABEL_STYLE,
  sizeLabelsByImportance: true,
};
