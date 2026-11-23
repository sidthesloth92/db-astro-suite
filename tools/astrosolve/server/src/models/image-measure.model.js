/**
 * Models of the image measurement step: after the plate solve the server
 * looks at the uploaded picture at each catalogued position and reports
 * whether light is really there.
 */

/**
 * What the picture says about one measured object. An object that could not
 * be measured (too large, under a catalogued star, at the edge) has no
 * visibility at all, so it is neither confirmed nor rejected.
 *
 * @typedef {Object} ObjectVisibility
 * @property {number | null} snr - Excess brightness over the local sky in units of its
 *   noise, for whichever test stands out most against its threshold (the
 *   median of the catalogued aperture, the median of the core, or the mean
 *   of the core for a centred star-like object). The type allows null for
 *   compatibility; every measured object has a number
 * @property {boolean} confirmed - Whether the excess is above the empty-sky
 *   threshold of this picture
 */

/**
 * The empty-sky threshold found for one aperture radius.
 *
 * @typedef {Object} SkyThreshold
 * @property {number} radiusPx - Aperture radius the threshold applies to (working pixels)
 * @property {number} threshold - Signal-to-noise an object must exceed to be confirmed
 * @property {number} samples - Random positions that gave a measurement
 */

/**
 * The picture a measurement runs on: a greyscale copy of the upload at the
 * working size, with the pixels that belong to catalogued stars masked out.
 *
 * @typedef {Object} MeasureImage
 * @property {Float32Array} data - Grey level per pixel, row by row from the top
 * @property {Uint8Array} mask - 1 where a pixel is covered by a star, else 0
 * @property {number} width - Width in working pixels
 * @property {number} height - Height in working pixels
 */

/**
 * A catalogued star to mask, in working pixel coordinates (the centre of the
 * first pixel is 0, 0).
 *
 * @typedef {Object} MaskStar
 * @property {number} x
 * @property {number} y
 * @property {number} magnitude
 */

/**
 * A catalogued object to measure, in working pixel coordinates.
 *
 * @typedef {Object} MeasureTarget
 * @property {number} x
 * @property {number} y
 * @property {number | null} sizeArcmin - Angular size, null when unknown
 */

/**
 * The job handed to the measurement worker. Positions are fractions of the
 * picture so the job does not depend on the working size; the typed arrays
 * hold three numbers per entry.
 *
 * @typedef {Object} MeasureJob
 * @property {Uint8Array} pixels - Decoded picture, 8 bits per channel, row by row
 * @property {number} width - Width of the decoded picture (working pixels)
 * @property {number} height - Height of the decoded picture (working pixels)
 * @property {number} channels - Channels per pixel in `pixels` (1 to 4)
 * @property {number} arcsecPerPixel - Pixel scale of the decoded picture
 * @property {Float64Array} stars - x fraction, y fraction, magnitude per star
 * @property {Float64Array} targets - x fraction, y fraction, size in arcminutes
 *   (NaN when unknown) per object
 * @property {number} seed - Seed of the random empty-sky positions
 */

/**
 * What the measurement worker sends back.
 *
 * @typedef {Object} MeasureJobResult
 * @property {(ObjectVisibility | null)[]} visibilities - One entry per target, in
 *   job order; null for a target that was not measured
 * @property {SkyThreshold[]} thresholds - Empty-sky threshold of the median
 *   statistic per aperture radius
 * @property {number} compactThreshold - Empty-sky threshold of the mean of
 *   the core, used by the compact-source test
 * @property {number} maskedFraction - Share of the picture covered by the star mask
 */

/**
 * How the measurement step of one solve ended.
 */
export const MeasurementStatus = Object.freeze({
  /** The picture was measured. */
  MEASURED: "measured",
  /** The picture could not be read, so nothing was measured. */
  SKIPPED: "skipped",
  /** The measurement raised an error. */
  FAILED: "failed",
  /** The measurement ran out of time and was stopped. */
  TIMEOUT: "timeout",
  /** The measurement is switched off in the configuration. */
  DISABLED: "disabled",
});

/**
 * The summary of the measurement step that goes into the solve response as
 * `details.measurement`.
 */
export class MeasurementSummary {
  /**
   * @param {string} status - One of {@link MeasurementStatus}
   * @param {number} durationMs - Wall-clock time the step took (milliseconds)
   * @param {number} [measured=0] - Objects that were measured
   * @param {number} [confirmed=0] - Measured objects found in the picture
   */
  constructor(status, durationMs, measured = 0, confirmed = 0) {
    this.status = status;
    this.durationMs = durationMs;
    this.measured = measured;
    this.confirmed = confirmed;
  }
}

/**
 * The full outcome of the measurement step, as the solve service receives it.
 */
export class MeasurementOutcome {
  /**
   * @param {MeasurementSummary} summary - Public summary of the step
   * @param {(ObjectVisibility | null)[]} visibilities - One entry per object handed
   *   in, in the same order; null for an object that was not measured
   * @param {Object} diagnostics - Server-side context for logs and analytics
   *   (working size, thresholds, timings, error message)
   */
  constructor(summary, visibilities, diagnostics) {
    this.summary = summary;
    this.visibilities = visibilities;
    this.diagnostics = diagnostics;
  }
}
