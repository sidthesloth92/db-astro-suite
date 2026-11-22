/**
 * Tests of the HyperLEDA loader (`scripts/data/hyperleda.loader.mjs`): the
 * in-place replacement of the old PGC rows on a small fixture, and a smoke
 * test against the real download cache when it is on disk.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import { loadHyperLeda } from "../../scripts/data/hyperleda.loader.mjs";
import { ensureCatalogSchema } from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress } from "../../scripts/data/load-progress.util.mjs";
import { DEFAULT_CATALOG_CACHE_DIR } from "../constants/catalog-build.constants.js";
import { CatalogBuildError } from "../models/errors.model.js";

const HEADER =
  "pgc,objname,objtype,al2000,de2000,type,t,logd25,logr25,pa,bt,vt,it,kt,v,modbest,mod0,modz";

/**
 * Renders a band file the way the service writes it.
 *
 * @param {string[]} rows - CSV data rows
 * @param {number} [declared] - Row count of the trailer (defaults to the real count)
 * @returns {string}
 */
function bandFile(rows, declared = rows.length) {
  return [
    "# Query Description",
    "#---,-------",
    HEADER,
    "#---,-------",
    ...rows,
    "#-- end of data table ---",
    `# ${declared} lines were successfully retrieved`,
    "",
  ].join("\n");
}

const BAND_54 = { lo: 54, hi: 56, last: false };
const BAND_56 = { lo: 56, hi: 58, last: false };

const ROWS_54 = [
  "50063,NGC5457,G ,14.0534912,54.349023,SABc,5.9,2.38,0.017,,8.361,7.902,,5.63,236.9,29.26,29.26,29.52",
  "3484680,SDSSJ140305.80+541450.3,G ,14.0516124,54.2473154,,,0.233,0.155,130.34,19.358,,17.105,14.473,57119.4,39.795,,39.795",
  "5066966,[MK2011]NGC5457,MG,14.0517778,54.32,,,,,,,,,,,,,",
];
const ROWS_56 = [
  "48711,UGC08714,G ,13.78,56.1,Sc,5,1.1,0.2,40,14.9,,,11.2,2100,32.4,,32.4",
];
/** Rows of uncertain nature (object type "?"), from anywhere on the sky. */
const ROWS_UNCERTAIN = [
  "166077,PGC166077,? ,3.7535931,67.8646599,I,10,1.398,0.167,,16.467,,,,-66,27.556,27.556,",
  "2801999,PGC2801999,? ,10.2,-33.1,,,0.61,0.05,,17.9,,,,,,,",
];

/**
 * Creates a catalogue in the old shape: old PGC rows without a magnitude, a
 * Gaia star, an NGC row, the old `hyperleda` progress key and a Gaia tile.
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
    INSERT INTO objects (id, catalog, entryId, name, type, ra, dec, magnitude, sizeArcmin, distanceLy) VALUES
      (11473, 'NGC/IC', 'NGC5457', 'NGC5457', 'G', 210.80225, 54.3489444, 7.9, 23.99, 22667842.0),
      (861252, 'PGC', 'PGC 50063', 'PGC 50063', 'G', 210.801667, 54.348056, NULL, 21.87, NULL),
      (861253, 'PGC', 'PGC 99999999', 'PGC 99999999', 'G', 210.9, 54.4, NULL, 0.3, NULL),
      (2236791, 'Gaia', 'Gaia DR3 1', 'Gaia DR3 1', 'Star', 210.8, 54.3, 12.5, NULL, 812.4);
    INSERT INTO load_progress VALUES ('hyperleda', 2, '2026-06-08 05:55:22');
    INSERT INTO gaia_tiles VALUES ('210_220_50_60', 1, '2026-06-08 06:00:00');
  `);
  ensureCatalogSchema(db);
  return db;
}

/**
 * @param {Database.Database} db
 * @returns {Object[]} The PGC rows, by PGC number
 */
