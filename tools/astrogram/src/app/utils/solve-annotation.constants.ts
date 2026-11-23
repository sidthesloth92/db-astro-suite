/**
 * Smallest ring radius, in image pixels, given to a solved object. Also the
 * radius of an object whose angular size is unknown.
 */
export const MIN_ANNOTATION_RADIUS_PX = 8;

/**
 * Largest ring radius of a solved object, as a fraction of the shorter image
 * side, so one very large object cannot swallow the whole picture.
 */
export const MAX_ANNOTATION_RADIUS_IMAGE_FRACTION = 0.25;

/**
 * Separates the names of a catalogue common name that lists several (the
 * Veil's is "Veil Nebula,Filamentary Nebula,Western Veil").
 */
export const COMMON_NAME_SEPARATOR = ',';
