/**
 * Tests of the GLADE+ loader (`scripts/data/glade.loader.mjs`): every rule on
 * a small gzip fixture, and a smoke test on the first lines of the real file
 * when it is in the download cache.
 */
import { describe, it, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import { loadGlade } from "../../scripts/data/glade.loader.mjs";
import { ensureStarIndex } from "../../scripts/data/spatial-index.util.mjs";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress, markLoaded } from "../../scripts/data/load-progress.util.mjs";
import {
  DEFAULT_CATALOG_CACHE_DIR,
  GLADE_SOURCE,
} from "../constants/catalog-build.constants.js";
import { gladeLine } from "./glade-line.util.js";

const BLANK = Object.freeze({
  commonName: null, magnitude: null, sizeArcmin: null, distanceLy: null, altName: null,
  magBand: null, distanceMethod: null, redshift: null, morphType: null, axisRatio: null,
  positionAngle: null, flags: null,
});
const ARCSEC = 1 / 3600;

/** What the catalogue holds before GLADE+ is read. */
const CATALOGUE_ROWS = [
  // M 94: has a magnitude, lacks a distance.
  { catalog: "PGC", entryId: "PGC 43495", name: "NGC 4736", type: "G", ra: 192.721451, dec: 41.120152, magnitude: 8.75, magBand: "B", sizeArcmin: 7.6 },
  // Lacks a magnitude, has a distance.
  { catalog: "PGC", entryId: "PGC 2671805", name: "PGC 2671805", type: "G", ra: 160.763931, dec: 64.805305, distanceLy: 2.3e9, distanceMethod: "redshift", redshift: 0.18 },
  // Lacks both; known to GLADE+ only by position.
  { catalog: "PGC", entryId: "PGC 5000001", name: "PGC 5000001", type: "G", ra: 150.0, dec: 30.0 },
  // Its redshift was rejected: GLADE+ must not bring it back.
  { catalog: "PGC", entryId: "PGC 5000002", name: "PGC 5000002", type: "G", ra: 151.0, dec: 30.0, magnitude: 11, magBand: "B", flags: 4 },
  // A large galaxy that guards its disc (20 arcmin across: 8 arcmin radius).
  { catalog: "PGC", entryId: "PGC 50063", name: "NGC 5457", type: "G", ra: 210.802368, dec: 54.349023, magnitude: 8.36, magBand: "B", sizeArcmin: 20, distanceLy: 2.3e7, distanceMethod: "standard-candle", redshift: 0.0008 },
  // A star.
  { catalog: "Gaia", entryId: "Gaia DR3 1", name: "Gaia DR3 1", type: "Star", ra: 170.0, dec: 20.0, magnitude: 13 },
];

