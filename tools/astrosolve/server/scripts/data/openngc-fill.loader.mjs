import axios from "axios";
import fs from "fs";
import path from "path";
import {
  CATALOG_SOURCE_KEYS,
  OPEN_NGC_SOURCE,
} from "../../src/constants/catalog-build.constants.js";
import {
  MAGNITUDE_BAND,
  MESSIER_CATALOG,
  OPEN_NGC_CATALOG,
} from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { galaxyMatchKey } from "../../src/utils/galaxy-crossfill.util.js";
import {
  needsBBand,
  openNgcBFallbackMagnitude,
  openNgcDuplicateTarget,
  parseOpenNgcCsv,
  planDuplicateFill,
  resolveDuplicateTarget,
} from "../../src/utils/openngc.util.js";
import { fileExists, writeCacheFileAtomic } from "./catalog-fetch.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";
import { indexNamedRows } from "./named-rows.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/openngc.util.js").OpenNgcRecord} OpenNgcRecord */

/**
 * Second pass over the OpenNGC table (source key `openngc_fill_v1`). The
 * first load kept three things wrong that only the table itself can put right:
 *
 * - 7,000 magnitudes are B magnitudes (the entry has no V) but were not
 *   labelled, so they were reported as V;
 * - 651 duplicate entries carry no data and did not merge with the entry they
 *   duplicate;
 * - a few entries are objects that do not exist and must not be labelled.
 */

/**
 * @typedef {Object} OpenNgcFillOptions
 * @property {string} cacheDir - Absolute path of the download cache
 * @property {number} [minRows] - Fewest changed rows to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {() => Promise<string>} [download] - Fetches the table (defaults to the OpenNGC repository)
 * @property {number} [minRecords] - Fewest records a complete table holds (defaults to the source's constant)
 */

/**
 * Downloads the OpenNGC table.
 *
 * @returns {Promise<string>}
 */
async function downloadOpenNgc() {
  const response = await axios.get(OPEN_NGC_SOURCE.url, {
    responseType: "text",
    timeout: OPEN_NGC_SOURCE.timeoutMs,
  });
  return String(response.data);
}

/**
 * Reads the OpenNGC table from the cache, downloading it first when it is not
 * there.
 *
 * @param {string} cacheDir
 * @param {() => Promise<string>} [download] - Fetches the table (defaults to the OpenNGC repository)
 * @param {number} [minRecords] - Fewest records a complete table holds (defaults to the source's constant)
 * @returns {Promise<OpenNgcRecord[]>}
 * @throws {CatalogBuildError} When the table cannot be fetched or is too short
 */
export async function readOpenNgc(cacheDir, download = downloadOpenNgc, minRecords = OPEN_NGC_SOURCE.minRecords) {
  const source = CATALOG_SOURCE_KEYS.openNgcFill;
  const file = path.join(cacheDir, OPEN_NGC_SOURCE.cacheFile);
  if (!(await fileExists(file))) {
    console.log(`  downloading OpenNGC to ${file}`);
    let body;
    try {
      body = await download();
    } catch (err) {
      throw new CatalogBuildError(source, `OpenNGC could not be downloaded: ${err.message}`);
    }
    await writeCacheFileAtomic(file, (partPath) => fs.promises.writeFile(partPath, body));
  }
  const records = parseOpenNgcCsv(await fs.promises.readFile(file, "utf8"));
  if (records.length < minRecords) {
    await fs.promises.rm(file, { force: true });
    throw new CatalogBuildError(
      source,
      `${file} holds ${records.length} records, fewer than the ${minRecords} expected. It was discarded.`,
    );
  }
  return records;
}

