import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveMagnitudeBand, resolveDistanceMethod } from "./catalog-row.util.js";

describe("resolveMagnitudeBand", () => {
  it("returns the band recorded on the row", () => {
    assert.equal(resolveMagnitudeBand({ catalog: "PGC", magnitude: 8.36, magBand: "B" }), "B");
    assert.equal(resolveMagnitudeBand({ catalog: "GLADE", magnitude: 12.1, magBand: "W1" }), "W1");
  });

  it("lets a recorded band win over the catalogue default", () => {
    // An OpenNGC galaxy whose missing magnitude was filled from HyperLEDA.
    assert.equal(resolveMagnitudeBand({ catalog: "NGC/IC", magnitude: 15.2, magBand: "B" }), "B");
  });

  const DEFAULTS = [
    ["Gaia", "G"],
    ["HIP", "V"],
    ["TYC", "V"],
    ["Named", "V"],
    ["NGC/IC", "V"],
    ["M", "V"],
    ["MILLIQUAS", "R"],
    ["ACO", "m10"],
  ];
  for (const [catalog, band] of DEFAULTS) {
    it(`falls back to ${band} for a ${catalog} row without a recorded band`, () => {
      assert.equal(resolveMagnitudeBand({ catalog, magnitude: 9.1, magBand: null }), band);
      assert.equal(resolveMagnitudeBand({ catalog, magnitude: 9.1 }), band);
    });
  }

  it("has no band for a catalogue without a default", () => {
    for (const catalog of ["PGC", "GLADE", "OCL", "GCL", "Sh2", "Neb", undefined, null]) {
      assert.equal(resolveMagnitudeBand({ catalog, magnitude: 9.1 }), null, String(catalog));
    }
  });

  it("has no band when there is no magnitude, whatever the row says", () => {
    assert.equal(resolveMagnitudeBand({ catalog: "Gaia", magnitude: null }), null);
    assert.equal(resolveMagnitudeBand({ catalog: "PGC", magnitude: undefined, magBand: "B" }), null);
  });

  it("treats a magnitude of zero as a magnitude", () => {
    assert.equal(resolveMagnitudeBand({ catalog: "Named", magnitude: 0 }), "V");
  });
});

describe("resolveDistanceMethod", () => {
  it("returns the method recorded on the row", () => {
    assert.equal(
      resolveDistanceMethod({ type: "G", distanceLy: 23e6, distanceMethod: "standard-candle" }),
      "standard-candle",
    );
    assert.equal(
      resolveDistanceMethod({ type: "QSO", distanceLy: 7e9, distanceMethod: "redshift" }),
      "redshift",
    );
  });

  it("derives parallax for a star row that has a distance", () => {
    assert.equal(resolveDistanceMethod({ type: "Star", distanceLy: 97 }), "parallax");
    assert.equal(resolveDistanceMethod({ type: "Star", distanceLy: 97, distanceMethod: null }), "parallax");
  });

  it("has no method for a star without a distance", () => {
    assert.equal(resolveDistanceMethod({ type: "Star", distanceLy: null }), null);
    assert.equal(resolveDistanceMethod({ type: "Star" }), null);
  });

  it("has no method for a deep-sky row whose distance carries none", () => {
    // An NGC row with a SIMBAD or curated distance from before methods were stored.
    assert.equal(resolveDistanceMethod({ type: "G", distanceLy: 22_667_842 }), null);
    assert.equal(resolveDistanceMethod({ type: "OCl", distanceLy: 2054 }), null);
  });
});
