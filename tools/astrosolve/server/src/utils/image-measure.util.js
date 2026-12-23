/**
 * Numeric core of the image measurement ("is this catalogued galaxy really in
 * the picture?"). Everything here is pure and synchronous and works on a
 * greyscale picture held in a `Float32Array`, so it can be tested with
 * synthetic images and run inside a worker thread.
 *
 * The method: mask the catalogued stars, then compare the median brightness
 * in an aperture at each object position with the median of a surrounding
 * annulus, in units of the noise of that median. A median is used because the
 * local catalogue only knows the brighter stars: a fainter star that happens
 * to lie in an aperture covers a minority of its pixels and barely moves the
 * median, while the light of a galaxy does. Each object is measured on its
 * catalogued aperture and on a small core at its centre, and is confirmed
 * when either stands out. A star-like object narrower than the core is
 * caught by the mean of the core instead, provided its light is centred on
 * the catalogued position. The same statistics at random positions of the
 * picture give the level empty sky reaches.
 */

import {
  APERTURE,
  APERTURE_ESTIMATOR,
  COMPACT_SOURCE,
  EMPTY_SKY,
  GLOBULAR_CLUSTER,
  JOB_STRIDE,
  POINT_SOURCE,
  STAR_MASK,
  STAR_ON_OBJECT,
  TARGET_TRAIT,
} from "../constants/image-measure.constants.js";
import { medianInPlace, percentile } from "./order-statistics.util.js";
import { createSeededRandom } from "./seeded-random.util.js";
import { buildStellarLocus, lightExtentSigma } from "./stellar-locus.util.js";

/** @typedef {import("../models/image-measure.model.js").MaskStar} MaskStar */
/** @typedef {import("../models/image-measure.model.js").MeasureImage} MeasureImage */
/** @typedef {import("../models/image-measure.model.js").MeasureJob} MeasureJob */
/** @typedef {import("../models/image-measure.model.js").MeasureJobResult} MeasureJobResult */
/** @typedef {import("../models/image-measure.model.js").MeasureTarget} MeasureTarget */
/** @typedef {import("../models/image-measure.model.js").ObjectVisibility} ObjectVisibility */
/** @typedef {import("../models/image-measure.model.js").SkyThreshold} SkyThreshold */
/** @typedef {import("../models/image-measure.model.js").GlobularCluster} GlobularCluster */
/** @typedef {import("../models/image-measure.model.js").StellarLocus} StellarLocus */

/**
 * Measures the statistic at one position.
 *
 * @callback ApertureMeter
 * @param {number} x - Centre along X (working pixels, first pixel centre is 0)
 * @param {number} y - Centre along Y (working pixels)
 * @param {number} radiusPx - Aperture radius; raised to the minimum radius if smaller
 * @param {number} [backgroundRadiusPx] - Radius the annulus is placed around;
 *   the aperture radius unless the object is larger than its aperture
 * @returns {number | null} The signal-to-noise of the aperture against its
 *   annulus, or null when too few unmasked pixels are left to measure
 */

/**
 * Limits a value to a range.
 *
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * Turns decoded 8-bit pixels into a greyscale picture: the mean of red, green
 * and blue. A picture with one or two channels (grey, grey with alpha) uses
 * its first channel; an alpha channel is ignored.
 *
 * @param {Uint8Array} pixels - Interleaved channels, row by row from the top
 * @param {number} width
 * @param {number} height
 * @param {number} channels - Channels per pixel, 1 to 4
 * @returns {Float32Array} One grey level (0 to 255) per pixel
 */
export function toGreyscale(pixels, width, height, channels) {
  const count = width * height;
  const grey = new Float32Array(count);
  if (channels >= 3) {
    for (let i = 0, p = 0; i < count; i += 1, p += channels) {
      grey[i] = (pixels[p] + pixels[p + 1] + pixels[p + 2]) / 3;
    }
  } else {
    for (let i = 0, p = 0; i < count; i += 1, p += channels) {
      grey[i] = pixels[p];
    }
  }
  return grey;
}

/**
 * Radius of the mask disc of a star, in working pixels. It grows with the
 * brightness of the star and is clamped at both ends.
 *
 * @param {number} magnitude
 * @param {number} arcsecPerPixel - Pixel scale of the working image
 * @returns {number}
 */
