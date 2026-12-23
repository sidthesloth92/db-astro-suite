import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectSources,
  measureSourceSize,
  buildStellarLocus,
  stellarSizeAt,
  brightestSpot,
  lightExtentSigma,
} from "./stellar-locus.util.js";
import { createSeededRandom } from "./seeded-random.util.js";
import { POINT_SOURCE } from "../constants/image-measure.constants.js";
import { createNoisySky, paintSource, addGradient } from "../test/synthetic-sky.util.js";

/** Sky level of the synthetic pictures (grey levels). */
const SKY = 40;

/** Half-maximum radius of a round Gaussian source, per pixel of its width. */
const HALF_MAX_PER_SIGMA = Math.sqrt(2 * Math.log(2));

/** Width of the synthetic stars (pixels), and the half-maximum radius that goes with it. */
const STAR_SIGMA_PX = 2;
const STAR_HALF_MAX_PX = STAR_SIGMA_PX * HALF_MAX_PER_SIGMA;

/**
 * Brightness of the synthetic stars above the sky: one value per bin of the
 * middle of the locus (peak heights of about 19, 27, 38, 53, 75 and 106).
 */
const STAR_AMPLITUDES = Object.freeze([21, 30, 42, 59, 83, 117]);

/** Distance between two synthetic stars (pixels): wide enough for each to have its own sky. */
const STAR_SPACING_PX = 32;

/**
 * A picture where every pixel has the same grey level.
 *
 * @param {number} width
 * @param {number} height
 * @param {number} [level]
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
function flatPicture(width, height, level = SKY) {
  return { data: new Float32Array(width * height).fill(level), width, height };
}

/**
 * A buffer large enough for the sky pixels of one source.
 *
 * @returns {Float32Array}
 */
function skyBuffer() {
  return new Float32Array((2 * POINT_SOURCE.SKY_OUTER_PX + 1) ** 2);
}

/**
 * Peak height a round Gaussian source centred on a pixel is measured with:
 * the mean of the centre and its four neighbours.
 *
 * @param {number} amplitude
 * @param {number} sigmaPx
 * @returns {number}
 */
function peakHeightOf(amplitude, sigmaPx) {
  return (amplitude * (1 + 4 * Math.exp(-1 / (2 * sigmaPx * sigmaPx)))) / 5;
}

/**
 * A picture with a grid of stars, their brightness cycling through a list.
 *
 * @param {Object} [options]
 * @param {number} [options.columns=19]
 * @param {number} [options.rows=19]
 * @param {number} [options.spacing] - Distance between two stars (pixels)
 * @param {(index: number, row: number) => number} [options.amplitudeOf] - Brightness of a star above the sky
 * @param {(index: number) => number} [options.sigmaOf] - Width of a star (pixels)
 * @param {number} [options.noiseSigma=0] - Noise of the sky; 0 gives an even sky
 * @returns {{ picture: { data: Float32Array, width: number, height: number }, stars: { x: number, y: number, amplitude: number }[] }}
 */
function starField({
  columns = 19,
  rows = 19,
  spacing = STAR_SPACING_PX,
  amplitudeOf = (index) => STAR_AMPLITUDES[index % STAR_AMPLITUDES.length],
  sigmaOf = () => STAR_SIGMA_PX,
  noiseSigma = 0,
} = {}) {
  const width = (columns + 1) * spacing;
  const height = (rows + 1) * spacing;
  const picture =
    noiseSigma > 0
      ? createNoisySky({ width, height, level: SKY, sigma: noiseSigma, seed: 5 })
      : flatPicture(width, height);
  const stars = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const index = stars.length;
      const star = { x: (column + 1) * spacing, y: (row + 1) * spacing, amplitude: amplitudeOf(index, row) };
      paintSource(picture, star.x, star.y, star.amplitude, sigmaOf(index));
      stars.push(star);
    }
  }
  return { picture, stars };
}

/**
 * Clips a picture at the white of an 8-bit picture, in place.
 *
 * @param {{ data: Float32Array }} picture
 * @returns {void}
 */
function clipAtWhite(picture) {
  for (let i = 0; i < picture.data.length; i += 1) picture.data[i] = Math.min(255, picture.data[i]);
}

/**
 * A locus with the given bins.
 *
 * @param {{ logPeak: number, size: number, scatter: number }[]} bins
 * @returns {{ bins: { logPeak: number, size: number, scatter: number, sources: number }[], sources: number, relativeScatter: number, reliable: boolean }}
 */
