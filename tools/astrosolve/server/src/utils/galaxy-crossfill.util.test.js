import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isGalaxyType,
  galaxyMatchKey,
  messierParentDesignations,
  planGalaxyCrossFill,
} from "./galaxy-crossfill.util.js";

/** A row with none of the fillable values. */
const EMPTY = Object.freeze({
  magnitude: null, magBand: null, distanceLy: null, distanceMethod: null,
  redshift: null, morphType: null, axisRatio: null, positionAngle: null, flags: null,
});

/** The HyperLEDA row of M 101. */
const HYPERLEDA_M101 = Object.freeze({
  magnitude: 8.361, magBand: "B", distanceLy: 23_139_068, distanceMethod: "standard-candle",
  redshift: 0.00079, morphType: "SABc", axisRatio: 0.9616, positionAngle: 28,
});

describe("isGalaxyType", () => {
  it("accepts galaxies and multiple galaxy systems", () => {
    for (const type of ["G", "GPair", "GTrpl", "GGroup"]) assert.equal(isGalaxyType(type), true, type);
  });

  it("rejects everything else, duplicates and missing types included", () => {
    for (const type of ["OCl", "GCl", "PN", "Star", "*", "Dup", "QSO", "Other", null, undefined]) {
      assert.equal(isGalaxyType(type), false, String(type));
    }
  });
});

describe("galaxyMatchKey", () => {
  it("matches the OpenNGC and the HyperLEDA spelling of one designation", () => {
    assert.equal(galaxyMatchKey("NGC5457"), galaxyMatchKey("NGC 5457"));
    assert.equal(galaxyMatchKey("IC0342"), galaxyMatchKey("IC 342"));
    assert.equal(galaxyMatchKey("NGC0061A"), galaxyMatchKey("NGC 61A"));
  });

  it("keeps different galaxies apart", () => {
    assert.notEqual(galaxyMatchKey("NGC 61A"), galaxyMatchKey("NGC 61B"));
    assert.notEqual(galaxyMatchKey("NGC 342"), galaxyMatchKey("IC 342"));
    assert.notEqual(galaxyMatchKey("IC0080 NED01"), galaxyMatchKey("IC 80"));
  });
});

describe("messierParentDesignations", () => {
  it("reads the NGC id out of the common name column", () => {
    assert.deepEqual(messierParentDesignations({ commonName: "NGC5457" }, []), ["NGC5457"]);
  });

  it("falls back to the NGC/IC row at the same position when the object has a popular name", () => {
    assert.deepEqual(
      messierParentDesignations({ commonName: "Andromeda Galaxy" }, ["NGC0224"]),
      ["NGC0224"],
    );
  });

  it("lists the common name id first and does not repeat it", () => {
    assert.deepEqual(
      messierParentDesignations({ commonName: "NGC5457" }, ["NGC5457", "NGC5458"]),
      ["NGC5457", "NGC5458"],
    );
  });

  it("returns nothing when the row cannot be tied to an NGC/IC object", () => {
    assert.deepEqual(messierParentDesignations({ commonName: null }, []), []);
    assert.deepEqual(messierParentDesignations({ commonName: "Pleiades" }, []), []);
  });
});

describe("planGalaxyCrossFill", () => {
  it("fills every missing value, with the band, the method and the fill flag", () => {
    assert.deepEqual(planGalaxyCrossFill(EMPTY, HYPERLEDA_M101), {
      magnitude: 8.361,
      magBand: "B",
      distanceLy: 23_139_068,
      distanceMethod: "standard-candle",
      flags: 2,
      redshift: 0.00079,
      morphType: "SABc",
      axisRatio: 0.9616,
      positionAngle: 28,
    });
  });

  it("never overwrites a magnitude or a distance the row already has", () => {
    const target = { ...EMPTY, magnitude: 7.9, distanceLy: 22_667_842 };
    assert.deepEqual(planGalaxyCrossFill(target, HYPERLEDA_M101), {
      redshift: 0.00079,
      morphType: "SABc",
      axisRatio: 0.9616,
      positionAngle: 28,
    });
  });

  it("leaves the band alone when the magnitude is kept", () => {
    const changes = planGalaxyCrossFill({ ...EMPTY, magnitude: 7.9 }, HYPERLEDA_M101);
    assert.equal("magnitude" in changes, false);
    assert.equal("magBand" in changes, false);
  });

  it("leaves the method and the flags alone when the distance is kept", () => {
    const changes = planGalaxyCrossFill({ ...EMPTY, distanceLy: 22_667_842 }, HYPERLEDA_M101);
    assert.equal("distanceLy" in changes, false);
    assert.equal("distanceMethod" in changes, false);
    assert.equal("flags" in changes, false);
  });

  it("prefers the curated literature distance over the HyperLEDA one", () => {
    const changes = planGalaxyCrossFill(EMPTY, HYPERLEDA_M101, 21_000_000);
    assert.equal(changes.distanceLy, 21_000_000);
    assert.equal(changes.distanceMethod, "literature");
    assert.equal("flags" in changes, false);
  });

  it("does not let a curated distance replace an existing one", () => {
    const changes = planGalaxyCrossFill({ ...EMPTY, distanceLy: 5 }, HYPERLEDA_M101, 21_000_000);
    assert.equal("distanceLy" in changes, false);
  });

  it("keeps the flags a row already has when it sets the fill flag", () => {
    const changes = planGalaxyCrossFill({ ...EMPTY, flags: 1 }, HYPERLEDA_M101);
    assert.equal(changes.flags, 3);
  });

  it("fills nothing the HyperLEDA row does not have", () => {
    const source = { ...EMPTY, morphType: "E" };
    assert.deepEqual(planGalaxyCrossFill(EMPTY, source), { morphType: "E" });
  });

  it("returns null when nothing is missing", () => {
    const full = { ...HYPERLEDA_M101, flags: null };
    assert.equal(planGalaxyCrossFill(full, HYPERLEDA_M101), null);
    assert.equal(planGalaxyCrossFill(EMPTY, EMPTY), null);
  });
});
