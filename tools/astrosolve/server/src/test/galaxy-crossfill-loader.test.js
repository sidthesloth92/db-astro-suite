/**
 * Tests of the galaxy cross-fill step (`scripts/data/galaxy-crossfill.loader.mjs`)
 * on a small catalogue shaped like the real one.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { crossFillGalaxiesFromHyperLeda } from "../../scripts/data/galaxy-crossfill.loader.mjs";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress, markLoaded } from "../../scripts/data/load-progress.util.mjs";

/** Every column of a row, empty. */
const BLANK = Object.freeze({
  commonName: null, magnitude: null, sizeArcmin: null, distanceLy: null, altName: null,
  magBand: null, distanceMethod: null, redshift: null, morphType: null, axisRatio: null,
  positionAngle: null, flags: null,
});

/** HyperLEDA rows as the galaxy loader writes them. */
const HYPERLEDA_ROWS = [
  {
    catalog: "PGC", entryId: "PGC 50063", name: "NGC 5457", altName: "PGC 50063", type: "G",
    ra: 210.802368, dec: 54.349023, magnitude: 8.361, magBand: "B", distanceLy: 23_139_068,
    distanceMethod: "standard-candle", redshift: 0.00079, morphType: "SABc", axisRatio: 0.96,
  },
  {
    catalog: "PGC", entryId: "PGC 2557", name: "NGC 224", altName: "PGC 2557", type: "G",
    ra: 10.6845, dec: 41.269, magnitude: 4.295, magBand: "B", distanceLy: 2_545_112,
    distanceMethod: "standard-candle", redshift: -0.00097, morphType: "Sb", axisRatio: 0.39, positionAngle: 35,
  },
  {
    catalog: "PGC", entryId: "PGC 13826", name: "IC 342", altName: "PGC 13826", type: "G",
    ra: 56.7021, dec: 68.0961, magnitude: 9.1, magBand: "B", distanceLy: 10_700_000,
    distanceMethod: "standard-candle", redshift: 0.0001, morphType: "SABc",
  },
  {
    catalog: "PGC", entryId: "PGC 3484680", name: "PGC 3484680", altName: "SDSS J140305.80+541450.3", type: "G",
    ra: 210.774186, dec: 54.2473154, magnitude: 19.358, magBand: "B", distanceLy: 2.29e9, distanceMethod: "redshift",
  },
];

/** OpenNGC and Messier rows as the legacy loader wrote them. */
const NAMED_ROWS = [
  // Already has a magnitude and a SIMBAD distance: both must survive.
  { catalog: "NGC/IC", entryId: "NGC5457", name: "NGC5457", type: "G", ra: 210.80225, dec: 54.3489444, magnitude: 7.9, sizeArcmin: 23.99, distanceLy: 22_667_842 },
  { catalog: "M", entryId: "M101", name: "M 101", commonName: "NGC5457", type: "G", ra: 210.80225, dec: 54.3489444, magnitude: 7.9, sizeArcmin: 23.99, distanceLy: 22_667_842 },
  { catalog: "NGC/IC", entryId: "NGC0224", name: "NGC0224", commonName: "Andromeda Galaxy", type: "G", ra: 10.6847917, dec: 41.2690556, magnitude: 3.44, sizeArcmin: 177.83 },
  // A Messier row with a popular name: its NGC id is only known by position.
  { catalog: "M", entryId: "M31", name: "M 31", commonName: "Andromeda Galaxy", type: "G", ra: 10.6847917, dec: 41.2690556, magnitude: 3.44, sizeArcmin: 177.83 },
  // Nothing measured at all.
  { catalog: "NGC/IC", entryId: "IC0342", name: "IC0342", type: "G", ra: 56.70225, dec: 68.0961111 },
  // Not in HyperLEDA under this name.
  { catalog: "NGC/IC", entryId: "NGC0396", name: "NGC0396", type: "G", ra: 17.0, dec: 4.5 },
  // Not galaxies: never touched, even with a namesake.
  { catalog: "NGC/IC", entryId: "NGC7000", name: "NGC7000", type: "HII", ra: 314.75, dec: 44.37 },
  { catalog: "NGC/IC", entryId: "IC0011", name: "IC0011", type: "Dup", ra: 13.247, dec: 56.62 },
  { catalog: "M", entryId: "M13", name: "M 13", commonName: "Hercules Globular Cluster", type: "GCl", ra: 250.42, dec: 36.46, magnitude: 5.8 },
];