export function starMaskRadiusPx(magnitude, arcsecPerPixel) {
  const radiusArcsec =
    STAR_MASK.BASE_ARCSEC +
    STAR_MASK.ARCSEC_PER_MAGNITUDE * (STAR_MASK.REFERENCE_MAGNITUDE - magnitude);
  return clamp(
    radiusArcsec / arcsecPerPixel,
    STAR_MASK.MIN_RADIUS_PX,
    STAR_MASK.MAX_RADIUS_PX,
  );
}

/**
 * Builds the star mask of a picture: a disc around every star that has a
 * magnitude. Stars without one, and discs that fall outside the picture, are
 * left out.
 *
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<MaskStar>} stars
 * @param {number} arcsecPerPixel - Pixel scale of the working image
 * @returns {Uint8Array} 1 where a pixel is covered by a star, else 0
 */
export function buildStarMask(width, height, stars, arcsecPerPixel) {
  const mask = new Uint8Array(width * height);
  for (const star of stars) {
    if (!Number.isFinite(star.magnitude) || !Number.isFinite(star.x) || !Number.isFinite(star.y)) {
      continue;
    }
    const radius = starMaskRadiusPx(star.magnitude, arcsecPerPixel);
    const x0 = Math.max(0, Math.ceil(star.x - radius));
    const x1 = Math.min(width - 1, Math.floor(star.x + radius));
    const y0 = Math.max(0, Math.ceil(star.y - radius));
    const y1 = Math.min(height - 1, Math.floor(star.y + radius));
    const radiusSquared = radius * radius;
    for (let py = y0; py <= y1; py += 1) {
      const dy = py - star.y;
      const row = py * width;
      for (let px = x0; px <= x1; px += 1) {
        const dx = px - star.x;
        if (dx * dx + dy * dy <= radiusSquared) mask[row + px] = 1;
      }
    }
  }
  return mask;
}

/**
 * Creates the function that measures the aperture statistic on one picture.
 * The returned meter owns scratch buffers for the aperture and annulus
 * pixels, so it must not be shared between threads.
 *
 * The statistic at (x, y) with aperture radius r and background radius b
 * (b is r unless the object is larger than its aperture):
 *  - aperture: unmasked pixels within r of the centre;
 *  - annulus: unmasked pixels between `1.6 b + 2` and `2.6 b + 7`;
 *  - sky is the median of the annulus, sigma its scaled median absolute
 *    deviation (with a floor);
 *  - the result is `(median(aperture) - sky) / (1.2533 sigma / sqrt(n))`,
 *    where n is the number of independent noise samples in the aperture and
 *    1.2533 the noise of a median relative to a mean. With the mean
 *    estimator it is `(mean(aperture) - sky) / (sigma / sqrt(n))`.
 *
 * @param {MeasureImage} image
 * @param {string} [estimator] - One of APERTURE_ESTIMATOR; the median by default
 * @returns {ApertureMeter}
 */
