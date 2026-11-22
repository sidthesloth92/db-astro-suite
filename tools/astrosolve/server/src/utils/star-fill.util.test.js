import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planStarFill } from "./star-fill.util.js";

const ARCSEC = 1 / 3600;

/** A Tycho row without a distance, at the test position. */
const TARGET = Object.freeze({ id: 1, ra: 100, dec: 20, magnitude: 8.4, distanceLy: null, flags: null });

/**
 * A star row some arcseconds north of the target.
 *
 * @param {number} id
 * @param {string} catalog
 * @param {number} arcsecNorth
 * @param {Object} [values]
 * @returns {Object}
 */
function star(id, catalog, arcsecNorth, values = {}) {
  return { id, catalog, ra: 100, dec: 20 + arcsecNorth * ARCSEC, magnitude: null, distanceLy: null, ...values };
}

describe("planStarFill: distance", () => {
  it("copies the distance of the star's Gaia row, as a parallax distance with the fill flag", () => {
    const gaia = star(2, "Gaia", 0.4, { magnitude: 8.3, distanceLy: 412.5 });
    assert.deepEqual(planStarFill(TARGET, [gaia]), {
      distanceLy: 412.5,
      distanceMethod: "parallax",
      flags: 2,
    });
  });

  it("prefers a Hipparcos row over a nearer Gaia row", () => {
    const hip = star(2, "HIP", 3, { distanceLy: 97 });
    const gaia = star(3, "Gaia", 0.2, { distanceLy: 101 });
    assert.equal(planStarFill(TARGET, [gaia, hip]).distanceLy, 97);
  });

  it("takes the nearest of several rows of one catalogue", () => {
    const far = star(2, "Gaia", 4, { distanceLy: 2000 });
    const near = star(3, "Gaia", 1, { distanceLy: 300 });
    assert.equal(planStarFill(TARGET, [far, near]).distanceLy, 300);
  });

  it("ignores a row beyond 5 arcsec and a row without a distance", () => {
    assert.equal(planStarFill(TARGET, [star(2, "Gaia", 5.5, { distanceLy: 300 })]), null);
    assert.equal(planStarFill(TARGET, [star(2, "HIP", 1)]), null);
    assert.equal(planStarFill(TARGET, []), null);
  });

  it("never takes the distance from the row itself or from a catalogue that has none of its own", () => {
    const self = { ...TARGET, catalog: "Gaia", distanceLy: 5 };
    assert.equal(planStarFill(TARGET, [self]), null);
    assert.equal(planStarFill(TARGET, [star(2, "TYC", 1, { distanceLy: 50 })]), null);
  });

  it("leaves a row that has a distance alone", () => {
    const target = { ...TARGET, distanceLy: 120 };
    assert.equal(planStarFill(target, [star(2, "Gaia", 1, { distanceLy: 300 })]), null);
  });

  it("keeps the flags the row already has", () => {
    const target = { ...TARGET, flags: 1 };
    assert.equal(planStarFill(target, [star(2, "Gaia", 1, { distanceLy: 300 })]).flags, 3);
  });
});

describe("planStarFill: magnitude of a star the NGC lists", () => {
  const ngcStar = Object.freeze({ id: 1, ra: 100, dec: 20, magnitude: null, distanceLy: null, flags: null });

  it("fills magnitude and distance from the star rows at its position", () => {
    const gaia = star(2, "Gaia", 0.8, { magnitude: 12.31, distanceLy: 1890 });
    assert.deepEqual(planStarFill(ngcStar, [gaia], { fillMagnitude: true }), {
      distanceLy: 1890,
      distanceMethod: "parallax",
      flags: 2,
      magnitude: 12.31,
      magBand: "G",
    });
  });

  it("prefers the Hipparcos magnitude, then Tycho, then Gaia, each with its band", () => {
    const hip = star(2, "HIP", 2, { magnitude: 7.1 });
    const tyc = star(3, "TYC", 1, { magnitude: 7.3 });
    const gaia = star(4, "Gaia", 0.5, { magnitude: 7.0 });
    assert.deepEqual(planStarFill(ngcStar, [gaia, tyc, hip], { fillMagnitude: true }), { magnitude: 7.1, magBand: "V" });
    assert.deepEqual(planStarFill(ngcStar, [gaia, tyc], { fillMagnitude: true }), { magnitude: 7.3, magBand: "V" });
    assert.deepEqual(planStarFill(ngcStar, [gaia], { fillMagnitude: true }), { magnitude: 7.0, magBand: "G" });
  });

  it("uses the band recorded on the donor row when there is one", () => {
    const hip = star(2, "HIP", 2, { magnitude: 7.1, magBand: "B" });
    assert.equal(planStarFill(ngcStar, [hip], { fillMagnitude: true }).magBand, "B");
  });

  it("keeps a magnitude the row already has", () => {
    const target = { ...ngcStar, magnitude: 11 };
    const gaia = star(2, "Gaia", 0.8, { magnitude: 12.31 });
    assert.equal(planStarFill(target, [gaia], { fillMagnitude: true }), null);
  });

  it("does not fill a magnitude unless asked to", () => {
    const gaia = star(2, "Gaia", 0.8, { magnitude: 12.31 });
    assert.equal(planStarFill(ngcStar, [gaia]), null);
  });
});
