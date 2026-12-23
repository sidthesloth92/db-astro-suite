import axios from "axios";
import fs from "fs";
import path from "path";
import {
  CATALOG_SOURCE_KEYS,
  COMMON_NAME_SOURCE,
  OPEN_NGC_SOURCE,
} from "../../src/constants/catalog-build.constants.js";
import { MESSIER_CATALOG, OPEN_NGC_CATALOG } from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import {
  commonNameKey,
  inheritedRegionName,
  isNebulaNameDonor,
  mergeCommonNames,
  namesForRow,
  parseCommonNames,
  primaryCommonName,
} from "../../src/utils/common-names.util.js";
import { fileExists, writeCacheFileAtomic } from "./catalog-fetch.util.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";
import { readOpenNgc } from "./openngc-fill.loader.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/common-names.util.js").NamedDesignation} NamedDesignation */
/** @typedef {import("../../src/utils/openngc.util.js").OpenNgcRecord} OpenNgcRecord */

/**
 * Popular names for the deep-sky rows (source key `common_names_v1`). Until
 * this step the only names came from OpenNGC, which names about 130 objects
 * and lists them alphabetically. It does four things:
 *
 * - every NGC/IC row is brought in line with the names of the current OpenNGC
 *   table, which has since moved a few (the Flame Nebula from IC 434 to
 *   NGC 2024), so an upgraded catalogue ends up like a freshly built one;
 * - every row whose designation is in the Stellarium name list takes the
 *   list's names (see `mergeCommonNames` for which one leads);
 * - a Messier row follows the NGC/IC row it was copied from;
 * - a Sharpless region with no name takes the name of the named NGC/IC
 *   nebula it is centred on.
 */

/**
 * @typedef {Object} CommonNameOptions
 * @property {string} cacheDir - Absolute path of the download cache
 * @property {number} [minRows] - Fewest named rows to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {() => Promise<string>} [download] - Fetches the list (defaults to the Stellarium repository)
 */

/**
 * Downloads the Stellarium name list.
 *
 * @returns {Promise<string>}
 */
async function downloadNameList() {
  const response = await axios.get(COMMON_NAME_SOURCE.url, {
    responseType: "text",
    timeout: COMMON_NAME_SOURCE.timeoutMs,
  });
  return String(response.data);
}

/**
 * Reads the name list from the cache, downloading it first when it is not
 * there.
 *
 * @param {string} cacheDir
 * @param {() => Promise<string>} download
 * @returns {Promise<NamedDesignation[]>}
 * @throws {CatalogBuildError} When the list cannot be fetched or is too short
 */
async function readNameList(cacheDir, download) {
  const source = CATALOG_SOURCE_KEYS.commonNames;
  const file = path.join(cacheDir, COMMON_NAME_SOURCE.cacheFile);
  if (!(await fileExists(file))) {
    console.log(`  downloading the Stellarium name list to ${file}`);
    let body;
    try {
      body = await download();
    } catch (err) {
      throw new CatalogBuildError(source, `The name list could not be downloaded: ${err.message}`);
    }
    await writeCacheFileAtomic(file, (partPath) => fs.promises.writeFile(partPath, body));
  }
  const entries = parseCommonNames(await fs.promises.readFile(file, "utf8"));
  if (entries.length < COMMON_NAME_SOURCE.minDesignations) {
    await fs.promises.rm(file, { force: true });
    throw new CatalogBuildError(
      source,
      `${file} names ${entries.length} designations, fewer than the ${COMMON_NAME_SOURCE.minDesignations} expected. It was discarded.`,
    );
  }
  return entries;
}

/**
 * The popular names OpenNGC gives each of its entries, by designation key.
 * An entry without a name maps to an empty string.
 *
 * @param {readonly OpenNgcRecord[]} records
 * @returns {Map<string, string>}
 */
function openNgcNamesByKey(records) {
  const names = new Map();
  for (const record of records) {
    names.set(commonNameKey(record.Name), (record[OPEN_NGC_SOURCE.commonNamesColumn] ?? "").trim());
  }
  return names;
}

/**
 * Gives every row whose designation is in the list its names, starting for
 * an NGC/IC row from the names of the current OpenNGC table.
 *
 * @param {Database} db
 * @param {readonly NamedDesignation[]} entries
 * @param {ReadonlyMap<string, string>} openNgcNames - Result of {@link openNgcNamesByKey}
 * @returns {{ named: number, changed: number }} Rows that carry a name of the list after the
 *   step, and how many of all rows this run changed
 */
