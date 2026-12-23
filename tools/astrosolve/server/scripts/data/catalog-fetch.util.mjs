import axios from "axios";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { createMirroredRequest } from "../../src/utils/mirror-fetch.util.js";
import { vizierDataLines, vizierQueryError } from "../../src/utils/vizier-tsv.util.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import {
  CACHE_PART_SUFFIX,
  SIMBAD_REQUEST_TIMEOUT_MS,
  SIMBAD_TAP_ENDPOINTS,
  VIZIER_REQUEST_TIMEOUT_MS,
  VIZIER_TSV_ENDPOINTS,
} from "../../src/constants/catalog-build.constants.js";

/**
 * Network and download-cache access of the catalogue builder. Every remote
 * service is reached through its mirror list (primary first, then the CfA
 * mirror), and every large download lands in the cache directory through an
 * atomic write, so a re-run never downloads the same file twice.
 */

/**
 * @typedef {Object} CatalogFetcher
 * @property {(source: string, out: string, max?: number) => Promise<string[]>} fetchVizierTsv
 *   Fetches a VizieR table into memory and returns its data lines.
 * @property {(relativePath: string, source: string, out: string, max: number) => Promise<string[]>} readVizierTsvCached
 *   Returns the data lines of a VizieR table, downloading it to the cache first when it is not there.
 * @property {(adql: string) => Promise<string>} querySimbadTap
 *   Runs one ADQL query against SIMBAD TAP and returns the TSV body.
 * @property {(relativePath: string) => Promise<void>} discardCached
 *   Removes a cache file that turned out to be unusable.
 */

/**
 * True when a file exists and can be read.
 *
 * @param {string} file
 * @returns {Promise<boolean>}
 */
export async function fileExists(file) {
  try {
    await fs.promises.access(file, fs.constants.R_OK);
    return true;
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw err;
  }
}

/**
 * Writes a cache file atomically: the content goes to `<file>.part` first and
 * is renamed into place only once it is complete, so an interrupted download
 * never leaves a file that looks finished.
 *
 * @param {string} file - Final path of the cache file
 * @param {(partPath: string) => Promise<void>} write - Writes the whole content to the given path
 * @returns {Promise<void>}
 */
export async function writeCacheFileAtomic(file, write) {
  const partPath = `${file}${CACHE_PART_SUFFIX}`;
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  try {
    await write(partPath);
    await fs.promises.rename(partPath, file);
  } catch (err) {
    await fs.promises.rm(partPath, { force: true });
    throw err;
  }
}

/**
 * Logs one failed mirror attempt.
 *
 * @param {{ endpoint: string, round: number, error: Error }} failure
 * @returns {void}
 */
function logMirrorFailure({ endpoint, round, error }) {
  console.warn(`  ${endpoint} failed (round ${round}): ${error.message}`);
}

/**
 * Performs one GET against one mirror. With `partPath` the body is streamed
 * to that file instead of being buffered, for the large tables.
 *
 * @param {string} endpoint
 * @param {Object} options - axios options, plus the optional `partPath`
 * @returns {Promise<string | null>} The body, or null when it was streamed to disk
 */
async function mirrorGet(endpoint, { partPath, ...axiosOptions }) {
  if (!partPath) {
    const response = await axios.get(endpoint, { ...axiosOptions, responseType: "text" });
    return String(response.data);
  }
  const response = await axios.get(endpoint, { ...axiosOptions, responseType: "stream" });
  await pipeline(response.data, fs.createWriteStream(partPath));
  return null;
}

/**
 * Performs one VizieR request against one mirror and fails it when the body
 * carries a VizieR error, which the service sends with HTTP 200. A failure
 * here makes the mirrored request move on to the next mirror.
 *
 * @param {string} endpoint
 * @param {Object} options - axios options, plus the optional `partPath`
 * @returns {Promise<string | null>} The body, or null when it was streamed to disk
 * @throws {CatalogBuildError} When the body reports a VizieR error
 */
async function vizierGet(endpoint, options) {
  const body = await mirrorGet(endpoint, options);
  let head = body;
  if (options.partPath) {
    // An error body is short and the error lines come first.
    const file = await fs.promises.open(options.partPath, "r");
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(65536), 0, 65536, 0);
      head = buffer.toString("utf8", 0, bytesRead);
    } finally {
      await file.close();
    }
  }
  const error = vizierQueryError(head);
  if (error !== null) throw new CatalogBuildError("VizieR", `${endpoint} answered with an error: ${error}`);
  return body;
}

/**
 * Creates the builder's fetcher over a cache directory.
 *
 * @param {Object} params
 * @param {string} params.cacheDir - Absolute path of the download cache
 * @returns {Readonly<CatalogFetcher>}
 */
export function createCatalogFetcher({ cacheDir }) {
  const vizierRequest = createMirroredRequest({
    name: "VizieR",
    endpoints: VIZIER_TSV_ENDPOINTS,
    request: vizierGet,
    onFailure: logMirrorFailure,
  });
  // SIMBAD is queried in hundreds of small batches and a failed batch is
  // skipped by its caller, so one pass over the mirrors is enough.
  const simbadRequest = createMirroredRequest({
    name: "SIMBAD",
    endpoints: SIMBAD_TAP_ENDPOINTS,
    request: mirrorGet,
    rounds: 1,
    onFailure: logMirrorFailure,
  });

  /**
   * @param {string} source
   * @param {string} out
   * @param {number} max
   * @returns {Object} axios options of one `asu-tsv` request
   */
  const vizierOptions = (source, out, max) => ({
    params: { "-source": source, "-out": out, "-out.max": String(max) },
    timeout: VIZIER_REQUEST_TIMEOUT_MS,
  });

  return Object.freeze({
    async fetchVizierTsv(source, out, max = 99999) {
      return vizierDataLines(await vizierRequest(vizierOptions(source, out, max)));
    },

    async readVizierTsvCached(relativePath, source, out, max) {
      const file = path.join(cacheDir, relativePath);
      if (!(await fileExists(file))) {
        console.log(`  downloading ${source} to ${file}`);
        await writeCacheFileAtomic(file, (partPath) =>
          vizierRequest({ ...vizierOptions(source, out, max), partPath }),
        );
      }
      return vizierDataLines(await fs.promises.readFile(file, "utf8"));
    },

    querySimbadTap(adql) {
      return simbadRequest({
        params: { request: "doQuery", lang: "adql", format: "tsv", query: adql },
        timeout: SIMBAD_REQUEST_TIMEOUT_MS,
      });
    },

    async discardCached(relativePath) {
      await fs.promises.rm(path.join(cacheDir, relativePath), { force: true });
    },
  });
}
