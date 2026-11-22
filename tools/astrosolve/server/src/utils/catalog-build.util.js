import path from "path";
import { CatalogBuildError } from "../models/errors.model.js";
import {
  CATALOG_SOURCE_MIN_ROWS,
  DEFAULT_CATALOG_CACHE_DIR,
  DEFAULT_CATALOG_DB_PATH,
  DEFAULT_SOURCE_MIN_ROWS,
} from "../constants/catalog-build.constants.js";

/**
 * Pure helpers for the offline catalogue builder (`scripts/data/`): reading
 * its settings from the environment and guarding a source against a short
 * read. The builder modules only orchestrate I/O around these.
 */

/**
 * @typedef {Object} CatalogBuildConfig
 * @property {string} dbPath - Absolute path of the catalogue database to build or upgrade
 * @property {string} cacheDir - Absolute path of the download cache directory
 * @property {boolean} rebuild - True when every table is dropped and every source reloaded
 */

/**
 * Resolves the builder settings from the environment and command line.
 * `LOCAL_CATALOG_DB` overrides the database path and `CATALOG_CACHE_DIR` the
 * download cache; a relative value is resolved against the current working
 * directory. `--rebuild` (or `REBUILD=1`) asks for a build from scratch.
 *
 * @param {Object} params
 * @param {Object<string, string | undefined>} params.env - Environment variables
 * @param {readonly string[]} params.argv - Command line arguments
 * @param {string} params.serverRoot - Absolute path of the server package root
 * @returns {Readonly<CatalogBuildConfig>}
 */
export function resolveCatalogBuildConfig({ env, argv, serverRoot }) {
  return Object.freeze({
    dbPath: env.LOCAL_CATALOG_DB
      ? path.resolve(env.LOCAL_CATALOG_DB)
      : path.join(serverRoot, DEFAULT_CATALOG_DB_PATH),
    cacheDir: env.CATALOG_CACHE_DIR
      ? path.resolve(env.CATALOG_CACHE_DIR)
      : path.join(serverRoot, DEFAULT_CATALOG_CACHE_DIR),
    rebuild: argv.includes("--rebuild") || env.REBUILD === "1",
  });
}

/**
 * Fewest rows a source may deliver and still be recorded as loaded.
 *
 * @param {string} source - Progress key (for example "hyperleda_v3")
 * @returns {number}
 */
export function minimumRowsFor(source) {
  return CATALOG_SOURCE_MIN_ROWS[source] ?? DEFAULT_SOURCE_MIN_ROWS;
}

/**
 * Fails a source step that delivered fewer rows than its minimum, so a
 * truncated download or an error page is never recorded as a full catalogue.
 *
 * @param {string} source - Progress key of the step
 * @param {number} rows - Rows the step delivered
 * @param {number} [minRows] - Minimum to enforce (defaults to the source's constant)
 * @returns {void}
 * @throws {CatalogBuildError} When `rows` is below the minimum
 */
export function assertMinimumRows(source, rows, minRows = minimumRowsFor(source)) {
  if (rows >= minRows) return;
  throw new CatalogBuildError(
    source,
    `${source} delivered ${rows} rows, fewer than its minimum of ${minRows}. The step is not recorded as loaded.`,
    { rows, minRows },
  );
}

/**
 * Lists the wanted columns a table does not have yet, in the wanted order.
 *
 * @template {{ name: string }} T
 * @param {readonly string[]} existingNames - Column names the table has today
 * @param {readonly T[]} wanted - Column definitions the table must end up with
 * @returns {T[]}
 */
export function missingColumns(existingNames, wanted) {
  const existing = new Set(existingNames);
  return wanted.filter((column) => !existing.has(column.name));
}
