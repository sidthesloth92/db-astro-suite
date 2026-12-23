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
import { assertMinimumRows } from "../../src/utils/catalog-build.util.js";
import {
  assertCompleteHyperLedaTable,
  hyperLedaBandPart,
  hyperLedaBands,
  hyperLedaRowMapper,
  hyperLedaUncertainPart,
  parseHyperLedaCount,
  parseHyperLedaCsv,
} from "../../src/utils/hyperleda.util.js";
import { fileExists, writeCacheFileAtomic } from "./catalog-fetch.util.mjs";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/hyperleda.util.js").HyperLedaBand} HyperLedaBand */
/** @typedef {import("../../src/utils/hyperleda.util.js").HyperLedaPart} HyperLedaPart */

/**
 * Loader of the HyperLEDA galaxies (source key `hyperleda_v3`). It replaces
 * the 2003 `VII/237/pgc` snapshot, which carried neither magnitudes nor
 * velocities, with the live `meandata` table: 3.4 million galaxies with a
 * name, a magnitude, a morphology, a shape and a distance.
 *
 * The table is downloaded once, in two degree declination bands, into the
 * cache (`hyperleda/dec_<lo>.csv`) and loaded from there. One more file,
 * `hyperleda/uncertain.csv`, holds the objects HyperLEDA is not sure about
 * (object type `?`) that have a magnitude or a size: many are real dwarf
 * galaxies, so they are loaded as galaxies with the "nature uncertain" flag.
 */

/**
 * @typedef {Object} HyperLedaLoadOptions
 * @property {string} cacheDir - Absolute path of the download cache
 * @property {HyperLedaBand[]} [bands] - Bands to load (defaults to the whole sky)
 * @property {boolean} [includeUncertain=true] - Also load the rows of uncertain nature
 * @property {number} [minRows] - Fewest galaxies to accept (defaults to the source's constant)
 * @property {number} [uncertainMinRows] - Fewest rows of uncertain nature to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {PartDownloader} [download] - Fetches one part into the cache (defaults to the live service)
 */

/**
 * @callback PartDownloader
 * @param {HyperLedaPart} part - The band or the uncertain rows to fetch
 * @param {string} file - Cache file to write, atomically
 * @returns {Promise<void>}
 */

/**
 * Runs one query against the HyperLEDA SQL interface.
 *
 * @param {HyperLedaPart} part
 * @param {string} fields - Comma-separated field list (`d` parameter)
 * @returns {Promise<string>} The CSV body
 */
async function queryHyperLeda(part, fields) {
  const response = await axios.get(HYPERLEDA_QUERY.url, {
    params: { ...HYPERLEDA_QUERY.params, d: fields, sql: part.filter },
    responseType: "text",
    timeout: HYPERLEDA_QUERY.timeoutMs,
  });
  return String(response.data);
}

/**
 * Downloads one part into the cache. The part's row count is asked for first
 * and the download is only kept when it is complete and holds exactly that
 * many rows; otherwise it is tried again, up to the attempt limit.
 *
 * @param {HyperLedaPart} part
 * @param {string} file - Cache file to write
 * @returns {Promise<void>}
 * @throws {CatalogBuildError} When no attempt produced a verified download
 */
async function downloadPart(part, file) {
  let lastError = null;
  for (let attempt = 1; attempt <= HYPERLEDA_QUERY.maxAttempts; attempt++) {
    try {
      const expected = parseHyperLedaCount(
        await queryHyperLeda(part, HYPERLEDA_QUERY.countField),
      );
      const body = await queryHyperLeda(part, HYPERLEDA_QUERY.fields.join(","));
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
        `  HyperLEDA ${part.label} attempt ${attempt}/${HYPERLEDA_QUERY.maxAttempts} failed: ${err.message}`,
      );
      if (attempt < HYPERLEDA_QUERY.maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * HYPERLEDA_QUERY.backoffMs));
      }
    }
  }
  throw new CatalogBuildError(
    CATALOG_SOURCE_KEYS.hyperLeda,
    `HyperLEDA ${part.label} could not be downloaded after ${HYPERLEDA_QUERY.maxAttempts} attempts: ${lastError?.message}`,
  );
}

/**
 * Makes sure every part has a complete file in the cache, downloading the
 * missing ones and replacing any that turn out to be truncated. No database
 * access.
 *
 * @param {string} cacheDir
 * @param {HyperLedaPart[]} parts
 * @param {PartDownloader} download
 * @returns {Promise<string[]>} The cache file of each part, in part order
 */
async function ensurePartFiles(cacheDir, parts, download) {
  const files = [];
  let downloaded = 0;
  for (const part of parts) {
    const file = path.join(cacheDir, HYPERLEDA_QUERY.cacheDir, part.file);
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
      console.log(`  downloading HyperLEDA ${part.label} to ${file}`);
      await download(part, file);
      downloaded++;
    }
    files.push(file);
  }
  console.log(
    `HyperLEDA cache ready: ${files.length} file(s), ${downloaded} downloaded this run.`,
  );
  return files;
}

