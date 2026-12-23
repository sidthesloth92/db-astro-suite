import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  toGreyscale,
  starMaskRadiusPx,
  buildStarMask,
  createApertureMeter,
  emptySkyThresholds,
  thresholdForRadius,
  apertureRadiusPx,
  measureTargets,
  runMeasureJob,
} from "./image-measure.util.js";
import { createSeededRandom } from "./seeded-random.util.js";
import { APERTURE, EMPTY_SKY } from "../constants/image-measure.constants.js";
import {
  createNoisySky,
  paintSource,
  addGradient,
  toRgbPixels,
} from "../test/synthetic-sky.util.js";

/** Pixel scale of the synthetic pictures: a 0.4 arcmin object has a 6 px radius. */
const ARCSEC_PER_PIXEL = 2;

/**
 * A picture with no star mask at all.
 *
 * @param {{ data: Float32Array, width: number, height: number }} picture
 * @returns {{ data: Float32Array, mask: Uint8Array, width: number, height: number }}
 */
function unmasked(picture) {
  return { ...picture, mask: new Uint8Array(picture.width * picture.height) };
}

/**
 * A picture where every pixel has the same grey level.
 *
 * @param {number} width
 * @param {number} height
 * @param {number} level
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
function flatPicture(width, height, level) {
  return { data: new Float32Array(width * height).fill(level), width, height };
}

/** Positions of the injected galaxies: a grid well inside a 600 x 600 picture. */
const BLOB_POSITIONS = [];
for (let row = 0; row < 4; row += 1) {
  for (let column = 0; column < 5; column += 1) {
    BLOB_POSITIONS.push({ x: 90 + column * 105 + row * 3.3, y: 100 + row * 130 + column * 2.7 });
  }
}

