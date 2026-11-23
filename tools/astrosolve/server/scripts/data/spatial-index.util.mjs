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
 *
 * The star tier holds nine rows in ten and takes most of the build time, so it
 * is tracked on its own: it is built once, before the builder steps that
 * search the stars by position, and reused at the end unless a later step
 * changed the stars.
 */

/**
 * @typedef {Object} SpatialIndexOptions
 * @property {boolean} [changed=false] - True when a source (re)loaded rows this run
 * @property {boolean} [rebuild=false] - True when the whole catalogue is rebuilt
 */

/** The two deep-sky tiers, always rebuilt together. */
const DEEP_SKY_TIERS = Object.freeze([SPATIAL_TIER.DSO_BRIGHT, SPATIAL_TIER.DSO_FAINT]);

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
 * Counts the rows of one tier's R-tree.
 *
 * @param {Database} db
 * @param {string} tier
 * @returns {number}
 */
function tierCount(db, tier) {
  return db.prepare(`SELECT COUNT(*) n FROM ${SPATIAL_TIER_TABLES[tier]}`).get().n;
}

/**
 * Drops and recreates the R-tree of each given tier, empty.
 *
 * @param {Database} db
 * @param {readonly string[]} tiers
 * @returns {void}
 */
function recreateTiers(db, tiers) {
  for (const tier of tiers) {
    const table = SPATIAL_TIER_TABLES[tier];
    db.exec(`DROP TABLE IF EXISTS ${table}`);
    db.exec(`CREATE VIRTUAL TABLE ${table} USING rtree(id, minRA, maxRA, minDec, maxDec)`);
  }
}

/**
 * Fills one tier's R-tree from the objects. Point objects are stored as a
 * degenerate box (min equal to max on both axes). Stars are selected with a
 * plain comparison; the tier function is only called for the deep-sky rows.
 *
 * @param {Database} db
 * @param {string} tier
 * @returns {void}
 */
function fillTier(db, tier) {
  const insert = `INSERT INTO ${SPATIAL_TIER_TABLES[tier]} (id, minRA, maxRA, minDec, maxDec)
    SELECT id, ra, ra, dec, dec FROM objects WHERE ra IS NOT NULL AND dec IS NOT NULL`;
  if (tier === SPATIAL_TIER.STARS) {
    db.prepare(`${insert} AND type = ?`).run(STAR_TYPE);
    return;
  }
  db.prepare(
    `${insert} AND type IS NOT ? AND spatial_tier(catalog, type, magnitude, magBand, sizeArcmin) = ?`,
  ).run(STAR_TYPE, tier);
}

/**
 * True when the star tier exists and no step has changed the stars since it
 * was built.
 *
 * @param {Database} db
 * @returns {boolean}
 */
function isStarIndexCurrent(db) {
  return (
    tableExists(db, SPATIAL_TIER_TABLES[SPATIAL_TIER.STARS]) &&
    hasProgress(db, CATALOG_SOURCE_KEYS.starIndex)
  );
}

/**
 * Makes sure the star tier (`rtree_stars`) matches the star rows, building it
 * on its own when it is missing or stale. The builder calls this before the
 * steps that look stars up by position (the star distance fill and the GLADE+
 * star veto); the final index build then reuses it.
 *
 * The single R-tree of the old layout is dropped in the same transaction: by
 * this point of a build it no longer matches the objects, and the star tier
 * can reuse its pages instead of growing the file by 1.5 GB. Until the final
 * index build the catalogue is read without a spatial index.
 *
 * @param {Database} db
 * @returns {boolean} True when the star tier was built, false when it was current
 * @throws {CatalogBuildError} When the built tier does not hold every star
 */
