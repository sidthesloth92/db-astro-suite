/**
 * The stellar locus of a picture: how large a star looks as a function of how
 * bright it is. In a stretched JPEG a star's apparent size grows with its
 * brightness (the stretch flattens bright cores long before they clip), so a
 * galaxy candidate can only be told from a star by comparing it with stars of
 * the same peak height. The catalogue stars cannot serve: they are the bright
 * end, often clipped. The locus is therefore read from the sources detected in
 * the picture itself, most of which are stars in the fields where it matters.
 *
 * Pure and synchronous on a greyscale `Float32Array`, like the rest of the
 * measurement core.
 */

import { POINT_SOURCE } from "../constants/image-measure.constants.js";
import { medianInPlace } from "./order-statistics.util.js";

/** @typedef {import("../models/image-measure.model.js").StellarLocus} StellarLocus */
/** @typedef {import("../models/image-measure.model.js").StellarLocusBin} StellarLocusBin */
/** @typedef {import("../models/image-measure.model.js").SourceSize} SourceSize */

/**
 * A greyscale picture without a mask.
 *
 * @typedef {Object} GreyPicture
 * @property {Float32Array} data
 * @property {number} width
 * @property {number} height
 */

/**
 * The picture smoothed over 3 x 3 pixels (mean); the outermost rows and
 * columns stay 0.
 *
 * @param {GreyPicture} picture
 * @returns {Float32Array}
 */
function smooth3x3(picture) {
  const { data, width, height } = picture;
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const row = (y + dy) * width + x;
        sum += data[row - 1] + data[row] + data[row + 1];
      }
      out[y * width + x] = sum / 9;
    }
  }
  return out;
}

/**
 * Local maxima of the smoothed picture that stand out from a coarse
 * background (per cell: median and scaled median absolute deviation of every
 * second pixel), each the strict maximum of its neighbourhood.
 *
 * @param {GreyPicture} picture
 * @returns {{ x: number, y: number }[]} Integer pixel positions, row by row
 */
export function detectSources(picture) {
  const { width, height } = picture;
  const smooth = smooth3x3(picture);
  const cell = POINT_SOURCE.BACKGROUND_CELL_PX;
  const cellsX = Math.ceil(width / cell);
  const cellsY = Math.ceil(height / cell);
  const level = new Float32Array(cellsX * cellsY);
  const spread = new Float32Array(cellsX * cellsY);
  const scratch = new Float32Array(Math.ceil(cell / 2) ** 2);
  for (let cy = 0; cy < cellsY; cy += 1) {
    for (let cx = 0; cx < cellsX; cx += 1) {
      let n = 0;
      for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 2) {
        for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 2) {
          scratch[n] = smooth[y * width + x];
          n += 1;
        }
      }
      const median = medianInPlace(scratch, n);
      for (let i = 0; i < n; i += 1) scratch[i] = Math.abs(scratch[i] - median);
      level[cy * cellsX + cx] = median;
      spread[cy * cellsX + cx] = Math.max(
        POINT_SOURCE.BACKGROUND_SIGMA_FLOOR,
        1.4826 * medianInPlace(scratch, n),
      );
    }
  }

  const margin = POINT_SOURCE.EDGE_MARGIN_PX;
  const reach = POINT_SOURCE.PEAK_NEIGHBOURHOOD_PX;
  const sources = [];
  for (let y = margin; y < height - margin; y += 1) {
    const cellRow = Math.floor(y / cell) * cellsX;
    for (let x = margin; x < width - margin; x += 1) {
      const value = smooth[y * width + x];
      const c = cellRow + Math.floor(x / cell);
      if (value < level[c] + POINT_SOURCE.DETECTION_SIGMA * spread[c]) continue;
      let isPeak = true;
      for (let dy = -reach; dy <= reach && isPeak; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          if ((dx !== 0 || dy !== 0) && smooth[(y + dy) * width + x + dx] >= value) {
            isPeak = false;
            break;
          }
        }
      }
      if (isPeak) sources.push({ x, y });
    }
  }
  return sources;
}

/**
 * Size and peak height of a source centred on an integer pixel. The sky is
 * the median of an annulus around it; the peak height is the mean of the
 * centre pixel and its four neighbours above the sky; the size is the radius
 * where the mean profile (in 0.5 px rings) falls to half of the centre
 * pixel's height above the sky.
 *
 * @param {GreyPicture} picture
 * @param {number} x - Integer column of the centre
 * @param {number} y - Integer row of the centre
 * @param {Float32Array} scratch - Buffer for the sky pixels (any length; grown when needed)
 * @returns {SourceSize | null} Null when too little sky is left around the source
 */
