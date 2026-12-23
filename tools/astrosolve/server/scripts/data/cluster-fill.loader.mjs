import {
  CATALOG_SOURCE_KEYS,
  MAGNITUDE_DISTANCE_FILL_COLUMNS,
  OPEN_CLUSTER_CATALOG,
  OPEN_CLUSTER_TYPES,
} from "../../src/constants/catalog-build.constants.js";
import { DISTANCE_METHOD } from "../../src/constants/catalog.constants.js";
import { planMagnitudeAndDistanceFill } from "../../src/utils/row-fill.util.js";
import { runAtomicStep } from "./load-progress.util.mjs";
import { indexNamedRows } from "./named-rows.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Open cluster distances (source key `clusters_fill_v1`). The MWSC rows carry
 * a distance for every cluster; the OpenNGC and Messier rows of the same
 * clusters often do not. This step copies the distance onto them, matched by
 * name.
 */

/**
 * @typedef {Object} ClusterFillOptions
 * @property {number} [minRows] - Fewest matched rows to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Gives every OpenNGC and Messier open cluster row without a distance the
 * distance of the MWSC row of the same name. One atomic step; the count it
 * records is the number of rows that found their MWSC cluster.
 *
 * @param {Database} db
 * @param {ClusterFillOptions} [options]
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function fillOpenClusterDistances(db, { minRows, rebuild } = {}) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.clustersFill,
    label: "Open cluster distances",
    minRows,
    rebuild,
    keepsStarIndex: true,
    apply: () => {
      const named = indexNamedRows(db, MAGNITUDE_DISTANCE_FILL_COLUMNS);
      const update = db.prepare(
        "UPDATE objects SET distanceLy = @distanceLy, distanceMethod = @distanceMethod, flags = @flags WHERE id = @id",
      );
      const clusters = db
        .prepare("SELECT name, distanceLy, distanceMethod FROM objects WHERE catalog = ? AND distanceLy IS NOT NULL")
        .all(OPEN_CLUSTER_CATALOG);
      const seen = new Set();
      let filled = 0;
      for (const cluster of clusters) {
        for (const target of named.rowsFor(cluster.name)) {
          if (!OPEN_CLUSTER_TYPES.includes(target.type) || seen.has(target.id)) continue;
          seen.add(target.id);
          // Only the distance is on offer: MWSC has no integrated magnitude.
          const changes = planMagnitudeAndDistanceFill(target, {
            distanceLy: cluster.distanceLy,
            distanceMethod: cluster.distanceMethod ?? DISTANCE_METHOD.LITERATURE,
          });
          if (changes === null) continue;
          update.run({ id: target.id, ...changes });
          filled++;
        }
      }
      console.log(
        `  open clusters: ${seen.size} NGC/IC and Messier open cluster rows found their MWSC cluster, ${filled} gained a distance.`,
      );
      return seen.size;
    },
  });
}
