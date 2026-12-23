import {
  CATALOG_SOURCE_KEYS,
  CLUSTER_MAGNITUDE_SOURCE,
  MAGNITUDE_DISTANCE_FILL_COLUMNS,
  OPEN_CLUSTER_CATALOG,
  OPEN_CLUSTER_TYPES,
} from "../../src/constants/catalog-build.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { assertMinimumRows, minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import { clusterMagnitudeOfLine } from "../../src/utils/cluster-magnitudes.util.js";
import { galaxyMatchKey } from "../../src/utils/galaxy-crossfill.util.js";
import { runAtomicStep } from "./load-progress.util.mjs";
import { indexNamedRows } from "./named-rows.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("./catalog-fetch.util.mjs").CatalogFetcher} CatalogFetcher */

/**
 * Integrated magnitudes of open clusters (source key
 * `cluster_magnitudes_v1`). MWSC lists no integrated magnitude, so four open
 * clusters in five were shown without one. Kharchenko et al. 2009 measured it
 * for 650 clusters; this step puts it on the MWSC, OpenNGC and Messier rows of
 * those clusters that have no magnitude.
 */

/**
 * @typedef {Object} ClusterMagnitudeOptions
 * @property {Pick<CatalogFetcher, "readVizierTsvCached" | "discardCached">} fetcher - Cached VizieR access
 * @property {number} [minRows] - Fewest clusters to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Fills the missing magnitude of open cluster rows from the integrated V
 * magnitudes of Kharchenko et al. 2009, matched by cluster name. One atomic
 * step; the count it records is the number of clusters read.
 *
 * @param {Database} db
 * @param {ClusterMagnitudeOptions} options
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function loadClusterMagnitudes(db, { fetcher, minRows, rebuild }) {
  const source = CATALOG_SOURCE_KEYS.clusterMagnitudes;
  const minimum = minRows ?? minimumRowsFor(source);
  return runAtomicStep(db, {
    source,
    label: "Open cluster magnitudes",
    minRows: minimum,
    rebuild,
    keepsStarIndex: true,
    prepare: async () => {
      const lines = await fetcher.readVizierTsvCached(
        CLUSTER_MAGNITUDE_SOURCE.cacheFile,
        CLUSTER_MAGNITUDE_SOURCE.table,
        CLUSTER_MAGNITUDE_SOURCE.columns,
        CLUSTER_MAGNITUDE_SOURCE.maxRows,
      );
      const clusters = lines.map(clusterMagnitudeOfLine).filter((cluster) => cluster !== null);
      try {
        assertMinimumRows(source, clusters.length, minimum);
      } catch (err) {
        if (err instanceof CatalogBuildError) await fetcher.discardCached(CLUSTER_MAGNITUDE_SOURCE.cacheFile);
        throw err;
      }
      return clusters;
    },
    apply: (clusters) => {
      const named = indexNamedRows(db, MAGNITUDE_DISTANCE_FILL_COLUMNS);
      const mwsc = new Map();
      for (const row of db
        .prepare("SELECT id, name, magnitude FROM objects WHERE catalog = ?")
        .iterate(OPEN_CLUSTER_CATALOG)) {
        mwsc.set(galaxyMatchKey(row.name), row);
      }
      const update = db.prepare("UPDATE objects SET magnitude = ?, magBand = ? WHERE id = ?");
      const stats = { matched: 0, mwsc: 0, named: 0 };
      for (const cluster of clusters) {
        const targets = [
          mwsc.get(galaxyMatchKey(cluster.name)),
          ...named.rowsFor(cluster.name).filter((row) => OPEN_CLUSTER_TYPES.includes(row.type)),
        ].filter((row) => row !== undefined);
        if (targets.length > 0) stats.matched++;
        for (const target of targets) {
          if (target.magnitude != null) continue;
          update.run(cluster.magnitude, cluster.magBand, target.id);
          target.magnitude = cluster.magnitude;
          if (target.catalog === undefined) stats.mwsc++;
          else stats.named++;
        }
      }
      console.log(
        `  cluster magnitudes: ${clusters.length} clusters read, ${stats.matched} found in the catalogue; ` +
          `${stats.mwsc} MWSC rows and ${stats.named} NGC/IC or Messier rows gained an integrated V magnitude.`,
      );
      return clusters.length;
    },
  });
}
