/**
 * The plate solution of one picture, as parsed from the WCS header that
 * solve-field writes: a gnomonic (TAN) projection around a reference point,
 * a linear CD matrix, and the optional SIP distortion polynomials.
 */

/**
 * One term of a SIP polynomial: `value * U^p * V^q`.
 *
 * @typedef {Object} SipTerm
 * @property {number} p - Power of U (pixel offset from CRPIX1)
 * @property {number} q - Power of V (pixel offset from CRPIX2)
 * @property {number} value - Coefficient
 */

/**
 * The keyword values a sky to pixel projection needs.
 *
 * @typedef {Object} WcsSolutionFields
 * @property {number} crval1 - RA of the reference point (degrees)
 * @property {number} crval2 - Dec of the reference point (degrees)
 * @property {number} crpix1 - X of the reference pixel (FITS convention, first pixel centre is 1)
 * @property {number} crpix2 - Y of the reference pixel (FITS convention)
 * @property {number} cd11 - CD1_1 (degrees per pixel)
 * @property {number} cd12 - CD1_2 (degrees per pixel)
 * @property {number} cd21 - CD2_1 (degrees per pixel)
 * @property {number} cd22 - CD2_2 (degrees per pixel)
 * @property {number} imageWidth - IMAGEW, width of the solved picture (pixels)
 * @property {number} imageHeight - IMAGEH, height of the solved picture (pixels)
 * @property {SipTerm[]} [inverseSipX] - AP_p_q terms (sky to pixel correction of U)
 * @property {SipTerm[]} [inverseSipY] - BP_p_q terms (sky to pixel correction of V)
 */

/**
 * Where a sky position falls in the solved picture, as fractions of its width
 * and height. (0, 0) is the top-left corner, (1, 1) the bottom-right one and
 * y grows downward. A position outside the picture has a value below 0 or
 * above 1.
 *
 * @typedef {Object} ImagePosition
 * @property {number} x - Fraction of the image width
 * @property {number} y - Fraction of the image height
 */

/**
 * An immutable plate solution. Build it with `parseWcsHeader`.
 */
export class WcsSolution {
  /**
   * @param {WcsSolutionFields} fields
   */
  constructor(fields) {
    this.crval1 = fields.crval1;
    this.crval2 = fields.crval2;
    this.crpix1 = fields.crpix1;
    this.crpix2 = fields.crpix2;
    this.cd11 = fields.cd11;
    this.cd12 = fields.cd12;
    this.cd21 = fields.cd21;
    this.cd22 = fields.cd22;
    this.imageWidth = fields.imageWidth;
    this.imageHeight = fields.imageHeight;
    this.inverseSipX = Object.freeze([...(fields.inverseSipX ?? [])]);
    this.inverseSipY = Object.freeze([...(fields.inverseSipY ?? [])]);
    Object.freeze(this);
  }

  /**
   * Determinant of the CD matrix (square degrees per square pixel). Its sign
   * is the parity of the picture; zero means the matrix cannot be inverted.
   *
   * @returns {number}
   */
  get cdDeterminant() {
    return this.cd11 * this.cd22 - this.cd12 * this.cd21;
  }

  /**
   * Pixel scale of the solved picture in arcseconds per pixel.
   *
   * @returns {number}
   */
  get arcsecPerPixel() {
    return Math.sqrt(Math.abs(this.cdDeterminant)) * 3600;
  }
}