/**
 * Applies the second pass over OpenNGC as one atomic step: removes the
 * entries of objects that do not exist, records the band of the B magnitudes
 * (on the OpenNGC row and on the Messier row copied from it), and gives each
 * duplicate entry the type, magnitude, size and distance of the entry it
 * duplicates, together with that entry's name as second designation.
 *
 * @param {Database} db
 * @param {OpenNgcFillOptions} options
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function fillFromOpenNgc(
  db,
  { cacheDir, minRows, rebuild, download = downloadOpenNgc, minRecords = OPEN_NGC_SOURCE.minRecords },
) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.openNgcFill,
    label: "OpenNGC second pass",
    minRows,
    rebuild,
    keepsStarIndex: true,
    prepare: () => readOpenNgc(cacheDir, download, minRecords),
    apply: (records) => {
      const removed = db
        .prepare("DELETE FROM objects WHERE catalog = ? AND type = ?")
        .run(OPEN_NGC_CATALOG, OPEN_NGC_SOURCE.nonexistentType).changes;

      const named = indexNamedRows(db, [
        "magnitude", "magBand", "sizeArcmin", "distanceLy", "distanceMethod", "altName", "flags",
      ]);
      const ngcRowByName = new Map(
        named.rows
          .filter((row) => row.catalog === OPEN_NGC_CATALOG)
          .map((row) => [galaxyMatchKey(row.name), row]),
      );

      // B magnitudes first, so a duplicate copies the band with the magnitude.
      const setBand = db.prepare("UPDATE objects SET magBand = ? WHERE id = ?");
      let banded = 0;
      for (const record of records) {
        const bMagnitude = openNgcBFallbackMagnitude(record);
        if (bMagnitude === null) continue;
        for (const row of named.rowsFor(record.Name)) {
          const isOwnRow = row.catalog === OPEN_NGC_CATALOG || row.catalog === MESSIER_CATALOG;
          if (!isOwnRow || !needsBBand(row, bMagnitude)) continue;
          setBand.run(MAGNITUDE_BAND.B, row.id);
          row.magBand = MAGNITUDE_BAND.B;
          banded++;
        }
      }

      const duplicateTargets = new Map();
      for (const record of records) {
        if (record.Type !== OPEN_NGC_SOURCE.duplicateType) continue;
        const target = openNgcDuplicateTarget(record);
        if (target !== null) duplicateTargets.set(record.Name, target);
      }
      const columns = ["type", "altName", "magnitude", "magBand", "sizeArcmin", "distanceLy", "distanceMethod", "flags"];
      const updateDuplicate = db.prepare(
        `UPDATE objects SET ${columns.map((column) => `${column} = @${column}`).join(", ")} WHERE id = @id`,
      );
      const duplicates = { linked: 0, unresolved: 0, magnitude: 0, distance: 0 };
      for (const name of duplicateTargets.keys()) {
        const row = ngcRowByName.get(galaxyMatchKey(name));
        if (!row || row.type !== OPEN_NGC_SOURCE.duplicateType) continue;
        const targetName = resolveDuplicateTarget(name, duplicateTargets);
        const target = targetName === null ? undefined : ngcRowByName.get(galaxyMatchKey(targetName));
        if (!target || target.type === OPEN_NGC_SOURCE.duplicateType) {
          duplicates.unresolved++;
          continue;
        }
        const changes = planDuplicateFill(row, target);
        updateDuplicate.run({
          id: row.id,
          ...Object.fromEntries(columns.map((column) => [column, row[column]])),
          ...changes,
        });
        duplicates.linked++;
        if (changes.magnitude != null) duplicates.magnitude++;
        if (changes.distanceLy != null) duplicates.distance++;
      }
      console.log(
        `  OpenNGC: ${removed} entries of non-existent objects removed; ${banded} magnitudes labelled as B; ` +
          `${duplicates.linked} duplicate entries linked to the entry they duplicate ` +
          `(${duplicates.magnitude} gained a magnitude, ${duplicates.distance} a distance), ${duplicates.unresolved} left as they were.`,
      );
      return removed + banded + duplicates.linked;
    },
  });
}