function locusOf(bins) {
  return {
    bins: bins.map((bin) => ({ ...bin, sources: 20 })),
    sources: 20 * bins.length,
    relativeScatter: 0.1,
    reliable: true,
  };
}

describe("detectSources", () => {
  it("finds nothing on an even sky", () => {
    assert.deepEqual(detectSources(flatPicture(200, 160)), []);
  });

  it("finds a star at its pixel", () => {
    const picture = flatPicture(200, 160);
    paintSource(picture, 100, 80, 100, 2);
    assert.deepEqual(detectSources(picture), [{ x: 100, y: 80 }]);
  });

  it("lists the sources row by row", () => {
    const picture = flatPicture(200, 160);
    paintSource(picture, 150, 40, 100, 2);
    paintSource(picture, 50, 120, 100, 2);
    paintSource(picture, 60, 40, 100, 2);
    assert.deepEqual(detectSources(picture), [
      { x: 60, y: 40 },
      { x: 150, y: 40 },
      { x: 50, y: 120 },
    ]);
  });

  it("finds the stars of a noisy sky and nothing else", () => {
    const picture = createNoisySky({ width: 400, height: 300, seed: 3 });
    const stars = [[60, 50], [200, 50], [340, 60], [100, 150], [250, 140], [330, 170], [70, 250], [190, 240], [320, 260]];
    for (const [x, y] of stars) paintSource(picture, x, y, 40, 2);
    const sources = detectSources(picture);
    assert.equal(sources.length, stars.length);
    for (const [x, y] of stars) {
      assert.ok(
        sources.some((source) => Math.abs(source.x - x) <= 1 && Math.abs(source.y - y) <= 1),
        `star at ${x}, ${y}`,
      );
    }
  });

  it("finds a star on a sky that brightens gently across the picture", () => {
    const picture = flatPicture(200, 160);
    addGradient(picture, 0.02, 0.01);
    paintSource(picture, 100, 80, 30, 2);
    assert.deepEqual(detectSources(picture), [{ x: 100, y: 80 }]);
  });

  it("leaves out a source that does not stand out from the background", () => {
    // On an even sky the scatter floor of 0.3 grey levels puts the threshold at 1.5.
    const picture = flatPicture(200, 160);
    paintSource(picture, 100, 80, 1, 2);
    paintSource(picture, 50, 50, 5, 2);
    assert.deepEqual(detectSources(picture), [{ x: 50, y: 50 }]);
  });

  it("keeps 16 px from every edge of the picture", () => {
    const picture = flatPicture(200, 160);
    const inside = [[120, 16], [16, 30], [183, 100], [60, 143]];
    const outside = [[100, 15], [15, 80], [184, 130], [80, 144]];
    for (const [x, y] of [...inside, ...outside]) paintSource(picture, x, y, 100, 2);
    assert.deepEqual(
      detectSources(picture),
      inside.map(([x, y]) => ({ x, y })),
    );
  });

  it("does not take a flat patch for a source: no pixel of it is the strict maximum", () => {
    const picture = flatPicture(200, 160);
    for (let y = 77; y <= 83; y += 1) {
      for (let x = 97; x <= 103; x += 1) picture.data[y * picture.width + x] = SKY + 100;
    }
    assert.deepEqual(detectSources(picture), []);
  });
});