export function ensureStarIndex(db) {
  if (isStarIndexCurrent(db)) {
    console.log("✓ Star index current, skipping.");
    return false;
  }
  const stars = db
    .prepare("SELECT COUNT(*) n FROM objects WHERE ra IS NOT NULL AND dec IS NOT NULL AND type = ?")
    .get(STAR_TYPE).n;
  console.log(`Building the star index over ${stars} stars...`);
  const startedAt = Date.now();
  db.transaction(() => {
    db.exec(`DROP TABLE IF EXISTS ${LEGACY_SPATIAL_TABLE}`);
    recreateTiers(db, [SPATIAL_TIER.STARS]);
    fillTier(db, SPATIAL_TIER.STARS);
    const indexed = tierCount(db, SPATIAL_TIER.STARS);
    if (indexed !== stars) {
      throw new CatalogBuildError(
        CATALOG_SOURCE_KEYS.starIndex,
        `Star index build mismatch: ${indexed} index rows vs ${stars} stars.`,
      );
    }
    markLoaded(db, CATALOG_SOURCE_KEYS.starIndex, indexed);
  })();
  console.log(`Star index built (${stars} rows) in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
  return true;
}

/**
 * (Re)builds the tiered R-trees and removes the old single R-tree.
 *
 * The build is skipped when the three trees exist, no source changed the
 * objects since they were built and they hold exactly one entry per object
 * with a position. Otherwise everything happens in ONE transaction: the stale
 * trees are dropped (the legacy `objects_rtree` first, so its pages are reused
 * and the file does not grow by the size of an index), recreated and filled,
 * and the entry count is verified against the objects. The star tier is left
 * alone when it is still current. An interrupted build rolls back and leaves
 * the previous indexes intact.
 *
 * Each row's tier comes from {@link spatialTier}, registered as a SQL function
 * for the build, so the builder and the runtime share one definition. The
 * column layout is the same as before: `id, minRA, maxRA, minDec, maxDec`.
 *
 * @param {Database} db
 * @param {SpatialIndexOptions} [options]
 * @returns {boolean} True when an index was built, false when all were up to date
 * @throws {CatalogBuildError} When the built indexes do not cover every object
 */
export function buildSpatialIndexes(db, { changed = false, rebuild = false } = {}) {
  const source = CATALOG_SOURCE_KEYS.spatialIndexes;
  const tiers = Object.values(SPATIAL_TIER);
  const positioned = db
    .prepare("SELECT COUNT(*) n FROM objects WHERE ra IS NOT NULL AND dec IS NOT NULL")
    .get().n;

  const allExist = tiers.every((tier) => tableExists(db, SPATIAL_TIER_TABLES[tier]));
  let countsDisagree = false;
  if (allExist && !changed && !rebuild && hasProgress(db, source) && isStarIndexCurrent(db)) {
    const indexed = tiers.reduce((sum, tier) => sum + tierCount(db, tier), 0);
    if (indexed === positioned && !tableExists(db, LEGACY_SPATIAL_TABLE)) {
      console.log(`✓ R-tree spatial index already built (${indexed} rows in three tiers), skipping.`);
      return false;
    }
    countsDisagree = indexed !== positioned;
    console.log(
      `R-tree spatial index stale (${indexed} rows vs ${positioned} objects), rebuilding.`,
    );
  }

  db.function("spatial_tier", { deterministic: true }, (catalog, type, magnitude, magBand, sizeArcmin) =>
    spatialTier({ catalog, type, magnitude, magBand, sizeArcmin }),
  );

  /**
   * Rebuilds the given tiers in one transaction and verifies the total.
   *
   * @param {readonly string[]} staleTiers
   * @returns {Object<string, number>} Row count of every tier
   */
  const rebuildTiers = (staleTiers) =>
    db.transaction(() => {
      db.exec(`DROP TABLE IF EXISTS ${LEGACY_SPATIAL_TABLE}`);
      recreateTiers(db, staleTiers);
      for (const tier of staleTiers) fillTier(db, tier);
      // Count what is really in the trees, not what the inserts reported.
      const counts = Object.fromEntries(tiers.map((tier) => [tier, tierCount(db, tier)]));
      const indexed = Object.values(counts).reduce((sum, n) => sum + n, 0);
      if (indexed !== positioned) {
        throw new CatalogBuildError(
          source,
          `Spatial index build mismatch: ${indexed} index rows vs ${positioned} objects.`,
          counts,
        );
      }
      markLoaded(db, CATALOG_SOURCE_KEYS.starIndex, counts[SPATIAL_TIER.STARS]);
      markLoaded(db, source, indexed);
      return counts;
    })();

  // The star tier is reused when it is current, unless the counts say that
  // something changed the objects without leaving a trace.
  const starTierReusable = isStarIndexCurrent(db) && !rebuild && !countsDisagree;
  console.log(
    `Building the R-tree spatial index (${starTierReusable ? "deep-sky tiers, star tier current" : "three tiers"}) over ${positioned} objects...`,
  );
  const startedAt = Date.now();
  let built;
  try {
    built = rebuildTiers(starTierReusable ? DEEP_SKY_TIERS : tiers);
  } catch (err) {
    if (!(err instanceof CatalogBuildError) || !starTierReusable) throw err;
    console.log("  the star tier does not match the stars after all, rebuilding all three tiers.");
    built = rebuildTiers(tiers);
  }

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
