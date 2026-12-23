/**
 * In-place upgrade of an existing catalogue, end to end: a small database in
 * the OLD shape (old schema, old PGC and quasar rows, Gaia rows, the single
 * `objects_rtree`, the old progress keys) goes through the new builder steps
 * in the order the builder script runs them, with the network stubbed out,
 * and comes out upgraded without a reload of anything that did not change.
 */
import { describe, it, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { ensureCatalogSchema } from "../../scripts/data/catalog-schema.util.mjs";
import { loadHyperLeda } from "../../scripts/data/hyperleda.loader.mjs";
import { loadMilliquas } from "../../scripts/data/milliquas.loader.mjs";
import { crossFillGalaxiesFromHyperLeda } from "../../scripts/data/galaxy-crossfill.loader.mjs";
import { buildSpatialIndexes } from "../../scripts/data/spatial-index.util.mjs";
import { SqliteLocalCatalogDao } from "../dao/sqlite-local-catalog.dao.js";

/** Progress keys of the last full build of the old catalogue, with its row counts. */
const OLD_PROGRESS = [
  ["openngc", 14069], ["sh2", 313], ["aco", 2712], ["hip", 98832], ["tyc", 109037],
  ["named", 451], ["special_dso", 2], ["hyperleda", 983261], ["milliquas", 1021800],
  ["nebula_lbn", 1125], ["nebula_ldn", 1787], ["nebula_barnard", 349], ["clusters", 3006],
  ["globulars", 46], ["simbad_distances", 8539], ["curated_distances", 25],
];

/** Catalogues the upgrade must not touch at all. */
const UNTOUCHED_CATALOGS = ["Gaia", "HIP", "TYC", "Named", "Sh2", "OCL"];

const HYPERLEDA_HEADER =
  "pgc,objname,objtype,al2000,de2000,type,t,logd25,logr25,pa,bt,vt,it,kt,v,modbest,mod0,modz";

/** Band files of the fixture cache, by file name. */
const HYPERLEDA_BANDS = {
  "dec_54.csv": [
    "50063,NGC5457,G ,14.0534912,54.349023,SABc,5.9,2.38,0.017,,8.361,7.902,,5.63,236.9,29.26,29.26,29.52",
    "3484680,SDSSJ140305.80+541450.3,G ,14.0516124,54.2473154,,,0.233,0.155,130.34,19.358,,17.105,14.473,57119.4,39.795,,39.795",
    "5066966,[MK2011]NGC5457,MG,14.0517778,54.32,,,,,,,,,,,,,",
  ],
  "dec_68.csv": [
    "13826,IC0342,G ,3.78015,68.096111,SABc,6,2.3,0.02,,9.1,,,4.6,31,27.58,27.58,",
  ],
  // An object of uncertain nature: a dwarf of the IC 342 group.
  "uncertain.csv": [
    "166077,PGC166077,? ,3.7535931,67.8646599,I,10,1.398,0.167,,16.467,,,,-66,27.556,27.556,",
  ],
};

/** The Milliquas table as VizieR sends it. */
const MILLIQUAS_LINES = [
  "_RAJ2000\t_DEJ2000\tName\tRmag\tz",
  "deg\tdeg\t \tmag\t",
  "210.900000000\t+54.300000000\tSDSS J140336.00+541800.0 \t15.80\t 0.845",
  "211.000000000\t+54.400000000\tSDSS J140400.00+542400.0 \t19.90\t 2.100",
];

/**
 * Creates the old-shape catalogue: the schema, rows and index of the build
 * before this change.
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
    CREATE INDEX idx_coords ON objects (ra, dec);
    CREATE TABLE load_progress (source TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    CREATE TABLE gaia_tiles (tile_key TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
    INSERT INTO objects (id, catalog, entryId, name, commonName, type, ra, dec, magnitude, sizeArcmin, distanceLy) VALUES
      (4630,    'NGC/IC',    'IC0342',     'IC0342',     NULL,          'G',    56.70225,   68.0961111, NULL,  NULL,  NULL),
      (11473,   'NGC/IC',    'NGC5457',    'NGC5457',    NULL,          'G',    210.80225,  54.3489444, 7.9,   23.99, 22667842.0),
      (11474,   'M',         'M101',       'M 101',      'NGC5457',     'G',    210.80225,  54.3489444, 7.9,   23.99, 22667842.0),
      (14070,   'Sh2',       'Sh2-1',      'Sh2 1',      NULL,          'HII',  210.5,      54.0,       NULL,  60,    NULL),
      (17095,   'HIP',       'HD 120315',  'HD 120315',  NULL,          'Star', 206.885,    49.3133,    1.85,  NULL,  103.9),
      (115927,  'TYC',       'HD 121000',  'HD 121000',  NULL,          'Star', 210.7,      54.2,       8.4,   NULL,  NULL),
      (224964,  'Named',     'Alkaid',     'Alkaid',     'Alkaid',      'Star', 206.885,    49.3133,    1.86,  NULL,  NULL),
      (861252,  'PGC',       'PGC 50063',  'PGC 50063',  NULL,          'G',    210.801667, 54.348056,  NULL,  21.87, NULL),
      (861253,  'PGC',       'PGC 99999999', 'PGC 99999999', NULL,      'G',    210.9,      54.4,       NULL,  0.3,   NULL),
      (1208678, 'MILLIQUAS', 'SDSS J140336.00+541800.0', 'SDSS J140336.00+541800.0', NULL, 'QSO', 210.9, 54.3, 15.8, NULL, NULL),
      (1208679, 'MILLIQUAS', 'Withdrawn quasar', 'Withdrawn quasar', NULL, 'QSO', 211.2,   54.1,       20.1,  NULL,  NULL),
      (2233739, 'OCL',       'Berkeley 58', 'Berkeley 58', NULL,        'OpC',  210.6,      54.6,       NULL,  10,    8800),
      (2236791, 'Gaia',      'Gaia DR3 1', 'Gaia DR3 1', NULL,          'Star', 210.81,     54.36,      12.5,  NULL,  812.4),
      (2236792, 'Gaia',      'Gaia DR3 2', 'Gaia DR3 2', NULL,          'Star', 210.79,     54.33,      14.9,  NULL,  NULL),
      (38700000,'Gaia',      'Gaia DR3 3', 'Gaia DR3 3', NULL,          'Star', 30.0,       -60.0,      9.1,   NULL,  455.0);
    INSERT INTO gaia_tiles VALUES ('210_220_50_60', 2, '2026-06-08 06:10:00'), ('30_40_-60_-50', 1, '2026-06-08 07:10:00');
    CREATE VIRTUAL TABLE objects_rtree USING rtree(id, minRA, maxRA, minDec, maxDec);
    INSERT INTO objects_rtree SELECT id, ra, ra, dec, dec FROM objects;
  `);
  const mark = db.prepare("INSERT INTO load_progress VALUES (?, ?, '2026-06-08 05:54:08')");
  for (const [source, rows] of OLD_PROGRESS) mark.run(source, rows);
  return db;
}

/**
 * Writes the fixture download cache: one HyperLEDA file per band.
 *
 * @param {string} cacheDir
 * @returns {Promise<void>}
 */
async function writeCache(cacheDir) {
  await fs.promises.mkdir(path.join(cacheDir, "hyperleda"), { recursive: true });
  for (const [file, rows] of Object.entries(HYPERLEDA_BANDS)) {
    const body = [
      "# Query Description",
      HYPERLEDA_HEADER,
      ...rows,
      `# ${rows.length} lines were successfully retrieved`,
      "",
    ].join("\n");
    await fs.promises.writeFile(path.join(cacheDir, "hyperleda", file), body);
  }
}

/** A network that must never be reached: the cache and the stub hold everything. */
const offline = {
  download: async (part) => assert.fail(`unexpected HyperLEDA download of ${part.file}`),
  fetcher: {
    readVizierTsvCached: async () => MILLIQUAS_LINES,
    discardCached: async () => assert.fail("the Milliquas cache must not be discarded"),
  },
};

/**
 * Runs the new builder steps in the order the builder script runs them.
 *
 * @param {Database.Database} db
 * @param {string} cacheDir
 * @returns {Promise<Object<string, boolean>>} Whether each step did anything
 */
async function runUpgrade(db, cacheDir) {
  const addedColumns = ensureCatalogSchema(db);
  const hyperLeda = await loadHyperLeda(db, {
    cacheDir,
    bands: [{ lo: 54, hi: 56, last: false }, { lo: 68, hi: 70, last: false }],
    minRows: 3,
    uncertainMinRows: 1,
    download: offline.download,
  });
  const milliquas = await loadMilliquas(db, { fetcher: offline.fetcher, minRows: 2 });
  const crossFill = await crossFillGalaxiesFromHyperLeda(db, { minRows: 3 });
  const indexes = buildSpatialIndexes(db, { changed: hyperLeda || milliquas || crossFill });
  return { schema: addedColumns.length > 0, hyperLeda, milliquas, crossFill, indexes };
}

/**
 * @param {Database.Database} db
 * @param {string[]} catalogs
 * @returns {Object[]} The original eleven columns of those catalogues' rows, by id
 */
function baseRows(db, catalogs) {
  return db
    .prepare(
      `SELECT id, catalog, entryId, name, commonName, type, ra, dec, magnitude, sizeArcmin, distanceLy
         FROM objects WHERE catalog IN (${catalogs.map(() => "?").join(",")}) ORDER BY id`,
    )
    .all(...catalogs);
}

/**
 * @param {Database.Database} db
 * @returns {string[]} Names of the real and virtual tables, without the R-tree shadow tables
 */
function tableNames(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => row.name)
    .filter((name) => !/_(node|rowid|parent)$/.test(name) && name !== "sqlite_sequence");
}

