import { CatalogBuildError } from "../../src/models/errors.model.js";
import {
  assertMinimumRows,
  minimumRowsFor,
} from "../../src/utils/catalog-build.util.js";
import {
  CATALOG_SOURCE_KEYS,
  CATALOG_SOURCE_MIN_ROWS,
} from "../../src/constants/catalog-build.constants.js";
import { catalogBuildConfig } from "./catalog-build.config.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("better-sqlite3").Statement} Statement */

/**
 * Bookkeeping of which catalogue sources are loaded (table `load_progress`)
 * and the step runners built on it. A source is recorded under a stable key
 * once it is complete, so a re-run of the builder skips it; a loader whose
 * output changed gets a new, versioned key and so runs again on an existing
 * database while every other source (above all Gaia) is left alone.
 */

/**
 * @typedef {Object} AtomicStep
 * @property {string} source - Versioned progress key (for example "hyperleda_v3")
 * @property {string} label - Human label for the log lines
 * @property {number} [minRows] - Fewest rows to accept (defaults to the source's constant)
 * @property {readonly string[]} [requires] - Progress keys that must be recorded before this step may run
 * @property {readonly string[]} [supersedes] - Progress keys of earlier loader versions this step replaces
 * @property {boolean} [keepsStarIndex] - True when the step neither adds, removes nor moves a
 *   star row, so the star tier of the spatial indexes stays current
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting (tests)
 * @property {() => Promise<*>} [prepare] - Network and cache work; must not write to the database
 * @property {(prepared: *) => (number | Promise<number>)} apply - Database writes; returns the row count
 */

/**
 * True when a source has a completion record, whatever the rebuild setting.
 *
 * @param {Database} db
 * @param {string} source
 * @returns {boolean}
 */
export function hasProgress(db, source) {
  const row = db
    .prepare("SELECT rows FROM load_progress WHERE source = ?")
    .get(source);
  return row != null;
}

/**
 * True when a previously completed loader recorded itself in load_progress.
 * Always false under a rebuild so every source is fetched again.
 *
 * @param {Database} db
 * @param {string} source
 * @param {boolean} [rebuild] - Defaults to the builder's rebuild setting
 * @returns {boolean}
 */
export function isLoaded(db, source, rebuild = catalogBuildConfig.rebuild) {
  if (rebuild) return false;
  return hasProgress(db, source);
}

/**
 * Records a loader as complete with its row count (idempotent upsert).
 *
 * @param {Database} db
 * @param {string} source
 * @param {number} rows
 * @returns {void}
 */
export function markLoaded(db, source, rows) {
  db.prepare(
    `INSERT INTO load_progress (source, rows, completed_at)
       VALUES (?, ?, datetime('now'))
     ON CONFLICT(source) DO UPDATE SET rows = excluded.rows, completed_at = excluded.completed_at`,
  ).run(source, rows);
}

/**
 * Removes completion records, for example the key of a loader version that a
 * newer one replaced.
 *
 * @param {Database} db
 * @param {readonly string[]} sources
 * @returns {void}
 */
export function clearProgress(db, sources) {
  const remove = db.prepare("DELETE FROM load_progress WHERE source = ?");
  for (const source of sources) remove.run(source);
}

/**
 * Records that the objects changed, so the spatial indexes no longer match
 * them and must be rebuilt. The star tier is kept only when the caller knows
 * that no star row was added, removed or moved.
 *
 * @param {Database} db
 * @param {Object} [options]
 * @param {boolean} [options.keepsStarIndex=false]
 * @returns {void}
 */
export function markSpatialIndexesStale(db, { keepsStarIndex = false } = {}) {
  clearProgress(
    db,
    keepsStarIndex
      ? [CATALOG_SOURCE_KEYS.spatialIndexes]
      : [CATALOG_SOURCE_KEYS.spatialIndexes, CATALOG_SOURCE_KEYS.starIndex],
  );
}

/**
 * Deletes all rows owned by the given catalog tags. Used to clear stale or
 * partial data before a loader inserts again, so re-runs never duplicate rows.
 *
 * @param {Database} db
 * @param {readonly string[]} tags
 * @returns {void}
 */
export function clearCatalogs(db, tags) {
  if (tags.length === 0) return;
  const placeholders = tags.map(() => "?").join(",");
  db.prepare(`DELETE FROM objects WHERE catalog IN (${placeholders})`).run(...tags);
}

/**
 * Reports a failed source step loudly, without stopping the sources that come
 * after it. The step stays unrecorded, so {@link reportUnloadedSources} names
 * it again at the end of the build and the builder exits non-zero.
 *
 * @param {string} label
 * @param {Error} error
 * @returns {void}
 */
function reportStepFailure(label, error) {
  console.error(`✗ ${label} FAILED: ${error.message}`);
}

/**
 * True when a source that has a row minimum delivered fewer rows than it.
 * Reports the failure. Sources without a listed minimum keep the old rule
 * (any row counts) and are never reported here.
 *
 * @param {string} source
 * @param {string} label
 * @param {number} rows
 * @returns {boolean}
 */
function failsMinimum(source, label, rows) {
  if (!(source in CATALOG_SOURCE_MIN_ROWS)) return false;
  try {
    assertMinimumRows(source, rows);
    return false;
  } catch (err) {
    if (!(err instanceof CatalogBuildError)) throw err;
    reportStepFailure(label, err);
    return true;
  }
}

