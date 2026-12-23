import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';

/** Written before a magnitude on the map, so it never reads as a second distance. */
export const MAGNITUDE_PREFIX = 'mag ';

/** Joins the distance and the magnitude of a data line. */
export const DATA_LINE_SEPARATOR = ' · ';

/** Heading of the distance stat of a Signal target card. */
export const DISTANCE_STAT_LABEL = 'Distance';

/** Heading of the magnitude stat of a Signal target card. */
export const MAGNITUDE_STAT_LABEL = 'Magnitude';

/**
 * Label size of each importance tier, as a multiple of the label font size.
 * Applied to every em-based size of the style.
 */
export const LABEL_TIER_SCALE: Readonly<Record<AnnotationLabelTier, number>> = {
  target: 1.6,
  notable: 1,
  faint: 0.8,
};

/** How much a faint label's opacity is lowered, so it reads quieter than the rest. */
export const FAINT_LABEL_OPACITY_SCALE = 0.85;

/**
 * Relative luminance below which a Tag block is too dark for dark ink, so its
 * text is drawn light. About where dark ink and white give the same contrast.
 */
export const TAG_DARK_INK_MIN_LUMINANCE = 0.18;

/** Opacity of the Callout shelf line, relative to the marker colour. */
export const CALLOUT_SHELF_ALPHA = 0.85;

/** How much a target's ring is softened, so a big ring does not shout over the picture. */
export const TARGET_RING_OPACITY_SCALE = 0.8;

/** How much Atlas quiets the symbol of a faint object. */
export const ATLAS_FAINT_SYMBOL_OPACITY_SCALE = 0.85;
