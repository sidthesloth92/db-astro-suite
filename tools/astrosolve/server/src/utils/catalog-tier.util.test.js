import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bEquivalentMagnitude, spatialTier } from "./catalog-tier.util.js";

const approx = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);

describe("bEquivalentMagnitude", () => {
  it("leaves a B magnitude as it is", () => {
    assert.equal(bEquivalentMagnitude(15.5, "B"), 15.5);
  });

  it("adds the colour offset of each other band", () => {
    approx(bEquivalentMagnitude(14.7, "V"), 15.5);
    approx(bEquivalentMagnitude(13.7, "I"), 15.5);
    approx(bEquivalentMagnitude(12.0, "K"), 15.5);
    approx(bEquivalentMagnitude(11.5, "W1"), 15.5);
  });

  it("returns a magnitude of an unknown or missing band unchanged", () => {
    assert.equal(bEquivalentMagnitude(17.2, "R"), 17.2);
    assert.equal(bEquivalentMagnitude(17.2, null), 17.2);
    assert.equal(bEquivalentMagnitude(17.2, undefined), 17.2);
  });

  it("returns null when there is no magnitude", () => {
    assert.equal(bEquivalentMagnitude(null, "B"), null);
    assert.equal(bEquivalentMagnitude(undefined, "V"), null);
    assert.equal(bEquivalentMagnitude(Number.NaN, "K"), null);
  });
});

describe("spatialTier", () => {
  it("puts every stellar row in the star tier, whatever its catalogue", () => {
    for (const catalog of ["Gaia", "HIP", "TYC", "Named", "PGC", "MILLIQUAS", "GLADE"]) {
      assert.equal(spatialTier({ catalog, type: "Star", magnitude: 9 }), "stars", catalog);
    }
  });

  it("puts every showpiece deep-sky row in the bright tier, measured or not", () => {
    const rows = [
      { catalog: "M", type: "G", magnitude: 8.4, sizeArcmin: 11 },
      { catalog: "NGC/IC", type: "G", magnitude: 17.5, sizeArcmin: 0.2 },
      { catalog: "NGC/IC", type: "Dup" },
      { catalog: "Sh2", type: "HII" },
      { catalog: "LDN", type: "DNe" },
      { catalog: "OCL", type: "OpC" },
      { catalog: "GCL", type: "GlC" },
      { catalog: "ACO", type: "GClus", magnitude: 17.8 },
      { catalog: "Neb", type: "Neb" },
      // An open-ended rule: a catalogue added later is bright until told otherwise.
      { catalog: "HCG", type: "GGroup" },
      { catalog: null, type: null },
    ];
    for (const row of rows) assert.equal(spatialTier(row), "dso_bright", JSON.stringify(row));
  });

  describe("survey galaxies (HyperLEDA and GLADE+)", () => {
    for (const catalog of ["PGC", "GLADE"]) {
      it(`${catalog}: bright when at least half an arcminute across`, () => {
        assert.equal(spatialTier({ catalog, type: "G", sizeArcmin: 0.5 }), "dso_bright");
        assert.equal(spatialTier({ catalog, type: "G", sizeArcmin: 21.9 }), "dso_bright");
        assert.equal(spatialTier({ catalog, type: "G", sizeArcmin: 0.49 }), "dso_faint");
      });

      it(`${catalog}: bright at B 15.5 or brighter, whatever the size`, () => {
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 15.5, magBand: "B" }), "dso_bright");
        assert.equal(
          spatialTier({ catalog, type: "G", magnitude: 15.5, magBand: "B", sizeArcmin: 0.1 }),
          "dso_bright",
        );
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 15.51, magBand: "B" }), "dso_faint");
      });

      it(`${catalog}: compares other bands on the B scale`, () => {
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 14.7, magBand: "V" }), "dso_bright");
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 14.8, magBand: "V" }), "dso_faint");
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 12.0, magBand: "K" }), "dso_bright");
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 12.1, magBand: "K" }), "dso_faint");
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 11.5, magBand: "W1" }), "dso_bright");
        assert.equal(spatialTier({ catalog, type: "G", magnitude: 11.6, magBand: "W1" }), "dso_faint");
      });

      it(`${catalog}: faint when neither measured large nor measured bright`, () => {
        assert.equal(spatialTier({ catalog, type: "G" }), "dso_faint");
        assert.equal(
          spatialTier({ catalog, type: "G", magnitude: 19.4, magBand: "B", sizeArcmin: 0.17 }),
          "dso_faint",
        );
      });
    }
  });

  describe("survey quasars (Milliquas)", () => {
    it("bright at magnitude 16 or brighter", () => {
      assert.equal(spatialTier({ catalog: "MILLIQUAS", type: "QSO", magnitude: 16, magBand: "R" }), "dso_bright");
      assert.equal(spatialTier({ catalog: "MILLIQUAS", type: "QSO", magnitude: 12.9 }), "dso_bright");
    });

    it("faint beyond magnitude 16 or without a magnitude", () => {
      assert.equal(spatialTier({ catalog: "MILLIQUAS", type: "QSO", magnitude: 16.01 }), "dso_faint");
      assert.equal(spatialTier({ catalog: "MILLIQUAS", type: "QSO" }), "dso_faint");
    });

    it("does not apply the galaxy colour offsets to a quasar", () => {
      // 15.9 + 0.8 would cross the galaxy limit; a quasar is judged on its own magnitude.
      assert.equal(spatialTier({ catalog: "MILLIQUAS", type: "QSO", magnitude: 15.9, magBand: "V" }), "dso_bright");
    });
  });
});
