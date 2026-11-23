/**
 * Tests of the tiered spatial index build (`scripts/data/spatial-index.util.mjs`).
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { buildSpatialIndexes, ensureStarIndex } from "../../scripts/data/spatial-index.util.mjs";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";
import {
  clearProgress,
  hasProgress,
  markSpatialIndexesStale,
} from "../../scripts/data/load-progress.util.mjs";

/** Every column of a row, empty. */
const BLANK = Object.freeze({
  entryId: null, commonName: null, magnitude: null, sizeArcmin: null, distanceLy: null,
  altName: null, magBand: null, distanceMethod: null, redshift: null, morphType: null,
  axisRatio: null, positionAngle: null, flags: null,
});

/** One row per tier decision, with the tier it must land in. */
const ROWS = [
  { name: "Gaia DR3 1", catalog: "Gaia", type: "Star", ra: 210.8, dec: 54.3, magnitude: 12.5, tier: "stars" },
  { name: "Alkaid", catalog: "Named", type: "Star", ra: 206.9, dec: 49.3, magnitude: 1.9, tier: "stars" },
  { name: "M 101", catalog: "M", type: "G", ra: 210.8, dec: 54.35, magnitude: 7.9, sizeArcmin: 24, tier: "dso_bright" },
  { name: "LDN 1", catalog: "LDN", type: "DNe", ra: 211, dec: 54, tier: "dso_bright" },
  { name: "NGC 5457", catalog: "PGC", type: "G", ra: 210.8, dec: 54.35, magnitude: 8.36, magBand: "B", sizeArcmin: 24, tier: "dso_bright" },
  { name: "PGC large", catalog: "PGC", type: "G", ra: 210.9, dec: 54.4, sizeArcmin: 0.6, tier: "dso_bright" },
  { name: "PGC K bright", catalog: "PGC", type: "G", ra: 210.9, dec: 54.4, magnitude: 11.9, magBand: "K", tier: "dso_bright" },
  { name: "PGC 3484680", catalog: "PGC", type: "G", ra: 210.77, dec: 54.25, magnitude: 19.4, magBand: "B", sizeArcmin: 0.17, tier: "dso_faint" },
  { name: "PGC unmeasured", catalog: "PGC", type: "G", ra: 210.7, dec: 54.2, tier: "dso_faint" },
  { name: "2MASX J1", catalog: "GLADE", type: "G", ra: 210.6, dec: 54.1, magnitude: 15.0, magBand: "B", tier: "dso_bright" },
  { name: "WISEA J1", catalog: "GLADE", type: "G", ra: 210.6, dec: 54.1, magnitude: 14.0, magBand: "W1", tier: "dso_faint" },
  { name: "3C 273", catalog: "MILLIQUAS", type: "QSO", ra: 187.3, dec: 2.05, magnitude: 14.1, magBand: "R", tier: "dso_bright" },
  { name: "SDSS J0", catalog: "MILLIQUAS", type: "QSO", ra: 0.001, dec: 35.5, magnitude: 17.9, magBand: "R", tier: "dso_faint" },
];

/** R-tree table of each tier. */
const TABLE = { stars: "rtree_stars", dso_bright: "rtree_dso_bright", dso_faint: "rtree_dso_faint" };

/**
 * Builds a catalogue holding {@link ROWS}, indexed the old way: one
 * `objects_rtree` over everything.
 *
 * @returns {Database.Database}
 */
