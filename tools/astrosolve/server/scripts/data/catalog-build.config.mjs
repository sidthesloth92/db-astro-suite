import path from "path";
import { fileURLToPath } from "url";
import { resolveCatalogBuildConfig } from "../../src/utils/catalog-build.util.js";

/** @typedef {import("../../src/utils/catalog-build.util.js").CatalogBuildConfig} CatalogBuildConfig */

/**
 * Settings of the catalogue builder, read once from the environment and the
 * command line when the builder starts. Builder modules import this object
 * instead of reading `process.env` themselves.
 *
 * - `LOCAL_CATALOG_DB`: database to build or upgrade (default: the working catalogue).
 * - `CATALOG_CACHE_DIR`: download cache (default: `data/local-catalog/cache`).
 * - `--rebuild` or `REBUILD=1`: drop every table and reload every source.
 *
 * @type {Readonly<CatalogBuildConfig>}
 */
export const catalogBuildConfig = resolveCatalogBuildConfig({
  env: process.env,
  argv: process.argv,
  serverRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."),
});