describe("measureSourceSize", () => {
  it("takes the peak height as the mean of the centre and its four neighbours above the sky", () => {
    const picture = flatPicture(120, 120);
    picture.data[60 * 120 + 60] = 100;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) picture.data[(60 + dy) * 120 + 60 + dx] = 80;
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) picture.data[(60 + dy) * 120 + 60 + dx] = 60;
    const size = measureSourceSize(picture, 60, 60, skyBuffer());
    // (60 + 4 x 40) / 5 above a sky of 40.
    assert.equal(size.peak, 44);
    assert.equal(size.brightest, 100);
  });

  it("reports the brightest pixel of the 3 x 3 centre, a corner included", () => {
    const picture = flatPicture(120, 120);
    picture.data[60 * 120 + 60] = 100;
    picture.data[59 * 120 + 59] = 120;
    const size = measureSourceSize(picture, 60, 60, skyBuffer());
    assert.equal(size.brightest, 120);
    assert.equal(size.peak, (100 - SKY) / 5);
  });

  it("measures a star the same on a dark and on a bright sky", () => {
    const dark = flatPicture(120, 120, 40);
    const bright = flatPicture(120, 120, 150);
    paintSource(dark, 60, 60, 100, 2);
    paintSource(bright, 60, 60, 100, 2);
    const onDark = measureSourceSize(dark, 60, 60, skyBuffer());
    const onBright = measureSourceSize(bright, 60, 60, skyBuffer());
    assert.ok(Math.abs(onDark.peak - peakHeightOf(100, 2)) < 0.01, `peak ${onDark.peak}`);
    assert.ok(Math.abs(onBright.peak - onDark.peak) < 0.01, `peak ${onBright.peak}`);
    assert.ok(Math.abs(onBright.halfMaxRadius - onDark.halfMaxRadius) < 0.001);
    assert.equal(onDark.brightest, 140);
    assert.equal(onBright.brightest, 250);
  });

  it("reads the half-maximum radius of a round star", () => {
    for (const sigmaPx of [1, 1.5, 2, 3]) {
      const picture = flatPicture(120, 120);
      paintSource(picture, 60, 60, 100, sigmaPx);
      const { halfMaxRadius } = measureSourceSize(picture, 60, 60, skyBuffer());
      assert.ok(
        Math.abs(halfMaxRadius - sigmaPx * HALF_MAX_PER_SIGMA) < 0.05,
        `${halfMaxRadius} for a width of ${sigmaPx}`,
      );
    }
  });

  it("gives the same size whatever the brightness of the star", () => {
    const sizes = [20, 60, 180].map((amplitude) => {
      const picture = flatPicture(120, 120);
      paintSource(picture, 60, 60, amplitude, 2);
      return measureSourceSize(picture, 60, 60, skyBuffer()).halfMaxRadius;
    });
    assert.ok(Math.abs(sizes[0] - sizes[1]) < 0.001 && Math.abs(sizes[1] - sizes[2]) < 0.001, sizes.join(", "));
  });

  it("caps the radius at the outer edge of the profile for a source far wider than a star", () => {
    const picture = flatPicture(200, 200);
    paintSource(picture, 100, 100, 100, 30);
    assert.equal(measureSourceSize(picture, 100, 100, skyBuffer()).halfMaxRadius, 8);
  });

  it("gives no radius when the centre is not above the sky", () => {
    const empty = measureSourceSize(flatPicture(120, 120), 60, 60, skyBuffer());
    assert.equal(empty.peak, 0);
    assert.equal(empty.brightest, SKY);
    assert.ok(Number.isNaN(empty.halfMaxRadius));

    const hole = flatPicture(120, 120);
    hole.data[60 * 120 + 60] = 10;
    const dip = measureSourceSize(hole, 60, 60, skyBuffer());
    assert.equal(dip.peak, -6);
    assert.ok(Number.isNaN(dip.halfMaxRadius));
  });

  it("measures a star near a corner from the sky that is left", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 3, 3, 100, 2);
    const size = measureSourceSize(picture, 3, 3, skyBuffer());
    assert.ok(Math.abs(size.peak - peakHeightOf(100, 2)) < 0.01, `peak ${size.peak}`);
    assert.ok(Math.abs(size.halfMaxRadius - STAR_HALF_MAX_PX) < 0.05, `radius ${size.halfMaxRadius}`);
  });

  it("returns null in a picture too small to leave sky around the source", () => {
    const picture = flatPicture(10, 10);
    paintSource(picture, 5, 5, 100, 2);
    assert.equal(measureSourceSize(picture, 5, 5, skyBuffer()), null);
  });

  it("does not depend on what the sky buffer held before", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 100, 2);
    const used = skyBuffer().fill(999);
    assert.deepEqual(measureSourceSize(picture, 60, 60, used), measureSourceSize(picture, 60, 60, skyBuffer()));
  });
});

