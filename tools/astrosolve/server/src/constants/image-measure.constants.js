/**
 * Constants of the image measurement step ("is this catalogued galaxy really
 * in the uploaded picture?"). The values were settled on real frames, against
 * the verdicts of a prototype that could mask stars far fainter than the
 * local catalogue holds: the rule below confirms the galaxies that prototype
 * confirmed while passing fewer than two in a hundred positions of truly
 * empty sky. Change them only with a new check on real frames.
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
 * Aperture statistic: median brightness inside the aperture against the
 * median of a surrounding annulus, in units of the noise of that median.
 * A faint star covers a minority of an aperture, so it barely moves the
 * median; the light of a galaxy does.
 */
export const APERTURE = Object.freeze({
  /** Smallest aperture radius (working pixels); also used when the size is unknown. */
  MIN_RADIUS_PX: 3,
  /**
   * Largest aperture radius (working pixels). A larger object is measured
   * with this aperture on its centre and the annulus outside its own radius.
   */
  MAX_RADIUS_PX: 16,
  /**
   * Largest catalogued radius (working pixels) that is still measured, that
   * is objects up to 120 px across. Anything larger (the main galaxy of a
   * frame) is not measured.
   */
  MAX_OBJECT_RADIUS_PX: 60,
  /**
   * Radius (working pixels) of the core aperture. Every object is measured a
   * second time with this small aperture on its catalogued position: the
   * visible part of a faint galaxy is usually much smaller than its
   * catalogued size, and a star that happens to lie elsewhere in the
   * catalogued aperture does not reach the core.
   */
  CORE_RADIUS_PX: 3,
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
   * have correlated noise, so the aperture estimate does not improve with the
   * full square root of its pixel count.
   */
  PIXELS_PER_INDEPENDENT_SAMPLE: 9,
  /**
   * Noise of a median relative to the noise of a mean of the same sample
   * (the square root of pi over 2, for normally distributed noise).
   */
  MEDIAN_NOISE_FACTOR: 1.2533,
});

/**
 * Estimators of the brightness inside an aperture. The median is the one a
 * faint star in the aperture cannot move; the mean is the one that responds
 * to a source narrower than the aperture.
 */
export const APERTURE_ESTIMATOR = Object.freeze({
  MEDIAN: "median",
  MEAN: "mean",
});

/**
 * Compact-source test, for star-like objects (quasars, compact galaxies)
 * that are narrower than the core aperture and so leave its median where it
 * was: the mean of the core has to stand out, and the light has to be centred
 * on the catalogued position. "Centred" means the brightest pixel of the
 * core, after smoothing over 3 x 3 pixels, lies within a tolerance of the
 * position: the larger of a pixel distance (the grid itself blurs a position
 * by about half a pixel) and an angle (plate solutions of finely sampled
 * pictures are typically off by one to two arcseconds). A faint star
 * elsewhere in the core does not pass.
 */
export const COMPACT_SOURCE = Object.freeze({
  MAX_PEAK_OFFSET_PX: 1.5,
  MAX_PEAK_OFFSET_ARCSEC: 2.5,
});

/**
 * A catalogued star on top of an object makes its aperture unusable: the
 * object is then not measured at all (it is neither confirmed nor rejected).
 * That is the case when the centre of the object is masked, or when a masked
 * star lies within `max(MIN_DISTANCE_PX, APERTURE_FRACTION * aperture radius)`
 * of it. A bright quasar or a compact galaxy that the star catalogue also
 * lists must not be reported as missing from the picture.
 */
export const STAR_ON_OBJECT = Object.freeze({
  MIN_DISTANCE_PX: 2,
  APERTURE_FRACTION: 0.5,
});

/**
 * Empty-sky threshold: the same statistic at random positions of the picture
 * itself. The threshold of an aperture radius is taken from the bulk of that
 * distribution, its median plus a multiple of its robust spread, so the
 * random positions that happen to hold a star or a piece of nebula (the tail)
 * do not raise it. An object is confirmed when it exceeds the threshold of
 * the radius nearest to its own.
 */
export const EMPTY_SKY = Object.freeze({
  /**
   * Aperture radii (working pixels) a threshold is derived for. The first is
   * the core aperture.
   */
  RADII_PX: Object.freeze([3, 4, 8, 14]),
  /** Random positions evaluated per radius. */
  POSITIONS_PER_RADIUS: 2000,
  /** Distance the random positions keep from the picture edges (working pixels). */
  EDGE_MARGIN_PX: 30,
  /**
   * How many robust standard deviations (scaled median absolute deviations)
   * above the median of the empty-sky distribution the threshold lies.
   */
  SIGMA_MULTIPLIER: 4,
  /** Lower bound of the threshold. */
  THRESHOLD_FLOOR: 3.0,
  /** Seed of the random positions, fixed so a picture always gives the same result. */
  SEED: 20261122,
});