export function measureSourceSize(picture, x, y, scratch) {
  const { data, width, height } = picture;
  const inner = POINT_SOURCE.SKY_INNER_PX;
  const outer = POINT_SOURCE.SKY_OUTER_PX;
  let n = 0;
  for (let py = Math.max(0, y - outer); py <= Math.min(height - 1, y + outer); py += 1) {
    for (let px = Math.max(0, x - outer); px <= Math.min(width - 1, x + outer); px += 1) {
      const d2 = (px - x) ** 2 + (py - y) ** 2;
      if (d2 < inner * inner || d2 > outer * outer) continue;
      scratch[n] = data[py * width + px];
      n += 1;
    }
  }
  if (n < POINT_SOURCE.SKY_MIN_PIXELS) return null;
  const sky = medianInPlace(scratch, n);

  let cross = 0;
  let crossCount = 0;
  let brightest = -Infinity;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = x + dx;
      const py = y + dy;
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const value = data[py * width + px];
      if (value > brightest) brightest = value;
      if (dx * dx + dy * dy <= 1) {
        cross += value - sky;
        crossCount += 1;
      }
    }
  }
  return {
    peak: cross / crossCount,
    brightest,
    halfMaxRadius: halfMaximumRadius(picture, x, y, sky),
  };
}

/** Rings of the half-maximum profile: count and width (working pixels). */
const PROFILE_RINGS = 16;
const PROFILE_RING_WIDTH = 0.5;

/**
 * Radius where the sky-subtracted mean profile around (x, y) falls to half of
 * the central pixel's height above the sky. Rings are 0.5 px wide and placed
 * at the mean distance of their pixels; empty rings are skipped. The value is
 * capped at the outer edge of the profile.
 *
 * @param {GreyPicture} picture
 * @param {number} x - Integer column of the centre
 * @param {number} y - Integer row of the centre
 * @param {number} sky - Sky level
 * @returns {number} The radius in working pixels, or NaN when the centre is not above the sky
 */
function halfMaximumRadius(picture, x, y, sky) {
  const { data, width, height } = picture;
  const sums = new Float64Array(PROFILE_RINGS);
  const counts = new Float64Array(PROFILE_RINGS);
  const radii = new Float64Array(PROFILE_RINGS);
  const reach = PROFILE_RINGS * PROFILE_RING_WIDTH;
  for (let py = Math.max(0, y - reach); py <= Math.min(height - 1, y + reach); py += 1) {
    for (let px = Math.max(0, x - reach); px <= Math.min(width - 1, x + reach); px += 1) {
      const d = Math.hypot(px - x, py - y);
      const ring = Math.floor(d / PROFILE_RING_WIDTH);
      if (ring >= PROFILE_RINGS) continue;
      sums[ring] += data[py * width + px] - sky;
      counts[ring] += 1;
      radii[ring] += d;
    }
  }
  const centre = data[y * width + x] - sky;
  if (!(centre > 0)) return Number.NaN;
  let previousRadius = 0;
  let previousLevel = centre;
  for (let ring = 0; ring < PROFILE_RINGS; ring += 1) {
    if (counts[ring] === 0) continue;
    const r = radii[ring] / counts[ring];
    if (r === 0) continue;
    const level = sums[ring] / counts[ring];
    if (level < centre / 2) {
      return (
        previousRadius +
        ((previousLevel - centre / 2) / (previousLevel - level)) * (r - previousRadius)
      );
    }
    previousRadius = r;
    previousLevel = level;
  }
  return reach;
}

/**
 * Reads the stellar locus of a picture: detected sources are measured (at
 * most MAX_LOCUS_SOURCES, taken evenly from the detection list), clipped ones
 * are left out, and per bin of peak height the stellar size and scatter are
 * read from the lower quantiles of the sizes.
 *
 * @param {GreyPicture} picture
 * @returns {StellarLocus}
 */