describe("buildStellarLocus", () => {
  it("reads the size of a star at every peak height from a field of equal stars", () => {
    const { picture, stars } = starField();
    const locus = buildStellarLocus(picture);
    assert.equal(locus.sources, stars.length);
    assert.equal(locus.bins.length, STAR_AMPLITUDES.length);
    for (const bin of locus.bins) {
      assert.ok(Math.abs(bin.size - STAR_HALF_MAX_PX) < 0.05, `size ${bin.size} at ${bin.logPeak}`);
    }
    assert.equal(locus.reliable, true);
    assert.ok(locus.relativeScatter < POINT_SOURCE.MAX_RELATIVE_SCATTER, `relative scatter ${locus.relativeScatter}`);
  });

  it("puts every star in the bin of its peak height, the faintest bin first", () => {
    const { picture, stars } = starField();
    const { bins } = buildStellarLocus(picture);
    assert.deepEqual(
      bins.map((bin) => bin.logPeak),
      bins.map((bin) => bin.logPeak).sort((a, b) => a - b),
    );
    STAR_AMPLITUDES.forEach((amplitude, i) => {
      const logPeak = Math.log10(peakHeightOf(amplitude, STAR_SIGMA_PX));
      assert.ok(
        Math.abs(bins[i].logPeak - logPeak) <= POINT_SOURCE.BIN_DECADES / 2,
        `bin ${bins[i].logPeak} for a peak of ${logPeak}`,
      );
      assert.equal(bins[i].sources, stars.filter((star) => star.amplitude === amplitude).length);
    });
  });

  it("never reports a scatter below the floor, even for stars that are all alike", () => {
    const { bins } = buildStellarLocus(starField().picture);
    for (const bin of bins) assert.equal(bin.scatter, POINT_SOURCE.MIN_SCATTER_PX);
  });

  it("stays tight and reliable on a noisy sky", () => {
    const { picture, stars } = starField({ noiseSigma: 2 });
    const locus = buildStellarLocus(picture);
    assert.equal(locus.sources, stars.length);
    assert.equal(locus.bins.length, STAR_AMPLITUDES.length);
    for (const bin of locus.bins) {
      assert.ok(Math.abs(bin.size - STAR_HALF_MAX_PX) < 0.15, `size ${bin.size} at ${bin.logPeak}`);
      assert.ok(bin.scatter >= POINT_SOURCE.MIN_SCATTER_PX);
    }
    assert.equal(locus.reliable, true);
  });

  it("is not reliable when the sources have all kinds of sizes", () => {
    const random = createSeededRandom(9);
    const { picture } = starField({ sigmaOf: () => 1 + 4 * random() });
    const locus = buildStellarLocus(picture);
    assert.equal(locus.bins.length, STAR_AMPLITUDES.length);
    assert.ok(locus.relativeScatter >= POINT_SOURCE.MAX_RELATIVE_SCATTER, `relative scatter ${locus.relativeScatter}`);
    assert.equal(locus.reliable, false);
  });

  it("leaves out the sources whose brightest pixel is clipped", () => {
    // A seventh brightness: 200 stays below white on a sky of 40, 220 does not.
    const fieldWith = (brightest) => {
      const amplitudes = [...STAR_AMPLITUDES, brightest];
      const field = starField({ amplitudeOf: (index) => amplitudes[index % amplitudes.length] });
      clipAtWhite(field.picture);
      return field;
    };

    const unclipped = fieldWith(200);
    const whole = buildStellarLocus(unclipped.picture);
    assert.equal(whole.sources, unclipped.stars.length);
    assert.equal(whole.bins.length, STAR_AMPLITUDES.length + 1);

    const clipped = fieldWith(220);
    const locus = buildStellarLocus(clipped.picture);
    assert.equal(locus.sources, clipped.stars.filter((star) => star.amplitude !== 220).length);
    assert.equal(locus.bins.length, STAR_AMPLITUDES.length);
    assert.equal(locus.reliable, true);
  });

  it("gives a bin a stellar size from 15 sources on", () => {
    const rowOf = (count) => starField({ columns: count, rows: 1, amplitudeOf: () => 60 }).picture;

    const tooFew = buildStellarLocus(rowOf(14));
    assert.deepEqual(tooFew.bins, []);
    assert.equal(tooFew.sources, 14);

    const enough = buildStellarLocus(rowOf(15));
    assert.equal(enough.bins.length, 1);
    assert.equal(enough.bins[0].sources, 15);
  });

  it("has no bins, an infinite relative scatter and no trust when the picture has too few sources", () => {
    for (const picture of [flatPicture(200, 200), starField({ columns: 5, rows: 2 }).picture]) {
      const locus = buildStellarLocus(picture);
      assert.deepEqual(locus.bins, []);
      assert.equal(locus.relativeScatter, Number.POSITIVE_INFINITY);
      assert.equal(locus.reliable, false);
    }
    assert.equal(buildStellarLocus(flatPicture(200, 200)).sources, 0);
  });

  it("measures no more than the allowed number of sources, taken evenly from the whole picture", () => {
    // 4,000 stars, the upper half faint and the lower half bright: every second one is measured.
    const { picture, stars } = starField({
      columns: 80,
      rows: 50,
      spacing: 24,
      sigmaOf: () => 1.5,
      amplitudeOf: (index, row) => (row < 25 ? 30 : 90),
    });
    assert.equal(detectSources(picture).length, stars.length);
    const locus = buildStellarLocus(picture);
    assert.equal(locus.sources, POINT_SOURCE.MAX_LOCUS_SOURCES);
    assert.deepEqual(
      locus.bins.map((bin) => bin.sources),
      [POINT_SOURCE.MAX_LOCUS_SOURCES / 2, POINT_SOURCE.MAX_LOCUS_SOURCES / 2],
    );
  });
});

