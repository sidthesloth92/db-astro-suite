/**
 * Builds WCS header text for tests, in the form solve-field writes it.
 */

/** Length of one FITS header card. */
const CARD_LENGTH = 80;

/**
 * Builds a header from keyword values: one 80-character card per keyword, no
 * separator, closed by an END card.
 *
 * @param {Record<string, number | string>} keywords - Values by keyword; a
 *   string value is written as given (quote it for a FITS string)
 * @returns {string}
 */
export function buildWcsHeader(keywords) {
  return Object.entries(keywords)
    .map(([keyword, value]) =>
      `${keyword.padEnd(8)}= ${String(value).padStart(20)} / comment`.padEnd(CARD_LENGTH),
    )
    .join("")
    .concat("END".padEnd(CARD_LENGTH));
}

/**
 * Header of a plain TAN solve for a picture with north up and east left,
 * centred on a sky position.
 *
 * @param {Object} options
 * @param {number} options.width - Picture width (pixels)
 * @param {number} options.height - Picture height (pixels)
 * @param {number} options.arcsecPerPixel - Pixel scale
 * @param {number} [options.ra=10] - RA of the picture centre (degrees)
 * @param {number} [options.dec=0] - Dec of the picture centre (degrees)
 * @returns {string}
 */
export function buildCentredTanHeader({ width, height, arcsecPerPixel, ra = 10, dec = 0 }) {
  const degPerPixel = arcsecPerPixel / 3600;
  return buildWcsHeader({
    CTYPE1: "'RA---TAN'",
    CTYPE2: "'DEC--TAN'",
    CRVAL1: ra,
    CRVAL2: dec,
    CRPIX1: width / 2 + 0.5,
    CRPIX2: height / 2 + 0.5,
    CD1_1: -degPerPixel,
    CD1_2: 0,
    CD2_1: 0,
    CD2_2: -degPerPixel,
    IMAGEW: width,
    IMAGEH: height,
  });
}
