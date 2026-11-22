import { CATALOG_SOURCE_KEYS } from "../../src/constants/catalog-build.constants.js";
import {
  LEGACY_SPATIAL_TABLE,
  SPATIAL_TIER,
  SPATIAL_TIER_TABLES,
  STAR_TYPE,
} from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { spatialTier } from "../../src/utils/catalog-tier.util.js";
import { hasProgress, markLoaded } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * The spatial indexes of the catalogue: three R-trees over the object
 * positions, one per tier (stars, bright deep-sky, faint deep-sky), which
 * replace the single `objects_rtree` of the old layout. The runtime DAO reads
 * the faint tier only for narrow fields, so a wide Milky Way field no longer
 * walks millions of faint galaxies and quasars it would never show.
 */

/**
 * @typedef {Object} SpatialIndexOptions
 * @property {boolean} [changed=false] - True when a source (re)loaded rows this run
 * @property {boolean} [rebuild=false] - True when the whole catalogue is rebuilt
 */

/**
 * True when a table (or virtual table) of that name exists.
 *
 * @param {Database} db
 * @param {string} name
 * @returns {boolean}
 */
function tableExists(db, name) {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  );
}

/**
 * Counts the rows of each tier's R-tree.
 *
 * @param {Database} db
 * @returns {Object<string, number>} Tier to row count
 */
function tierCounts(db) {
  return Object.fromEntries(
    Object.entries(SPATIAL_TIER_TABLES).map(([tier, table]) => [
      tier,
      db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,
    ]),
  );
}

/**
 * (Re)builds the three tiered R-trees and removes the old single R-tree.
 *
 * The build is skipped when the three trees exist, no source changed the
 * objects since they were built and they hold exactly one entry per object
 * with a position. Otherwise everything happens in ONE transaction: the old
 * trees are dropped (the legacy `objects_rtree` first, so its pages are reused
 * and the file does not grow by the size of an index), the three are created
 * and filled, and the entry count is verified against the objects. An
 * interrupted build rolls back and leaves the previous indexes intact.
 *
 * Each row's tier comes from {@link spatialTier}, registered as a SQL function
 * for the build, so the builder and the runtime share one definition. Point
 * objects are stored as a degenerate box (min equal to max on both axes), the
 * same column layout as before: `id, minRA, maxRA, minDec, maxDec`.
 *
 * @param {Database} db
 * @param {SpatialIndexOptions} [options]
 * @returns {boolean} True when the indexes were built, false when they were up to date
 * @throws {CatalogBuildError} When the built indexes do not cover every object
 */
export function buildSpatialIndexes(db, { changed = false, rebuild = false } = {}) {
  const source = CATALOG_SOURCE_KEYS.spatialIndexes;
  const tables = Object.values(SPATIAL_TIER_TABLES);
  const positioned = db
    .prepare("SELECT COUNT(*) n FROM objects WHERE ra IS NOT NULL AND dec IS NOT NULL")
    .get().n;

  const allExist = tables.every((table) => tableExists(db, table));
  if (allExist && !changed && !rebuild && hasProgress(db, source)) {
    const indexed = Object.values(tierCounts(db)).reduce((sum, n) => sum + n, 0);
    if (indexed === positioned && !tableExists(db, LEGACY_SPATIAL_TABLE)) {
      console.log(`✓ R-tree spatial index already built (${indexed} rows in three tiers), skipping.`);
      return false;
    }
    console.log(
      `R-tree spatial index stale (${indexed} rows vs ${positioned} objects), rebuilding.`,
    );
  }

  console.log(`Building the R-tree spatial index (three tiers) over ${positioned} objects...`);
  const startedAt = Date.now();
  db.function("spatial_tier", { deterministic: true }, (catalog, type, magnitude, magBand, sizeArcmin) =>
    spatialTier({ catalog, type, magnitude, magBand, sizeArcmin }),
  );

  const fill = (tier, where, ...params) =>
    db
      .prepare(
        `INSERT INTO ${SPATIAL_TIER_TABLES[tier]} (id, minRA, maxRA, minDec, maxDec)
           SELECT id, ra, ra, dec, dec FROM objects
            WHERE ra IS NOT NULL AND dec IS NOT NULL AND ${where}`,
      )
      .run(...params);

  const built = db.transaction(() => {
    for (const table of [LEGACY_SPATIAL_TABLE, ...tables]) {
      db.exec(`DROP TABLE IF EXISTS ${table}`);
    }
    for (const table of tables) {
      db.exec(`CREATE VIRTUAL TABLE ${table} USING rtree(id, minRA, maxRA, minDec, maxDec)`);
    }
    // Stars are nine rows in ten: select them with a plain comparison and call
    // the tier function only for the deep-sky rows.
    fill(SPATIAL_TIER.STARS, "type = ?", STAR_TYPE);
    for (const tier of [SPATIAL_TIER.DSO_BRIGHT, SPATIAL_TIER.DSO_FAINT]) {
      fill(
        tier,
        "type IS NOT ? AND spatial_tier(catalog, type, magnitude, magBand, sizeArcmin) = ?",
        STAR_TYPE,
        tier,
      );
    }
    // Count what is really in the trees, not what the inserts reported.
    const counts = tierCounts(db);
    const indexed = Object.values(counts).reduce((sum, n) => sum + n, 0);
    if (indexed !== positioned) {
      throw new CatalogBuildError(
        source,
        `Spatial index build mismatch: ${indexed} index rows vs ${positioned} objects.`,
        counts,
      );
    }
    markLoaded(db, source, indexed);
    return counts;
  })();

  // The deploy runbook tells the operator to wait for this exact opening
  // ("R-tree spatial index built (...)") before restarting the API.
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `R-tree spatial index built (${positioned} rows in three tiers) in ${seconds}s: ` +
      Object.entries(built)
        .map(([tier, n]) => `${SPATIAL_TIER_TABLES[tier]} ${n}`)
        .join(", ") +
      ".",
  );
  return true;
}
