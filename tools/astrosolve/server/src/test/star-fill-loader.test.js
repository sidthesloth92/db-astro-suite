/**
 * Tests of the star distance fill (`scripts/data/star-fill.loader.mjs`).
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { fillStarDistances } from "../../scripts/data/star-fill.loader.mjs";
import { ensureStarIndex } from "../../scripts/data/spatial-index.util.mjs";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress } from "../../scripts/data/load-progress.util.mjs";

const BLANK = Object.freeze({
  commonName: null, magnitude: null, sizeArcmin: null, distanceLy: null, altName: null,
  magBand: null, distanceMethod: null, redshift: null, morphType: null, axisRatio: null,
  positionAngle: null, flags: null,
});
const ARCSEC = 1 / 3600;

/** Star rows and the rows that must be filled from them. */
const ROWS = [
  // A named star with no distance, its Hipparcos row and its Gaia row.
  { catalog: "Named", name: "Alkaid", type: "Star", ra: 206.885, dec: 49.3133, magnitude: 1.86 },
  { catalog: "HIP", name: "HD 120315", type: "Star", ra: 206.885, dec: 49.3133 + 0.3 * ARCSEC, magnitude: 1.85, distanceLy: 103.9 },
  { catalog: "Gaia", name: "Gaia DR3 9", type: "Star", ra: 206.885, dec: 49.3133 - 0.2 * ARCSEC, magnitude: 1.9, distanceLy: 99 },
  // A Tycho star whose only twin is in Gaia.
  { catalog: "TYC", name: "HD 121000", type: "Star", ra: 210.7, dec: 54.2, magnitude: 8.4 },
  { catalog: "Gaia", name: "Gaia DR3 10", type: "Star", ra: 210.7, dec: 54.2 + 1.5 * ARCSEC, magnitude: 8.3, distanceLy: 412.5 },
  // A Tycho star with no twin within 5 arcsec.
  { catalog: "TYC", name: "HD 122000", type: "Star", ra: 211.7, dec: 54.2, magnitude: 9.1 },
  { catalog: "Gaia", name: "Gaia DR3 11", type: "Star", ra: 211.7, dec: 54.2 + 9 * ARCSEC, magnitude: 9.0, distanceLy: 800 },
  // A Hipparcos star with a parallax of its own.
  { catalog: "HIP", name: "HD 1", type: "Star", ra: 10, dec: 10, magnitude: 6, distanceLy: 250 },
  // A star and a double star listed in the NGC, with their Gaia rows.
  { catalog: "NGC/IC", name: "IC0001", type: "**", ra: 2.1127, dec: 27.7177 },
  { catalog: "Gaia", name: "Gaia DR3 12", type: "Star", ra: 2.1127, dec: 27.7177 + 0.6 * ARCSEC, magnitude: 12.31, distanceLy: 1890 },
  { catalog: "NGC/IC", name: "NGC0030", type: "*", ra: 2.72, dec: 21.97, magnitude: 13.5 },
  { catalog: "Gaia", name: "Gaia DR3 13", type: "Star", ra: 2.72, dec: 21.97 + 1 * ARCSEC, magnitude: 13.4, distanceLy: 2600 },
  // A galaxy beside a star: never filled from it.
  { catalog: "NGC/IC", name: "NGC5457", type: "G", ra: 210.7, dec: 54.2 + 0.5 * ARCSEC },
];

/**
 * Builds the catalogue and its star index.
 *
 * @param {Object} [options]
 * @param {boolean} [options.withStarIndex=true]
 * @returns {Database.Database}
 */
function makeCatalogue({ withStarIndex = true } = {}) {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = prepareCatalogRowInsert(db);
  for (const row of ROWS) insert.run({ ...BLANK, entryId: row.name, ...row });
  if (withStarIndex) ensureStarIndex(db);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {string} name
 * @returns {Object}
 */
function rowNamed(db, name) {
  return db.prepare("SELECT * FROM objects WHERE name = ?").get(name);
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("fillStarDistances", () => {
  const run = (db, extra = {}) => fillStarDistances(db, { minRows: 3, ...extra });

  it("gives a named star the distance of its Hipparcos row, not of the nearer Gaia row", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db), true);
    const alkaid = rowNamed(db, "Alkaid");
    assert.equal(alkaid.distanceLy, 103.9);
    assert.equal(alkaid.distanceMethod, "parallax");
    assert.equal(alkaid.flags, 2);
    assert.equal(alkaid.magnitude, 1.86);
  });

  it("gives a Tycho star the distance of its Gaia twin", async () => {
    const db = makeCatalogue();
    await run(db);
    const star = rowNamed(db, "HD 121000");
    assert.equal(star.distanceLy, 412.5);
    assert.equal(star.distanceMethod, "parallax");
    assert.equal(star.flags, 2);
  });

  it("leaves a star with no twin within 5 arcsec without a distance", async () => {
    const db = makeCatalogue();
    await run(db);
    const star = rowNamed(db, "HD 122000");
    assert.equal(star.distanceLy, null);
    assert.equal(star.distanceMethod, null);
    assert.equal(star.flags, null);
  });

  it("labels a parallax distance a star already had, without flagging it as copied", async () => {
    const db = makeCatalogue();
    await run(db);
    const own = rowNamed(db, "HD 1");
    assert.equal(own.distanceLy, 250);
    assert.equal(own.distanceMethod, "parallax");
    assert.equal(own.flags, null);
  });

  it("does not rewrite the Gaia rows", async () => {
    const db = makeCatalogue();
    const before = db.prepare("SELECT * FROM objects WHERE catalog = 'Gaia' ORDER BY id").all();
    await run(db);
    assert.deepEqual(db.prepare("SELECT * FROM objects WHERE catalog = 'Gaia' ORDER BY id").all(), before);
  });

  it("gives the stars the NGC lists their magnitude and distance", async () => {
    const db = makeCatalogue();
    await run(db);
    const double = rowNamed(db, "IC0001");
    assert.equal(double.type, "**");
    assert.equal(double.magnitude, 12.31);
    assert.equal(double.magBand, "G");
    assert.equal(double.distanceLy, 1890);
    assert.equal(double.distanceMethod, "parallax");
    assert.equal(double.flags, 2);
    // A magnitude the NGC row already has is kept; only the distance is added.
    const single = rowNamed(db, "NGC0030");
    assert.equal(single.magnitude, 13.5);
    assert.equal(single.magBand, null);
    assert.equal(single.distanceLy, 2600);
  });

  it("never fills a deep-sky row from a star beside it", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowNamed(db, "NGC5457");
    assert.equal(galaxy.distanceLy, null);
    assert.equal(galaxy.magnitude, null);
  });

  it("keeps the star index current and is skipped on the next run", async () => {
    const db = makeCatalogue();
    await run(db);
    assert.equal(hasProgress(db, "star_index_v1"), true);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'star_distance_fill_v1'").get().rows, 4);
    assert.equal(await run(db), false);
  });

  it("refuses to run on a stale star index", async () => {
    const db = makeCatalogue({ withStarIndex: false });
    assert.equal(await run(db), false);
    assert.equal(hasProgress(db, "star_distance_fill_v1"), false);
    assert.equal(rowNamed(db, "HD 1").distanceMethod, null);
    assert.match(console.error.mock.calls[0].arguments[0], /needs the star index/);
  });

  it("rolls everything back when too few rows are filled", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db, { minRows: 95_000 }), false);
    assert.equal(rowNamed(db, "Alkaid").distanceLy, null);
    assert.equal(rowNamed(db, "HD 1").distanceMethod, null);
  });
});