export function buildStellarLocus(picture) {
  const detected = detectSources(picture);
  const step = Math.max(1, detected.length / POINT_SOURCE.MAX_LOCUS_SOURCES);
  const scratch = new Float32Array((2 * POINT_SOURCE.SKY_OUTER_PX + 1) ** 2);
  const sizes = [];
  for (let i = 0; i < detected.length; i += step) {
    const source = detected[Math.floor(i)];
    const size = measureSourceSize(picture, source.x, source.y, scratch);
    if (
      size &&
      size.peak > 0 &&
      size.brightest < POINT_SOURCE.SATURATION_GREY &&
      Number.isFinite(size.halfMaxRadius)
    ) {
      sizes.push(size);
    }
  }

  const bins = [];
  const low = Math.log10(POINT_SOURCE.MIN_PEAK);
  const high = Math.log10(POINT_SOURCE.MAX_PEAK);
  for (let edge = low; edge + POINT_SOURCE.BIN_DECADES <= high + 1e-9; edge += POINT_SOURCE.BIN_DECADES) {
    const top = edge + POINT_SOURCE.BIN_DECADES;
    const inBin = sizes
      .filter((s) => Math.log10(s.peak) >= edge && Math.log10(s.peak) < top)
      .map((s) => s.halfMaxRadius)
      .sort((a, b) => a - b);
    if (inBin.length < POINT_SOURCE.MIN_SOURCES_PER_BIN) continue;
    const lower = inBin[Math.floor(POINT_SOURCE.LOWER_QUANTILE * inBin.length)];
    const upper = inBin[Math.floor(POINT_SOURCE.UPPER_QUANTILE * inBin.length)];
    const scatter = Math.max(
      POINT_SOURCE.MIN_SCATTER_PX,
      (upper - lower) / (POINT_SOURCE.LOWER_QUANTILE_Z - POINT_SOURCE.UPPER_QUANTILE_Z),
    );
    bins.push({
      logPeak: edge + POINT_SOURCE.BIN_DECADES / 2,
      size: upper + POINT_SOURCE.UPPER_QUANTILE_Z * scatter,
      scatter,
      sources: inBin.length,
    });
  }

  const reliableLow = Math.log10(POINT_SOURCE.RELIABLE_MIN_PEAK);
  const reliableHigh = Math.log10(POINT_SOURCE.RELIABLE_MAX_PEAK);
  const relative = bins
    .filter((b) => b.logPeak - POINT_SOURCE.BIN_DECADES / 2 >= reliableLow - 1e-9 && b.logPeak + POINT_SOURCE.BIN_DECADES / 2 <= reliableHigh + 1e-9)
    .map((b) => b.scatter / b.size)
    .sort((a, b) => a - b);
  const relativeScatter = relative.length ? relative[relative.length >> 1] : Number.POSITIVE_INFINITY;
  return {
    bins,
    sources: sizes.length,
    relativeScatter,
    reliable: relativeScatter < POINT_SOURCE.MAX_RELATIVE_SCATTER,
  };
}

/**
 * Stellar size and scatter at a peak height, interpolated between the bins
 * of the locus (held constant beyond the first and last bin).
 *
 * @param {StellarLocus} locus
 * @param {number} peak - Peak height above the sky (grey levels)
 * @returns {{ size: number, scatter: number } | null} Null when the locus has no bin
 */
export function stellarSizeAt(locus, peak) {
  const { bins } = locus;
  if (bins.length === 0) return null;
  const at = Math.log10(Math.max(1e-3, peak));
  if (at <= bins[0].logPeak) return { size: bins[0].size, scatter: bins[0].scatter };
  const last = bins[bins.length - 1];
  if (at >= last.logPeak) return { size: last.size, scatter: last.scatter };
  for (let i = 1; i < bins.length; i += 1) {
    if (at <= bins[i].logPeak) {
      const t = (at - bins[i - 1].logPeak) / (bins[i].logPeak - bins[i - 1].logPeak);
      return {
        size: bins[i - 1].size + t * (bins[i].size - bins[i - 1].size),
        scatter: bins[i - 1].scatter + t * (bins[i].scatter - bins[i - 1].scatter),
      };
    }
  }
  return { size: last.size, scatter: last.scatter };
}

/**
 * The brightest spot near a position: the pixel within `reachPx` whose 3 x 3
 * neighbourhood has the highest sum (the first one in row order on a tie).
 *
 * @param {GreyPicture} picture
 * @param {number} x
 * @param {number} y
 * @param {number} reachPx
 * @returns {{ x: number, y: number } | null}
 */
export function brightestSpot(picture, x, y, reachPx) {
  const { data, width, height } = picture;
  let best = -Infinity;
  let spot = null;
  for (let py = Math.max(1, Math.ceil(y - reachPx)); py <= Math.min(height - 2, Math.floor(y + reachPx)); py += 1) {
    for (let px = Math.max(1, Math.ceil(x - reachPx)); px <= Math.min(width - 2, Math.floor(x + reachPx)); px += 1) {
      if ((px - x) ** 2 + (py - y) ** 2 > reachPx * reachPx) continue;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const row = (py + dy) * width + px;
        sum += data[row - 1] + data[row] + data[row + 1];
      }
      if (sum > best) {
        best = sum;
        spot = { x: px, y: py };
      }
    }
  }
  return spot;
}

/**
 * How much broader than a star of the same peak height the light at a
 * position is, in stellar scatters. The light is taken at the brightest spot
 * within `reachPx` of the position.
 *
 * @param {GreyPicture} picture
 * @param {StellarLocus} locus
 * @param {number} x
 * @param {number} y
 * @param {number} reachPx
 * @returns {number} The extent, or NaN when there is no light to measure
 */
export function lightExtentSigma(picture, locus, x, y, reachPx) {
  const spot = brightestSpot(picture, x, y, reachPx);
  if (!spot) return Number.NaN;
  const size = measureSourceSize(picture, spot.x, spot.y, new Float32Array((2 * POINT_SOURCE.SKY_OUTER_PX + 1) ** 2));
  if (!size || !(size.peak > 0)) return Number.NaN;
  const star = stellarSizeAt(locus, size.peak);
  if (!star) return Number.NaN;
  return (size.halfMaxRadius - star.size) / star.scatter;
}
