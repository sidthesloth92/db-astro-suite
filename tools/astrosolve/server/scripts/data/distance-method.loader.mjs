import { CATALOG_SOURCE_KEYS } from "../../src/constants/catalog-build.constants.js";
import { DISTANCE_METHOD, STAR_TYPE } from "../../src/constants/catalog.constants.js";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Distance method backfill (source key `distance_method_backfill_v1`). The
 * distances loaded before methods were recorded (SIMBAD measurement medians,
 * the curated table, MWSC) have none. Every such deep-sky row is a literature
 * value, and this step, the last data step of a build, says so.
 */

/**
 * Labels every non-star row that has a distance and no method as
 * `literature`. Star rows are left alone: the API derives `parallax` for them.
 * One atomic step; it may legitimately change nothing.
 *
 * @param {Database} db
 * @param {Object} [options]
 * @param {boolean} [options.rebuild] - Overrides the builder's rebuild setting
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function backfillDistanceMethods(db, { rebuild } = {}) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.distanceMethodBackfill,
    label: "Distance methods",
    minRows: 0,
    rebuild,
    keepsStarIndex: true,
    apply: () => {
      const changed = db
        .prepare(
          `UPDATE objects SET distanceMethod = ?
            WHERE type IS NOT ? AND distanceLy IS NOT NULL AND distanceMethod IS NULL`,
        )
        .run(DISTANCE_METHOD.LITERATURE, STAR_TYPE).changes;
      console.log(`  distance methods: ${changed} deep-sky distances without a method labelled as literature.`);
      return changed;
    },
  });
}
