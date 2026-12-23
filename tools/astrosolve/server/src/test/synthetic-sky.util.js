/**
 * Builds synthetic greyscale pictures for the image measurement tests: a sky
 * background with noise, on which sources can be painted at known positions.
 * Everything is seeded, so a test sees the same picture on every run.
 */

import { createSeededRandom } from "../utils/seeded-random.util.js";

/**
 * Creates a generator of standard normal numbers (Box-Muller) from a seed.
 *
 * @param {number} seed
 * @returns {() => number}
 */
function createSeededNormal(seed) {
  const random = createSeededRandom(seed);
  return function nextNormal() {
    const u = Math.max(random(), Number.EPSILON);
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

/**
 * A picture of empty sky: a constant level plus noise. The noise is smoothed
 * over 3 x 3 pixels and rescaled, so neighbouring pixels are correlated the
 * way they are in a stretched, denoised JPEG.
 *
 * @param {Object} options
 * @param {number} options.width
 * @param {number} options.height
 * @param {number} [options.level=40] - Sky level (grey levels)
 * @param {number} [options.sigma=3] - Standard deviation of the noise
 * @param {number} [options.seed=1]
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
export function createNoisySky({ width, height, level = 40, sigma = 3, seed = 1 }) {
  const normal = createSeededNormal(seed);
  const white = new Float32Array(width * height);
  for (let i = 0; i < white.length; i += 1) white[i] = normal();

  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = Math.min(height - 1, Math.max(0, y + dy));
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          sum += white[yy * width + xx];
        }
      }
      // The mean of nine unit normals has a standard deviation of 1/3.
      data[y * width + x] = level + sigma * (sum / 9) * 3;
    }
  }
  return { data, width, height };
}

/**
 * Paints a round Gaussian source onto a picture, in place. Used for small
 * galaxies (a few pixels wide) and for stars (narrow and bright).
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture
 * @param {number} x - Centre along X (first pixel centre is 0)
 * @param {number} y - Centre along Y
 * @param {number} amplitude - Peak brightness above the sky (grey levels)
 * @param {number} sigmaPx - Gaussian width (pixels)
 * @returns {void}
 */
export function paintSource(picture, x, y, amplitude, sigmaPx) {
  const reach = Math.ceil(sigmaPx * 5);
  const x0 = Math.max(0, Math.floor(x - reach));
  const x1 = Math.min(picture.width - 1, Math.ceil(x + reach));
  const y0 = Math.max(0, Math.floor(y - reach));
  const y1 = Math.min(picture.height - 1, Math.ceil(y + reach));
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const distanceSquared = (px - x) ** 2 + (py - y) ** 2;
      picture.data[py * picture.width + px] +=
        amplitude * Math.exp(-distanceSquared / (2 * sigmaPx * sigmaPx));
    }
  }
}

/**
 * Adds a linear brightness ramp across a picture, in place.
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture
 * @param {number} perPixelX - Grey levels added per pixel along X
 * @param {number} perPixelY - Grey levels added per pixel along Y
 * @returns {void}
 */
export function addGradient(picture, perPixelX, perPixelY) {
  for (let y = 0; y < picture.height; y += 1) {
    for (let x = 0; x < picture.width; x += 1) {
      picture.data[y * picture.width + x] += perPixelX * x + perPixelY * y;
    }
  }
}

/**
 * Turns a greyscale picture into interleaved 8-bit RGB pixels (all three
 * channels equal), the form a decoded upload has.
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture
 * @returns {Uint8Array}
 */
export function toRgbPixels(picture) {
  const pixels = new Uint8Array(picture.width * picture.height * 3);
  for (let i = 0; i < picture.data.length; i += 1) {
    const value = Math.min(255, Math.max(0, Math.round(picture.data[i])));
    pixels[i * 3] = value;
    pixels[i * 3 + 1] = value;
    pixels[i * 3 + 2] = value;
  }
  return pixels;
}