describe("stellarSizeAt", () => {
  const locus = locusOf([
    { logPeak: 1, size: 2, scatter: 0.1 },
    { logPeak: 2, size: 3, scatter: 0.3 },
    { logPeak: 2.5, size: 5, scatter: 0.2 },
  ]);

  /**
   * @param {{ size: number, scatter: number }} actual
   * @param {{ size: number, scatter: number }} expected
   * @returns {void}
   */
  const assertClose = (actual, expected) => {
    assert.ok(Math.abs(actual.size - expected.size) < 1e-9, `size ${actual.size}`);
    assert.ok(Math.abs(actual.scatter - expected.scatter) < 1e-9, `scatter ${actual.scatter}`);
  };

  it("gives the values of a bin at its own peak height", () => {
    assertClose(stellarSizeAt(locus, 10), { size: 2, scatter: 0.1 });
    assertClose(stellarSizeAt(locus, 100), { size: 3, scatter: 0.3 });
  });

  it("interpolates between two bins along the logarithm of the peak height", () => {
    assertClose(stellarSizeAt(locus, 10 ** 1.5), { size: 2.5, scatter: 0.2 });
    assertClose(stellarSizeAt(locus, 10 ** 1.25), { size: 2.25, scatter: 0.15 });
    assertClose(stellarSizeAt(locus, 10 ** 2.25), { size: 4, scatter: 0.25 });
  });

  it("holds the first bin for fainter sources and the last bin for brighter ones", () => {
    assert.deepEqual(stellarSizeAt(locus, 3), { size: 2, scatter: 0.1 });
    assert.deepEqual(stellarSizeAt(locus, 0), { size: 2, scatter: 0.1 });
    assert.deepEqual(stellarSizeAt(locus, -5), { size: 2, scatter: 0.1 });
    assert.deepEqual(stellarSizeAt(locus, 1000), { size: 5, scatter: 0.2 });
  });

  it("gives the one bin of a locus that has a single bin", () => {
    const single = locusOf([{ logPeak: 1.5, size: 2.4, scatter: 0.05 }]);
    for (const peak of [1, 10 ** 1.5, 500]) {
      assert.deepEqual(stellarSizeAt(single, peak), { size: 2.4, scatter: 0.05 });
    }
  });

  it("returns null for a locus without bins", () => {
    assert.equal(stellarSizeAt(locusOf([]), 50), null);
  });
});

describe("brightestSpot", () => {
  it("finds the centre of a source near the position", () => {
    const picture = flatPicture(40, 30, 10);
    paintSource(picture, 20, 15, 100, 2);
    assert.deepEqual(brightestSpot(picture, 18, 16, 4), { x: 20, y: 15 });
    assert.deepEqual(brightestSpot(picture, 18.4, 16.3, 4), { x: 20, y: 15 });
  });

  it("stays within the reach of the position", () => {
    const picture = flatPicture(60, 30, 10);
    paintSource(picture, 30, 15, 100, 2);
    const spot = brightestSpot(picture, 18, 16, 4);
    assert.deepEqual(spot, { x: 22, y: 16 });
    assert.ok(Math.hypot(spot.x - 18, spot.y - 16) <= 4);
  });

  it("gives the position itself with a reach of zero", () => {
    const picture = flatPicture(40, 30, 10);
    paintSource(picture, 20, 15, 100, 2);
    assert.deepEqual(brightestSpot(picture, 10, 10, 0), { x: 10, y: 10 });
  });

  it("takes the first pixel in row order when several are equally bright", () => {
    // A single bright pixel is in the 3 x 3 neighbourhood of nine pixels alike.
    const picture = flatPicture(40, 30, 10);
    picture.data[9 * 40 + 12] = 200;
    assert.deepEqual(brightestSpot(picture, 10, 10, 3), { x: 11, y: 8 });
    assert.deepEqual(brightestSpot(flatPicture(40, 30, 10), 10, 10, 2), { x: 10, y: 8 });
  });

  it("never picks a pixel of the outermost rows and columns", () => {
    const picture = flatPicture(40, 30, 10);
    picture.data[0] = 250;
    assert.deepEqual(brightestSpot(picture, 1, 1, 3), { x: 1, y: 1 });
    assert.deepEqual(brightestSpot(picture, 0, 0, 2), { x: 1, y: 1 });
  });

  it("returns null when no pixel is within reach", () => {
    const picture = flatPicture(40, 30, 10);
    assert.equal(brightestSpot(picture, -50, -50, 3), null);
    assert.equal(brightestSpot(picture, 0, 0, 0.5), null);
    assert.equal(brightestSpot(picture, 10.5, 10.5, 0), null);
  });
});

