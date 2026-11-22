import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseWcsHeader,
  skyToPixel,
  skyToImageFraction,
} from "./wcs-projection.util.js";
import {
  IC342_WCS_HEADER,
  IC342_IMAGE_WIDTH,
  IC342_IMAGE_HEIGHT,
} from "../test/fixtures/ic342-wcs.fixture.js";

/**
 * Builds a header as solve-field writes it: 80-character cards, no separator.
 *
 * @param {Record<string, number | string>} keywords
 * @returns {string}
 */
function buildHeader(keywords) {
  return Object.entries(keywords)
    .map(([keyword, value]) => `${keyword.padEnd(8)}= ${String(value).padStart(20)} / comment`.padEnd(80))
    .join("")
    .concat("END".padEnd(80));
}

/** A plain TAN solution: north up, east left, 3.6 arcsec per pixel, 1000 x 800 px. */
const PLAIN_TAN = {
  CTYPE1: "'RA---TAN'",
  CTYPE2: "'DEC--TAN'",
  CRVAL1: 10,
  CRVAL2: 0,
  CRPIX1: 500.5,
  CRPIX2: 400.5,
  CD1_1: -0.001,
  CD1_2: 0,
  CD2_1: 0,
  CD2_2: -0.001,
  IMAGEW: 1000,
  IMAGEH: 800,
};

/**
 * Pixel position with the centre of the first pixel at (0, 0), from the
 * fractions the util returns.
 *
 * @param {{x: number, y: number}} fraction
 * @returns {{x: number, y: number}}
 */
function toZeroBasedPixel(fraction) {
  return {
    x: fraction.x * IC342_IMAGE_WIDTH - 0.5,
    y: fraction.y * IC342_IMAGE_HEIGHT - 0.5,
  };
}

describe("parseWcsHeader", () => {
  it("reads the reference point, the CD matrix and the picture size of a real solve", () => {
    const wcs = parseWcsHeader(IC342_WCS_HEADER);
    assert.equal(wcs.crval1, 57.5975950415);
    assert.equal(wcs.crval2, 68.1247277422);
    assert.equal(wcs.crpix1, 766.96988678);
    assert.equal(wcs.crpix2, 452.579349518);
    assert.equal(wcs.cd11, 9.07859234108e-5);
    assert.equal(wcs.cd12, -0.000760801321202);
    assert.equal(wcs.cd21, 0.000760850720072);
    assert.equal(wcs.cd22, 9.08538925647e-5);
    assert.equal(wcs.imageWidth, IC342_IMAGE_WIDTH);
    assert.equal(wcs.imageHeight, IC342_IMAGE_HEIGHT);
  });

  it("reads the inverse SIP terms and leaves the forward ones out", () => {
    const wcs = parseWcsHeader(IC342_WCS_HEADER);
    // Second order: AP_0_0, AP_0_1, AP_0_2, AP_1_0, AP_1_1, AP_2_0 (and the same for BP).
    assert.equal(wcs.inverseSipX.length, 6);
    assert.equal(wcs.inverseSipY.length, 6);
    assert.deepEqual(
      wcs.inverseSipX.find((term) => term.p === 1 && term.q === 1),
      { p: 1, q: 1, value: -2.91233156856e-7 },
    );
    assert.deepEqual(
      wcs.inverseSipY.find((term) => term.p === 0 && term.q === 0),
      { p: 0, q: 0, value: -4.16534914956e-5 },
    );
  });

  it("derives the pixel scale from the CD matrix", () => {
    const wcs = parseWcsHeader(IC342_WCS_HEADER);
    // solve-field reported 2.75842 arcsec per pixel for this solve.
    assert.ok(Math.abs(wcs.arcsecPerPixel - 2.75842) < 1e-4, String(wcs.arcsecPerPixel));
  });

  it("reads a header with one card per line the same way", () => {
    const cards = [];
    for (let i = 0; i < IC342_WCS_HEADER.length; i += 80) {
      cards.push(IC342_WCS_HEADER.slice(i, i + 80).trimEnd());
    }
    assert.deepEqual(parseWcsHeader(cards.join("\n")), parseWcsHeader(IC342_WCS_HEADER));
  });

  it("returns a solution that cannot be changed", () => {
    const wcs = parseWcsHeader(IC342_WCS_HEADER);
    assert.ok(Object.isFrozen(wcs));
    assert.ok(Object.isFrozen(wcs.inverseSipX));
  });

  it("returns null when the text is not a usable plate solution", () => {
    const { CD2_2: _cd22, ...withoutCd22 } = PLAIN_TAN;
    assert.equal(parseWcsHeader(buildHeader(withoutCd22)), null, "missing keyword");
    assert.equal(parseWcsHeader(buildHeader({ ...PLAIN_TAN, CD1_1: 0 })), null, "singular CD matrix");
    assert.equal(parseWcsHeader(buildHeader({ ...PLAIN_TAN, IMAGEW: 0 })), null, "empty picture");
    assert.equal(parseWcsHeader(buildHeader({ ...PLAIN_TAN, CRVAL1: "'abc'" })), null, "text value");
    assert.equal(parseWcsHeader("SIMPLE  =                    T\nCTYPE1  = 'RA---TAN'\n"), null);
    assert.equal(parseWcsHeader(""), null);
    assert.equal(parseWcsHeader(null), null);
    assert.equal(parseWcsHeader(undefined), null);
  });
});