/**
 * Builds a catalogue holding the HyperLEDA rows and the named rows.
 *
 * @param {Object} [options]
 * @param {boolean} [options.hyperLedaLoaded=true] - Whether `hyperleda_v3` is recorded
 * @returns {Database.Database}
 */
function makeCatalogue({ hyperLedaLoaded = true } = {}) {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = prepareCatalogRowInsert(db);
  for (const row of [...NAMED_ROWS, ...HYPERLEDA_ROWS]) insert.run({ ...BLANK, ...row });
  if (hyperLedaLoaded) markLoaded(db, "hyperleda_v3", HYPERLEDA_ROWS.length);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {string} name
 * @returns {Object}
 */
function rowNamed(db, name) {
  return db.prepare("SELECT * FROM objects WHERE name = ? AND catalog <> 'PGC'").get(name);
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("crossFillGalaxiesFromHyperLeda", () => {
  const run = (db, extra = {}) => crossFillGalaxiesFromHyperLeda(db, { minRows: 5, ...extra });

  it("fills an unmeasured OpenNGC galaxy from the HyperLEDA row of the same designation", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db), true);
    const ic342 = rowNamed(db, "IC0342");
    assert.equal(ic342.magnitude, 9.1);
    assert.equal(ic342.magBand, "B");
    assert.equal(ic342.distanceLy, 10_700_000);
    assert.equal(ic342.distanceMethod, "standard-candle");
    assert.equal(ic342.flags, 2);
    assert.equal(ic342.morphType, "SABc");
    assert.equal(ic342.redshift, 0.0001);
    // HyperLEDA has no shape for it, so none is invented.
    assert.equal(ic342.axisRatio, null);
    assert.equal(ic342.positionAngle, null);
  });

  it("keeps the magnitude and distance a row already has", async () => {
    const db = makeCatalogue();
    await run(db);
    const m101 = rowNamed(db, "NGC5457");
    assert.equal(m101.magnitude, 7.9);
    assert.equal(m101.magBand, null);
    assert.equal(m101.distanceLy, 22_667_842);
    assert.equal(m101.distanceMethod, null);
    assert.equal(m101.flags, null);
    // What was missing is still filled.
    assert.equal(m101.morphType, "SABc");
    assert.equal(m101.redshift, 0.00079);
    assert.equal(m101.axisRatio, 0.96);
  });

  it("fills a Messier row through the NGC id in its common name", async () => {
    const db = makeCatalogue();
    await run(db);
    const m101 = rowNamed(db, "M 101");
    assert.equal(m101.morphType, "SABc");
    assert.equal(m101.magnitude, 7.9);
    assert.equal(m101.distanceLy, 22_667_842);
  });

  it("fills a Messier row with a popular name through the NGC row at its position", async () => {
    const db = makeCatalogue();
    await run(db);
    const m31 = rowNamed(db, "M 31");
    assert.equal(m31.morphType, "Sb");
    assert.equal(m31.positionAngle, 35);
    assert.equal(m31.distanceLy, 2_545_112);
    assert.equal(m31.distanceMethod, "standard-candle");
    assert.equal(m31.flags, 2);
    assert.equal(m31.magnitude, 3.44);
  });

  it("lets a curated literature distance win over the HyperLEDA one", async () => {
    const db = makeCatalogue();
    await run(db, { curatedDistances: new Map([["IC342", 10_000_000]]) });
    const ic342 = rowNamed(db, "IC0342");
    assert.equal(ic342.distanceLy, 10_000_000);
    assert.equal(ic342.distanceMethod, "literature");
    assert.equal(ic342.flags, null);
  });

  it("touches neither non-galaxy rows nor galaxies HyperLEDA does not list by that name", async () => {
    const db = makeCatalogue();
    const before = db.prepare("SELECT * FROM objects WHERE name IN ('NGC7000','IC0011','M 13','NGC0396') ORDER BY id").all();
    await run(db);
    const after = db.prepare("SELECT * FROM objects WHERE name IN ('NGC7000','IC0011','M 13','NGC0396') ORDER BY id").all();
    assert.deepEqual(after, before);
  });

  it("never changes the HyperLEDA rows themselves", async () => {
    const db = makeCatalogue();
    const before = db.prepare("SELECT * FROM objects WHERE catalog = 'PGC' ORDER BY id").all();
    await run(db);
    assert.deepEqual(db.prepare("SELECT * FROM objects WHERE catalog = 'PGC' ORDER BY id").all(), before);
  });

  it("records the number of matched galaxies and is skipped on the next run", async () => {
    const db = makeCatalogue();
    await run(db);
    // NGC5457, M 101, NGC0224, M 31 and IC0342 found their galaxy.
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'ngc_from_hyperleda_v2'").get().rows, 5);
    assert.equal(await run(db), false);
  });

  it("falls back to the single HyperLEDA galaxy at the position when no designation matches", async () => {
    const db = makeCatalogue();
    const insert = prepareCatalogRowInsert(db);
    // HyperLEDA knows NGC 396 only by its PGC number, 4 arcsec from the OpenNGC position.
    insert.run({
      ...BLANK, catalog: "PGC", entryId: "PGC 99944", name: "PGC 99944", type: "G",
      ra: 17.0, dec: 4.5011, magnitude: 15.6, magBand: "B", distanceLy: 3.1e8, distanceMethod: "redshift",
    });
    await run(db);
    const ngc396 = rowNamed(db, "NGC0396");
    assert.equal(ngc396.magnitude, 15.6);
    assert.equal(ngc396.magBand, "B");
    assert.equal(ngc396.distanceLy, 3.1e8);
    assert.equal(ngc396.flags, 2);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'ngc_from_hyperleda_v2'").get().rows, 6);
  });

  it("does not guess between two HyperLEDA galaxies at the position", async () => {
    const db = makeCatalogue();
    const insert = prepareCatalogRowInsert(db);
    for (const [name, dec] of [["PGC 1", 4.5011], ["PGC 2", 4.4989]]) {
      insert.run({ ...BLANK, catalog: "PGC", entryId: name, name, type: "G", ra: 17.0, dec, magnitude: 15, magBand: "B" });
    }
    await run(db);
    assert.equal(rowNamed(db, "NGC0396").magnitude, null);
  });

  it("withdraws what version 1 copied from a redshift that is now rejected", async () => {
    const db = makeCatalogue();
    // State left by version 1: IC 342 carries a redshift distance copied from HyperLEDA.
    db.prepare(
      "UPDATE objects SET distanceLy = 1.8e9, distanceMethod = 'redshift', redshift = 0.135, flags = 2 WHERE name = 'IC0342'",
    ).run();
    // The new HyperLEDA load rejected that redshift.
    db.prepare(
      "UPDATE objects SET distanceLy = NULL, distanceMethod = NULL, redshift = NULL, flags = 4 WHERE name = 'IC 342'",
    ).run();
    markLoaded(db, "ngc_from_hyperleda_v1", 5);
    await run(db);
    const ic342 = rowNamed(db, "IC0342");
    assert.equal(ic342.distanceLy, null);
    assert.equal(ic342.distanceMethod, null);
    assert.equal(ic342.redshift, null);
    assert.equal(ic342.flags, null);
    // What HyperLEDA still has is filled as usual.
    assert.equal(ic342.magnitude, 9.1);
    assert.equal(hasProgress(db, "ngc_from_hyperleda_v1"), false);
    assert.equal(hasProgress(db, "ngc_from_hyperleda_v2"), true);
  });

  it("refuses to run before the HyperLEDA galaxies are loaded", async () => {
    const db = makeCatalogue({ hyperLedaLoaded: false });
    assert.equal(await run(db), false);
    assert.equal(hasProgress(db, "ngc_from_hyperleda_v2"), false);
    assert.equal(rowNamed(db, "IC0342").magnitude, null);
    assert.match(console.error.mock.calls[0].arguments[0], /needs hyperleda_v3 to be loaded first/);
  });

  it("rolls every fill back when too few galaxies match", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db, { minRows: 8_000 }), false);
    assert.equal(rowNamed(db, "IC0342").magnitude, null);
    assert.equal(rowNamed(db, "M 31").morphType, null);
    assert.equal(hasProgress(db, "ngc_from_hyperleda_v2"), false);
  });
});
