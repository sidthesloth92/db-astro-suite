/**
 * Constants for placing catalogue objects in the solved picture.
 */

/**
 * How far outside the picture the centre of an object may lie and still be
 * returned, as a fraction of the image side along that axis. The catalogue is
 * searched in a circle around the picture, so most of what falls outside the
 * rectangle is simply not in it; the margin keeps objects that sit on the
 * edge. An object with a known size is kept as long as its own radius reaches
 * the picture, when that is more than this margin.
 */
export const FRAME_MARGIN_FRACTION = 0.02;

/**
 * Decimals kept for a position sent in the response. Positions are fractions
 * of the image, so six decimals are finer than a hundredth of a pixel on the
 * largest upload.
 */
export const POSITION_DECIMALS = 6;