export function createApertureMeter(image, estimator = APERTURE_ESTIMATOR.MEDIAN) {
  const { data, mask, width, height } = image;
  const useMean = estimator === APERTURE_ESTIMATOR.MEAN;
  let annulus = new Float32Array(0);
  let aperture = new Float32Array(0);

  return function measureAt(x, y, radiusPx, backgroundRadiusPx = radiusPx) {
    const radius = Math.max(APERTURE.MIN_RADIUS_PX, radiusPx);
    const background = Math.max(radius, backgroundRadiusPx);
    const inner = APERTURE.ANNULUS_INNER_SCALE * background + APERTURE.ANNULUS_INNER_OFFSET_PX;
    const outer = APERTURE.ANNULUS_OUTER_SCALE * background + APERTURE.ANNULUS_OUTER_OFFSET_PX;
    const x0 = Math.max(0, Math.ceil(x - outer));
    const x1 = Math.min(width - 1, Math.floor(x + outer));
    const y0 = Math.max(0, Math.ceil(y - outer));
    const y1 = Math.min(height - 1, Math.floor(y + outer));
    // Also false for a position that is not a number.
    if (!(x1 >= x0 && y1 >= y0)) return null;

    const capacity = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (annulus.length < capacity) annulus = new Float32Array(capacity);
    const apertureCapacity = (2 * Math.ceil(radius) + 1) ** 2;
    if (aperture.length < apertureCapacity) aperture = new Float32Array(apertureCapacity);

    const radiusSquared = radius * radius;
    const innerSquared = inner * inner;
    const outerSquared = outer * outer;
    let apertureCount = 0;
    let annulusCount = 0;
    for (let py = y0; py <= y1; py += 1) {
      const dy = py - y;
      const dySquared = dy * dy;
      if (dySquared > outerSquared) continue;
      const row = py * width;
      for (let px = x0; px <= x1; px += 1) {
        const dx = px - x;
        const distanceSquared = dx * dx + dySquared;
        if (distanceSquared > outerSquared) continue;
        if (distanceSquared > radiusSquared && distanceSquared < innerSquared) continue;
        const index = row + px;
        if (mask[index] !== 0) continue;
        if (distanceSquared <= radiusSquared) {
          aperture[apertureCount] = data[index];
          apertureCount += 1;
        } else {
          annulus[annulusCount] = data[index];
          annulusCount += 1;
        }
      }
    }
    if (apertureCount < APERTURE.MIN_PIXELS || annulusCount < APERTURE.ANNULUS_MIN_PIXELS) {
      return null;
    }

    const sky = medianInPlace(annulus, annulusCount);
    for (let i = 0; i < annulusCount; i += 1) annulus[i] = Math.abs(annulus[i] - sky);
    const sigma = Math.max(
      APERTURE.SIGMA_FLOOR,
      APERTURE.MAD_TO_SIGMA * medianInPlace(annulus, annulusCount),
    );
    const independentSamples = Math.max(
      1,
      apertureCount / APERTURE.PIXELS_PER_INDEPENDENT_SAMPLE,
    );
    const noise = sigma / Math.sqrt(independentSamples);
    if (useMean) {
      let sum = 0;
      for (let i = 0; i < apertureCount; i += 1) sum += aperture[i];
      return (sum / apertureCount - sky) / noise;
    }
    return (
      (medianInPlace(aperture, apertureCount) - sky) / (APERTURE.MEDIAN_NOISE_FACTOR * noise)
    );
  };
}

/**
 * Distance from a position to the brightest spot near it: the unmasked pixel
 * within `reachPx` whose 3 x 3 neighbourhood has the highest mean. Light that
 * belongs to an object is centred on its catalogued position; a star that
 * merely falls inside the aperture is not.
 *
 * @param {MeasureImage} image
 * @param {number} x - Position along X (working pixels)
 * @param {number} y - Position along Y (working pixels)
 * @param {number} reachPx - Radius searched around the position
 * @returns {number} The distance in pixels, or Infinity when no pixel could be examined
 */
export function brightestSpotOffsetPx(image, x, y, reachPx) {
  const { data, mask, width, height } = image;
  const reachSquared = reachPx * reachPx;
  let best = -Infinity;
  let offsetSquared = Infinity;
  const y0 = Math.max(1, Math.ceil(y - reachPx));
  const y1 = Math.min(height - 2, Math.floor(y + reachPx));
  const x0 = Math.max(1, Math.ceil(x - reachPx));
  const x1 = Math.min(width - 2, Math.floor(x + reachPx));
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const distanceSquared = (px - x) ** 2 + (py - y) ** 2;
      if (distanceSquared > reachSquared || mask[py * width + px] !== 0) continue;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const row = (py + dy) * width + px;
        sum += data[row - 1] + data[row] + data[row + 1];
      }
      if (sum > best) {
        best = sum;
        offsetSquared = distanceSquared;
      }
    }
  }
  return Math.sqrt(offsetSquared);
}

/**
 * Finds what the statistic reaches on empty sky in this picture: it is
 * evaluated at random positions (kept away from the edges) for each reference
 * aperture radius. The threshold of a radius is the median of the values plus
 * a multiple of their robust spread (the scaled median absolute deviation),
 * never below a fixed floor. Taking the bulk of the distribution instead of
 * its upper tail keeps the threshold where empty sky is, however many random
 * positions hold a faint star or a piece of a large galaxy. Positions that
 * give no measurement (under a masked star) are left out.
 *
 * @param {MeasureImage} image
 * @param {ApertureMeter} measureAt - Meter created for the same picture
 * @param {() => number} random - Generator of uniform numbers in [0, 1)
 * @param {ReadonlyArray<number>} [radiiPx] - Aperture radii to derive a
 *   threshold for; the reference radii by default
 * @returns {SkyThreshold[]} One threshold per radius, in the order given
 */