/**
 * Loads the HyperLEDA galaxies into the catalogue as one atomic step: the old
 * `PGC` rows are removed and the new ones inserted in a single transaction
 * that also records `hyperleda_v3` and drops the keys of the earlier loaders.
 * If the source delivers fewer galaxies than its minimum, the transaction is
 * rolled back and the catalogue keeps the rows it had.
 *
 * The galaxies of the bands are loaded first, then the rows of uncertain
 * nature. A row of uncertain nature never replaces a galaxy: the two sets must
 * not share a PGC number, and the step fails if they do (the cache files then
 * come from different states of HyperLEDA).
 *
 * @param {Database} db
 * @param {HyperLedaLoadOptions} options
 * @returns {Promise<boolean>} True when the galaxies were (re)loaded this run
 */
export function loadHyperLeda(
  db,
  {
    cacheDir,
    bands = hyperLedaBands(),
    includeUncertain = true,
    minRows,
    uncertainMinRows = HYPERLEDA_QUERY.uncertain.minRows,
    rebuild,
    download = downloadPart,
  },
) {
  const source = CATALOG_SOURCE_KEYS.hyperLeda;
  const parts = [
    ...bands.map(hyperLedaBandPart),
    ...(includeUncertain ? [hyperLedaUncertainPart()] : []),
  ];
  return runAtomicStep(db, {
    source,
    label: "HyperLEDA galaxies",
    minRows,
    rebuild,
    supersedes: SUPERSEDED_SOURCE_KEYS[source],
    keepsStarIndex: true,
    prepare: () => ensurePartFiles(cacheDir, parts, download),
    apply: async (files) => {
      const removed = db
        .prepare("DELETE FROM objects WHERE catalog = ?")
        .run(HYPERLEDA_CATALOG).changes;
      console.log(`  removed ${removed} old ${HYPERLEDA_CATALOG} rows.`);

      const insert = prepareCatalogRowInsert(db);
      const stats = {
        inserted: 0, skipped: 0, magnitude: 0, distance: 0, size: 0, redshiftRejected: 0, beyondOne: 0,
        uncertain: 0, uncertainClashes: 0,
      };
      // PGC numbers already loaded, one byte each: a row of uncertain nature
      // must never stand beside (or instead of) a galaxy of the same number.
      let loadedNumbers = new Uint8Array(8_000_000);
      for (const [index, file] of files.entries()) {
        const part = parts[index];
        const isUncertain = (part.flags & CATALOG_FLAG.NATURE_UNCERTAIN) !== 0;
        const table = parseHyperLedaCsv(await fs.promises.readFile(file, "utf8"));
        assertCompleteHyperLedaTable(table, file);
        const toRow = hyperLedaRowMapper(table.header, { objectType: part.objectType, flags: part.flags });
        for (const record of table.records) {
          const row = toRow(record);
          if (row === null) {
            stats.skipped++;
            continue;
          }
          const pgc = Number(row.entryId.slice(4));
          if (pgc >= loadedNumbers.length) {
            const grown = new Uint8Array(pgc * 2);
            grown.set(loadedNumbers);
            loadedNumbers = grown;
          }
          if (isUncertain && loadedNumbers[pgc] === 1) {
            stats.uncertainClashes++;
            continue;
          }
          loadedNumbers[pgc] = 1;
          insert.run(row);
          stats.inserted++;
          if (isUncertain) stats.uncertain++;
          if (row.magnitude !== null) stats.magnitude++;
          if (row.distanceLy !== null) stats.distance++;
          if (row.sizeArcmin !== null) stats.size++;
          if ((row.flags ?? 0) & CATALOG_FLAG.REDSHIFT_REJECTED) stats.redshiftRejected++;
          if (row.redshift !== null && row.redshift > 1) stats.beyondOne++;
        }
        if ((index + 1) % 15 === 0 || index + 1 === files.length) {
          console.log(`  ...${index + 1}/${files.length} files, ${stats.inserted} galaxies`);
        }
      }
      if (stats.uncertainClashes > 0) {
        throw new CatalogBuildError(
          source,
          `${stats.uncertainClashes} row(s) of uncertain nature share a PGC number with a galaxy row. ` +
            `The cache files come from different states of HyperLEDA: delete ` +
            `${path.join(cacheDir, HYPERLEDA_QUERY.cacheDir)} and run the build again.`,
        );
      }
      if (includeUncertain) {
        assertMinimumRows(`${source} (rows of uncertain nature)`, stats.uncertain, uncertainMinRows);
      }
      const share = (n) => `${n} (${((100 * n) / Math.max(1, stats.inserted)).toFixed(1)}%)`;
      console.log(
        `  HyperLEDA: ${stats.inserted} galaxies inserted (${stats.uncertain} of them of uncertain nature, flag ${CATALOG_FLAG.NATURE_UNCERTAIN}), ` +
          `${stats.skipped} non-galaxy rows skipped; ` +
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
