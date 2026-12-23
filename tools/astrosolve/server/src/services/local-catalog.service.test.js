import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findObjectsInRadius } from "./local-catalog.service.js";

/** Minimal logger stub accepted by findObjectsInRadius. */
const log = { info: () => {}, warn: () => {}, error: () => {} };

/**
 * Builds a minimal LocalCatalogDao stub whose queryObjectsInRegion
 * returns a fixed list of raw DB rows.
 *
 * @param {Array<Object>} rows - Raw rows to return from the region query
 * @returns {{ queryObjectsInRegion: Function }}
 */
function makeDao(rows) {
  return {
    queryObjectsInRegion: () => rows,
  };
}

describe("findObjectsInRadius", () => {
  it("returns [] when localCatalogDao is null", async () => {
    const result = await findObjectsInRadius(null, {
      ra: 10,
      dec: 40,
      radiusDeg: 2,
      log,
    });
    assert.deepEqual(result, []);
  });

  it("returns [] when localCatalogDao is undefined", async () => {
    const result = await findObjectsInRadius(undefined, {
      ra: 10,
      dec: 40,
      radiusDeg: 2,
      log,
    });
    assert.deepEqual(result, []);
  });

  it("returns only objects that fall inside the conical radius", async () => {
    // Object exactly at the search center — must be included.
    const inside = { name: "NGC0224", type: "G", ra: 10, dec: 40, magnitude: 4, sizeArcmin: 190 };
    // Object 3 degrees away in RA (well outside the 2-degree radius) — must be excluded.
    const outside = { name: "NGC0000", type: "G", ra: 13, dec: 40, magnitude: 5, sizeArcmin: null };

    const dao = makeDao([inside, outside]);
    const result = await findObjectsInRadius(dao, {
      ra: 10,
      dec: 40,
      radiusDeg: 2,
      log,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, "NGC 224");
    assert.equal(result[0].source, "local");
  });

  it("normalises OpenNGC identifiers: removes leading zeros (IC0434 → IC 434)", async () => {
    const row = { name: "IC0434", type: "HII", ra: 83.8, dec: -2.5, magnitude: null, sizeArcmin: 60 };
    const dao = makeDao([row]);
    const result = await findObjectsInRadius(dao, {
      ra: 83.8,
      dec: -2.5,
      radiusDeg: 1,
      log,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, "IC 434");
  });

  it("normalises OpenNGC identifiers: removes leading zeros (NGC2023 → NGC 2023)", async () => {
    const row = { name: "NGC2023", type: "RNe", ra: 83.8, dec: -2.26, magnitude: null, sizeArcmin: 10 };
    const dao = makeDao([row]);
    const result = await findObjectsInRadius(dao, {
      ra: 83.8,
      dec: -2.26,
      radiusDeg: 1,
      log,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, "NGC 2023");
  });

  it("preserves names that do not match the OpenNGC pattern unchanged", async () => {
    const row = { name: "Sirius", type: "*", ra: 101.3, dec: -16.7, magnitude: -1.46, sizeArcmin: null };
    const dao = makeDao([row]);
    const result = await findObjectsInRadius(dao, {
      ra: 101.3,
      dec: -16.7,
      radiusDeg: 1,
      log,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].name, "Sirius");
  });

  it("keeps objects across the 0/360° RA seam within the conical radius", async () => {
    // Center at RA 1°, object at RA 359° is only 2° away across the seam.
    const nearSeam = { name: "NGC0001", type: "G", ra: 359, dec: 0, magnitude: 5, sizeArcmin: null };
    // Object at RA 5° is 4° away — outside a 3° radius — and must be excluded.
    const farSide = { name: "NGC0002", type: "G", ra: 5, dec: 0, magnitude: 5, sizeArcmin: null };
    const dao = makeDao([nearSeam, farSide]);
    const result = await findObjectsInRadius(dao, {
      ra: 1,
      dec: 0,
      radiusDeg: 3,
      log,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].name, "NGC 1");
  });

  it("drops a common name that is only an NGC/IC id, and keeps real common names", async () => {
    // The catalogue's Messier rows carry the NGC id as commonName when the
    // object has no popular name; that must not become the label.
    const dao = makeDao([
      { catalog: "M", name: "M 101", commonName: "NGC5457", type: "G", ra: 10, dec: 40, magnitude: 7.9 },
      { catalog: "M", name: "M 25", commonName: "IC4725", type: "OCl", ra: 10.1, dec: 40, magnitude: 4.6 },
      { catalog: "M", name: "M 31", commonName: "Andromeda Galaxy", type: "G", ra: 10.2, dec: 40, magnitude: 3.4 },
    ]);
    const result = await findObjectsInRadius(dao, { ra: 10, dec: 40, radiusDeg: 2, log });
    const byName = Object.fromEntries(result.map((o) => [o.name, o.commonName]));
    assert.equal(byName["M 101"], null);
    assert.equal(byName["M 25"], null);
    assert.equal(byName["M 31"], "Andromeda Galaxy");
  });

  it("adds source: 'local' to every returned object", async () => {
    const row = { name: "NGC 5128", type: "G", ra: 201.37, dec: -43.02, magnitude: 6.84, sizeArcmin: 20 };
    const dao = makeDao([row]);
    const result = await findObjectsInRadius(dao, {
      ra: 201.37,
      dec: -43.02,
      radiusDeg: 1,
      log,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].source, "local");
  });
});

describe("findObjectsInRadius: fields of the rebuilt catalogue", () => {
  /** Rows as the DAO returns them from a rebuilt catalogue, all at the centre. */
  const ROWS = [
    {
      catalog: "PGC", entryId: "PGC 50063", name: "NGC 5457", type: "G", ra: 10, dec: 40,
      magnitude: 8.361, sizeArcmin: 23.99, distanceLy: 23_139_068, altName: "PGC 50063",
      magBand: "B", distanceMethod: "standard-candle", redshift: 0.00079, morphType: "SABc",
      axisRatio: 0.96, positionAngle: 28, flags: 0,
    },
    {
      catalog: "NGC/IC", name: "NGC5457", type: "G", ra: 10, dec: 40, magnitude: 7.9,
      sizeArcmin: 23.99, distanceLy: 22_667_842, altName: null, magBand: null,
      distanceMethod: null, redshift: 0.00079, morphType: "SABc", axisRatio: 0.96,
      positionAngle: null, flags: null,
    },
    {
      catalog: "MILLIQUAS", name: "SDSS J000000.15+353104.2", type: "QSO", ra: 10, dec: 40,
      magnitude: 17.93, distanceLy: 7.05e9, magBand: "R", distanceMethod: "redshift",
      redshift: 0.845, altName: null, morphType: null, axisRatio: null, positionAngle: null, flags: null,
    },
    {
      catalog: "Gaia", name: "Gaia DR3 1", type: "Star", ra: 10, dec: 40, magnitude: 12.5,
      distanceLy: 812.4, altName: null, magBand: null, distanceMethod: null, redshift: null,
      morphType: null, axisRatio: null, positionAngle: null, flags: null,
    },
    {
      catalog: "TYC", name: "HD 9", type: "Star", ra: 10, dec: 40, magnitude: 8.1,
      distanceLy: null, magBand: null, distanceMethod: null,
    },
    { catalog: "LDN", name: "LDN 1", type: "DNe", ra: 10, dec: 40, magnitude: null, distanceLy: 650 },
  ];

  /**
   * @returns {Promise<Object<string, Object>>} The mapped objects by name. The
   *   OpenNGC and HyperLEDA rows of M 101 share a name, so the HyperLEDA one is
   *   listed under its PGC entry id.
   */
  async function byName() {
    const result = await findObjectsInRadius(makeDao(ROWS), { ra: 10, dec: 40, radiusDeg: 1, log });
    return Object.fromEntries(result.map((o) => [o.catalog === "PGC" ? o.entryId : o.name, o]));
  }

  it("passes a HyperLEDA galaxy's band, method, redshift and morphology through", async () => {
    const galaxy = (await byName())["PGC 50063"];
    assert.equal(galaxy.name, "NGC 5457");
    assert.equal(galaxy.magnitudeBand, "B");
    assert.equal(galaxy.distanceMethod, "standard-candle");
    assert.equal(galaxy.redshift, 0.00079);
    assert.equal(galaxy.morphType, "SABc");
  });

  it("keeps the second designation and the shape on the object for the server", async () => {
    const galaxy = (await byName())["PGC 50063"];
    assert.equal(galaxy.altName, "PGC 50063");
    assert.equal(galaxy.axisRatio, 0.96);
    assert.equal(galaxy.positionAngle, 28);
    assert.equal(galaxy.flags, 0);
  });

  it("reports the catalogue's default band when the row records none", async () => {
    const objects = await byName();
    assert.equal(objects["NGC 5457"].magnitudeBand, "V");
    assert.equal(objects["Gaia DR3 1"].magnitudeBand, "G");
    assert.equal(objects["HD 9"].magnitudeBand, "V");
    assert.equal(objects["SDSS J000000.15+353104.2"].magnitudeBand, "R");
  });

  it("reports no band for an object without a magnitude", async () => {
    assert.equal((await byName())["LDN 1"].magnitudeBand, null);
  });

  it("derives the parallax method for a star with a distance and none for one without", async () => {
    const objects = await byName();
    assert.equal(objects["Gaia DR3 1"].distanceMethod, "parallax");
    assert.equal(objects["HD 9"].distanceMethod, null);
  });

  it("reports a quasar's redshift distance", async () => {
    const quasar = (await byName())["SDSS J000000.15+353104.2"];
    assert.equal(quasar.distanceMethod, "redshift");
    assert.equal(quasar.redshift, 0.845);
    assert.equal(quasar.distanceLy, 7.05e9);
  });

  it("leaves the method of an older deep-sky distance unknown", async () => {
    assert.equal((await byName())["LDN 1"].distanceMethod, null);
  });

  it("fills every new field with null on a catalogue that predates them", async () => {
    const legacy = makeDao([{ catalog: "PGC", name: "PGC 50063", type: "G", ra: 10, dec: 40, sizeArcmin: 21.9 }]);
    const [object] = await findObjectsInRadius(legacy, { ra: 10, dec: 40, radiusDeg: 1, log });
    for (const field of ["magnitudeBand", "distanceMethod", "redshift", "morphType", "altName", "axisRatio", "positionAngle", "flags"]) {
      assert.equal(object[field], null, field);
    }
  });
});