function pgcRows(db) {
  return db.prepare("SELECT * FROM objects WHERE catalog = 'PGC' ORDER BY entryId").all();
}

/** A downloader for tests that must never be reached. */
async function unexpectedDownload(part) {
  assert.fail(`${part.file} must be read from the cache, not downloaded`);
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("loadHyperLeda on an existing catalogue", () => {
  /** @type {string} */
  let cacheDir;
  beforeEach(async () => {
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "hyperleda-test-"));
    await fs.promises.mkdir(path.join(cacheDir, "hyperleda"));
    await fs.promises.writeFile(path.join(cacheDir, "hyperleda", "dec_54.csv"), bandFile(ROWS_54));
    await fs.promises.writeFile(path.join(cacheDir, "hyperleda", "dec_56.csv"), bandFile(ROWS_56));
    await fs.promises.writeFile(path.join(cacheDir, "hyperleda", "uncertain.csv"), bandFile(ROWS_UNCERTAIN));
  });
  afterEach(async () => {
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });

  const options = (extra = {}) => ({
    cacheDir,
    bands: [BAND_54, BAND_56],
    minRows: 3,
    uncertainMinRows: 2,
    download: unexpectedDownload,
    ...extra,
  });

  it("replaces the old PGC rows with the galaxies of the cache", async () => {
    const db = makeOldCatalogue();
    assert.equal(await loadHyperLeda(db, options()), true);

    const rows = pgcRows(db).filter((r) => r.flags === null);
    assert.deepEqual(rows.map((r) => r.name), ["PGC 3484680", "UGC 8714", "NGC 5457"]);
    const m101 = rows[2];
    assert.equal(m101.entryId, "PGC 50063");
    assert.equal(m101.altName, "PGC 50063");
    assert.equal(m101.magnitude, 8.361);
    assert.equal(m101.magBand, "B");
    assert.equal(m101.morphType, "SABc");
    assert.equal(m101.distanceMethod, "standard-candle");
    assert.ok(Math.abs(m101.distanceLy - 23.14e6) < 0.05e6);
    // The group id row is not a galaxy and the stale old row is gone.
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE name LIKE '%MK2011%'").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE name = 'PGC 99999999'").get().n, 0);
  });

  it("records hyperleda_v3 and drops the old hyperleda key", async () => {
    const db = makeOldCatalogue();
    await loadHyperLeda(db, options());
    assert.equal(hasProgress(db, "hyperleda_v3"), true);
    assert.equal(hasProgress(db, "hyperleda"), false);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'hyperleda_v3'").get().rows, 5);
  });

  it("runs again on a catalogue loaded by version 2 and drops that key too", async () => {
    const db = makeOldCatalogue();
    db.prepare("UPDATE load_progress SET source = 'hyperleda_v2' WHERE source = 'hyperleda'").run();
    assert.equal(await loadHyperLeda(db, options()), true);
    assert.equal(hasProgress(db, "hyperleda_v2"), false);
    assert.equal(hasProgress(db, "hyperleda_v3"), true);
    assert.equal(pgcRows(db).length, 5);
  });

  it("loads the rows of uncertain nature as flagged galaxies", async () => {
    const db = makeOldCatalogue();
    await loadHyperLeda(db, options());
    const dwarf = db.prepare("SELECT * FROM objects WHERE name = 'PGC 166077'").get();
    assert.equal(dwarf.catalog, "PGC");
    assert.equal(dwarf.type, "G");
    assert.equal(dwarf.flags, 8);
    assert.equal(dwarf.magBand, "B");
    assert.ok(Math.abs(dwarf.magnitude - 16.47) < 0.005);
    assert.ok(Math.abs(dwarf.sizeArcmin - 2.5) < 0.01);
    assert.equal(dwarf.distanceMethod, "standard-candle");
    assert.ok(Math.abs(dwarf.distanceLy - 10.6e6) < 0.1e6, `distance ${dwarf.distanceLy}`);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'PGC' AND flags = 8").get().n, 2);
  });

  it("can leave the rows of uncertain nature out", async () => {
    const db = makeOldCatalogue();
    await loadHyperLeda(db, options({ includeUncertain: false }));
    assert.equal(pgcRows(db).length, 3);
  });

  it("fails when a row of uncertain nature shares its PGC number with a galaxy", async () => {
    const db = makeOldCatalogue();
    const file = path.join(cacheDir, "hyperleda", "uncertain.csv");
    const clash = "50063,PGC050063,? ,14.0534912,54.349023,,,2.38,,,8.4,,,,,,,";
    await fs.promises.writeFile(file, bandFile([...ROWS_UNCERTAIN, clash]));
    try {
      assert.equal(await loadHyperLeda(db, options()), false);
      assert.deepEqual(pgcRows(db).map((r) => r.name), ["PGC 50063", "PGC 99999999"]);
      assert.equal(hasProgress(db, "hyperleda_v3"), false);
      assert.match(console.error.mock.calls[0].arguments[0], /1 row\(s\) of uncertain nature share a PGC number with a galaxy row/);
    } finally {
      await fs.promises.writeFile(file, bandFile(ROWS_UNCERTAIN));
    }
  });

  it("fails when too few rows of uncertain nature are found", async () => {
    const db = makeOldCatalogue();
    assert.equal(await loadHyperLeda(db, options({ uncertainMinRows: 3_000 })), false);
    assert.equal(hasProgress(db, "hyperleda_v3"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /rows of uncertain nature\) delivered 2 rows, fewer than its minimum of 3000/);
  });

  it("downloads the file of uncertain rows when it is missing, like a band", async () => {
    const db = makeOldCatalogue();
    const file = path.join(cacheDir, "hyperleda", "uncertain.csv");
    await fs.promises.rm(file);
    const requested = [];
    const download = async (part, target) => {
      requested.push([part.file, part.filter]);
      await fs.promises.writeFile(target, bandFile(ROWS_UNCERTAIN));
    };
    assert.equal(await loadHyperLeda(db, options({ download })), true);
    assert.deepEqual(requested, [["uncertain.csv", "objtype='?' and (bt is not null or logd25 is not null)"]]);
    assert.equal(pgcRows(db).length, 5);
  });

  it("leaves every other catalogue's rows and ids alone", async () => {
    const db = makeOldCatalogue();
    await loadHyperLeda(db, options());
    const gaia = db.prepare("SELECT * FROM objects WHERE catalog = 'Gaia'").get();
    assert.equal(gaia.id, 2236791);
    assert.equal(gaia.distanceLy, 812.4);
    const ngc = db.prepare("SELECT * FROM objects WHERE catalog = 'NGC/IC'").get();
    assert.equal(ngc.id, 11473);
    assert.equal(ngc.magnitude, 7.9);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gaia_tiles").get().n, 1);
  });

  it("is skipped on the next run", async () => {
    const db = makeOldCatalogue();
    await loadHyperLeda(db, options());
    const idsBefore = pgcRows(db).map((r) => r.id);
    assert.equal(await loadHyperLeda(db, options()), false);
    assert.deepEqual(pgcRows(db).map((r) => r.id), idsBefore);
  });

  it("keeps the old rows and the old key when the source is short", async () => {
    const db = makeOldCatalogue();
    assert.equal(await loadHyperLeda(db, options({ minRows: 3_300_000 })), false);
    assert.deepEqual(pgcRows(db).map((r) => r.name), ["PGC 50063", "PGC 99999999"]);
    assert.equal(hasProgress(db, "hyperleda"), true);
    assert.equal(hasProgress(db, "hyperleda_v3"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /HyperLEDA galaxies FAILED: hyperleda_v3 delivered 5 rows/);
  });

  it("downloads a band that is missing from the cache", async () => {
    const db = makeOldCatalogue();
    await fs.promises.rm(path.join(cacheDir, "hyperleda", "dec_56.csv"));
    const requested = [];
    const download = async (part, file) => {
      requested.push(part.file);
      await fs.promises.writeFile(file, bandFile(ROWS_56));
    };
    assert.equal(await loadHyperLeda(db, options({ download })), true);
    assert.deepEqual(requested, ["dec_56.csv"]);
    assert.equal(pgcRows(db).length, 5);
  });

  it("downloads a truncated cache file again instead of loading it", async () => {
    const db = makeOldCatalogue();
    const file = path.join(cacheDir, "hyperleda", "dec_54.csv");
    await fs.promises.writeFile(file, bandFile(ROWS_54.slice(0, 1), 3));
    const requested = [];
    const download = async (part, target) => {
      requested.push(part.file);
      await fs.promises.writeFile(target, bandFile(ROWS_54));
    };
    assert.equal(await loadHyperLeda(db, options({ download })), true);
    assert.deepEqual(requested, ["dec_54.csv"]);
    assert.equal(pgcRows(db).length, 5);
  });

  it("fails the step and keeps the old rows when a band cannot be downloaded", async () => {
    const db = makeOldCatalogue();
    await fs.promises.rm(path.join(cacheDir, "hyperleda", "dec_56.csv"));
    const download = async () => {
      throw new CatalogBuildError("hyperleda_v3", "HyperLEDA band 56 could not be downloaded after 4 attempts");
    };
    assert.equal(await loadHyperLeda(db, options({ download })), false);
    assert.deepEqual(pgcRows(db).map((r) => r.name), ["PGC 50063", "PGC 99999999"]);
    assert.equal(hasProgress(db, "hyperleda_v3"), false);
  });
});