/** The lines of the fixture file, with what each must become. */
const LINES = [
  // 1. A quasar.
  gladeLine({ glade: 1, sdss: "000000.45+174625.4", type: "Q", ra: "0.001898", dec: "17.773739", redshift: "2.3", dLMpc: "18000", dLFlag: 1 }),
  // 2. M 94 by its PGC number: fills the distance.
  gladeLine({ glade: 2, pgc: 43495, hyperLeda: "NGC4736", twoMass: "12505314+4107125", wise: "J125053.14+410712.7", type: "G", ra: "192.721451", dec: "41.120152", bMag: "8.8", redshift: "0.00099", dLMpc: "4.392418", dLFlag: 3 }),
  // 3. Known by a bare HyperLEDA number: fills the magnitude.
  gladeLine({ glade: 3, hyperLeda: "2671805", twoMass: "10430334+6448190", type: "G", ra: "160.763931", dec: "64.805305", bMag: "18.791", redshift: "0.183542", dLMpc: "920.13881", dLFlag: 1 }),
  // 4. A HyperLEDA designation the catalogue does not hold: never inserted.
  gladeLine({ glade: 4, hyperLeda: "AGC749241", wise: "J120000.00+100000.0", type: "G", ra: "180.0", dec: "10.0", bjMag: "17.5" }),
  // 5. No HyperLEDA identity, but 1.5 arcsec from a HyperLEDA galaxy: fills both.
  gladeLine({ glade: 5, wise: "J100000.00+300001.5", type: "G", ra: "150.0", dec: String(30 + 1.5 * ARCSEC), bjMag: "17.9", redshift: "0.09", dLMpc: "411.0", dLFlag: 1 }),
  // 6. On the galaxy whose redshift was rejected: nothing to take.
  gladeLine({ glade: 6, pgc: 5000002, type: "G", ra: "151.0", dec: "30.0", bMag: "11", redshift: "0.38", dLMpc: "2000", dLFlag: 3 }),
  // 7. One arcsecond from a star.
  gladeLine({ glade: 7, wise: "J112000.00+200001.0", type: "G", ra: "170.0", dec: String(20 + 1 * ARCSEC), w1Mag: "13.1", dLFlag: 0 }),
  // 8. WISE only, two degrees from the galactic plane.
  gladeLine({ glade: 8, wise: "J184000.00+000000.0", type: "G", ra: "280.0", dec: "0.0", w1Mag: "14.0", dLFlag: 0 }),
  // 9. In the disc of M 101, no spectroscopic redshift.
  gladeLine({ glade: 9, wise: "J140312.00+542300.0", type: "G", ra: "210.80", dec: "54.38", bjMag: "17.0", redshift: "0.05", dLMpc: "222", dLFlag: 1 }),
  // 10. In the disc of M 101, but a spectroscopic redshift puts it far behind.
  gladeLine({ glade: 10, twoMass: "14031500+5424000", type: "G", ra: "210.8125", dec: "54.40", bMag: "16.2", redshift: "0.045", dLMpc: "199.4", dLFlag: 3 }),
  // 11. A 2MASS galaxy in the open sky.
  gladeLine({ glade: 11, twoMass: "13400174+6453342", wise: "J134001.75+645334.3", type: "G", ra: "205.007263", dec: "64.892845", bMag: "18.049", kMag: "13.618", redshift: "0.11263", dLMpc: "540.38378", dLFlag: 1 }),
  // 12. WISE only, 25 degrees from the plane: kept, flagged unverified.
  gladeLine({ glade: 12, wise: "J050000.00+420000.0", type: "G", ra: "25.0", dec: "36.0", w1Mag: "14.4", redshift: "0.21", dLMpc: "1040", dLFlag: 1 }),
  // 13. No designation at all.
  gladeLine({ glade: 13, type: "G", ra: "100.0", dec: "70.0", bjMag: "18.0" }),
];

/**
 * Builds the catalogue the loader runs on.
 *
 * @param {Object} [options]
 * @param {boolean} [options.withStarIndex=true]
 * @returns {Database.Database}
 */