describe("lightExtentSigma", () => {
  it("is the excess of the size over a star's, in stellar scatters", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 60, 3);
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    const { halfMaxRadius } = measureSourceSize(picture, 60, 60, skyBuffer());
    const extent = lightExtentSigma(picture, locus, 60, 60, 3);
    assert.ok(Math.abs(extent - (halfMaxRadius - 2) / 0.5) < 1e-9, `extent ${extent}`);
    assert.ok(Math.abs(extent - (3 * HALF_MAX_PER_SIGMA - 2) / 0.5) < 0.1, `extent ${extent}`);
  });

  it("is negative for light that is tighter than a star", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 60, 1);
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    assert.ok(lightExtentSigma(picture, locus, 60, 60, 3) < -1);
  });

  it("tells a small galaxy from the stars of the picture", () => {
    const { picture, stars } = starField();
    const locus = buildStellarLocus(picture);
    // Between four stars, as bright as they are and twice as wide.
    paintSource(picture, 304, 304, 60, 2 * STAR_SIGMA_PX);

    for (const star of stars.slice(0, 12)) {
      const extent = lightExtentSigma(picture, locus, star.x, star.y, 3);
      assert.ok(Math.abs(extent) < POINT_SOURCE.MIN_EXTENT_SIGMA, `star at ${star.x}, ${star.y}: ${extent}`);
    }
    const galaxy = lightExtentSigma(picture, locus, 304, 304, 3);
    assert.ok(galaxy > POINT_SOURCE.MIN_EXTENT_SIGMA, `galaxy: ${galaxy}`);
  });

  it("tells them apart on a noisy sky too", () => {
    const { picture, stars } = starField({ noiseSigma: 2 });
    const locus = buildStellarLocus(picture);
    paintSource(picture, 304, 304, 60, 2 * STAR_SIGMA_PX);

    const starLike = stars.filter(
      (star) => lightExtentSigma(picture, locus, star.x, star.y, 3) < POINT_SOURCE.MIN_EXTENT_SIGMA,
    );
    assert.ok(starLike.length >= 0.9 * stars.length, `${starLike.length} of ${stars.length} stars look like a star`);
    const galaxy = lightExtentSigma(picture, locus, 304, 304, 3);
    assert.ok(galaxy > POINT_SOURCE.MIN_EXTENT_SIGMA, `galaxy: ${galaxy}`);
  });

  it("measures at the brightest spot within reach of the position", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 60, 3);
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    assert.equal(lightExtentSigma(picture, locus, 62, 59, 4), lightExtentSigma(picture, locus, 60, 60, 0));
  });

  it("is NaN where there is no light above the sky", () => {
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    assert.ok(Number.isNaN(lightExtentSigma(flatPicture(120, 120), locus, 60, 60, 3)));
  });

  it("is NaN when the position is outside the picture", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 60, 3);
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    assert.ok(Number.isNaN(lightExtentSigma(picture, locus, -40, -40, 3)));
  });

  it("is NaN when the picture is too small to leave sky around the light", () => {
    const picture = flatPicture(10, 10);
    paintSource(picture, 5, 5, 60, 2);
    const locus = locusOf([{ logPeak: 1.5, size: 2, scatter: 0.5 }]);
    assert.ok(Number.isNaN(lightExtentSigma(picture, locus, 5, 5, 2)));
  });

  it("is NaN when the locus has no bins", () => {
    const picture = flatPicture(120, 120);
    paintSource(picture, 60, 60, 60, 3);
    assert.ok(Number.isNaN(lightExtentSigma(picture, locusOf([]), 60, 60, 3)));
  });
});