describe("in-place upgrade of an old-shape catalogue", () => {
  /** @type {string} */
  let cacheDir;
  before(async () => {
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "catalog-upgrade-test-"));
    await writeCache(cacheDir);
  });
  after(async () => {
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });
  beforeEach(() => {
    mock.method(console, "log", () => {});
    mock.method(console, "warn", () => {});
    mock.method(console, "error", () => {});
  });
  afterEach(() => mock.restoreAll());

  it("runs every changed step and reports the schema upgrade", async () => {
    const db = makeOldCatalogue();
    assert.deepEqual(await runUpgrade(db, cacheDir), {
      schema: true,
      hyperLeda: true,
      milliquas: true,
      crossFill: true,
      indexes: true,
    });
    assert.equal(console.error.mock.callCount(), 0);
  });

  it("leaves the Gaia rows and every other unchanged catalogue exactly as they were", async () => {
    const db = makeOldCatalogue();
    const before = baseRows(db, UNTOUCHED_CATALOGS);
    const tilesBefore = db.prepare("SELECT * FROM gaia_tiles ORDER BY tile_key").all();
    await runUpgrade(db, cacheDir);
    assert.deepEqual(baseRows(db, UNTOUCHED_CATALOGS), before);
    assert.deepEqual(db.prepare("SELECT * FROM gaia_tiles ORDER BY tile_key").all(), tilesBefore);
    // The new columns of an untouched row are simply empty.
    const gaia = db.prepare("SELECT * FROM objects WHERE id = 38700000").get();
    assert.equal(gaia.name, "Gaia DR3 3");
    assert.equal(gaia.magBand, null);
    assert.equal(gaia.distanceMethod, null);
  });

  it("keeps the progress records of unchanged sources and versions the changed ones", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    const progress = Object.fromEntries(
      db.prepare("SELECT source, rows, completed_at FROM load_progress").all().map((r) => [r.source, r]),
    );
    for (const [source, rows] of OLD_PROGRESS) {
      if (source === "hyperleda" || source === "milliquas") continue;
      assert.equal(progress[source]?.rows, rows, source);
      assert.equal(progress[source]?.completed_at, "2026-06-08 05:54:08", source);
    }
    assert.equal("hyperleda" in progress, false);
    assert.equal("milliquas" in progress, false);
    assert.equal(progress.hyperleda_v3.rows, 4);
    assert.equal(progress.milliquas_v2.rows, 2);
    assert.equal(progress.ngc_from_hyperleda_v2.rows, 3);
    assert.equal(progress.spatial_indexes_v1.rows, 17);
  });

  it("replaces the old galaxy and quasar rows with the new ones", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    const galaxies = db.prepare("SELECT name, altName, magnitude, magBand, distanceMethod FROM objects WHERE catalog = 'PGC' ORDER BY name").all();
    assert.deepEqual(galaxies, [
      { name: "IC 342", altName: "PGC 13826", magnitude: 9.1, magBand: "B", distanceMethod: "standard-candle" },
      { name: "NGC 5457", altName: "PGC 50063", magnitude: 8.361, magBand: "B", distanceMethod: "standard-candle" },
      { name: "PGC 166077", altName: null, magnitude: 16.467, magBand: "B", distanceMethod: "standard-candle" },
      { name: "PGC 3484680", altName: "SDSS J140305.80+541450.3", magnitude: 19.358, magBand: "B", distanceMethod: "redshift" },
    ]);
    const quasars = db.prepare("SELECT name, redshift, distanceMethod, distanceLy IS NOT NULL AS hasDistance FROM objects WHERE catalog = 'MILLIQUAS' ORDER BY name").all();
    assert.deepEqual(quasars, [
      { name: "SDSS J140336.00+541800.0", redshift: 0.845, distanceMethod: "redshift", hasDistance: 1 },
      { name: "SDSS J140400.00+542400.0", redshift: 2.1, distanceMethod: "redshift", hasDistance: 1 },
    ]);
    // The old ids are gone with the old rows.
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE id IN (861252, 861253, 1208678, 1208679)").get().n, 0);
  });

  it("fills the OpenNGC and Messier galaxy rows in place, keeping their ids", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    const ic342 = db.prepare("SELECT * FROM objects WHERE id = 4630").get();
    assert.equal(ic342.name, "IC0342");
    assert.equal(ic342.magnitude, 9.1);
    assert.equal(ic342.magBand, "B");
    assert.equal(ic342.distanceMethod, "standard-candle");
    assert.equal(ic342.flags, 2);
    const m101 = db.prepare("SELECT * FROM objects WHERE id = 11474").get();
    assert.equal(m101.magnitude, 7.9);
    assert.equal(m101.distanceLy, 22667842);
    assert.equal(m101.morphType, "SABc");
  });

  it("swaps the single R-tree for the three tiers and keeps the coordinate index", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    assert.deepEqual(tableNames(db), [
      "gaia_tiles", "load_progress", "objects", "rtree_dso_bright", "rtree_dso_faint", "rtree_stars",
    ]);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'idx_coords'").get());
    const count = (table) => db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;
    // Six stars; M 101 three times, IC 342 twice, its dwarf companion, the
    // Sharpless region, the cluster and the bright quasar; the faint survey
    // galaxy and the faint quasar.
    assert.equal(count("rtree_stars"), 6);
    assert.equal(count("rtree_dso_bright"), 9);
    assert.equal(count("rtree_dso_faint"), 2);
    assert.equal(count("objects"), 17);
  });

  it("serves the upgraded catalogue through the DAO in the tiered layout", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    const dao = new SqliteLocalCatalogDao(db);
    const narrow = dao.queryObjectsInRegion({ ra: 210.8, dec: 54.35, radiusDeg: 1 });
    const byEntry = Object.fromEntries(narrow.map((r) => [r.entryId, r]));
    assert.equal(byEntry["PGC 50063"].name, "NGC 5457");
    assert.equal(byEntry["PGC 50063"].magBand, "B");
    assert.equal(byEntry["PGC 3484680"].altName, "SDSS J140305.80+541450.3");
    assert.equal(byEntry["Gaia DR3 1"].distanceLy, 812.4);
    assert.ok("SDSS J140400.00+542400.0" in byEntry, "faint quasar in a narrow field");

    const wide = dao.queryObjectsInRegion({ ra: 210.8, dec: 54.35, radiusDeg: 18 }).map((r) => r.entryId);
    assert.ok(wide.includes("PGC 50063"));
    assert.ok(wide.includes("SDSS J140336.00+541800.0"), "bright quasar in a wide field");
    assert.ok(!wide.includes("PGC 3484680"), "faint galaxy left out of a wide field");
    assert.ok(!wide.includes("SDSS J140400.00+542400.0"), "faint quasar left out of a wide field");
  });

  it("does nothing at all on the second run", async () => {
    const db = makeOldCatalogue();
    await runUpgrade(db, cacheDir);
    const rowsBefore = db.prepare("SELECT * FROM objects ORDER BY id").all();
    const progressBefore = db.prepare("SELECT * FROM load_progress ORDER BY source").all();
    assert.deepEqual(await runUpgrade(db, cacheDir), {
      schema: false,
      hyperLeda: false,
      milliquas: false,
      crossFill: false,
      indexes: false,
    });
    assert.deepEqual(db.prepare("SELECT * FROM objects ORDER BY id").all(), rowsBefore);
    assert.deepEqual(db.prepare("SELECT * FROM load_progress ORDER BY source").all(), progressBefore);
  });

  it("stays a working old-layout catalogue when the galaxy source fails", async () => {
    const db = makeOldCatalogue();
    ensureCatalogSchema(db);
    // The source delivers far too few galaxies: the step must roll back.
    const loaded = await loadHyperLeda(db, {
      cacheDir,
      bands: [{ lo: 54, hi: 56, last: false }],
      uncertainMinRows: 1,
      download: offline.download,
    });
    assert.equal(loaded, false);
    assert.deepEqual(
      db.prepare("SELECT id FROM objects WHERE catalog = 'PGC' ORDER BY id").all().map((r) => r.id),
      [861252, 861253],
    );
    assert.ok(db.prepare("SELECT 1 FROM load_progress WHERE source = 'hyperleda'").get());
    // The old index still matches the rows, so the DAO keeps serving them.
    const dao = new SqliteLocalCatalogDao(db);
    const names = dao.queryObjectsInRegion({ ra: 210.8, dec: 54.35, radiusDeg: 18 }).map((r) => r.name);
    assert.ok(names.includes("PGC 50063"));
  });
});
