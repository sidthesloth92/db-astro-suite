import { SegmentedTabOption } from '@db-astro-suite/ui';

/** Smallest brush, as a radius in on-screen CSS pixels. */
export const BRUSH_SIZE_MIN_CSS_PX = 6;

/** Largest brush, as a radius in on-screen CSS pixels. */
export const BRUSH_SIZE_MAX_CSS_PX = 120;

/** Step of the brush size slider, in CSS pixels. */
export const BRUSH_SIZE_STEP_CSS_PX = 1;

/** Brush radius the tool opens with, in on-screen CSS pixels. */
export const BRUSH_SIZE_DEFAULT_CSS_PX = 36;

/**
 * Smallest distance between two recorded points of a stroke, as a share of
 * the brush radius. Pointer events arrive far more often than the stroke
 * needs, and every point costs work each time the hidden stars are worked out.
 */
export const BRUSH_POINT_SPACING_RATIO = 0.25;

/** Opacity of the painted-area tint while the brush tool is on. */
export const EXCLUDE_AREA_TINT_ALPHA = 0.35;

/** Width of the brush cursor ring, in on-screen CSS pixels. */
export const BRUSH_CURSOR_LINE_WIDTH_CSS_PX = 1.5;

/** Segmented-tab options for choosing between painting and erasing. */
export const BRUSH_MODE_TABS: readonly SegmentedTabOption[] = [
  { id: 'paint', label: 'Paint' },
  { id: 'erase', label: 'Erase' },
];
