import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  REDSHIFT_REJECTION,
  absoluteBMagnitude,
  distanceModulusOfMpc,
  redshiftRejection,
} from "./galaxy-sanity.util.js";

const approx = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ~${expected}, got ${actual}`);

describe("distanceModulusOfMpc", () => {
  it("gives 25 at one megaparsec and 30 at ten", () => {
    approx(distanceModulusOfMpc(1), 25);
    approx(distanceModulusOfMpc(10), 30);
    approx(distanceModulusOfMpc(7.112), 29.26, 0.001);
  });

  it("returns null for a missing or non-positive distance", () => {
    assert.equal(distanceModulusOfMpc(null), null);
    assert.equal(distanceModulusOfMpc(0), null);
    assert.equal(distanceModulusOfMpc(-2), null);
    assert.equal(distanceModulusOfMpc(Number.NaN), null);
  });
});

describe("absoluteBMagnitude", () => {
  it("subtracts the modulus from a B magnitude", () => {
    approx(absoluteBMagnitude(8.361, "B", 29.26), -20.899, 1e-6);
  });

  it("brings other bands onto the B scale first", () => {
    approx(absoluteBMagnitude(12.273, "K", 40.783), -25.01, 1e-6);
    approx(absoluteBMagnitude(13.0, "V", 35), -21.2, 1e-9);
  });

  it("returns null without a magnitude or a modulus", () => {
    assert.equal(absoluteBMagnitude(null, "B", 30), null);
    assert.equal(absoluteBMagnitude(14, "B", null), null);
  });
});

describe("redshiftRejection", () => {
  it("accepts an ordinary galaxy", () => {
    // M 101-like numbers and a typical SDSS galaxy at z = 0.19.
    assert.equal(redshiftRejection({ magnitude: 8.361, magBand: "B", distanceModulus: 29.52, redshift: 0.0008 }), null);
    assert.equal(redshiftRejection({ magnitude: 19.358, magBand: "B", distanceModulus: 39.795, redshift: 0.19 }), null);
  });

  it("accepts a very luminous galaxy just inside the limit", () => {
    assert.equal(redshiftRejection({ magnitude: 15.0, magBand: "B", distanceModulus: 40.0, redshift: 0.21 }), null);
  });

  it("rejects a bright galaxy that its redshift would make impossibly luminous", () => {
    // HyperLEDA PGC 779349: B 8.3 at z = 0.135 would be absolute magnitude -30.7.
    assert.equal(
      redshiftRejection({ magnitude: 8.3, magBand: "B", distanceModulus: 38.959, redshift: 0.135 }),
      REDSHIFT_REJECTION.TOO_LUMINOUS,
    );
    // A 6dF galaxy with a 2MASS K magnitude put at z = 0.29.
    assert.equal(
      redshiftRejection({ magnitude: 12.273, magBand: "K", distanceModulus: 40.783, redshift: 0.289 }),
      REDSHIFT_REJECTION.TOO_LUMINOUS,
    );
  });

  it("keeps a faint galaxy at high redshift that its magnitude supports", () => {
    assert.equal(redshiftRejection({ magnitude: 22.195, magBand: "B", distanceModulus: 45.52, redshift: 1.77 }), null);
  });

  it("rejects a redshift above 1 on a galaxy with no magnitude to check it", () => {
    assert.equal(
      redshiftRejection({ magnitude: null, magBand: null, distanceModulus: 45.795, redshift: 1.949 }),
      REDSHIFT_REJECTION.UNVERIFIABLE,
    );
  });

  it("keeps a moderate redshift on a galaxy with no magnitude", () => {
    assert.equal(redshiftRejection({ magnitude: null, magBand: null, distanceModulus: 43.0, redshift: 0.7 }), null);
    assert.equal(redshiftRejection({ magnitude: null, magBand: null, distanceModulus: 44.06, redshift: 1.0 }), null);
  });

  it("has nothing to reject when there is no redshift distance", () => {
    assert.equal(redshiftRejection({ magnitude: 12, magBand: "B", distanceModulus: null, redshift: null }), null);
    assert.equal(redshiftRejection({ magnitude: null, magBand: null, distanceModulus: null, redshift: null }), null);
  });
});