export function emptySkyThresholds(image, measureAt, random, radiiPx = EMPTY_SKY.RADII_PX) {
  const margin = EMPTY_SKY.EDGE_MARGIN_PX;
  const spanX = Math.max(0, image.width - 2 * margin);
  const spanY = Math.max(0, image.height - 2 * margin);
  return radiiPx.map((radiusPx) => {
    const values = new Float64Array(EMPTY_SKY.POSITIONS_PER_RADIUS);
    let samples = 0;
    for (let i = 0; i < EMPTY_SKY.POSITIONS_PER_RADIUS; i += 1) {
      const x = margin + random() * spanX;
      const y = margin + random() * spanY;
      const snr = measureAt(x, y, radiusPx);
      if (snr !== null) {
        values[samples] = snr;
        samples += 1;
      }
    }
    if (samples === 0) {
      return { radiusPx, threshold: EMPTY_SKY.THRESHOLD_FLOOR, samples };
    }
    const sample = values.subarray(0, samples);
    const centre = percentile(sample, 50);
    const spread =
      APERTURE.MAD_TO_SIGMA * percentile(sample.map((value) => Math.abs(value - centre)), 50);
    return {
      radiusPx,
      threshold: Math.max(
        EMPTY_SKY.THRESHOLD_FLOOR,
        centre + EMPTY_SKY.SIGMA_MULTIPLIER * spread,
      ),
      samples,
    };
  });
}

/**
 * Picks the threshold of the reference radius nearest to an aperture radius.
 * Halfway between two reference radii the smaller one is used.
 *
 * @param {ReadonlyArray<SkyThreshold>} thresholds - Smallest radius first
 * @param {number} radiusPx
 * @returns {number}
 */
export function thresholdForRadius(thresholds, radiusPx) {
  let nearest = thresholds[0];
  for (const candidate of thresholds) {
    if (Math.abs(candidate.radiusPx - radiusPx) < Math.abs(nearest.radiusPx - radiusPx)) {
      nearest = candidate;
    }
  }
  return nearest.threshold;
}

/**
 * Radius of an object in working pixels: half its angular size, or the
 * minimum aperture radius when the size is unknown. The value is not clamped
 * at the top, so the caller can clamp the aperture of a large object and tell
 * one that is too large to measure.
 *
 * @param {number | null | undefined} sizeArcmin - Angular size (arcminutes)
 * @param {number} arcsecPerPixel - Pixel scale of the working image
 * @returns {number}
 */
export function apertureRadiusPx(sizeArcmin, arcsecPerPixel) {
  if (!Number.isFinite(sizeArcmin) || sizeArcmin <= 0) return APERTURE.MIN_RADIUS_PX;
  return Math.max(APERTURE.MIN_RADIUS_PX, (sizeArcmin * 60) / 2 / arcsecPerPixel);
}

/**
 * Tells whether a catalogued star sits on an object, which makes the object
 * impossible to measure: its centre is masked, or a masked star lies within
 * `max(2 px, half the aperture radius)` of it.
 *
 * @param {MeasureImage} image
 * @param {ReadonlyArray<MaskStar>} stars - The stars the mask was built from
 * @param {number} x - Centre of the object along X (working pixels)
 * @param {number} y - Centre of the object along Y (working pixels)
 * @param {number} radiusPx - Aperture radius of the object
 * @returns {boolean}
 */
export function isUnderStar(image, stars, x, y, radiusPx) {
  const column = Math.round(x);
  const row = Math.round(y);
  if (column >= 0 && column < image.width && row >= 0 && row < image.height) {
    if (image.mask[row * image.width + column] !== 0) return true;
  }
  const reach = Math.max(
    STAR_ON_OBJECT.MIN_DISTANCE_PX,
    STAR_ON_OBJECT.APERTURE_FRACTION * radiusPx,
  );
  const reachSquared = reach * reach;
  for (const star of stars) {
    if (!Number.isFinite(star.magnitude)) continue;
    const dx = star.x - x;
    const dy = star.y - y;
    if (dx * dx + dy * dy <= reachSquared) return true;
  }
  return false;
}

