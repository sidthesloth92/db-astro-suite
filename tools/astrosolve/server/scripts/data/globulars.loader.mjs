import {
  CATALOG_SOURCE_KEYS,
  GLOBULAR_CLUSTER_CATALOG,
  GLOBULAR_CLUSTER_TYPE,
  HARRIS_SOURCE,
  MAGNITUDE_DISTANCE_FILL_COLUMNS,
  SUPERSEDED_SOURCE_KEYS,
} from "../../src/constants/catalog-build.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { assertMinimumRows, minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import { harrisLineToCluster } from "../../src/utils/harris.util.js";
import { planMagnitudeAndDistanceFill } from "../../src/utils/row-fill.util.js";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";
import { indexNamedRows } from "./named-rows.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("./catalog-fetch.util.mjs").CatalogFetcher} CatalogFetcher */
/** @typedef {import("../../src/utils/harris.util.js").HarrisCluster} HarrisCluster */

/**
 * Globular clusters of the Milky Way from the Harris catalogue (source key
 * `globulars_v2`). The earlier loader only kept the clusters that have a
 * second name and never read the magnitude. This one reads all of them: a
 * cluster that is an NGC/IC or Messier object gives its row the magnitude and
 * distance it lacks, and every other cluster gets a row of its own.
 */

/**
 * @typedef {Object} GlobularsOptions
 * @property {Pick<CatalogFetcher, "readVizierTsvCached" | "discardCached">} fetcher - Cached VizieR access
 * @property {number} [minRows] - Fewest clusters to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Reads the Harris table through the download cache. A table that is too
 * short is discarded so the next run downloads it again.
 *
 * @param {GlobularsOptions["fetcher"]} fetcher
 * @param {number} minRows
 * @returns {Promise<HarrisCluster[]>}
 */
async function readHarrisClusters(fetcher, minRows) {
  const lines = await fetcher.readVizierTsvCached(
    HARRIS_SOURCE.cacheFile,
    HARRIS_SOURCE.table,
    HARRIS_SOURCE.columns,
    HARRIS_SOURCE.maxRows,
  );
  const clusters = lines.map(harrisLineToCluster).filter((cluster) => cluster !== null);
  try {
    assertMinimumRows(CATALOG_SOURCE_KEYS.globulars, clusters.length, minRows);
  } catch (err) {
    if (err instanceof CatalogBuildError) await fetcher.discardCached(HARRIS_SOURCE.cacheFile);
    throw err;
  }
  return clusters;
}

/**
 * Loads the Harris globular clusters as one atomic step, replacing the rows
 * of the earlier loader.
 *
 * @param {Database} db
 * @param {GlobularsOptions} options
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function loadGlobulars(db, { fetcher, minRows, rebuild }) {
  const source = CATALOG_SOURCE_KEYS.globulars;
  const minimum = minRows ?? minimumRowsFor(source);
  return runAtomicStep(db, {
    source,
    label: "Harris globular clusters",
    minRows: minimum,
    rebuild,
    supersedes: SUPERSEDED_SOURCE_KEYS[source],
    keepsStarIndex: true,
    prepare: () => readHarrisClusters(fetcher, minimum),
    apply: (clusters) => {
      db.prepare("DELETE FROM objects WHERE catalog = ?").run(GLOBULAR_CLUSTER_CATALOG);
      const named = indexNamedRows(db, MAGNITUDE_DISTANCE_FILL_COLUMNS);
      const insert = prepareCatalogRowInsert(db);
      const update = db.prepare(
        `UPDATE objects SET ${MAGNITUDE_DISTANCE_FILL_COLUMNS.map((column) => `${column} = @${column}`).join(", ")} WHERE id = @id`,
      );
      const stats = { onNamedRows: 0, inserted: 0, magnitudes: 0, distances: 0 };
      for (const cluster of clusters) {
        const targets = new Map();
        for (const designation of [cluster.id, cluster.otherName]) {
          if (designation === null) continue;
          for (const row of named.rowsFor(designation)) targets.set(row.id, row);
        }
        if (targets.size === 0) {
          insert.run({
            catalog: GLOBULAR_CLUSTER_CATALOG,
            entryId: cluster.id,
            name: cluster.id,
            commonName: cluster.otherName,
            type: GLOBULAR_CLUSTER_TYPE,
            ra: cluster.ra,
            dec: cluster.dec,
            magnitude: cluster.magnitude,
            sizeArcmin: null,
            distanceLy: cluster.distanceLy,
            altName: null,
            magBand: cluster.magBand,
            distanceMethod: cluster.distanceMethod,
            redshift: null,
            morphType: null,
            axisRatio: null,
            positionAngle: null,
            flags: null,
          });
          stats.inserted++;
          continue;
        }
        stats.onNamedRows++;
        for (const target of targets.values()) {
          const changes = planMagnitudeAndDistanceFill(target, cluster);
          if (changes === null) continue;
          update.run({
            id: target.id,
            ...Object.fromEntries(MAGNITUDE_DISTANCE_FILL_COLUMNS.map((column) => [column, target[column]])),
            ...changes,
          });
          Object.assign(target, changes);
          if (changes.magnitude != null) stats.magnitudes++;
          if (changes.distanceLy != null) stats.distances++;
        }
      }
      console.log(
        `  globulars: ${clusters.length} Harris clusters, ${stats.onNamedRows} are NGC/IC or Messier objects ` +
          `(${stats.magnitudes} rows gained a magnitude, ${stats.distances} a distance), ` +
          `${stats.inserted} inserted as ${GLOBULAR_CLUSTER_CATALOG} rows.`,
      );
      return clusters.length;
    },
  });
}
