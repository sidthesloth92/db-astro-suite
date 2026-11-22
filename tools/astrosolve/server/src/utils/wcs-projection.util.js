/**
 * Sky to pixel projection with the plate solution solve-field returns.
 *
 * The header is a TAN (gnomonic) projection with a CD matrix and, when the
 * solver fitted distortion, SIP polynomials. Only the inverse polynomials
 * (AP, BP) are needed to go from the sky to the picture.
 */

import { WcsSolution } from "../models/wcs-solution.model.js";
import {
  DEG_TO_RAD,
  FITS_CARD_LENGTH,
  FITS_KEYWORD_LENGTH,
  INVERSE_SIP_KEYWORD_RE,
  RAD_TO_DEG,
  TANGENT_PLANE_MIN_COSINE,
  WCS_REQUIRED_KEYWORDS,
} from "../constants/wcs.constants.js";

/** @typedef {import("../models/wcs-solution.model.js").SipTerm} SipTerm */
/** @typedef {import("../models/wcs-solution.model.js").ImagePosition} ImagePosition */

/**
 * Splits header text into cards. solve-field writes fixed 80-character cards
 * with no separator; a header that went through a text tool has one card per
 * line instead. Both are accepted.
 *
 * @param {string} headerText
 * @returns {string[]}
 */
function splitCards(headerText) {
  if (/[\r\n]/.test(headerText)) return headerText.split(/\r?\n/);
  const cards = [];
  for (let i = 0; i < headerText.length; i += FITS_CARD_LENGTH) {
    cards.push(headerText.slice(i, i + FITS_CARD_LENGTH));
  }
  return cards;
}

/**
 * Reads the numeric value of every `KEYWORD = value / comment` card. Cards
 * without a value (COMMENT, HISTORY, END) and non-numeric values (strings,
 * the logical T/F) are skipped. The first occurrence of a keyword wins.
 *
 * @param {string} headerText
 * @returns {Map<string, number>}
 */
function readNumericCards(headerText) {
  const values = new Map();
  for (const card of splitCards(headerText)) {
    const equalsAt = card.indexOf("=");
    if (equalsAt < 1 || equalsAt > FITS_KEYWORD_LENGTH) continue;
    const keyword = card.slice(0, equalsAt).trim();
    if (!keyword || values.has(keyword)) continue;
    const raw = card.slice(equalsAt + 1).split("/")[0].trim();
    if (raw === "" || raw.startsWith("'")) continue;
    // FITS allows a Fortran style "D" exponent.
    const value = Number(raw.replace(/[dD]/, "E"));
    if (Number.isFinite(value)) values.set(keyword, value);
  }
  return values;
}

/**
 * Collects the inverse SIP terms of one axis, leaving out zero coefficients.
 *
 * @param {Map<string, number>} values - Numeric cards of the header
 * @param {"AP" | "BP"} axis
 * @returns {SipTerm[]}
 */
function readInverseSip(values, axis) {
  const terms = [];
  for (const [keyword, value] of values) {
    const match = INVERSE_SIP_KEYWORD_RE.exec(keyword);
    if (!match || match[1] !== axis || value === 0) continue;
    terms.push({ p: Number(match[2]), q: Number(match[3]), value });
  }
  return terms;
}

/**
 * Evaluates a SIP polynomial at a pixel offset.
 *
 * @param {ReadonlyArray<SipTerm>} terms
 * @param {number} u - Offset from the reference pixel along X
 * @param {number} v - Offset from the reference pixel along Y
 * @returns {number}
 */
function evaluateSip(terms, u, v) {
  let sum = 0;
  for (const term of terms) sum += term.value * u ** term.p * v ** term.q;
  return sum;
}

/**
 * Parses the WCS header text of a solve (the `metadata.wcs` of a solve
 * response) into a plate solution.
 *
 * @param {string | null | undefined} headerText - FITS header cards
 * @returns {WcsSolution | null} The solution, or null when the text is not a
 *   usable plate solution (a required keyword is missing, the picture size is
 *   not positive, or the CD matrix cannot be inverted)
 */
