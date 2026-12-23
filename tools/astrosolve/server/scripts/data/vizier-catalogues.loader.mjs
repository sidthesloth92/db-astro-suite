import {
  CATALOG_SOURCE_KEYS,
  VIZIER_CATALOGUES,
  VIZIER_CATALOGUE_MAX_ROWS,
  VIZIER_TSV_HEADER_LINES,
} from "../../src/constants/catalog-build.constants.js";
import {
  CATALOG_FLAG,
  DISTANCE_METHOD,
  SPATIAL_TIER,
  SPATIAL_TIER_TABLES,
} from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { assertMinimumRows, minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import { decBounds, raRanges } from "../../src/utils/catalog-query.util.js";
import { ARCSEC_PER_DEG } from "../../src/utils/sky-geometry.util.js";
import { pickNearestStar } from "../../src/utils/star-fill.util.js";
import { vizierCatalogueRows } from "../../src/utils/vizier-catalogues.util.js";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { hasProgress, runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("./catalog-fetch.util.mjs").CatalogFetcher} CatalogFetcher */
/** @typedef {import("../../src/models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Loader of the small object catalogues read straight from VizieR: Green's
 * supernova remnants, van den Bergh's reflection nebulae, Hickson's compact
 * groups, Arp's peculiar galaxies and the Strasbourg-ESO planetary nebulae.
 * Each is its own atomic step with its own progress key; what the tables
 * mean is in `vizier-catalogues.util.js`.
 */

/**
 * @typedef {Object} VizierCatalogueOptions
 * @property {Pick<CatalogFetcher, "readVizierTsvCached" | "discardCached">} fetcher - Cached VizieR access
 * @property {string} catalogue - Key of the catalogue in `VIZIER_CATALOGUES`
 * @property {number} [minRows] - Fewest rows to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Reads the tables of a catalogue through the download cache and maps them to
 * rows. A table that comes back without a single data row (header and unit
 * lines aside) fails the step, so a catalogue is never loaded without its
 * sizes or distances because one download went wrong. On any such failure
 * the cached tables are discarded so the next run downloads them again.
 *
 * @param {VizierCatalogueOptions["fetcher"]} fetcher
 * @param {string} catalogue
 * @param {number} minRows
 * @returns {Promise<CatalogRow[]>}
 * @throws {CatalogBuildError} When a table is empty or the catalogue has too few rows
 */
async function readCatalogueRows(fetcher, catalogue, minRows) {
  const definition = VIZIER_CATALOGUES[catalogue];
  const tables = {};
  try {
    for (const [name, table] of Object.entries(definition.tables)) {
      tables[name] = await fetcher.readVizierTsvCached(
        table.cacheFile,
        table.table,
        table.columns,
        VIZIER_CATALOGUE_MAX_ROWS,
      );
      if (tables[name].length <= VIZIER_TSV_HEADER_LINES) {
        throw new CatalogBuildError(
          definition.source,
          `${definition.source}: the table ${table.table} came back without data rows.`,
        );
      }
    }
    const rows = vizierCatalogueRows(catalogue, tables);
    assertMinimumRows(definition.source, rows.length, minRows);
    return rows;
  } catch (err) {
    if (err instanceof CatalogBuildError) {
      for (const table of Object.values(definition.tables)) await fetcher.discardCached(table.cacheFile);
    }
    throw err;
  }
}

/**
 * Gives each row the parallax distance of the nearest catalogue star within
 * the radius, from the most trusted star catalogue that has one there: the
 * star that lights a reflection nebula sits at its distance.
 *
 * @param {Database} db
 * @param {CatalogRow[]} rows
 * @param {number} radiusArcsec
 * @param {readonly string[]} catalogs - Star catalogues to take from, most trusted first
 * @returns {CatalogRow[]} The rows, with a distance where a star was found
 */
function withStarDistances(db, rows, radiusArcsec, catalogs) {
  const radiusDeg = radiusArcsec / ARCSEC_PER_DEG;
  const inBox = db.prepare(
    `SELECT o.id, o.catalog, o.ra, o.dec, o.magnitude, o.distanceLy
       FROM ${SPATIAL_TIER_TABLES[SPATIAL_TIER.STARS]} r JOIN objects o ON o.id = r.id
      WHERE r.maxRA >= ? AND r.minRA <= ? AND r.maxDec >= ? AND r.minDec <= ?`,
  );
  return rows.map((row) => {
    const { minDec, maxDec } = decBounds(row.dec, radiusDeg);
    const neighbours = raRanges(row.ra, row.dec, radiusDeg).flatMap(({ minRA, maxRA }) =>
      inBox.all(minRA, maxRA, minDec, maxDec),
    );
    const star = pickNearestStar(row, neighbours, catalogs, (n) => n.distanceLy != null, radiusDeg);
    if (star === null) return row;
    return {
      ...row,
      distanceLy: star.distanceLy,
      distanceMethod: DISTANCE_METHOD.PARALLAX,
      flags: (row.flags ?? 0) | CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW,
    };
  });
}

/**
 * Loads one of the small VizieR catalogues as an atomic step: its tables are
 * read (from the cache when they are there), then its rows replace the ones
 * of an earlier load in a single transaction.
 *
 * @param {Database} db
 * @param {VizierCatalogueOptions} options
 * @returns {Promise<boolean>} True when the catalogue was (re)loaded this run
 */
export function loadVizierCatalogue(db, { fetcher, catalogue, minRows, rebuild }) {
  const definition = VIZIER_CATALOGUES[catalogue];
  const minimum = minRows ?? minimumRowsFor(definition.source);
  return runAtomicStep(db, {
    source: definition.source,
    label: definition.label,
    minRows: minimum,
    rebuild,
    keepsStarIndex: true,
    prepare: () => readCatalogueRows(fetcher, catalogue, minimum),
    apply: (rows) => {
      let loaded = rows;
      if (definition.starDistanceArcsec !== undefined) {
        if (!hasProgress(db, CATALOG_SOURCE_KEYS.starIndex)) {
          throw new CatalogBuildError(
            definition.source,
            `${definition.source} needs the star index, which is not current.`,
          );
        }
        loaded = withStarDistances(db, rows, definition.starDistanceArcsec, definition.starDistanceCatalogs);
      }
      db.prepare("DELETE FROM objects WHERE catalog = ?").run(definition.catalog);
      const insert = prepareCatalogRowInsert(db);
      for (const row of loaded) insert.run(row);
      const count = (has) => loaded.filter(has).length;
      console.log(
        `  ${definition.label}: ${loaded.length} rows as catalog ${definition.catalog}; ` +
          `${count((row) => row.magnitude !== null)} with a magnitude, ${count((row) => row.sizeArcmin !== null)} with a size, ` +
          `${count((row) => row.distanceLy !== null)} with a distance, ${count((row) => row.altName !== null)} with a second name.`,
      );
      return loaded.length;
    },
  });
}