/**
 * Point-source check of galaxy candidates. A galaxy catalogue holds many
 * rows that are really faint stars (GLADE+ rows matched from WISE and
 * SuperCOSMOS in dense star fields, cluster stars around a globular
 * cluster), and a star passes every light test. So the light of a galaxy
 * candidate is compared with the stars of the same picture: the "stellar
 * locus" is the size of a star as a function of its peak height, read from
 * the sources detected in the picture (in most frames the bulk of them are
 * stars; the locus is only used when it is tight, see MAX_RELATIVE_SCATTER).
 * Sizes are half-maximum radii in working pixels.
 */
export const POINT_SOURCE = Object.freeze({
  /**
   * The light of a galaxy candidate counts as extended when its size is at
   * least this many stellar scatters above the stellar size at its peak
   * height. Below that it looks like a star.
   */
  MIN_EXTENT_SIGMA: 2,
  /** Detection threshold of a smoothed local maximum, in background scatters. */
  DETECTION_SIGMA: 5,
  /** Cell size (working pixels) of the coarse background used for detection. */
  BACKGROUND_CELL_PX: 64,
  /** Floor of the background scatter (grey levels). */
  BACKGROUND_SIGMA_FLOOR: 0.3,
  /** Distance detected sources keep from the edges (working pixels). */
  EDGE_MARGIN_PX: 16,
  /** Half-width of the neighbourhood a detected source must be the maximum of. */
  PEAK_NEIGHBOURHOOD_PX: 2,
  /** At most this many detected sources are measured to build the locus. */
  MAX_LOCUS_SOURCES: 2000,
  /** Sky annulus of a source size measurement (working pixels). */
  SKY_INNER_PX: 7,
  SKY_OUTER_PX: 15,
  /** Unmasked sky pixels needed for a source size measurement. */
  SKY_MIN_PIXELS: 20,
  /** A source whose brightest pixel reaches this grey level is clipped and left out of the locus. */
  SATURATION_GREY: 254,
  /** Peak heights (grey levels above the sky) covered by the locus, and its bin width in decades. */
  MIN_PEAK: 2,
  MAX_PEAK: 260,
  BIN_DECADES: 0.15,
  /** Sources a peak-height bin needs to give a stellar size. */
  MIN_SOURCES_PER_BIN: 15,
  /**
   * Quantiles of the sizes in a bin from which the stellar size and scatter
   * are read. Stars are the most compact sources, so the lower part of the
   * distribution is theirs: for a normal distribution the 10th and 30th
   * percentiles lie 1.2816 and 0.5244 scatters below the centre.
   */
  LOWER_QUANTILE: 0.1,
  UPPER_QUANTILE: 0.3,
  LOWER_QUANTILE_Z: 1.2816,
  UPPER_QUANTILE_Z: 0.5244,
  /** Floor of the stellar scatter (working pixels). */
  MIN_SCATTER_PX: 0.03,
  /**
   * The locus is trusted when the median of scatter / size over its bins
   * with peak heights in [RELIABLE_MIN_PEAK, RELIABLE_MAX_PEAK] is below
   * MAX_RELATIVE_SCATTER. A frame filled by a galaxy or a nebula has a loose
   * "locus" made of its knots, and the check is then skipped.
   */
  RELIABLE_MIN_PEAK: 15,
  RELIABLE_MAX_PEAK: 130,
  MAX_RELATIVE_SCATTER: 0.2,
});

/**
 * A galaxy candidate inside a globular cluster is almost always a cluster
 * star: inside this many catalogued radii of a globular cluster, a galaxy
 * candidate is confirmed only by extended light.
 */
export const GLOBULAR_CLUSTER = Object.freeze({
  TYPES: Object.freeze(["GlC", "GCl"]),
  REACH_RADII: 2,
});

/**
 * What a measurement target is, packed as bits into the job.
 */
export const TARGET_TRAIT = Object.freeze({
  /** A quasar: star-like by nature, so it keeps the compact-source test. */
  QUASAR: 1,
  /** The catalogue could not rule out that the row is a star (catalogue flag "unverified"). */
  UNVERIFIED: 2,
});

/** Numbers per entry in the packed arrays of a measurement job. */
export const JOB_STRIDE = Object.freeze({
  /** x fraction, y fraction, magnitude */
  STARS: 3,
  /** x fraction, y fraction, size in arcminutes (NaN when unknown), TARGET_TRAIT bits */
  TARGETS: 4,
  /** x fraction, y fraction, size in arcminutes */
  GLOBULARS: 3,
});

/** Decimals kept for the signal-to-noise value sent in the response. */
export const SNR_DECIMALS = 2;

/** Location of the worker thread script that runs one measurement job. */
export const MEASURE_WORKER_URL = new URL("../workers/image-measure.worker.js", import.meta.url);