export function parseWcsHeader(headerText) {
  if (typeof headerText !== "string" || headerText.length === 0) return null;
  const values = readNumericCards(headerText);
  if (WCS_REQUIRED_KEYWORDS.some((keyword) => !values.has(keyword))) return null;

  const solution = new WcsSolution({
    crval1: values.get("CRVAL1"),
    crval2: values.get("CRVAL2"),
    crpix1: values.get("CRPIX1"),
    crpix2: values.get("CRPIX2"),
    cd11: values.get("CD1_1"),
    cd12: values.get("CD1_2"),
    cd21: values.get("CD2_1"),
    cd22: values.get("CD2_2"),
    imageWidth: values.get("IMAGEW"),
    imageHeight: values.get("IMAGEH"),
    inverseSipX: readInverseSip(values, "AP"),
    inverseSipY: readInverseSip(values, "BP"),
  });
  if (solution.imageWidth <= 0 || solution.imageHeight <= 0) return null;
  if (solution.cdDeterminant === 0) return null;
  return solution;
}

/**
 * Projects a sky position onto the solved picture, in FITS pixel coordinates
 * (the centre of the first pixel is 1,1; rows are numbered from the top for
 * JPEG and PNG input).
 *
 * @param {WcsSolution} wcs
 * @param {number} raDeg - Right ascension (degrees)
 * @param {number} decDeg - Declination (degrees)
 * @returns {{ pixelX: number, pixelY: number } | null} Null when the position
 *   is on or behind the tangent plane (90 degrees or more from the reference
 *   point), where the projection is not defined
 */
export function skyToPixel(wcs, raDeg, decDeg) {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const ra0 = wcs.crval1 * DEG_TO_RAD;
  const dec0 = wcs.crval2 * DEG_TO_RAD;
  const deltaRa = ra - ra0;

  const cosC =
    Math.sin(dec0) * Math.sin(dec) +
    Math.cos(dec0) * Math.cos(dec) * Math.cos(deltaRa);
  if (!(cosC > TANGENT_PLANE_MIN_COSINE)) return null;

  // Gnomonic projection to intermediate world coordinates (degrees).
  const xi = ((Math.cos(dec) * Math.sin(deltaRa)) / cosC) * RAD_TO_DEG;
  const eta =
    ((Math.cos(dec0) * Math.sin(dec) -
      Math.sin(dec0) * Math.cos(dec) * Math.cos(deltaRa)) /
      cosC) *
    RAD_TO_DEG;

  // Inverse CD matrix to the linear pixel offsets (U, V).
  const det = wcs.cdDeterminant;
  const bigU = (wcs.cd22 * xi - wcs.cd12 * eta) / det;
  const bigV = (-wcs.cd21 * xi + wcs.cd11 * eta) / det;

  // Inverse SIP distortion; a no-op for a plain TAN solution.
  const u = bigU + evaluateSip(wcs.inverseSipX, bigU, bigV);
  const v = bigV + evaluateSip(wcs.inverseSipY, bigU, bigV);

  return { pixelX: wcs.crpix1 + u, pixelY: wcs.crpix2 + v };
}

/**
 * Projects a sky position onto the solved picture as fractions of its width
 * and height: (0, 0) is the top-left corner, (1, 1) the bottom-right one, and
 * y grows downward. A position outside the picture gives a value below 0 or
 * above 1.
 *
 * @param {WcsSolution} wcs
 * @param {number} raDeg - Right ascension (degrees)
 * @param {number} decDeg - Declination (degrees)
 * @returns {ImagePosition | null} Null when the position cannot be projected
 */
export function skyToImageFraction(wcs, raDeg, decDeg) {
  const pixel = skyToPixel(wcs, raDeg, decDeg);
  if (!pixel) return null;
  return {
    x: (pixel.pixelX - 0.5) / wcs.imageWidth,
    y: (pixel.pixelY - 0.5) / wcs.imageHeight,
  };
}