/**
 * Measures a set of objects on a greyscale picture.
 *
 * Each object is put to three tests at its catalogued position:
 *  - A: the median of its own aperture (half its angular size, at most
 *    16 px) against sky taken outside the object;
 *  - B: the median of the 3 px core against its immediate surroundings;
 *  - the compact test: the mean of that core, which only counts when the
 *    light is centred on the position (for star-like objects narrower than
 *    the core).
 * A quasar is confirmed when one of them exceeds its empty-sky threshold.
 *
 * A galaxy is held to more, because a galaxy catalogue holds many faint stars
 * and a star passes B and the compact test. A galaxy whose light could be a
 * star is confirmed only by extended light, that is by A on an aperture
 * larger than the core. Its light could be a star when the catalogue row is
 * unverified, when it lies inside a globular cluster, or when the light at
 * its position is no broader than a star of the same peak height (see
 * stellar-locus.util.js; only when the picture's stellar locus is reliable).
 * Any other galaxy is confirmed like a quasar.
 *
 * The reported `snr` is the counting statistic that stands out most against
 * its threshold.
 *
 * An object is not measured (its entry is null, so it is neither confirmed
 * nor rejected) when it is more than 120 px across, when a catalogued star
 * sits on it, or when too few pixels around it are usable (for example at
 * the edge of the picture).
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture - Greyscale working image
 * @param {Object} request
 * @param {ReadonlyArray<MaskStar>} request.stars - Catalogued stars to mask
 * @param {ReadonlyArray<MeasureTarget>} request.targets - Objects to measure
 * @param {number} request.arcsecPerPixel - Pixel scale of the working image
 * @param {number} [request.seed] - Seed of the random empty-sky positions
 * @param {ReadonlyArray<GlobularCluster>} [request.globulars] - Globular clusters of the picture
 * @returns {MeasureJobResult} One visibility per target, in order; null for a
 *   target that was not measured
 */
export function measureTargets(
  picture,
  { stars, targets, arcsecPerPixel, seed = EMPTY_SKY.SEED, globulars = [] },
) {
  const mask = buildStarMask(picture.width, picture.height, stars, arcsecPerPixel);
  const image = { data: picture.data, mask, width: picture.width, height: picture.height };
  const medianAt = createApertureMeter(image, APERTURE_ESTIMATOR.MEDIAN);
  const meanAt = createApertureMeter(image, APERTURE_ESTIMATOR.MEAN);
  const coreRadius = APERTURE.CORE_RADIUS_PX;
  const random = createSeededRandom(seed);
  const thresholds = emptySkyThresholds(image, medianAt, random);
  const coreThreshold = thresholdForRadius(thresholds, coreRadius);
  const compactThreshold = emptySkyThresholds(image, meanAt, random, [coreRadius])[0].threshold;
  const centringTolerance = Math.max(
    COMPACT_SOURCE.MAX_PEAK_OFFSET_PX,
    COMPACT_SOURCE.MAX_PEAK_OFFSET_ARCSEC / arcsecPerPixel,
  );
  // Built on first use: a picture without galaxy candidates does not need it.
  let locus = null;
  const stellarLocus = () => {
    locus ??= buildStellarLocus(picture);
    return locus;
  };
  let heldBack = 0;

  const visibilities = targets.map((target) => {
    const objectRadius = apertureRadiusPx(target.sizeArcmin, arcsecPerPixel);
    if (objectRadius > APERTURE.MAX_OBJECT_RADIUS_PX) return null;
    const radius = Math.min(objectRadius, APERTURE.MAX_RADIUS_PX);
    if (isUnderStar(image, stars, target.x, target.y, radius)) return null;

    // The catalogued aperture against sky taken outside the object, and the
    // core against its immediate surroundings. For the smallest objects the
    // two are the same measurement.
    const whole = medianAt(target.x, target.y, radius, objectRadius);
    const core = radius > coreRadius ? medianAt(target.x, target.y, coreRadius) : whole;
    if (whole === null && core === null) return null;

    // Tests a star cannot pass (A on an aperture larger than the core) and
    // tests it can (A on the core itself, B and the compact test).
    const extendedTests = [];
    const pointTests = [];
    if (whole !== null) {
      const test = { snr: whole, threshold: thresholdForRadius(thresholds, radius) };
      (radius > coreRadius ? extendedTests : pointTests).push(test);
    }
    if (core !== null && radius > coreRadius) pointTests.push({ snr: core, threshold: coreThreshold });
    const compact = meanAt(target.x, target.y, coreRadius);
    if (
      compact !== null &&
      compact > compactThreshold &&
      brightestSpotOffsetPx(image, target.x, target.y, coreRadius) <= centringTolerance
    ) {
      pointTests.push({ snr: compact, threshold: compactThreshold });
    }

    const passes = (test) => test.snr > test.threshold;
    let counted = [...extendedTests, ...pointTests];
    if (
      !target.quasar &&
      !extendedTests.some(passes) &&
      pointTests.some(passes) &&
      couldBeStar(picture, stellarLocus, globulars, target)
    ) {
      counted = extendedTests;
      heldBack += 1;
    }
    if (counted.length === 0) return { snr: whole ?? core, confirmed: false };
    const best = counted.reduce((leading, test) =>
      test.snr / test.threshold > leading.snr / leading.threshold ? test : leading,
    );
    return { snr: best.snr, confirmed: passes(best) };
  });

  let masked = 0;
  for (let i = 0; i < mask.length; i += 1) masked += mask[i];
  return {
    visibilities,
    thresholds,
    compactThreshold,
    maskedFraction: mask.length === 0 ? 0 : masked / mask.length,
    pointSource: {
      locusReliable: locus?.reliable ?? false,
      locusRelativeScatter: locus?.relativeScatter ?? Number.POSITIVE_INFINITY,
      locusSources: locus?.sources ?? 0,
      heldBack,
    },
  };
}