describe("skyToImageFraction with a real TAN-SIP solve (IC 342 frame)", () => {
  const wcs = parseWcsHeader(IC342_WCS_HEADER);

  it("puts the IC 342 nucleus within 3 px of where it is in the picture", () => {
    const pixel = toZeroBasedPixel(skyToImageFraction(wcs, 56.70214, 68.09611));
    assert.ok(Math.hypot(pixel.x - 680, pixel.y - 879) < 3, JSON.stringify(pixel));
  });

  it("puts PGC 13693 within 3 px of where it is in the picture", () => {
    const pixel = toZeroBasedPixel(skyToImageFraction(wcs, 55.940833, 68.301389));
    assert.ok(Math.hypot(pixel.x - 910, pixel.y - 1273) < 3, JSON.stringify(pixel));
  });

  it("puts the field centre the solver reported in the middle of the picture", () => {
    const fraction = skyToImageFraction(wcs, 56.669365, 68.127537);
    assert.ok(Math.abs(fraction.x - 0.5) < 1e-3, String(fraction.x));
    assert.ok(Math.abs(fraction.y - 0.5) < 1e-3, String(fraction.y));
  });

  it("agrees with astropy on the same header, inside and outside the picture", () => {
    // Reference: astropy.wcs.WCS(header).all_world2pix(ra, dec, 1), which
    // inverts the forward SIP polynomial instead of using AP/BP.
    const reference = [
      { ra: 56.70214, dec: 68.09611, pixelX: 681.367, pixelY: 881.379 },
      { ra: 55.940833, dec: 68.301389, pixelX: 911.835, pixelY: 1274.836 },
      { ra: 56.0, dec: 68.0, pixelX: 522.9, pixelY: 1209.836 },
      { ra: 58.5, dec: 68.9, pixelX: 1825.36, pixelY: 151.557 },
      { ra: 54.9, dec: 67.4, pixelX: -302.62, pixelY: 1686.431 },
    ];
    for (const { ra, dec, pixelX, pixelY } of reference) {
      const pixel = skyToPixel(wcs, ra, dec);
      assert.ok(Math.abs(pixel.pixelX - pixelX) < 0.01, `x of ${ra}, ${dec}: ${pixel.pixelX}`);
      assert.ok(Math.abs(pixel.pixelY - pixelY) < 0.01, `y of ${ra}, ${dec}: ${pixel.pixelY}`);
    }
  });

  it("returns fractions below 0 or above 1 for a position outside the picture", () => {
    const fraction = skyToImageFraction(wcs, 54.9, 67.4);
    assert.ok(fraction.x < 0, String(fraction.x));
    assert.ok(fraction.y > 0 && fraction.y < 1, String(fraction.y));
  });
});

