/**
 * Tests of the Milliquas loader (`scripts/data/milliquas.loader.mjs`) with the
 * VizieR access stubbed out.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { loadMilliquas } from "../../scripts/data/milliquas.loader.mjs";
import { ensureCatalogSchema } from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress } from "../../scripts/data/load-progress.util.mjs";
import { CatalogBuildError } from "../models/errors.model.js";
import { MILLIQUAS_SOURCE } from "../constants/catalog-build.constants.js";

/** Data lines as VizieR sends them, header and unit lines included. */
const TABLE_LINES = [
  "_RAJ2000\t_DEJ2000\tName\tRmag\tz",
  "deg\tdeg\t \tmag\t",
  "000.000628600\t+35.517843900\tSDSS J000000.15+353104.2 \t17.93\t 0.845",
  "000.000657500\t-20.074344000\tUVQSJ000000.15-200427.7  \t17.90\t 0.291",
  "210.900000000\t+54.300000000\tQSO B1401+5432\t19.20\t      ",
];

/**
 * Builds a stub of the builder's fetcher that serves the given lines and
 * records what it was asked for.
 *
 * @param {string[] | Error} answer - Lines to return, or the error to throw
 * @returns {{ requests: Array<Object>, discarded: string[], readVizierTsvCached: Function, discardCached: Function }}
 */
function stubFetcher(answer) {
  const stub = {
    requests: [],
    discarded: [],
    async readVizierTsvCached(relativePath, source, out, max) {
      stub.requests.push({ relativePath, source, out, max });
      if (answer instanceof Error) throw answer;
      return answer;
    },
    async discardCached(relativePath) {
      stub.discarded.push(relativePath);
    },
  };
  return stub;
}

/**
 * Creates a catalogue in the old shape with two old quasar rows (no distance),
 * a Gaia star and the old `milliquas` progress key.
 *
 * @returns {Database.Database}
 */
function makeOldCatalogue() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      catalog TEXT, entryId TEXT, name TEXT, commonName TEXT, type TEXT,
      ra REAL, dec REAL, magnitude REAL, sizeArcmin REAL, distanceLy REAL
    );
    CREATE TABLE load_progress (source TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    CREATE TABLE gaia_tiles (tile_key TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    INSERT INTO objects (id, catalog, entryId, name, type, ra, dec, magnitude) VALUES
      (1208678, 'MILLIQUAS', 'SDSS J000000.15+353104.2', 'SDSS J000000.15+353104.2', 'QSO', 0.0006286, 35.5178439, 17.93),
      (1208679, 'MILLIQUAS', 'Withdrawn quasar', 'Withdrawn quasar', 'QSO', 1.0, 2.0, 20.1),
      (2236791, 'Gaia', 'Gaia DR3 1', 'Gaia DR3 1', 'Star', 210.8, 54.3, 12.5);
    INSERT INTO load_progress VALUES ('milliquas', 2, '2026-06-08 05:56:18');
  `);
  ensureCatalogSchema(db);
  return db;
}

/**
 * @param {Database.Database} db
 * @returns {Object[]} The quasar rows in insertion order
 */
function quasarRows(db) {
  return db.prepare("SELECT * FROM objects WHERE catalog = 'MILLIQUAS' ORDER BY id").all();
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("loadMilliquas on an existing catalogue", () => {
  it("asks for the redshift column through the download cache", async () => {
    const fetcher = stubFetcher(TABLE_LINES);
    await loadMilliquas(makeOldCatalogue(), { fetcher, minRows: 3 });
    assert.deepEqual(fetcher.requests, [
      {
        relativePath: MILLIQUAS_SOURCE.cacheFile,
        source: "VII/294/catalog",
        out: "_RAJ2000,_DEJ2000,Name,Rmag,z",
        max: 4_000_000,
      },
    ]);
  });

  it("replaces the old quasar rows with rows that carry a redshift distance", async () => {
    const db = makeOldCatalogue();
    assert.equal(await loadMilliquas(db, { fetcher: stubFetcher(TABLE_LINES), minRows: 3 }), true);
    const rows = quasarRows(db);
    assert.deepEqual(rows.map((r) => r.name), [
      "SDSS J000000.15+353104.2",
      "UVQSJ000000.15-200427.7",
      "QSO B1401+5432",
    ]);
    assert.equal(rows[0].magBand, "R");
    assert.equal(rows[0].redshift, 0.845);
    assert.equal(rows[0].distanceMethod, "redshift");
    assert.ok(Math.abs(rows[0].distanceLy - 7.1e9) < 0.1e9);
    // No redshift, no distance.
    assert.equal(rows[2].redshift, null);
    assert.equal(rows[2].distanceLy, null);
    assert.equal(rows[2].distanceMethod, null);
  });

  it("records milliquas_v2, drops the old key and leaves other catalogues alone", async () => {
    const db = makeOldCatalogue();
    await loadMilliquas(db, { fetcher: stubFetcher(TABLE_LINES), minRows: 3 });
    assert.equal(hasProgress(db, "milliquas_v2"), true);
    assert.equal(hasProgress(db, "milliquas"), false);
    const gaia = db.prepare("SELECT * FROM objects WHERE catalog = 'Gaia'").get();
    assert.equal(gaia.id, 2236791);
    assert.equal(gaia.magnitude, 12.5);
  });

  it("is skipped on the next run without touching the network", async () => {
    const db = makeOldCatalogue();
    await loadMilliquas(db, { fetcher: stubFetcher(TABLE_LINES), minRows: 3 });
    const second = stubFetcher(TABLE_LINES);
    assert.equal(await loadMilliquas(db, { fetcher: second, minRows: 3 }), false);
    assert.equal(second.requests.length, 0);
  });

  it("keeps the old rows and discards the cache file when the table is short", async () => {
    const db = makeOldCatalogue();
    const fetcher = stubFetcher(TABLE_LINES);
    assert.equal(await loadMilliquas(db, { fetcher }), false);
    assert.deepEqual(quasarRows(db).map((r) => r.id), [1208678, 1208679]);
    assert.equal(hasProgress(db, "milliquas"), true);
    assert.equal(hasProgress(db, "milliquas_v2"), false);
    assert.deepEqual(fetcher.discarded, [MILLIQUAS_SOURCE.cacheFile]);
    assert.match(console.error.mock.calls[0].arguments[0], /Milliquas quasars FAILED: milliquas_v2 delivered 3 rows, fewer than its minimum of 900000/);
  });

  it("keeps the old rows when every mirror is down", async () => {
    const db = makeOldCatalogue();
    const fetcher = stubFetcher(new CatalogBuildError("VizieR", "VizieR: every mirror failed after 3 round(s)."));
    assert.equal(await loadMilliquas(db, { fetcher, minRows: 3 }), false);
    assert.deepEqual(quasarRows(db).map((r) => r.id), [1208678, 1208679]);
    assert.equal(hasProgress(db, "milliquas_v2"), false);
    assert.deepEqual(fetcher.discarded, []);
  });
});
