/**
 * How a press on the map is matched to an annotation marker (see
 * `findHitAnnotationId`). All sizes are screen pixels.
 */

/**
 * How far from a marker's outline a press still selects it: inside a ring,
 * and on either side of the square a Signal marker's brackets sit on.
 */
export const ANNOTATION_HIT_TOLERANCE_PX = 10;

/**
 * How far outside a ring a press still counts as on it. Small on purpose: it
 * only forgives a press a hair off the line. The sky beside a ring is not a
 * hit, so a pan, a pinch or a tap to deselect that starts there is not taken
 * for a press on the ring.
 */
export const RING_OUTSIDE_TOLERANCE_PX = 2;