function makeOldLayoutCatalogue() {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = prepareCatalogRowInsert(db);
  for (const { tier: _tier, ...row } of ROWS) insert.run({ ...BLANK, ...row });
  db.exec(`
    CREATE VIRTUAL TABLE objects_rtree USING rtree(id, minRA, maxRA, minDec, maxDec);
    INSERT INTO objects_rtree SELECT id, ra, ra, dec, dec FROM objects;
  `);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {string} tier
 * @returns {string[]} Names of the objects indexed in that tier, sorted
 */
function namesIn(db, tier) {
  return db
    .prepare(`SELECT o.name FROM ${TABLE[tier]} r JOIN objects o ON o.id = r.id ORDER BY o.name`)
    .all()
    .map((row) => row.name);
}

/**
 * @param {Database.Database} db
 * @param {string} name
 * @returns {boolean}
 */
function tableExists(db, name) {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(name) !== undefined;
}

beforeEach(() => {
  mock.method(console, "log", () => {});
});
afterEach(() => mock.restoreAll());

describe("buildSpatialIndexes", () => {
  it("sorts every object into exactly one of the three tiers", () => {
    const db = makeOldLayoutCatalogue();
    assert.equal(buildSpatialIndexes(db), true);
    for (const tier of Object.keys(TABLE)) {
      const expected = ROWS.filter((row) => row.tier === tier).map((row) => row.name).sort();
      assert.deepEqual(namesIn(db, tier), expected, tier);
    }
  });

  it("replaces the old single R-tree", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    assert.equal(tableExists(db, "objects_rtree"), false);
    for (const table of Object.values(TABLE)) assert.equal(tableExists(db, table), true, table);
    // The coordinate index of the objects table is untouched.
    assert.equal(tableExists(db, "idx_coords"), true);
  });

  it("stores each position as a degenerate box in the usual column layout", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    const box = db
      .prepare(
        "SELECT r.minRA, r.maxRA, r.minDec, r.maxDec FROM rtree_dso_bright r JOIN objects o ON o.id = r.id WHERE o.name = 'M 101'",
      )
      .get();
    // R-tree coordinates are 32-bit floats, rounded outwards.
    assert.ok(box.minRA <= 210.8 && box.maxRA >= 210.8 && box.maxRA - box.minRA < 1e-4);
    assert.ok(box.minDec <= 54.35 && box.maxDec >= 54.35 && box.maxDec - box.minDec < 1e-4);
  });

  it("records the build and skips it while nothing has changed", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    assert.equal(hasProgress(db, "spatial_indexes_v1"), true);
    assert.equal(buildSpatialIndexes(db), false);
  });

  it("rebuilds when a source changed the objects this run", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    db.prepare("UPDATE objects SET magnitude = 15.2 WHERE name = 'PGC 3484680'").run();
    assert.equal(buildSpatialIndexes(db, { changed: true }), true);
    assert.ok(namesIn(db, "dso_bright").includes("PGC 3484680"));
    assert.ok(!namesIn(db, "dso_faint").includes("PGC 3484680"));
  });

  it("rebuilds when an earlier run changed the objects and died before indexing", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    // A source step replaces a row with a new id (same row count) and marks the
    // indexes stale, as the step runners do; then the run is interrupted.
    db.prepare("DELETE FROM objects WHERE name = 'SDSS J0'").run();
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "SDSS J9", catalog: "MILLIQUAS", type: "QSO", ra: 1, dec: 2, magnitude: 18,
    });
    clearProgress(db, ["spatial_indexes_v1"]);
    assert.equal(buildSpatialIndexes(db), true);
    assert.ok(namesIn(db, "dso_faint").includes("SDSS J9"));
    assert.ok(!namesIn(db, "dso_faint").includes("SDSS J0"));
  });

  it("rebuilds when the row counts disagree", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "Gaia DR3 2", catalog: "Gaia", type: "Star", ra: 5, dec: 5, magnitude: 14,
    });
    assert.equal(buildSpatialIndexes(db), true);
    assert.ok(namesIn(db, "stars").includes("Gaia DR3 2"));
  });

  it("rebuilds on a full rebuild even when the indexes look current", () => {
    const db = makeOldLayoutCatalogue();
    buildSpatialIndexes(db);
    assert.equal(buildSpatialIndexes(db, { rebuild: true }), true);
  });

  it("leaves a row without a position out of every tier", () => {
    const db = makeOldLayoutCatalogue();
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "Nowhere", catalog: "NGC/IC", type: "G", ra: null, dec: null,
    });
    buildSpatialIndexes(db);
    const indexed = Object.keys(TABLE).flatMap((tier) => namesIn(db, tier));
    assert.equal(indexed.length, ROWS.length);
    assert.ok(!indexed.includes("Nowhere"));
  });

  it("indexes a row without a type as a bright deep-sky row", () => {
    const db = makeOldLayoutCatalogue();
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "Untyped", catalog: "NGC/IC", type: null, ra: 10, dec: 10,
    });
    buildSpatialIndexes(db);
    assert.ok(namesIn(db, "dso_bright").includes("Untyped"));
  });

  it("builds the three trees on a catalogue that never had an index", () => {
    const db = makeOldLayoutCatalogue();
    db.exec("DROP TABLE objects_rtree");
    assert.equal(buildSpatialIndexes(db), true);
    assert.equal(namesIn(db, "stars").length, 2);
  });
});