// The real download cache (324 MB, git-ignored) is only on a developer's
// disk, so this smoke test skips itself everywhere else.
const REAL_CACHE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
  DEFAULT_CATALOG_CACHE_DIR,
);
const REAL_BAND_FILE = path.join(REAL_CACHE_DIR, "hyperleda", "dec_54.csv");

describe("loadHyperLeda on the real cache (band 54 only)", { skip: !fs.existsSync(REAL_BAND_FILE) }, () => {
  it("loads M 101 and a survey galaxy with every new column", async () => {
    const db = new Database(":memory:");
    ensureCatalogSchema(db);
    const loaded = await loadHyperLeda(db, {
      cacheDir: REAL_CACHE_DIR,
      bands: [BAND_54],
      includeUncertain: false,
      minRows: 40_000,
      download: unexpectedDownload,
    });
    assert.equal(loaded, true);

    const m101 = db.prepare("SELECT * FROM objects WHERE name = 'NGC 5457'").get();
    assert.equal(m101.catalog, "PGC");
    assert.equal(m101.altName, "PGC 50063");
    assert.equal(m101.magBand, "B");
    assert.ok(Math.abs(m101.magnitude - 8.36) < 0.005, `magnitude ${m101.magnitude}`);
    assert.equal(m101.morphType, "SABc");
    assert.equal(m101.distanceMethod, "standard-candle");
    assert.ok(Math.abs(m101.distanceLy - 23e6) < 0.5e6, `distance ${m101.distanceLy}`);
    assert.ok(Math.abs(m101.ra - 210.8) < 0.01 && Math.abs(m101.dec - 54.35) < 0.01);

    const survey = db.prepare("SELECT * FROM objects WHERE name = 'PGC 3484680'").get();
    assert.equal(survey.altName, "SDSS J140305.80+541450.3");
    assert.equal(survey.distanceMethod, "redshift");

    const total = db.prepare("SELECT COUNT(*) n FROM objects").get().n;
    assert.ok(total > 40_000, `only ${total} galaxies`);
    // Only single galaxies are stored, all of them in the band.
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE type <> 'G' OR catalog <> 'PGC'").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE dec < 54 OR dec >= 56").get().n, 0);
  });
});