describe("skyToPixel with a plain TAN solve", () => {
  const wcs = parseWcsHeader(buildHeader(PLAIN_TAN));

  it("has no distortion terms", () => {
    assert.equal(wcs.inverseSipX.length, 0);
    assert.equal(wcs.inverseSipY.length, 0);
    assert.ok(Math.abs(wcs.arcsecPerPixel - 3.6) < 1e-9);
  });

  it("puts the reference point on the reference pixel", () => {
    assert.deepEqual(skyToPixel(wcs, 10, 0), { pixelX: 500.5, pixelY: 400.5 });
    assert.deepEqual(skyToImageFraction(wcs, 10, 0), { x: 0.5, y: 0.5 });
  });

  it("follows the gnomonic projection away from the reference point", () => {
    // 0.5 degrees east on the equator: xi = tan(0.5 deg), in degrees.
    const xiDeg = (Math.tan((0.5 * Math.PI) / 180) * 180) / Math.PI;
    const east = skyToPixel(wcs, 10.5, 0);
    assert.ok(Math.abs(east.pixelX - (500.5 - xiDeg / 0.001)) < 1e-6, String(east.pixelX));
    assert.ok(Math.abs(east.pixelY - 400.5) < 1e-6, String(east.pixelY));

    // 0.5 degrees north: rows are numbered from the top, so y decreases.
    const north = skyToPixel(wcs, 10, 0.5);
    assert.ok(Math.abs(north.pixelX - 500.5) < 1e-6, String(north.pixelX));
    assert.ok(Math.abs(north.pixelY - (400.5 - xiDeg / 0.001)) < 1e-6, String(north.pixelY));
  });

  it("measures fractions from the top-left corner of the first pixel", () => {
    // The centre of the first pixel (FITS 1, 1) is half a pixel into the picture.
    const first = parseWcsHeader(buildHeader({ ...PLAIN_TAN, CRPIX1: 1, CRPIX2: 1 }));
    assert.deepEqual(skyToImageFraction(first, 10, 0), { x: 0.5 / 1000, y: 0.5 / 800 });
    // The centre of the last pixel is half a pixel short of the far corner.
    const last = parseWcsHeader(buildHeader({ ...PLAIN_TAN, CRPIX1: 1000, CRPIX2: 800 }));
    assert.deepEqual(skyToImageFraction(last, 10, 0), { x: 999.5 / 1000, y: 799.5 / 800 });
  });

  it("projects across the 0/360 degree seam of right ascension", () => {
    const seam = parseWcsHeader(buildHeader({ ...PLAIN_TAN, CRVAL1: 359.9 }));
    const pixel = skyToPixel(seam, 0.1, 0);
    assert.ok(Math.abs(pixel.pixelX - (500.5 - 200)) < 0.01, String(pixel.pixelX));
  });
});

describe("skyToPixel behind the tangent plane", () => {
  const wcs = parseWcsHeader(buildHeader(PLAIN_TAN));

  it("returns null for the point opposite the reference point", () => {
    assert.equal(skyToPixel(wcs, 190, 0), null);
    assert.equal(skyToImageFraction(wcs, 190, 0), null);
  });

  it("returns null 90 degrees or more from the reference point", () => {
    assert.equal(skyToPixel(wcs, 100, 0), null);
    assert.equal(skyToPixel(wcs, 10, 90), null);
    assert.equal(skyToPixel(wcs, 130, 20), null);
  });

  it("still projects a point just short of 90 degrees away", () => {
    const pixel = skyToPixel(wcs, 99, 0);
    assert.ok(pixel !== null && Number.isFinite(pixel.pixelX));
  });
});
