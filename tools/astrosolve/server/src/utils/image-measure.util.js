/**
 * Numeric core of the image measurement ("is this catalogued galaxy really in
 * the picture?"). Everything here is pure and synchronous and works on a
 * greyscale picture held in a `Float32Array`, so it can be tested with
 * synthetic images and run inside a worker thread.
 *
 * The method: mask the catalogued stars, then compare the mean brightness in
 * a small aperture at each object position with the median of a surrounding
 * annulus, in units of the annulus noise. The same statistic at random
 * positions of the picture gives the level empty sky reaches, and an object
 * is confirmed when it exceeds it.
 */

import {
  APERTURE,
  EMPTY_SKY,
  STAR_MASK,
} from "../constants/image-measure.constants.js";
import { medianInPlace, percentile } from "./order-statistics.util.js";
import { createSeededRandom } from "./seeded-random.util.js";

/** @typedef {import("../models/image-measure.model.js").MaskStar} MaskStar */
/** @typedef {import("../models/image-measure.model.js").MeasureImage} MeasureImage */
/** @typedef {import("../models/image-measure.model.js").MeasureJob} MeasureJob */
/** @typedef {import("../models/image-measure.model.js").MeasureJobResult} MeasureJobResult */
/** @typedef {import("../models/image-measure.model.js").MeasureTarget} MeasureTarget */
/** @typedef {import("../models/image-measure.model.js").ObjectVisibility} ObjectVisibility */
/** @typedef {import("../models/image-measure.model.js").SkyThreshold} SkyThreshold */

/**
 * Measures the statistic at one position.
 *
 * @callback ApertureMeter
 * @param {number} x - Centre along X (working pixels, first pixel centre is 0)
 * @param {number} y - Centre along Y (working pixels)
 * @param {number} radiusPx - Aperture radius; raised to the minimum radius if smaller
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
 * The returned meter owns a scratch buffer for the annulus pixels, so it must
 * not be shared between threads.
 *
 * The statistic at (x, y) with aperture radius r:
 *  - aperture: unmasked pixels within r of the centre;
 *  - annulus: unmasked pixels between `1.6 r + 2` and `2.6 r + 7`;
 *  - sky is the median of the annulus, sigma its scaled median absolute
 *    deviation (with a floor);
 *  - the result is `(mean(aperture) - sky) / (sigma / sqrt(n))`, where n is
 *    the number of independent noise samples in the aperture.
 *
 * @param {MeasureImage} image
 * @returns {ApertureMeter}
 */
export function createApertureMeter(image) {
  const { data, mask, width, height } = image;
  let scratch = new Float32Array(0);

  return function measureAt(x, y, radiusPx) {
    const radius = Math.max(APERTURE.MIN_RADIUS_PX, radiusPx);
    const inner = APERTURE.ANNULUS_INNER_SCALE * radius + APERTURE.ANNULUS_INNER_OFFSET_PX;
    const outer = APERTURE.ANNULUS_OUTER_SCALE * radius + APERTURE.ANNULUS_OUTER_OFFSET_PX;
    const x0 = Math.max(0, Math.ceil(x - outer));
    const x1 = Math.min(width - 1, Math.floor(x + outer));
    const y0 = Math.max(0, Math.ceil(y - outer));
    const y1 = Math.min(height - 1, Math.floor(y + outer));
    // Also false for a position that is not a number.
    if (!(x1 >= x0 && y1 >= y0)) return null;

    const capacity = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (scratch.length < capacity) scratch = new Float32Array(capacity);

    const radiusSquared = radius * radius;
    const innerSquared = inner * inner;
    const outerSquared = outer * outer;
    let apertureSum = 0;
    let apertureCount = 0;
    let annulusCount = 0;
    for (let py = y0; py <= y1; py += 1) {
      const dy = py - y;
      const dySquared = dy * dy;
      const row = py * width;
      for (let px = x0; px <= x1; px += 1) {
        const dx = px - x;
        const distanceSquared = dx * dx + dySquared;
        if (distanceSquared > outerSquared) continue;
        const index = row + px;
        if (mask[index] !== 0) continue;
        if (distanceSquared <= radiusSquared) {
          apertureSum += data[index];
          apertureCount += 1;
        } else if (distanceSquared >= innerSquared) {
          scratch[annulusCount] = data[index];
          annulusCount += 1;
        }
      }
    }
    if (apertureCount < APERTURE.MIN_PIXELS || annulusCount < APERTURE.ANNULUS_MIN_PIXELS) {
      return null;
    }

    const sky = medianInPlace(scratch, annulusCount);
    for (let i = 0; i < annulusCount; i += 1) scratch[i] = Math.abs(scratch[i] - sky);
    const sigma = Math.max(
      APERTURE.SIGMA_FLOOR,
      APERTURE.MAD_TO_SIGMA * medianInPlace(scratch, annulusCount),
    );
    const independentSamples = Math.max(
      1,
      apertureCount / APERTURE.PIXELS_PER_INDEPENDENT_SAMPLE,
    );
    return (apertureSum / apertureCount - sky) / (sigma / Math.sqrt(independentSamples));
  };
}