function makeCatalogue({ withStarIndex = true } = {}) {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = prepareCatalogRowInsert(db);
  for (const row of CATALOGUE_ROWS) insert.run({ ...BLANK, ...row });
  markLoaded(db, "hyperleda_v3", 5);
  if (withStarIndex) ensureStarIndex(db);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {string} entryId
 * @returns {Object}
 */
function rowOf(db, entryId) {
  return db.prepare("SELECT * FROM objects WHERE entryId = ?").get(entryId);
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("loadGlade", () => {
  /** @type {string} */
  let cacheDir;
  before(async () => {
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "glade-test-"));
    const file = path.join(cacheDir, GLADE_SOURCE.cacheFile);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, zlib.gzipSync(`${LINES.join("\n")}\n`));
  });
  after(async () => {
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });
  const run = (db, extra = {}) => loadGlade(db, { cacheDir, minRows: 3, ...extra });

  it("inserts exactly the galaxies that pass every rule", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db), true);
    const inserted = db.prepare("SELECT name FROM objects WHERE catalog = 'GLADE' ORDER BY id").all().map((r) => r.name);
    assert.deepEqual(inserted, [
      "2MASX J14031500+5424000",
      "2MASX J13400174+6453342",
      "WISEA J050000.00+420000.0",
    ]);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'glade_v1'").get().rows, 3);
  });

  it("stores an inserted galaxy with its names, magnitude, redshift and photometric distance", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowOf(db, "2MASX J13400174+6453342");
    assert.equal(galaxy.catalog, "GLADE");
    assert.equal(galaxy.type, "G");
    assert.equal(galaxy.altName, "WISEA J134001.75+645334.3");
    assert.equal(galaxy.magnitude, 18.049);
    assert.equal(galaxy.magBand, "B");
    assert.equal(galaxy.redshift, 0.11263);
    assert.equal(galaxy.distanceMethod, "photometric-redshift");
    assert.ok(Math.abs(galaxy.distanceLy - 1.47e9) < 0.03e9, `distance ${galaxy.distanceLy}`);
    assert.equal(galaxy.flags, null);
  });

  it("flags a WISE-only galaxy near the plane as unverified", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowOf(db, "WISEA J050000.00+420000.0");
    assert.equal(galaxy.flags, 1);
    assert.equal(galaxy.magBand, "W1");
  });

  it("keeps a background galaxy seen through the disc of a large galaxy", async () => {
    const db = makeCatalogue();
    await run(db);
    assert.equal(rowOf(db, "2MASX J14031500+5424000").distanceMethod, "redshift");
    // The knot in the same disc without a spectroscopic redshift is not there.
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE name LIKE 'WISEA J140312%'").get().n, 0);
  });

  it("never inserts a galaxy HyperLEDA lists, a quasar, a star or a row near the plane", async () => {
    const db = makeCatalogue();
    await run(db);
    for (const pattern of ["%12505314+4107125%", "%10430334+6448190%", "WISEA J120000%", "WISEA J100000%", "WISEA J112000%", "WISEA J184000%"]) {
      assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'GLADE' AND name LIKE ?").get(pattern).n, 0, pattern);
    }
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE type = 'QSO'").get().n, 0);
  });

  it("gives a HyperLEDA row the distance it lacks, with the fill flag", async () => {
    const db = makeCatalogue();
    await run(db);
    const m94 = rowOf(db, "PGC 43495");
    assert.equal(m94.magnitude, 8.75, "its own magnitude is kept");
    assert.equal(m94.distanceMethod, "redshift");
    assert.ok(Math.abs(m94.distanceLy - 14.3e6) < 0.1e6);
    assert.equal(m94.redshift, 0.00099);
    assert.equal(m94.flags, 2);
  });

  it("gives a HyperLEDA row the magnitude it lacks and leaves its distance alone", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowOf(db, "PGC 2671805");
    assert.equal(galaxy.magnitude, 18.791);
    assert.equal(galaxy.magBand, "B");
    assert.equal(galaxy.distanceLy, 2.3e9);
    assert.equal(galaxy.redshift, 0.18);
    assert.equal(galaxy.flags, null);
  });

  it("recognises a HyperLEDA galaxy by position within 3 arcsec", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowOf(db, "PGC 5000001");
    assert.equal(galaxy.magnitude, 17.9);
    assert.equal(galaxy.distanceMethod, "photometric-redshift");
    assert.equal(galaxy.flags, 2);
  });

  it("does not bring a rejected redshift back", async () => {
    const db = makeCatalogue();
    await run(db);
    const galaxy = rowOf(db, "PGC 5000002");
    assert.equal(galaxy.distanceLy, null);
    assert.equal(galaxy.redshift, null);
    assert.equal(galaxy.flags, 4);
  });

  it("leaves the star index current and is skipped on the next run", async () => {
    const db = makeCatalogue();
    await run(db);
    assert.equal(hasProgress(db, "star_index_v1"), true);
    assert.equal(hasProgress(db, "spatial_indexes_v1"), false);
    assert.equal(await run(db), false);
  });

  it("replaces its own rows when it is run again", async () => {
    const db = makeCatalogue();
    await run(db);
    assert.equal(await run(db, { rebuild: true }), true);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'GLADE'").get().n, 3);
  });

  it("stops after the requested number of lines", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db, { maxLines: 10, minRows: 1 }), true);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'GLADE'").get().n, 1);
  });

  it("rolls back when too few galaxies are inserted", async () => {
    const db = makeCatalogue();
    assert.equal(await run(db, { minRows: 10_000_000 }), false);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'GLADE'").get().n, 0);
    assert.equal(rowOf(db, "PGC 43495").distanceLy, null);
    assert.equal(hasProgress(db, "glade_v1"), false);
  });

  it("refuses to run on a stale star index or before HyperLEDA", async () => {
    const stale = makeCatalogue({ withStarIndex: false });
    assert.equal(await run(stale), false);
    assert.match(console.error.mock.calls[0].arguments[0], /needs the star index/);

    const early = makeCatalogue();
    early.prepare("DELETE FROM load_progress WHERE source = 'hyperleda_v3'").run();
    assert.equal(await run(early), false);
    assert.match(console.error.mock.calls[1].arguments[0], /needs hyperleda_v3 to be loaded first/);
  });

  it("names the download when the file is not in the cache", async () => {
    const db = makeCatalogue();
    assert.equal(await loadGlade(db, { cacheDir: path.join(cacheDir, "nowhere"), minRows: 3 }), false);
    assert.match(console.error.mock.calls[0].arguments[0], /gladep\.dat\.gz is missing\. Download it from http/);
  });
});

