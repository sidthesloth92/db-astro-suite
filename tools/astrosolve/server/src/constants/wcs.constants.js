/**
 * Constants for reading the WCS header that solve-field writes.
 */

/** Degrees to radians. */
export const DEG_TO_RAD = Math.PI / 180;

/** Radians to degrees. */
export const RAD_TO_DEG = 180 / Math.PI;

/** Length of one FITS header card (keyword, value and comment) in characters. */
export const FITS_CARD_LENGTH = 80;

/** Length of the keyword field at the start of a FITS card. */
export const FITS_KEYWORD_LENGTH = 8;

/**
 * Keywords a sky to pixel projection cannot do without. A header missing any
 * of them (or holding a non-numeric value) is not a usable plate solution.
 */
export const WCS_REQUIRED_KEYWORDS = Object.freeze([
  "CRVAL1",
  "CRVAL2",
  "CRPIX1",
  "CRPIX2",
  "CD1_1",
  "CD1_2",
  "CD2_1",
  "CD2_2",
  "IMAGEW",
  "IMAGEH",
]);

/**
 * Matches one inverse SIP coefficient keyword: `AP_p_q` corrects the pixel
 * offset along X, `BP_p_q` the one along Y.
 */
export const INVERSE_SIP_KEYWORD_RE = /^(AP|BP)_(\d+)_(\d+)$/;

/**
 * Smallest cosine of the angle between a sky position and the reference point
 * for which the gnomonic projection is still evaluated. At 90 degrees the
 * cosine is zero in theory and a rounding residue in practice, and the
 * projection runs off to infinity, so positions that close to the horizon of
 * the tangent plane are treated as not projectable.
 */
export const TANGENT_PLANE_MIN_COSINE = 1e-9;
