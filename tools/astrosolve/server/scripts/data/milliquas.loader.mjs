import {
  CATALOG_SOURCE_KEYS,
  MILLIQUAS_SOURCE,
  SUPERSEDED_SOURCE_KEYS,
} from "../../src/constants/catalog-build.constants.js";
import { QUASAR_SURVEY_CATALOG } from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { assertMinimumRows, minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import { milliquasLineToRow } from "../../src/utils/milliquas.util.js";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("./catalog-fetch.util.mjs").CatalogFetcher} CatalogFetcher */
/** @typedef {import("../../src/models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Loader of the Milliquas quasars (source key `milliquas_v2`). The previous
 * loader left the redshift column behind, so no quasar had a distance; this
 * one stores the redshift and the light-travel distance it implies.
 */

/**
 * @typedef {Object} MilliquasLoadOptions
 * @property {Pick<CatalogFetcher, "readVizierTsvCached" | "discardCached">} fetcher - Cached VizieR access
 * @property {number} [minRows] - Fewest quasars to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Reads the Milliquas table through the download cache and maps it to rows.
 * A table that is too short is not kept: the cache file is removed, so the
 * next run downloads it again instead of failing on the same file forever.
 *
 * @param {MilliquasLoadOptions["fetcher"]} fetcher
 * @param {number} minRows
 * @returns {Promise<CatalogRow[]>}
 * @throws {CatalogBuildError} When the table holds fewer quasars than the minimum
 */
async function readMilliquasRows(fetcher, minRows) {
  const lines = await fetcher.readVizierTsvCached(
    MILLIQUAS_SOURCE.cacheFile,
    MILLIQUAS_SOURCE.table,
    MILLIQUAS_SOURCE.columns,
    MILLIQUAS_SOURCE.maxRows,
  );
  const rows = lines.map(milliquasLineToRow).filter((row) => row !== null);
  try {
    assertMinimumRows(CATALOG_SOURCE_KEYS.milliquas, rows.length, minRows);
  } catch (err) {
    if (err instanceof CatalogBuildError) await fetcher.discardCached(MILLIQUAS_SOURCE.cacheFile);
    throw err;
  }
  return rows;
}

/**
 * Loads the Milliquas quasars as one atomic step: the table is fetched and
 * parsed first, then the old `MILLIQUAS` rows are replaced in a single
 * transaction that also records `milliquas_v2` and drops the old `milliquas`
 * key. A failed or short download leaves the catalogue as it was.
 *
 * @param {Database} db
 * @param {MilliquasLoadOptions} options
 * @returns {Promise<boolean>} True when the quasars were (re)loaded this run
 */
export function loadMilliquas(db, { fetcher, minRows, rebuild }) {
  const source = CATALOG_SOURCE_KEYS.milliquas;
  const minimum = minRows ?? minimumRowsFor(source);
  return runAtomicStep(db, {
    source,
    label: "Milliquas quasars",
    minRows: minimum,
    rebuild,
    supersedes: SUPERSEDED_SOURCE_KEYS[source],
    keepsStarIndex: true,
    prepare: () => readMilliquasRows(fetcher, minimum),
    apply: (rows) => {
      const removed = db
        .prepare("DELETE FROM objects WHERE catalog = ?")
        .run(QUASAR_SURVEY_CATALOG).changes;
      console.log(`  removed ${removed} old ${QUASAR_SURVEY_CATALOG} rows.`);
      const insert = prepareCatalogRowInsert(db);
      let withDistance = 0;
      let withMagnitude = 0;
      for (const row of rows) {
        insert.run(row);
        if (row.distanceLy !== null) withDistance++;
        if (row.magnitude !== null) withMagnitude++;
      }
      console.log(
        `  Milliquas: ${rows.length} quasars inserted, ${withMagnitude} with a magnitude, ${withDistance} with a redshift distance.`,
      );
      return rows.length;
    },
  });
}