/**
 * Finds what the statistic reaches on empty sky in this picture: it is
 * evaluated at random positions (kept away from the edges) for each reference
 * aperture radius, and the threshold of a radius is a high percentile of the
 * values, never below a fixed floor. Positions that give no measurement
 * (under a masked star) are left out.
 *
 * @param {MeasureImage} image
 * @param {ApertureMeter} measureAt - Meter created for the same picture
 * @param {() => number} random - Generator of uniform numbers in [0, 1)
 * @returns {SkyThreshold[]} One threshold per reference radius, smallest first
 */
export function emptySkyThresholds(image, measureAt, random) {
  const margin = EMPTY_SKY.EDGE_MARGIN_PX;
  const spanX = Math.max(0, image.width - 2 * margin);
  const spanY = Math.max(0, image.height - 2 * margin);
  return EMPTY_SKY.RADII_PX.map((radiusPx) => {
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
    const level = percentile(values.subarray(0, samples), EMPTY_SKY.PERCENTILE);
    return {
      radiusPx,
      threshold: Math.max(EMPTY_SKY.THRESHOLD_FLOOR, level ?? EMPTY_SKY.THRESHOLD_FLOOR),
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
 * Aperture radius an object needs, in working pixels: half its angular size,
 * or the minimum radius when the size is unknown. The value is not clamped at
 * the top, so the caller can tell an object that is too large to measure.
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
 * Measures a set of objects on a greyscale picture.
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture - Greyscale working image
 * @param {Object} request
 * @param {ReadonlyArray<MaskStar>} request.stars - Catalogued stars to mask
 * @param {ReadonlyArray<MeasureTarget>} request.targets - Objects to measure
 * @param {number} request.arcsecPerPixel - Pixel scale of the working image
 * @param {number} [request.seed] - Seed of the random empty-sky positions
 * @returns {MeasureJobResult} One visibility per target, in order; null for a
 *   target whose aperture would exceed the largest radius (it is not measured)
 */
export function measureTargets(picture, { stars, targets, arcsecPerPixel, seed = EMPTY_SKY.SEED }) {
  const mask = buildStarMask(picture.width, picture.height, stars, arcsecPerPixel);
  const image = { data: picture.data, mask, width: picture.width, height: picture.height };
  const measureAt = createApertureMeter(image);
  const thresholds = emptySkyThresholds(image, measureAt, createSeededRandom(seed));

  const visibilities = targets.map((target) => {
    const radius = apertureRadiusPx(target.sizeArcmin, arcsecPerPixel);
    if (radius > APERTURE.MAX_RADIUS_PX) return null;
    const snr = measureAt(target.x, target.y, radius);
    return {
      snr,
      confirmed: snr !== null && snr > thresholdForRadius(thresholds, radius),
    };
  });

  let masked = 0;
  for (let i = 0; i < mask.length; i += 1) masked += mask[i];
  return {
    visibilities,
    thresholds,
    maskedFraction: mask.length === 0 ? 0 : masked / mask.length,
  };
}

/**
 * Runs one measurement job: turns the decoded pixels into a greyscale picture,
 * places the stars and the objects on it (the job carries positions as
 * fractions of the picture) and measures the objects. This is what the worker
 * thread executes.
 *
 * @param {MeasureJob} job
 * @returns {MeasureJobResult}
 */
export function runMeasureJob(job) {
  const { width, height } = job;
  const data = toGreyscale(job.pixels, width, height, job.channels);

  // A fraction of the picture to a pixel index: the centre of the first
  // pixel sits half a pixel into the picture.
  const stars = [];
  for (let i = 0; i + 2 < job.stars.length; i += 3) {
    stars.push({
      x: job.stars[i] * width - 0.5,
      y: job.stars[i + 1] * height - 0.5,
      magnitude: job.stars[i + 2],
    });
  }
  const targets = [];
  for (let i = 0; i + 2 < job.targets.length; i += 3) {
    const sizeArcmin = job.targets[i + 2];
    targets.push({
      x: job.targets[i] * width - 0.5,
      y: job.targets[i + 1] * height - 0.5,
      sizeArcmin: Number.isFinite(sizeArcmin) ? sizeArcmin : null,
    });
  }

  return measureTargets(
    { data, width, height },
    { stars, targets, arcsecPerPixel: job.arcsecPerPixel, seed: job.seed },
  );
}
