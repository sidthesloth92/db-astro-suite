/**
 * Tests of the catalogue schema module (`scripts/data/catalog-schema.util.mjs`):
 * creation on a new database and in-place upgrade of an existing one.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";

/** Column order every catalogue ends up with, new or upgraded. */
const EXPECTED_COLUMNS = [
  "id", "catalog", "entryId", "name", "commonName", "type", "ra", "dec",
  "magnitude", "sizeArcmin", "distanceLy", "altName", "magBand",
  "distanceMethod", "redshift", "morphType", "axisRatio", "positionAngle", "flags",
];

/**
 * @param {Database.Database} db
 * @returns {string[]} Column names of the objects table, in table order
 */
function columnsOf(db) {
  return db.prepare("PRAGMA table_info(objects)").all().map((c) => c.name);
}

/**
 * Creates a catalogue in the shape the builder produced before the new
 * columns existed, holding one Gaia star and one old PGC galaxy.
 *
 * @returns {Database.Database}
 */
function makeOldShapeDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      catalog TEXT, entryId TEXT, name TEXT, commonName TEXT, type TEXT,
      ra REAL, dec REAL, magnitude REAL, sizeArcmin REAL, distanceLy REAL
    );
    CREATE INDEX idx_coords ON objects (ra, dec);
    CREATE TABLE load_progress (source TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    CREATE TABLE gaia_tiles (tile_key TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    INSERT INTO objects (id, catalog, entryId, name, type, ra, dec, magnitude, distanceLy)
      VALUES (2236791, 'Gaia', 'Gaia DR3 1', 'Gaia DR3 1', 'Star', 210.8, 54.3, 12.5, 812.4);
    INSERT INTO objects (id, catalog, entryId, name, type, ra, dec, sizeArcmin)
      VALUES (861252, 'PGC', 'PGC 50063', 'PGC 50063', 'G', 210.801667, 54.348056, 21.87);
    INSERT INTO load_progress VALUES ('hyperleda', 983261, '2026-06-08 05:55:22');
    INSERT INTO gaia_tiles VALUES ('210_220_50_60', 1, '2026-06-08 06:00:00');
  `);
  return db;
}

describe("ensureCatalogSchema", () => {
  it("creates every table and column on a new database", () => {
    const db = new Database(":memory:");
    ensureCatalogSchema(db);
    assert.deepEqual(columnsOf(db), EXPECTED_COLUMNS);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((t) => t.name);
    assert.deepEqual(tables, ["gaia_tiles", "load_progress", "objects"]);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_coords'").get());
  });

  it("adds the eight new columns to an existing catalogue and reports them", () => {
    const db = makeOldShapeDb();
    const added = ensureCatalogSchema(db);
    assert.deepEqual(added, [
      "altName", "magBand", "distanceMethod", "redshift",
      "morphType", "axisRatio", "positionAngle", "flags",
    ]);
    // An upgraded catalogue has the same column order as a new one.
    assert.deepEqual(columnsOf(db), EXPECTED_COLUMNS);
  });

  it("keeps every existing row, id and progress record through the upgrade", () => {
    const db = makeOldShapeDb();
    ensureCatalogSchema(db);
    const gaia = db.prepare("SELECT * FROM objects WHERE catalog = 'Gaia'").get();
    assert.equal(gaia.id, 2236791);
    assert.equal(gaia.name, "Gaia DR3 1");
    assert.equal(gaia.magnitude, 12.5);
    assert.equal(gaia.distanceLy, 812.4);
    // The new columns of an old row read as NULL.
    assert.equal(gaia.magBand, null);
    assert.equal(gaia.distanceMethod, null);
    assert.equal(gaia.flags, null);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects").get().n, 2);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'hyperleda'").get().rows, 983261);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gaia_tiles").get().n, 1);
  });

  it("adds the distance column too when the catalogue predates it", () => {
    const db = new Database(":memory:");
    db.exec(`
      CREATE TABLE objects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        catalog TEXT, entryId TEXT, name TEXT, commonName TEXT, type TEXT,
        ra REAL, dec REAL, magnitude REAL, sizeArcmin REAL
      );
    `);
    assert.equal(ensureCatalogSchema(db)[0], "distanceLy");
    assert.deepEqual(columnsOf(db), EXPECTED_COLUMNS);
  });

  it("changes nothing when it runs a second time", () => {
    const db = makeOldShapeDb();
    ensureCatalogSchema(db);
    assert.deepEqual(ensureCatalogSchema(db), []);
    assert.deepEqual(columnsOf(db), EXPECTED_COLUMNS);
  });
});

describe("prepareCatalogRowInsert", () => {
  it("inserts a full row by column name", () => {
    const db = makeOldShapeDb();
    ensureCatalogSchema(db);
    const row = {
      catalog: "PGC", entryId: "PGC 50063", name: "NGC 5457", commonName: null, type: "G",
      ra: 210.802368, dec: 54.349023, magnitude: 8.361, sizeArcmin: 23.988,
      distanceLy: 23_139_068, altName: "PGC 50063", magBand: "B",
      distanceMethod: "standard-candle", redshift: 0.00079, morphType: "SABc",
      axisRatio: 0.9616, positionAngle: null, flags: null,
    };
    const { lastInsertRowid } = prepareCatalogRowInsert(db).run(row);
    const stored = db.prepare("SELECT * FROM objects WHERE id = ?").get(lastInsertRowid);
    assert.deepEqual(stored, { id: Number(lastInsertRowid), ...row });
  });
});