describe("ensureStarIndex", () => {
  it("builds the star tier on its own on a catalogue in the old layout", () => {
    const db = makeOldLayoutCatalogue();
    assert.equal(ensureStarIndex(db), true);
    assert.deepEqual(namesIn(db, "stars"), ["Alkaid", "Gaia DR3 1"]);
    assert.equal(hasProgress(db, "star_index_v1"), true);
    // The deep-sky tiers are not its business; the stale legacy index goes,
    // so the star tier can reuse its pages.
    assert.equal(tableExists(db, "rtree_dso_bright"), false);
    assert.equal(tableExists(db, "objects_rtree"), false);
    assert.equal(hasProgress(db, "spatial_indexes_v1"), false);
  });

  it("is skipped while no step has changed the stars", () => {
    const db = makeOldLayoutCatalogue();
    ensureStarIndex(db);
    assert.equal(ensureStarIndex(db), false);
    // A step that only changes deep-sky rows leaves it current.
    markSpatialIndexesStale(db, { keepsStarIndex: true });
    assert.equal(ensureStarIndex(db), false);
  });

  it("is rebuilt after a step changed the stars", () => {
    const db = makeOldLayoutCatalogue();
    ensureStarIndex(db);
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "Gaia DR3 2", catalog: "Gaia", type: "Star", ra: 5, dec: 5, magnitude: 14,
    });
    markSpatialIndexesStale(db);
    assert.equal(ensureStarIndex(db), true);
    assert.ok(namesIn(db, "stars").includes("Gaia DR3 2"));
  });

  it("lets the final build reuse the star tier and only fill the deep-sky tiers", () => {
    const db = makeOldLayoutCatalogue();
    ensureStarIndex(db);
    const starRowsBefore = db.prepare("SELECT rowid FROM rtree_stars_rowid ORDER BY rowid").all();
    // A deep-sky step adds a galaxy after the star tier was built.
    prepareCatalogRowInsert(db).run({
      ...BLANK, name: "WISEA J2", catalog: "GLADE", type: "G", ra: 210.5, dec: 54.0, magnitude: 17, magBand: "B",
    });
    markSpatialIndexesStale(db, { keepsStarIndex: true });
    assert.equal(buildSpatialIndexes(db, { changed: true }), true);
    assert.ok(namesIn(db, "dso_faint").includes("WISEA J2"));
    assert.deepEqual(db.prepare("SELECT rowid FROM rtree_stars_rowid ORDER BY rowid").all(), starRowsBefore);
    assert.equal(tableExists(db, "objects_rtree"), false);
    assert.match(
      console.log.mock.calls.map((call) => call.arguments[0]).join("\n"),
      /deep-sky tiers, star tier current/,
    );
  });

  it("is rebuilt by the final build when a star step ran after it", () => {
    const db = makeOldLayoutCatalogue();
    ensureStarIndex(db);
    db.prepare("DELETE FROM objects WHERE name = 'Alkaid'").run();
    markSpatialIndexesStale(db);
    buildSpatialIndexes(db, { changed: true });
    assert.deepEqual(namesIn(db, "stars"), ["Gaia DR3 1"]);
    assert.equal(hasProgress(db, "star_index_v1"), true);
  });
});
