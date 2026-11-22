import axios from "axios";
import fs from "fs";
import path from "path";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import {
  CATALOG_SOURCE_KEYS,
  HYPERLEDA_QUERY,
  SUPERSEDED_SOURCE_KEYS,
} from "../../src/constants/catalog-build.constants.js";
import { CATALOG_FLAG, HYPERLEDA_CATALOG } from "../../src/constants/catalog.constants.js";
import {
  assertCompleteHyperLedaTable,
  hyperLedaBandFileName,
  hyperLedaBandFilter,
  hyperLedaBands,
  hyperLedaRowMapper,
  parseHyperLedaCount,
  parseHyperLedaCsv,
} from "../../src/utils/hyperleda.util.js";
import { fileExists, writeCacheFileAtomic } from "./catalog-fetch.util.mjs";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/hyperleda.util.js").HyperLedaBand} HyperLedaBand */

/**
 * Loader of the HyperLEDA galaxies (source key `hyperleda_v3`). It replaces
 * the 2003 `VII/237/pgc` snapshot, which carried neither magnitudes nor
 * velocities, with the live `meandata` table: 3.4 million galaxies with a
 * name, a magnitude, a morphology, a shape and a distance.
 *
 * The table is downloaded once, in two degree declination bands, into the
 * cache (`hyperleda/dec_<lo>.csv`) and loaded from there.
 */

/**
 * @typedef {Object} HyperLedaLoadOptions
 * @property {string} cacheDir - Absolute path of the download cache
 * @property {HyperLedaBand[]} [bands] - Bands to load (defaults to the whole sky)
 * @property {number} [minRows] - Fewest galaxies to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {BandDownloader} [download] - Fetches one band into the cache (defaults to the live service)
 */

/**
 * @callback BandDownloader
 * @param {HyperLedaBand} band - The band to fetch
 * @param {string} file - Cache file to write, atomically
 * @returns {Promise<void>}
 */

/**
 * Runs one query against the HyperLEDA SQL interface.
 *
 * @param {HyperLedaBand} band
 * @param {string} fields - Comma-separated field list (`d` parameter)
 * @returns {Promise<string>} The CSV body
 */
async function queryHyperLeda(band, fields) {
  const response = await axios.get(HYPERLEDA_QUERY.url, {
    params: { ...HYPERLEDA_QUERY.params, d: fields, sql: hyperLedaBandFilter(band) },
    responseType: "text",
    timeout: HYPERLEDA_QUERY.timeoutMs,
  });
  return String(response.data);
}

/**
 * Downloads one band into the cache. The band's row count is asked for first
 * and the download is only kept when it is complete and holds exactly that
 * many rows; otherwise it is tried again, up to the attempt limit.
 *
 * @param {HyperLedaBand} band
 * @param {string} file - Cache file to write
 * @returns {Promise<void>}
 * @throws {CatalogBuildError} When no attempt produced a verified download
 */
async function downloadBand(band, file) {
  let lastError = null;
  for (let attempt = 1; attempt <= HYPERLEDA_QUERY.maxAttempts; attempt++) {
    try {
      const expected = parseHyperLedaCount(
        await queryHyperLeda(band, HYPERLEDA_QUERY.countField),
      );
      const body = await queryHyperLeda(band, HYPERLEDA_QUERY.fields.join(","));
      const table = parseHyperLedaCsv(body);
      assertCompleteHyperLedaTable(table, `the download of ${path.basename(file)}`);
      if (table.records.length !== expected) {
        throw new CatalogBuildError(
          CATALOG_SOURCE_KEYS.hyperLeda,
          `${path.basename(file)}: downloaded ${table.records.length} rows, the service counts ${expected}.`,
        );
      }
      await writeCacheFileAtomic(file, (partPath) => fs.promises.writeFile(partPath, body));
      return;
    } catch (err) {
      lastError = err;
      console.warn(
        `  HyperLEDA band ${band.lo} attempt ${attempt}/${HYPERLEDA_QUERY.maxAttempts} failed: ${err.message}`,
      );
      if (attempt < HYPERLEDA_QUERY.maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * HYPERLEDA_QUERY.backoffMs));
      }
    }
  }
  throw new CatalogBuildError(
    CATALOG_SOURCE_KEYS.hyperLeda,
    `HyperLEDA band ${band.lo} could not be downloaded after ${HYPERLEDA_QUERY.maxAttempts} attempts: ${lastError?.message}`,
  );
}

