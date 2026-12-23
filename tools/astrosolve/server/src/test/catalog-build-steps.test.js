/**
 * Tests of the catalogue builder's step runners and download cache
 * (`scripts/data/`). They live under `src/` because the test script only
 * collects `src/**`; the builder modules themselves stay next to the builder.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import {
  hasProgress,
  isLoaded,
  loadCatalog,
  markLoaded,
  reportUnloadedSources,
  runAtomicStep,
  runStep,
} from "../../scripts/data/load-progress.util.mjs";
import {
  fileExists,
  writeCacheFileAtomic,
} from "../../scripts/data/catalog-fetch.util.mjs";
import { CatalogBuildError } from "../models/errors.model.js";
import {
  CATALOG_SOURCE_KEYS,
  CATALOG_SOURCE_MIN_ROWS,
} from "../constants/catalog-build.constants.js";

/**
 * Creates an in-memory catalogue with the tables the step runners touch.
 *
 * @returns {Database.Database}
 */
function makeDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE objects (id INTEGER PRIMARY KEY AUTOINCREMENT, catalog TEXT, name TEXT);
    CREATE TABLE load_progress (source TEXT PRIMARY KEY, rows INTEGER, completed_at TEXT);
  `);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {string} catalog
 * @returns {string[]} Names of the catalogue's rows, in insertion order
 */
function namesOf(db, catalog) {
  return db
    .prepare("SELECT name FROM objects WHERE catalog = ? ORDER BY id")
    .all(catalog)
    .map((row) => row.name);
}

/**
 * @param {Database.Database} db
 * @param {string} catalog
 * @param {string[]} names
 * @returns {number} Rows inserted
 */
function insertNames(db, catalog, names) {
  const insert = db.prepare("INSERT INTO objects (catalog, name) VALUES (?, ?)");
  for (const name of names) insert.run(catalog, name);
  return names.length;
}

// The runners report through the console; keep the test output readable.
beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("runAtomicStep", () => {
  it("replaces the rows, records the new key and drops the key it replaces", async () => {
    const db = makeDb();
    insertNames(db, "PGC", ["old 1", "old 2"]);
    markLoaded(db, "sample_v1", 2);
    markLoaded(db, CATALOG_SOURCE_KEYS.spatialIndexes, 2);

    const changed = await runAtomicStep(db, {
      source: "sample_v2",
      label: "Sample",
      minRows: 2,
      supersedes: ["sample_v1"],
      prepare: async () => ["new 1", "new 2", "new 3"],
      apply: (names) => {
        db.prepare("DELETE FROM objects WHERE catalog = 'PGC'").run();
        return insertNames(db, "PGC", names);
      },
    });

    assert.equal(changed, true);
    assert.deepEqual(namesOf(db, "PGC"), ["new 1", "new 2", "new 3"]);
    assert.equal(hasProgress(db, "sample_v2"), true);
    assert.equal(hasProgress(db, "sample_v1"), false);
    // The objects changed, so the spatial indexes are stale.
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.spatialIndexes), false);
  });

  it("marks the star index stale too, unless the step says it leaves the stars alone", async () => {
    const db = makeDb();
    markLoaded(db, CATALOG_SOURCE_KEYS.starIndex, 2);
    await runAtomicStep(db, {
      source: "galaxies_v1", label: "Galaxies", keepsStarIndex: true,
      apply: () => insertNames(db, "PGC", ["a"]),
    });
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.starIndex), true);
    await runAtomicStep(db, { source: "stars_v1", label: "Stars", apply: () => insertNames(db, "Gaia", ["s"]) });
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.starIndex), false);
  });

  it("keeps the old rows and the old key when the source is short", async () => {
    const db = makeDb();
    insertNames(db, "PGC", ["old 1", "old 2"]);
    markLoaded(db, "sample_v1", 2);
    markLoaded(db, CATALOG_SOURCE_KEYS.spatialIndexes, 2);

    const changed = await runAtomicStep(db, {
      source: "sample_v2",
      label: "Sample",
      minRows: 100,
      supersedes: ["sample_v1"],
      apply: () => {
        db.prepare("DELETE FROM objects WHERE catalog = 'PGC'").run();
        return insertNames(db, "PGC", ["new 1"]);
      },
    });

    assert.equal(changed, false);
    assert.deepEqual(namesOf(db, "PGC"), ["old 1", "old 2"]);
    assert.equal(hasProgress(db, "sample_v2"), false);
    assert.equal(hasProgress(db, "sample_v1"), true);
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.spatialIndexes), true);
    assert.equal(db.inTransaction, false);
    assert.match(console.error.mock.calls[0].arguments[0], /Sample FAILED: sample_v2 delivered 1 rows/);
  });

  it("skips a step whose key is already recorded", async () => {
    const db = makeDb();
    markLoaded(db, "sample_v2", 3);
    let ran = false;
    const changed = await runAtomicStep(db, {
      source: "sample_v2",
      label: "Sample",
      apply: () => {
        ran = true;
        return 1;
      },
    });
    assert.equal(changed, false);
    assert.equal(ran, false);
  });

  it("runs a recorded step again under a rebuild", async () => {
    const db = makeDb();
    markLoaded(db, "sample_v2", 3);
    const changed = await runAtomicStep(db, {
      source: "sample_v2",
      label: "Sample",
      rebuild: true,
      apply: () => insertNames(db, "PGC", ["new 1"]),
    });
    assert.equal(changed, true);
    assert.equal(isLoaded(db, "sample_v2", true), false);
    assert.equal(isLoaded(db, "sample_v2", false), true);
  });

  it("refuses to run before the step it depends on", async () => {
    const db = makeDb();
    let ran = false;
    const changed = await runAtomicStep(db, {
      source: "fill_v1",
      label: "Fill",
      requires: ["sample_v2"],
      apply: () => {
        ran = true;
        return 5;
      },
    });
    assert.equal(changed, false);
    assert.equal(ran, false);
    assert.equal(hasProgress(db, "fill_v1"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /fill_v1 needs sample_v2 to be loaded first/);
  });

  it("rolls back and reports when the preparation fails with a build error", async () => {
    const db = makeDb();
    insertNames(db, "PGC", ["old 1"]);
    const changed = await runAtomicStep(db, {
      source: "sample_v2",
      label: "Sample",
      prepare: async () => {
        throw new CatalogBuildError("VizieR", "VizieR: every mirror failed");
      },
      apply: () => 1,
    });
    assert.equal(changed, false);
    assert.deepEqual(namesOf(db, "PGC"), ["old 1"]);
    assert.equal(hasProgress(db, "sample_v2"), false);
  });

  it("rolls back and rethrows an unexpected error", async () => {
    const db = makeDb();
    insertNames(db, "PGC", ["old 1"]);
    await assert.rejects(
      () =>
        runAtomicStep(db, {
          source: "sample_v2",
          label: "Sample",
          apply: () => {
            db.prepare("DELETE FROM objects").run();
            throw new TypeError("boom");
          },
        }),
      TypeError,
    );
    assert.deepEqual(namesOf(db, "PGC"), ["old 1"]);
    assert.equal(db.inTransaction, false);
  });
});

describe("legacy step runners and the row minimum", () => {
  const insertTuple = (db) => db.prepare("INSERT INTO objects (catalog, name) VALUES (?, ?)");

  it("loadCatalog keeps the prior rows when the fetch is below the source minimum", async () => {
    const db = makeDb();
    insertNames(db, "Sh2", ["Sh2 1", "Sh2 2"]);
    const changed = await loadCatalog(db, insertTuple(db), {
      source: "sh2",
      tags: ["Sh2"],
      label: "Sharpless",
      fetchRows: async () => [["Sh2", "Sh2 9"]],
    });
    assert.equal(changed, false);
    assert.deepEqual(namesOf(db, "Sh2"), ["Sh2 1", "Sh2 2"]);
    assert.equal(hasProgress(db, "sh2"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /Sharpless FAILED: sh2 delivered 1 rows/);
  });

  it("loadCatalog loads and records a source that reaches its minimum", async () => {
    const db = makeDb();
    markLoaded(db, CATALOG_SOURCE_KEYS.spatialIndexes, 0);
    const rows = Array.from({ length: CATALOG_SOURCE_MIN_ROWS.sh2 }, (_, i) => ["Sh2", `Sh2 ${i + 1}`]);
    const changed = await loadCatalog(db, insertTuple(db), {
      source: "sh2",
      tags: ["Sh2"],
      label: "Sharpless",
      fetchRows: async () => rows,
    });
    assert.equal(changed, true);
    assert.equal(namesOf(db, "Sh2").length, CATALOG_SOURCE_MIN_ROWS.sh2);
    assert.equal(hasProgress(db, "sh2"), true);
    // New rows, new ids: the spatial indexes are stale.
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.spatialIndexes), false);
  });

  it("runStep does not record a source that stays below its minimum", async () => {
    const db = makeDb();
    const changed = await runStep(db, "clusters", ["OCL"], async () =>
      insertNames(db, "OCL", ["Berkeley 58"]),
    );
    // The rows did change, so the indexes must be rebuilt, but the source retries.
    assert.equal(changed, true);
    assert.equal(hasProgress(db, "clusters"), false);
    assert.equal(console.error.mock.callCount(), 1);
  });

  it("runStep still records an unlisted source on its first row", async () => {
    const db = makeDb();
    markLoaded(db, CATALOG_SOURCE_KEYS.spatialIndexes, 0);
    const changed = await runStep(db, "curated_distances", [], async () => 25);
    assert.equal(changed, true);
    assert.equal(hasProgress(db, "curated_distances"), true);
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.spatialIndexes), false);
  });

  it("a skipped legacy step leaves the spatial indexes marked as current", async () => {
    const db = makeDb();
    markLoaded(db, "clusters", 3006);
    markLoaded(db, CATALOG_SOURCE_KEYS.spatialIndexes, 0);
    assert.equal(await runStep(db, "clusters", ["OCL"], async () => 1), false);
    assert.equal(hasProgress(db, CATALOG_SOURCE_KEYS.spatialIndexes), true);
  });

  it("runStep leaves an unlisted source unrecorded and silent when it yields nothing", async () => {
    const db = makeDb();
    const changed = await runStep(db, "simbad_distances", [], async () => 0);
    assert.equal(changed, false);
    assert.equal(hasProgress(db, "simbad_distances"), false);
    assert.equal(console.error.mock.callCount(), 0);
  });
});

describe("reportUnloadedSources", () => {
  it("names every source with a minimum that has no completion record", () => {
    const db = makeDb();
    const all = Object.keys(CATALOG_SOURCE_MIN_ROWS);
    for (const source of all.slice(1)) markLoaded(db, source, 1);
    assert.deepEqual(reportUnloadedSources(db), [all[0]]);
    assert.match(console.error.mock.calls[0].arguments[0], new RegExp(`NOT loaded.*${all[0]}`));
  });

  it("returns nothing and stays quiet when every source is loaded", () => {
    const db = makeDb();
    for (const source of Object.keys(CATALOG_SOURCE_MIN_ROWS)) markLoaded(db, source, 1);
    assert.deepEqual(reportUnloadedSources(db), []);
    assert.equal(console.error.mock.callCount(), 0);
  });
});

describe("writeCacheFileAtomic", () => {
  /** @type {string} */
  let dir;
  beforeEach(async () => {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "catalog-cache-test-"));
  });
  afterEach(async () => {
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("writes through a .part file and leaves only the finished file", async () => {
    const file = path.join(dir, "milliquas", "catalog.tsv");
    let partSeen = null;
    await writeCacheFileAtomic(file, async (partPath) => {
      partSeen = partPath;
      await fs.promises.writeFile(partPath, "data");
      assert.equal(await fileExists(file), false, "the final file must not exist mid-write");
    });
    assert.equal(partSeen, `${file}.part`);
    assert.equal(await fs.promises.readFile(file, "utf8"), "data");
    assert.equal(await fileExists(`${file}.part`), false);
  });

  it("leaves no file behind when the download fails half way", async () => {
    const file = path.join(dir, "catalog.tsv");
    await assert.rejects(
      () =>
        writeCacheFileAtomic(file, async (partPath) => {
          await fs.promises.writeFile(partPath, "half");
          throw new Error("socket hang up");
        }),
      /socket hang up/,
    );
    assert.equal(await fileExists(file), false);
    assert.equal(await fileExists(`${file}.part`), false);
  });
});