// The real file (1.9 GB, git-ignored) is only on a developer's disk.
const REAL_CACHE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
  DEFAULT_CATALOG_CACHE_DIR,
);
const REAL_FILE = path.join(REAL_CACHE_DIR, GLADE_SOURCE.cacheFile);

describe("loadGlade on the real file (first 200,000 lines)", { skip: !fs.existsSync(REAL_FILE) }, () => {
  it("parses every line and inserts only galaxies HyperLEDA does not list", async () => {
    // An empty catalogue: no HyperLEDA galaxy to match and no star to veto, so
    // every row without a HyperLEDA identity that passes the latitude rule is inserted.
    const db = new Database(":memory:");
    ensureCatalogSchema(db);
    markLoaded(db, "hyperleda_v3", 0);
    ensureStarIndex(db);
    const loaded = await loadGlade(db, { cacheDir: REAL_CACHE_DIR, maxLines: 200_000, minRows: 50_000 });
    assert.equal(loaded, true);

    const count = (where) => db.prepare(`SELECT COUNT(*) n FROM objects WHERE ${where}`).get().n;
    // Most of the first lines are bright galaxies HyperLEDA lists; about 59,000 are not.
    const total = count("1");
    assert.ok(total > 50_000 && total < 70_000, `inserted ${total}`);
    assert.equal(count("catalog <> 'GLADE' OR type <> 'G'"), 0);
    assert.equal(count("name NOT LIKE '2MASX J%' AND name NOT LIKE 'WISEA J%'"), 0);
    assert.equal(count("ra < 0 OR ra >= 360 OR dec < -90 OR dec > 90"), 0);
    assert.ok(count("magnitude IS NOT NULL") > 0.99 * total);
    assert.ok(count("distanceLy IS NOT NULL") > 0.8 * total);
    assert.equal(count("magnitude IS NOT NULL AND magBand IS NULL"), 0);
    assert.equal(count("distanceLy IS NOT NULL AND distanceMethod IS NULL"), 0);
    // M 94 is the first line of the file and HyperLEDA lists it: never inserted.
    assert.equal(count("name = '2MASX J12505314+4107125'"), 0);
  });
});