/**
 * Makes sure every band has a complete file in the cache, downloading the
 * missing ones and replacing any that turn out to be truncated. No database
 * access.
 *
 * @param {string} cacheDir
 * @param {HyperLedaBand[]} bands
 * @param {BandDownloader} download
 * @returns {Promise<string[]>} The cache file of each band, in band order
 */
async function ensureBandFiles(cacheDir, bands, download) {
  const files = [];
  let downloaded = 0;
  for (const band of bands) {
    const file = path.join(cacheDir, HYPERLEDA_QUERY.cacheDir, hyperLedaBandFileName(band));
    let usable = await fileExists(file);
    if (usable) {
      try {
        assertCompleteHyperLedaTable(
          parseHyperLedaCsv(await fs.promises.readFile(file, "utf8")),
          file,
        );
      } catch (err) {
        if (!(err instanceof CatalogBuildError)) throw err;
        console.warn(`  ${err.message} Downloading it again.`);
        usable = false;
      }
    }
    if (!usable) {
      console.log(`  downloading HyperLEDA band ${band.lo}..${band.hi} to ${file}`);
      await download(band, file);
      downloaded++;
    }
    files.push(file);
  }
  console.log(
    `HyperLEDA cache ready: ${files.length} band file(s), ${downloaded} downloaded this run.`,
  );
  return files;
}

/**
 * Loads the HyperLEDA galaxies into the catalogue as one atomic step: the old
 * `PGC` rows are removed and the new ones inserted in a single transaction
 * that also records `hyperleda_v3` and drops the old `hyperleda` key. If the
 * source delivers fewer galaxies than its minimum, the transaction is rolled
 * back and the catalogue keeps the rows it had.
 *
 * @param {Database} db
 * @param {HyperLedaLoadOptions} options
 * @returns {Promise<boolean>} True when the galaxies were (re)loaded this run
 */
export function loadHyperLeda(
  db,
  { cacheDir, bands = hyperLedaBands(), minRows, rebuild, download = downloadBand },
) {
  const source = CATALOG_SOURCE_KEYS.hyperLeda;
  return runAtomicStep(db, {
    source,
    label: "HyperLEDA galaxies",
    minRows,
    rebuild,
    supersedes: SUPERSEDED_SOURCE_KEYS[source],
    keepsStarIndex: true,
    prepare: () => ensureBandFiles(cacheDir, bands, download),
    apply: async (files) => {
      const removed = db
        .prepare("DELETE FROM objects WHERE catalog = ?")
        .run(HYPERLEDA_CATALOG).changes;
      console.log(`  removed ${removed} old ${HYPERLEDA_CATALOG} rows.`);

      const insert = prepareCatalogRowInsert(db);
      const stats = {
        inserted: 0, skipped: 0, magnitude: 0, distance: 0, size: 0, redshiftRejected: 0, beyondOne: 0,
      };
      for (const [index, file] of files.entries()) {
        const table = parseHyperLedaCsv(await fs.promises.readFile(file, "utf8"));
        assertCompleteHyperLedaTable(table, file);
        const toRow = hyperLedaRowMapper(table.header);
        for (const record of table.records) {
          const row = toRow(record);
          if (row === null) {
            stats.skipped++;
            continue;
          }
          insert.run(row);
          stats.inserted++;
          if (row.magnitude !== null) stats.magnitude++;
          if (row.distanceLy !== null) stats.distance++;
          if (row.sizeArcmin !== null) stats.size++;
          if ((row.flags ?? 0) & CATALOG_FLAG.REDSHIFT_REJECTED) stats.redshiftRejected++;
          if (row.redshift !== null && row.redshift > 1) stats.beyondOne++;
        }
        if ((index + 1) % 15 === 0 || index + 1 === files.length) {
          console.log(`  ...${index + 1}/${files.length} bands, ${stats.inserted} galaxies`);
        }
      }
      const share = (n) => `${n} (${((100 * n) / Math.max(1, stats.inserted)).toFixed(1)}%)`;
      console.log(
        `  HyperLEDA: ${stats.inserted} galaxies inserted, ${stats.skipped} non-galaxy rows skipped; ` +
          `with magnitude ${share(stats.magnitude)}, distance ${share(stats.distance)}, size ${share(stats.size)}.`,
      );
      console.log(
        `  HyperLEDA: ${stats.redshiftRejected} implausible redshifts rejected (no redshift, no distance, flag ${CATALOG_FLAG.REDSHIFT_REJECTED}); ` +
          `${stats.beyondOne} galaxies beyond redshift 1 remain.`,
      );
      return stats.inserted;
    },
  });
}