function nameListedRows(db, entries, openNgcNames) {
  const byKey = new Map(entries.map((entry) => [commonNameKey(entry.designation), entry]));
  const catalogs = [...COMMON_NAME_SOURCE.catalogs, MESSIER_CATALOG];
  const placeholders = catalogs.map(() => "?").join(",");
  const changes = [];
  let named = 0;
  for (const row of db
    .prepare(
      `SELECT id, catalog, name, altName, commonName, type FROM objects WHERE catalog IN (${placeholders})`,
    )
    .iterate(...catalogs)) {
    const stored = row.commonName ?? "";
    const ownKey = commonNameKey(row.name);
    const base = row.catalog === OPEN_NGC_CATALOG ? (openNgcNames.get(ownKey) ?? stored) : stored;
    const entry = byKey.get(ownKey) ?? (row.altName ? byKey.get(commonNameKey(row.altName)) : undefined);
    const merged = entry === undefined ? null : mergeCommonNames(namesForRow(entry.names, row.type), base);
    const value = merged ?? base;
    if (entry !== undefined && value !== "") named++;
    if (value !== stored) changes.push([value === "" ? null : value, row.id]);
  }
  const update = db.prepare("UPDATE objects SET commonName = ? WHERE id = ?");
  for (const change of changes) update.run(...change);
  return { named, changed: changes.length };
}

/**
 * Brings each Messier row in line with the NGC/IC row at its exact position,
 * which it was copied from. A Messier row that only carries the NGC/IC id is
 * left alone.
 *
 * @param {Database} db
 * @returns {number} Rows changed
 */
function alignMessierRows(db) {
  const { donorCatalog } = COMMON_NAME_SOURCE.inheritance;
  const parentNames = new Map();
  for (const row of db
    .prepare("SELECT ra, dec, commonName FROM objects WHERE catalog = ?")
    .iterate(donorCatalog)) {
    if (primaryCommonName(row.commonName) !== null) parentNames.set(`${row.ra}|${row.dec}`, row.commonName);
  }
  const update = db.prepare("UPDATE objects SET commonName = ? WHERE id = ?");
  let changed = 0;
  for (const row of db
    .prepare("SELECT id, ra, dec, commonName FROM objects WHERE catalog = ?")
    .all(MESSIER_CATALOG)) {
    const parent = parentNames.get(`${row.ra}|${row.dec}`);
    if (parent === undefined || parent === row.commonName) continue;
    const value = mergeCommonNames(parent.split(","), row.commonName);
    if (value === null) continue;
    update.run(value, row.id);
    changed++;
  }
  return changed;
}

/**
 * Names the Sharpless regions that have no name after the named NGC/IC
 * nebula they are centred on.
 *
 * @param {Database} db
 * @returns {number} Rows changed
 */
function nameRegionsAfterTheirNebula(db) {
  const { regionCatalog, donorCatalog } = COMMON_NAME_SOURCE.inheritance;
  const donors = db
    .prepare("SELECT ra, dec, sizeArcmin, commonName, type FROM objects WHERE catalog = ?")
    .all(donorCatalog)
    .filter((row) => isNebulaNameDonor(row.type))
    .map((row) => ({ ...row, name: primaryCommonName(row.commonName) }))
    .filter((row) => row.name !== null);
  const update = db.prepare("UPDATE objects SET commonName = ? WHERE id = ?");
  let changed = 0;
  for (const region of db
    .prepare("SELECT id, name, ra, dec, sizeArcmin, commonName FROM objects WHERE catalog = ?")
    .all(regionCatalog)) {
    if (primaryCommonName(region.commonName) !== null) continue;
    const name = inheritedRegionName(region, donors);
    if (name === null) continue;
    update.run(name, region.id);
    changed++;
  }
  return changed;
}

/**
 * Puts popular names on the deep-sky rows as one atomic step; the count it
 * records is the number of rows that carry a name of the list afterwards
 * (the same on a first run and on a repeat).
 *
 * @param {Database} db
 * @param {CommonNameOptions} options
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function loadCommonNames(db, { cacheDir, minRows, rebuild, download = downloadNameList }) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.commonNames,
    label: "Popular names",
    minRows,
    rebuild,
    keepsStarIndex: true,
    requires: COMMON_NAME_SOURCE.requires,
    prepare: async () => ({
      entries: await readNameList(cacheDir, download),
      openNgcNames: openNgcNamesByKey(await readOpenNgc(cacheDir)),
    }),
    apply: ({ entries, openNgcNames }) => {
      const listed = nameListedRows(db, entries, openNgcNames);
      const messier = alignMessierRows(db);
      const regions = nameRegionsAfterTheirNebula(db);
      console.log(
        `  popular names: ${entries.length} designations read; ${listed.named} rows carry a name of the list ` +
          `(${listed.changed} rows changed), ${messier} Messier rows aligned with their NGC/IC row, ` +
          `${regions} Sharpless regions named after their nebula.`,
      );
      return listed.named;
    },
  });
}