/**
 * A 600 x 600 noisy sky with twenty small galaxies painted on it.
 *
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
function skyWithGalaxies() {
  const picture = createNoisySky({ width: 600, height: 600, seed: 11 });
  for (const { x, y } of BLOB_POSITIONS) paintSource(picture, x, y, 25, 2.5);
  return picture;
}

describe("toGreyscale", () => {
  it("averages red, green and blue", () => {
    const grey = toGreyscale(Uint8Array.from([30, 60, 90, 0, 0, 255]), 2, 1, 3);
    assert.deepEqual([...grey], [60, 85]);
  });

  it("ignores the alpha channel of an RGBA picture", () => {
    const grey = toGreyscale(Uint8Array.from([30, 60, 90, 7, 3, 3, 3, 200]), 2, 1, 4);
    assert.deepEqual([...grey], [60, 3]);
  });

  it("uses the first channel of a grey picture, with or without alpha", () => {
    assert.deepEqual([...toGreyscale(Uint8Array.from([10, 20, 30]), 3, 1, 1)], [10, 20, 30]);
    assert.deepEqual([...toGreyscale(Uint8Array.from([10, 255, 20, 0]), 2, 1, 2)], [10, 20]);
  });
});

describe("starMaskRadiusPx", () => {
  it("is 4.5 arcsec at the reference magnitude, converted to pixels", () => {
    assert.equal(starMaskRadiusPx(17.5, 1), 4.5);
    assert.equal(starMaskRadiusPx(17.5, 1.5), 3);
  });

  it("grows by 3.2 arcsec per magnitude of brightness", () => {
    assert.ok(Math.abs(starMaskRadiusPx(12.5, 1) - (4.5 + 3.2 * 5)) < 1e-9);
    assert.ok(Math.abs(starMaskRadiusPx(12.5, 2) - (4.5 + 3.2 * 5) / 2) < 1e-9);
  });

  it("never goes below 2.5 px or above 60 px", () => {
    assert.equal(starMaskRadiusPx(20, 5), 2.5);
    assert.equal(starMaskRadiusPx(-1, 0.5), 60);
  });
});

describe("buildStarMask", () => {
  it("masks a disc around a star and nothing else", () => {
    // Magnitude 12.5 at 2 arcsec per pixel: radius 10.25 px.
    const mask = buildStarMask(100, 80, [{ x: 50, y: 40, magnitude: 12.5 }], ARCSEC_PER_PIXEL);
    assert.equal(mask[40 * 100 + 50], 1, "centre");
    assert.equal(mask[40 * 100 + 60], 1, "10 px to the right");
    assert.equal(mask[40 * 100 + 61], 0, "11 px to the right");
    assert.equal(mask[51 * 100 + 50], 0, "11 px below");
    const covered = mask.reduce((sum, value) => sum + value, 0);
    const disc = Math.PI * 10.25 * 10.25;
    assert.ok(Math.abs(covered - disc) < 0.05 * disc, `${covered} pixels for a disc of ${disc}`);
  });

  it("leaves out a star without a magnitude", () => {
    const mask = buildStarMask(50, 50, [{ x: 25, y: 25, magnitude: NaN }], ARCSEC_PER_PIXEL);
    assert.equal(mask.reduce((sum, value) => sum + value, 0), 0);
  });

  it("keeps the part of a disc that reaches into the picture from outside", () => {
    const mask = buildStarMask(50, 50, [{ x: -3, y: 25, magnitude: 12.5 }], ARCSEC_PER_PIXEL);
    assert.equal(mask[25 * 50 + 0], 1);
    assert.equal(mask[25 * 50 + 7], 1);
    assert.equal(mask[25 * 50 + 8], 0);
  });

  it("ignores a star far outside the picture", () => {
    const mask = buildStarMask(50, 50, [{ x: 500, y: -400, magnitude: 5 }], ARCSEC_PER_PIXEL);
    assert.equal(mask.reduce((sum, value) => sum + value, 0), 0);
  });
});

describe("createApertureMeter", () => {
  it("returns the excess over the sky in units of the noise of the median", () => {
    // A flat sky has no scatter, so the noise floor (0.6) applies.
    const picture = flatPicture(120, 120, 50);
    let aperturePixels = 0;
    for (let y = 0; y < 120; y += 1) {
      for (let x = 0; x < 120; x += 1) {
        if ((x - 60) ** 2 + (y - 60) ** 2 <= 5 * 5) {
          picture.data[y * 120 + x] = 53;
          aperturePixels += 1;
        }
      }
    }
    const snr = createApertureMeter(unmasked(picture))(60, 60, 5);
    const expected =
      3 / ((APERTURE.MEDIAN_NOISE_FACTOR * APERTURE.SIGMA_FLOOR) / Math.sqrt(aperturePixels / 9));
    assert.ok(Math.abs(snr - expected) < 1e-6, `${snr} vs ${expected}`);
  });

  it("is zero on a flat sky", () => {
    assert.equal(createApertureMeter(unmasked(flatPicture(100, 100, 42)))(50, 50, 4), 0);
  });

  it("uses the annulus between 1.6 r + 2 and 2.6 r + 7 for the sky", () => {
    // r = 5: annulus from 10 to 20 px. Light outside the annulus must not count.
    const picture = flatPicture(120, 120, 50);
    for (let y = 0; y < 120; y += 1) {
      for (let x = 0; x < 120; x += 1) {
        const distance = Math.hypot(x - 60, y - 60);
        if ((distance > 5.5 && distance < 9.5) || distance > 20.5) picture.data[y * 120 + x] = 200;
      }
    }
    assert.equal(createApertureMeter(unmasked(picture))(60, 60, 5), 0);
  });

  it("counts only the pixels of the annulus as sky", () => {
    // r = 5: with the whole annulus (10 to 20 px) masked there is no sky
    // pixel, however many unmasked pixels lie in the gap inside it or beyond it.
    const image = unmasked(flatPicture(120, 120, 50));
    const annulusPixels = [];
    for (let y = 0; y < 120; y += 1) {
      for (let x = 0; x < 120; x += 1) {
        const distance = Math.hypot(x - 60, y - 60);
        if (distance >= 10 && distance <= 20) {
          image.mask[y * 120 + x] = 1;
          annulusPixels.push(y * 120 + x);
        }
      }
    }
    const measureAt = createApertureMeter(image);
    assert.equal(measureAt(60, 60, 5), null);

    // Twenty unmasked annulus pixels are enough again.
    for (const index of annulusPixels.slice(0, 19)) image.mask[index] = 0;
    assert.equal(measureAt(60, 60, 5), null, "19 sky pixels");
    image.mask[annulusPixels[19]] = 0;
    assert.equal(measureAt(60, 60, 5), 0, "20 sky pixels");
  });

  it("raises a radius below 3 px to 3 px", () => {
    const picture = createNoisySky({ width: 100, height: 100, seed: 3 });
    const measureAt = createApertureMeter(unmasked(picture));
    assert.equal(measureAt(50, 50, 1), measureAt(50, 50, 3));
  });

  it("returns null when fewer than 6 aperture pixels are unmasked", () => {
    const picture = flatPicture(100, 100, 50);
    const image = unmasked(picture);
    // Mask the whole aperture of radius 3 around (50, 50) except five pixels.
    let kept = 0;
    for (let y = 46; y <= 54; y += 1) {
      for (let x = 46; x <= 54; x += 1) {
        if ((x - 50) ** 2 + (y - 50) ** 2 > 9) continue;
        if (kept < 5) kept += 1;
        else image.mask[y * 100 + x] = 1;
      }
    }
    assert.equal(createApertureMeter(image)(50, 50, 3), null);
  });

  it("returns null when fewer than 20 annulus pixels are unmasked", () => {
    const image = unmasked(flatPicture(100, 100, 50));
    for (let y = 0; y < 100; y += 1) {
      for (let x = 0; x < 100; x += 1) {
        if ((x - 50) ** 2 + (y - 50) ** 2 > 9) image.mask[y * 100 + x] = 1;
      }
    }
    assert.equal(createApertureMeter(image)(50, 50, 3), null);
  });

  it("returns null for a position outside the picture or not a number", () => {
    const measureAt = createApertureMeter(unmasked(flatPicture(100, 100, 50)));
    assert.equal(measureAt(-200, 50, 4), null);
    assert.equal(measureAt(50, 900, 4), null);
    assert.equal(measureAt(NaN, 50, 4), null);
  });

  it("still measures an object at the edge when enough pixels are inside", () => {
    const measureAt = createApertureMeter(unmasked(flatPicture(100, 100, 50)));
    assert.equal(measureAt(2, 50, 4), 0);
  });
});

describe("emptySkyThresholds", () => {
  it("evaluates 2,000 positions for each of the radii 3, 4, 8 and 14 px, 30 px from the edges", () => {
    const calls = [];
    const image = unmasked(flatPicture(400, 300, 50));
    const thresholds = emptySkyThresholds(
      image,
      (x, y, radius) => {
        calls.push({ x, y, radius });
        return 0;
      },
      createSeededRandom(1),
    );
    assert.deepEqual(thresholds.map((t) => t.radiusPx), [3, 4, 8, 14]);
    assert.equal(calls.length, 8000);
    for (const radius of [3, 4, 8, 14]) {
      assert.equal(calls.filter((call) => call.radius === radius).length, 2000);
    }
    assert.ok(calls.every((call) => call.x >= 30 && call.x <= 370 && call.y >= 30 && call.y <= 270));
    // The positions spread over the whole allowed area.
    assert.ok(Math.min(...calls.map((call) => call.x)) < 40);
    assert.ok(Math.max(...calls.map((call) => call.y)) > 260);
  });

  it("takes the median of the values plus four times their robust spread", () => {
    // Values 0, 1, 2, ... 1999 for each radius: the median is 999.5 and the
    // median absolute deviation 500, so the threshold is 999.5 + 4 * 1.4826 * 500.
    let next = 0;
    const thresholds = emptySkyThresholds(
      unmasked(flatPicture(200, 200, 50)),
      () => {
        const value = next % 2000;
        next += 1;
        return value;
      },
      createSeededRandom(1),
    );
    for (const { threshold, samples } of thresholds) {
      assert.ok(Math.abs(threshold - (999.5 + 4 * 1.4826 * 500)) < 1e-9, String(threshold));
      assert.equal(samples, 2000);
    }
  });

  it("never returns a threshold below 3.0", () => {
    const picture = createNoisySky({ width: 300, height: 300, seed: 5 });
    const image = unmasked(picture);
    const thresholds = emptySkyThresholds(image, createApertureMeter(image), createSeededRandom(1));
    for (const { threshold } of thresholds) assert.ok(threshold >= EMPTY_SKY.THRESHOLD_FLOOR);
    const flat = unmasked(flatPicture(300, 300, 50));
    const flatThresholds = emptySkyThresholds(flat, createApertureMeter(flat), createSeededRandom(1));
    assert.equal(flatThresholds[0].threshold, 3.0, "a sky without any scatter stays at the floor");
  });

  it("leaves out positions without a measurement and falls back to the floor when none is left", () => {
    let call = 0;
    const half = emptySkyThresholds(
      unmasked(flatPicture(200, 200, 50)),
      () => {
        call += 1;
        return call % 2 === 0 ? null : 10;
      },
      createSeededRandom(1),
    );
    assert.deepEqual(half.map((t) => t.samples), [1000, 1000, 1000, 1000]);
    assert.deepEqual(half.map((t) => t.threshold), [10, 10, 10, 10]);

    const none = emptySkyThresholds(unmasked(flatPicture(200, 200, 50)), () => null, createSeededRandom(1));
    assert.deepEqual(none.map((t) => t.samples), [0, 0, 0, 0]);
    assert.deepEqual(none.map((t) => t.threshold), [3, 3, 3, 3]);
  });
});

describe("thresholdForRadius", () => {
  const thresholds = [
    { radiusPx: 4, threshold: 3.5, samples: 2000 },
    { radiusPx: 8, threshold: 5, samples: 2000 },
    { radiusPx: 14, threshold: 9, samples: 2000 },
  ];

  it("uses the threshold of the nearest reference radius", () => {
    assert.equal(thresholdForRadius(thresholds, 3), 3.5);
    assert.equal(thresholdForRadius(thresholds, 5.9), 3.5);
    assert.equal(thresholdForRadius(thresholds, 6.1), 5);
    assert.equal(thresholdForRadius(thresholds, 10.9), 5);
    assert.equal(thresholdForRadius(thresholds, 11.1), 9);
    assert.equal(thresholdForRadius(thresholds, 16), 9);
  });

  it("uses the smaller radius halfway between two", () => {
    assert.equal(thresholdForRadius(thresholds, 6), 3.5);
    assert.equal(thresholdForRadius(thresholds, 11), 5);
  });
});

describe("apertureRadiusPx", () => {
  it("is half the angular size in working pixels", () => {
    assert.equal(apertureRadiusPx(0.4, ARCSEC_PER_PIXEL), 6);
    assert.equal(apertureRadiusPx(1, 3), 10);
  });

  it("is 3 px when the size is unknown or tiny", () => {
    assert.equal(apertureRadiusPx(null, ARCSEC_PER_PIXEL), 3);
    assert.equal(apertureRadiusPx(undefined, ARCSEC_PER_PIXEL), 3);
    assert.equal(apertureRadiusPx(0, ARCSEC_PER_PIXEL), 3);
    assert.equal(apertureRadiusPx(0.05, ARCSEC_PER_PIXEL), 3);
  });

  it("is not clamped at the top, so a large object can be told apart", () => {
    assert.equal(apertureRadiusPx(4, ARCSEC_PER_PIXEL), 60);
  });
});

describe("measureTargets on a synthetic sky", () => {
  const picture = skyWithGalaxies();
  const galaxies = BLOB_POSITIONS.map(({ x, y }) => ({ x, y, sizeArcmin: 0.4 }));

  it("confirms every injected galaxy", () => {
    const { visibilities } = measureTargets(picture, {
      stars: [],
      targets: galaxies,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.equal(visibilities.length, 20);
    for (const [index, visibility] of visibilities.entries()) {
      assert.ok(visibility.confirmed, `galaxy ${index} has snr ${visibility.snr}`);
      assert.ok(visibility.snr > 5, `galaxy ${index} has snr ${visibility.snr}`);
    }
  });

  it("confirms galaxies of unknown size with the 3 px aperture", () => {
    const { visibilities } = measureTargets(picture, {
      stars: [],
      targets: BLOB_POSITIONS.map(({ x, y }) => ({ x, y, sizeArcmin: null })),
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.ok(visibilities.every((visibility) => visibility.confirmed));
  });

  it("confirms fewer than 2% of 500 empty positions", () => {
    const random = createSeededRandom(99);
    const empty = [];
    while (empty.length < 500) {
      const x = 40 + random() * 520;
      const y = 40 + random() * 520;
      const nearGalaxy = BLOB_POSITIONS.some((blob) => Math.hypot(blob.x - x, blob.y - y) < 40);
      if (!nearGalaxy) empty.push({ x, y, sizeArcmin: empty.length % 2 === 0 ? null : 0.4 });
    }
    const { visibilities } = measureTargets(picture, {
      stars: [],
      targets: empty,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    const confirmed = visibilities.filter((visibility) => visibility.confirmed).length;
    assert.ok(confirmed < 10, `${confirmed} of 500 empty positions were confirmed`);
  });

  it("does not measure a galaxy that sits under a masked star", () => {
    const hidden = BLOB_POSITIONS[7];
    // Magnitude 10 at 2 arcsec per pixel: the mask disc (14 px) covers the whole aperture.
    const { visibilities, maskedFraction } = measureTargets(picture, {
      stars: [{ x: hidden.x, y: hidden.y, magnitude: 10 }],
      targets: galaxies,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.equal(visibilities[7], null, "neither confirmed nor rejected");
    assert.ok(visibilities[6].confirmed && visibilities[8].confirmed, "neighbours are unaffected");
    assert.ok(maskedFraction > 0 && maskedFraction < 0.01, String(maskedFraction));
  });

  it("does not take a bright star for a galaxy once the star is masked", () => {
    const withStar = skyWithGalaxies();
    paintSource(withStar, 300, 300, 200, 1.5);
    const target = [{ x: 303, y: 301, sizeArcmin: 0.4 }];
    const unmaskedRun = measureTargets(withStar, { stars: [], targets: target, arcsecPerPixel: ARCSEC_PER_PIXEL });
    assert.ok(unmaskedRun.visibilities[0].confirmed, "the star light is taken for a galaxy without a mask");
    const maskedRun = measureTargets(withStar, {
      stars: [{ x: 300, y: 300, magnitude: 11 }],
      targets: target,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.equal(maskedRun.visibilities[0], null, "a position under a masked star is not measured");
  });

  it("does not confirm positions on a brightness gradient without a source", () => {
    const ramp = createNoisySky({ width: 600, height: 600, seed: 21 });
    addGradient(ramp, 0.05, 0.03);
    const targets = [];
    for (let i = 0; i < 20; i += 1) {
      targets.push({ x: 80 + i * 23, y: 520 - i * 21, sizeArcmin: i % 2 === 0 ? 0.4 : 0.9 });
    }
    const { visibilities } = measureTargets(ramp, { stars: [], targets, arcsecPerPixel: ARCSEC_PER_PIXEL });
    assert.equal(visibilities.filter((visibility) => visibility.confirmed).length, 0);
    assert.ok(visibilities.every((visibility) => visibility.snr !== null));
  });

  it("does not measure an object larger than 120 px across", () => {
    const { visibilities } = measureTargets(picture, {
      stars: [],
      targets: [
        { x: 300, y: 300, sizeArcmin: 4.2 }, // radius 63 px
        { x: 300, y: 300, sizeArcmin: 4 }, // radius 60 px, the largest measured
        { x: 300, y: 300, sizeArcmin: 30 }, // the main galaxy of a frame
      ],
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.equal(visibilities[0], null);
    assert.notEqual(visibilities[1], null);
    assert.equal(visibilities[2], null);
  });

  it("does not measure a galaxy outside the picture", () => {
    const { visibilities } = measureTargets(picture, {
      stars: [],
      targets: [{ x: -80, y: 300, sizeArcmin: 0.4 }],
      arcsecPerPixel: ARCSEC_PER_PIXEL,
    });
    assert.equal(visibilities[0], null);
  });

  it("gives the same result on every run for a fixed seed", () => {
    // Unmasked faint sources lift the thresholds above the floor, so the
    // random positions matter.
    const busy = skyWithGalaxies();
    const random = createSeededRandom(4);
    for (let i = 0; i < 400; i += 1) {
      paintSource(busy, random() * 600, random() * 600, 30 + random() * 60, 1.5);
    }
    const request = { stars: [], targets: galaxies, arcsecPerPixel: ARCSEC_PER_PIXEL };
    const first = measureTargets(busy, { ...request, seed: 7 });
    const second = measureTargets(busy, { ...request, seed: 7 });
    assert.deepEqual(second, first);
    assert.ok(first.thresholds.some((entry) => entry.threshold > EMPTY_SKY.THRESHOLD_FLOOR));

    const otherSeed = measureTargets(busy, { ...request, seed: 8 });
    assert.notDeepEqual(otherSeed.thresholds, first.thresholds);

    const defaultSeed = measureTargets(busy, request);
    assert.deepEqual(defaultSeed, measureTargets(busy, { ...request, seed: EMPTY_SKY.SEED }));
  });

  it("does not change the picture it measures", () => {
    const before = Float32Array.from(picture.data);
    measureTargets(picture, { stars: [], targets: galaxies, arcsecPerPixel: ARCSEC_PER_PIXEL });
    assert.deepEqual(picture.data, before);
  });
});

describe("runMeasureJob", () => {
  const picture = skyWithGalaxies();
  const pixels = toRgbPixels(picture);

  /**
   * Fraction of the picture for a pixel index (first pixel centre is 0).
   *
   * @param {number} pixel
   * @param {number} size
   * @returns {number}
   */
  const fraction = (pixel, size) => (pixel + 0.5) / size;

  it("places targets given as fractions of the picture and measures them", () => {
    const targets = BLOB_POSITIONS.flatMap(({ x, y }) => [fraction(x, 600), fraction(y, 600), 0.4, 0]);
    const result = runMeasureJob({
      pixels,
      width: 600,
      height: 600,
      channels: 3,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
      stars: new Float64Array(0),
      targets: Float64Array.from(targets),
      seed: EMPTY_SKY.SEED,
    });
    assert.equal(result.visibilities.length, 20);
    assert.ok(result.visibilities.every((visibility) => visibility.confirmed));
    assert.equal(result.maskedFraction, 0);
    assert.deepEqual(result.thresholds.map((t) => t.radiusPx), [3, 4, 8, 14]);
  });

  it("treats a size that is not a number as unknown and masks stars given as fractions", () => {
    const hidden = BLOB_POSITIONS[3];
    const result = runMeasureJob({
      pixels,
      width: 600,
      height: 600,
      channels: 3,
      arcsecPerPixel: ARCSEC_PER_PIXEL,
      stars: Float64Array.from([fraction(hidden.x, 600), fraction(hidden.y, 600), 10]),
      targets: Float64Array.from([
        // A quasar: an unsized galaxy would be held to extended light, which
        // a picture made only of such blobs cannot show.
        fraction(BLOB_POSITIONS[0].x, 600),
        fraction(BLOB_POSITIONS[0].y, 600),
        NaN,
        1,
        fraction(hidden.x, 600),
        fraction(hidden.y, 600),
        0.4,
        0,
        0.5,
        0.5,
        20,
        0,
      ]),
      seed: EMPTY_SKY.SEED,
    });
    assert.ok(result.visibilities[0].confirmed, "unknown size is measured with the smallest aperture");
    assert.equal(result.visibilities[1], null, "under a masked star");
    assert.equal(result.visibilities[2], null, "too large to measure");
    assert.ok(result.maskedFraction > 0);
  });
});
