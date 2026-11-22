/**
 * Constants of the image measurement step ("is this catalogued galaxy really
 * in the uploaded picture?"). The values come from a prototype that confirmed
 * ten of ten known small galaxies on a real frame while keeping fewer than
 * one in a hundred random empty positions. Change them only with a new check
 * on real frames.
 */

/**
 * Long side of the working image in pixels. A larger upload is reduced to
 * this size while it is decoded; a smaller one is never enlarged. Every pixel
 * position and radius of the measurement is in this working image.
 */
export const MEASURE_WORKING_MAX_SIDE_PX = 2500;

/**
 * Object kinds (see `classifyType`) that are measured. Stars are masked
 * instead, and nebulae, clusters and everything else are shown as before.
 */
export const MEASURED_KINDS = Object.freeze(["galaxies", "quasars"]);

/** Object kind (see `classifyType`) whose rows are masked before measuring. */
export const MASKED_KIND = "stars";

/**
 * Star mask: a disc around every catalogued star with a magnitude, so a
 * foreground star cannot pass for a galaxy. The radius grows with brightness:
 * `(BASE_ARCSEC + ARCSEC_PER_MAGNITUDE * (REFERENCE_MAGNITUDE - magnitude))`
 * arcseconds, converted to working pixels and clamped.
 */
export const STAR_MASK = Object.freeze({
  BASE_ARCSEC: 4.5,
  ARCSEC_PER_MAGNITUDE: 3.2,
  REFERENCE_MAGNITUDE: 17.5,
  MIN_RADIUS_PX: 2.5,
  MAX_RADIUS_PX: 60,
});

/**
 * Aperture statistic: mean brightness inside the aperture against the median
 * of a surrounding annulus, in units of the annulus noise.
 */
export const APERTURE = Object.freeze({
  /** Smallest aperture radius (working pixels); also used when the size is unknown. */
  MIN_RADIUS_PX: 3,
  /**
   * Largest aperture radius (working pixels). An object that needs a larger
   * one (more than 32 px across) is not measured.
   */
  MAX_RADIUS_PX: 16,
  /** Unmasked aperture pixels needed for a measurement. */
  MIN_PIXELS: 6,
  /** Inner annulus radius is `INNER_SCALE * r + INNER_OFFSET_PX`. */
  ANNULUS_INNER_SCALE: 1.6,
  ANNULUS_INNER_OFFSET_PX: 2,
  /** Outer annulus radius is `OUTER_SCALE * r + OUTER_OFFSET_PX`. */
  ANNULUS_OUTER_SCALE: 2.6,
  ANNULUS_OUTER_OFFSET_PX: 7,
  /** Unmasked annulus pixels needed for a measurement. */
  ANNULUS_MIN_PIXELS: 20,
  /** Turns a median absolute deviation into a standard deviation. */
  MAD_TO_SIGMA: 1.4826,
  /** Lower bound of the noise estimate (grey levels), for flat 8-bit sky. */
  SIGMA_FLOOR: 0.6,
  /**
   * Pixels that carry one independent noise sample. Stretched, denoised JPEGs
   * have correlated noise, so the aperture mean does not improve with the
   * full square root of its pixel count.
   */
  PIXELS_PER_INDEPENDENT_SAMPLE: 9,
});

/**
 * Empty-sky threshold: the same statistic at random positions of the picture
 * itself. An object is confirmed when it exceeds the given percentile of that
 * distribution for the aperture radius nearest to its own.
 */
export const EMPTY_SKY = Object.freeze({
  /** Aperture radii (working pixels) a threshold is derived for. */
  RADII_PX: Object.freeze([4, 8, 14]),
  /** Random positions evaluated per radius. */
  POSITIONS_PER_RADIUS: 2000,
  /** Distance the random positions keep from the picture edges (working pixels). */
  EDGE_MARGIN_PX: 30,
  /** Percentile of the empty-sky distribution used as the threshold. */
  PERCENTILE: 99,
  /** Lower bound of the threshold. */
  THRESHOLD_FLOOR: 3.0,
  /** Seed of the random positions, fixed so a picture always gives the same result. */
  SEED: 20261122,
});

/** Decimals kept for the signal-to-noise value sent in the response. */
export const SNR_DECIMALS = 2;

/** Location of the worker thread script that runs one measurement job. */
export const MEASURE_WORKER_URL = new URL("../workers/image-measure.worker.js", import.meta.url);
