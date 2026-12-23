import type { ImageAnnotation } from '../models/annotation.models';

/**
 * The rule that sizes labels by importance (see `resolveAnnotationTiers`).
 */

/**
 * The largest deep-sky object is the picture's target only when its ring
 * (catalogued size) spans at least this fraction of the image's short side.
 */
export const TARGET_MIN_DIAMETER_FRACTION = 0.08;

/** Another deep-sky object at least this fraction of the largest one's size is a target too. */
export const TARGET_SIZE_RATIO = 0.7;

/** Most targets a picture can have. */
export const MAX_TARGETS = 3;

/** How many of the most prominent remaining deep-sky objects are notable. */
export const NOTABLE_BRIGHTEST_COUNT = 5;

/** The annotation fields the tier rule reads; an object whose fields are all unchanged keeps its tier. */
export const TIER_INPUT_FIELDS: readonly (keyof ImageAnnotation)[] = [
  'id',
  'source',
  'type',
  'catalog',
  'name',
  'label',
  'commonName',
  'aliases',
  'sizeArcmin',
  'radiusDb',
  'magnitude',
];
