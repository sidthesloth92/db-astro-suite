import {
  ABELL_SOURCE,
  CATALOG_SOURCE_KEYS,
  SUPERSEDED_SOURCE_KEYS,
} from "../../src/constants/catalog-build.constants.js";
import { DISTANCE_METHOD } from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import {
  abellCatalogRow,
  abellLineToCluster,
  fitRedshiftMagnitudeRelation,
} from "../../src/utils/abell.util.js";
import { assertMinimumRows, minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("./catalog-fetch.util.mjs").CatalogFetcher} CatalogFetcher */
/** @typedef {import("../../src/utils/abell.util.js").AbellCluster} AbellCluster */

/**
 * Abell galaxy clusters with a distance (source key `aco_v2`). The catalogue
 * table carries a measured redshift for about a fifth of the clusters; the
 * others get a distance estimated from the magnitude of their tenth brightest
 * member, through the relation fitted on the clusters that have both.
 */

/**
 * @typedef {Object} AbellOptions
 * @property {Pick<CatalogFetcher, "readVizierTsvCached" | "discardCached">} fetcher - Cached VizieR access
 * @property {number} [minRows] - Fewest clusters to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Reads the Abell table through the download cache. A table that is too
 * short is discarded so the next run downloads it again.
 *
 * @param {AbellOptions["fetcher"]} fetcher
 * @param {number} minRows
 * @returns {Promise<AbellCluster[]>}
 */
async function readAbellClusters(fetcher, minRows) {
  const lines = await fetcher.readVizierTsvCached(
    ABELL_SOURCE.cacheFile,
    ABELL_SOURCE.table,
    ABELL_SOURCE.columns,
    ABELL_SOURCE.maxRows,
  );
  const clusters = lines.map(abellLineToCluster).filter((cluster) => cluster !== null);
  try {
    assertMinimumRows(CATALOG_SOURCE_KEYS.abell, clusters.length, minRows);
  } catch (err) {
    if (err instanceof CatalogBuildError) await fetcher.discardCached(ABELL_SOURCE.cacheFile);
    throw err;
  }
  return clusters;
}

/**
 * Loads the Abell clusters as one atomic step, replacing the rows of the
 * earlier loader (which had no distance at all).
 *
 * @param {Database} db
 * @param {AbellOptions} options
 * @returns {Promise<boolean>} True when the clusters were (re)loaded this run
 */
export function loadAbell(db, { fetcher, minRows, rebuild }) {
  const source = CATALOG_SOURCE_KEYS.abell;
  const minimum = minRows ?? minimumRowsFor(source);
  return runAtomicStep(db, {
    source,
    label: "Abell galaxy clusters",
    minRows: minimum,
    rebuild,
    supersedes: SUPERSEDED_SOURCE_KEYS[source],
    keepsStarIndex: true,
    prepare: () => readAbellClusters(fetcher, minimum),
    apply: (clusters) => {
      db.prepare("DELETE FROM objects WHERE catalog = 'ACO'").run();
      const fit = fitRedshiftMagnitudeRelation(clusters);
      const insert = prepareCatalogRowInsert(db);
      const counts = { measured: 0, estimated: 0, none: 0 };
      for (const cluster of clusters) {
        const row = abellCatalogRow(cluster, fit);
        insert.run(row);
        if (row.distanceMethod === DISTANCE_METHOD.REDSHIFT) counts.measured++;
        else if (row.distanceMethod === DISTANCE_METHOD.ESTIMATED) counts.estimated++;
        else counts.none++;
      }
      console.log(
        `  Abell: ${clusters.length} clusters, ${counts.measured} with a measured redshift, ${counts.estimated} with a distance ` +
          `estimated from m10, ${counts.none} without a distance. Fit on ${fit?.clusters ?? 0} clusters: ` +
          `log10(z) = ${fit?.intercept.toFixed(3)} + ${fit?.slope.toFixed(4)} * m10.`,
      );
      return clusters.length;
    },
  });
}