/**
 * Whether the light at a galaxy candidate's position could be a star: its
 * catalogue row is unverified, it lies inside a globular cluster, or the
 * light is no broader than a star of the same peak height (only judged when
 * the picture's stellar locus is reliable).
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture
 * @param {() => StellarLocus} stellarLocus - Locus of the picture
 * @param {ReadonlyArray<GlobularCluster>} globulars
 * @param {MeasureTarget} target
 * @returns {boolean}
 */
function couldBeStar(picture, stellarLocus, globulars, target) {
  if (target.unverified) return true;
  const inGlobular = globulars.some(
    (g) => Math.hypot(g.x - target.x, g.y - target.y) <= GLOBULAR_CLUSTER.REACH_RADII * g.radiusPx,
  );
  if (inGlobular) return true;
  const locus = stellarLocus();
  if (!locus.reliable) return false;
  const extent = lightExtentSigma(picture, locus, target.x, target.y, APERTURE.CORE_RADIUS_PX);
  return !(extent > POINT_SOURCE.MIN_EXTENT_SIGMA);
}

/**
 * Runs one measurement job: turns the decoded pixels into a greyscale picture,
 * places the stars, the objects and the globular clusters on it (the job
 * carries positions as fractions of the picture) and measures the objects.
 * This is what the worker thread executes.
 *
 * @param {MeasureJob} job
 * @returns {MeasureJobResult}
 */
export function runMeasureJob(job) {
  const { width, height } = job;
  const data = toGreyscale(job.pixels, width, height, job.channels);

  // A fraction of the picture to a pixel index: the centre of the first
  // pixel sits half a pixel into the picture.
  const toX = (fraction) => fraction * width - 0.5;
  const toY = (fraction) => fraction * height - 0.5;

  const stars = [];
  for (let i = 0; i + JOB_STRIDE.STARS <= job.stars.length; i += JOB_STRIDE.STARS) {
    stars.push({ x: toX(job.stars[i]), y: toY(job.stars[i + 1]), magnitude: job.stars[i + 2] });
  }
  const targets = [];
  for (let i = 0; i + JOB_STRIDE.TARGETS <= job.targets.length; i += JOB_STRIDE.TARGETS) {
    const sizeArcmin = job.targets[i + 2];
    const traits = job.targets[i + 3];
    targets.push({
      x: toX(job.targets[i]),
      y: toY(job.targets[i + 1]),
      sizeArcmin: Number.isFinite(sizeArcmin) ? sizeArcmin : null,
      quasar: (traits & TARGET_TRAIT.QUASAR) !== 0,
      unverified: (traits & TARGET_TRAIT.UNVERIFIED) !== 0,
    });
  }
  const globulars = [];
  const packed = job.globulars ?? new Float64Array(0);
  for (let i = 0; i + JOB_STRIDE.GLOBULARS <= packed.length; i += JOB_STRIDE.GLOBULARS) {
    globulars.push({
      x: toX(packed[i]),
      y: toY(packed[i + 1]),
      radiusPx: (packed[i + 2] * 60) / 2 / job.arcsecPerPixel,
    });
  }

  return measureTargets(
    { data, width, height },
    { stars, targets, arcsecPerPixel: job.arcsecPerPixel, seed: job.seed, globulars },
  );
}