/**
 * Skip-or-run wrapper for the legacy catalog loaders. Skips entirely when the
 * source is already recorded complete; otherwise clears the source's tags
 * (removing any partial rows from a prior crash), runs the loader, and records
 * completion with the resulting row count. A loader that yields no rows, or
 * fewer than the source's minimum, is NOT marked complete, so it retries on
 * the next run.
 *
 * @param {Database} db
 * @param {string} source - Stable progress key
 * @param {readonly string[]} tags - Catalog tags this loader owns
 * @param {() => Promise<number>} fn - Loader returning the number of rows inserted
 * @returns {Promise<boolean>} True when the loader actually ran (objects changed
 *   this run), false when skipped or it yielded too few rows. Drives the index rebuild.
 */
export async function runStep(db, source, tags, fn) {
  if (isLoaded(db, source)) {
    console.log(`✓ ${source} already loaded, skipping.`);
    return false;
  }
  clearCatalogs(db, tags);
  // The rows are about to change, so the spatial indexes are stale from here.
  markSpatialIndexesStale(db);
  const n = await fn();
  if (failsMinimum(source, source, n)) return n > 0;
  if (n > 0) {
    markLoaded(db, source, n);
    return true;
  }
  return false;
}

/**
 * Atomic, resumable loader for a single legacy catalog. Skips entirely when
 * already recorded complete. Otherwise it fetches over the network FIRST (no
 * DB writes), then clears + inserts + marks-complete in ONE transaction, so a
 * failed, empty or short fetch leaves the prior rows intact, and an
 * interrupted run rolls back cleanly. Such a fetch is treated as a transient
 * miss: the source stays unmarked so it retries next run.
 *
 * @param {Database} db
 * @param {Statement} insert - Shared object insert statement
 * @param {Object} opts
 * @param {string} opts.source - Stable progress key (e.g. "openngc")
 * @param {readonly string[]} opts.tags - Catalog tags this loader owns (cleared before reinsert)
 * @param {string} opts.label - Human label for log lines
 * @param {() => Promise<Array<Array>>} opts.fetchRows - Network+parse only; returns
 *   row tuples matching the `insert` column order. May throw on network failure.
 * @returns {Promise<boolean>} True when rows were (re)loaded this run, else false.
 */
export async function loadCatalog(db, insert, { source, tags, label, fetchRows }) {
  if (isLoaded(db, source)) {
    console.log(`✓ ${source} already loaded, skipping.`);
    return false;
  }
  let rows;
  try {
    rows = await fetchRows();
  } catch (err) {
    console.warn(`${label} download failed (skipping):`, err.message);
    return false;
  }
  if (rows.length === 0) {
    console.warn(
      `${label} returned 0 rows. Keeping prior data, will retry next run.`,
    );
    return false;
  }
  if (failsMinimum(source, label, rows.length)) return false;
  db.transaction(() => {
    clearCatalogs(db, tags);
    for (const row of rows) insert.run(...row);
    markLoaded(db, source, rows.length);
    markSpatialIndexesStale(db);
  })();
  console.log(`${label}: ${rows.length} rows loaded.`);
  return true;
}

/**
 * Runs one versioned source step atomically. The step is skipped when its key
 * is already recorded. Otherwise `prepare` does the network and cache work
 * with no database writes, then `apply` writes inside ONE transaction that
 * also checks the row minimum, records the key, drops the keys this version
 * replaces and marks the spatial indexes stale. Anything going wrong rolls the
 * whole step back, so an existing database keeps its previous rows and its
 * previous progress key until the new loader has fully succeeded.
 *
 * A failure the builder knows about ({@link CatalogBuildError}) is reported
 * loudly and leaves the step unrecorded, but does not stop the sources that
 * follow. Any other error is rethrown.
 *
 * @param {Database} db
 * @param {AtomicStep} step
 * @returns {Promise<boolean>} True when the step changed the objects table
 */
export async function runAtomicStep(db, step) {
  const { source, label, requires = [], supersedes = [], prepare, apply } = step;
  const minRows = step.minRows ?? minimumRowsFor(source);
  if (isLoaded(db, source, step.rebuild)) {
    console.log(`✓ ${source} already loaded, skipping.`);
    return false;
  }
  const startedAt = Date.now();
  try {
    const missing = requires.filter((key) => !hasProgress(db, key));
    if (missing.length > 0) {
      throw new CatalogBuildError(
        source,
        `${source} needs ${missing.join(", ")} to be loaded first.`,
      );
    }
    const prepared = prepare ? await prepare() : undefined;
    db.exec("BEGIN IMMEDIATE");
    try {
      const rows = await apply(prepared);
      assertMinimumRows(source, rows, minRows);
      markLoaded(db, source, rows);
      clearProgress(db, supersedes);
      markSpatialIndexesStale(db, { keepsStarIndex: step.keepsStarIndex === true });
      db.exec("COMMIT");
      const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(`${label}: ${rows} rows (${source}) in ${seconds}s.`);
      return true;
    } catch (err) {
      if (db.inTransaction) db.exec("ROLLBACK");
      throw err;
    }
  } catch (err) {
    if (!(err instanceof CatalogBuildError)) throw err;
    reportStepFailure(label, err);
    return false;
  }
}

/**
 * Lists the sources with a row minimum that are not recorded as loaded.
 * Called at the end of a build so a source that was skipped after a failed
 * download or a short read cannot go unnoticed; the builder exits non-zero
 * when the list is not empty.
 *
 * @param {Database} db
 * @returns {string[]} The progress keys that are still missing
 */
export function reportUnloadedSources(db) {
  const missing = Object.keys(CATALOG_SOURCE_MIN_ROWS).filter(
    (source) => !hasProgress(db, source),
  );
  if (missing.length > 0) {
    console.error(
      `✗ ${missing.length} source(s) are NOT loaded and will be retried on the next run: ${missing.join(", ")}`,
    );
  }
  return missing;
}
