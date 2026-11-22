import { MESSIER_CATALOG, OPEN_NGC_CATALOG } from "../../src/constants/catalog.constants.js";
import {
  galaxyMatchKey,
  messierParentDesignations,
} from "../../src/utils/galaxy-crossfill.util.js";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Lookup of the OpenNGC and Messier rows by designation, shared by the fill
 * steps that match another catalogue to them by name.
 */

/**
 * @typedef {Object} NamedRowIndex
 * @property {Object[]} rows - Every OpenNGC and Messier row, with the requested columns
 * @property {(designation: string) => Object[]} rowsFor - The rows that stand for a designation:
 *   the OpenNGC row of that name and the Messier rows copied from it, or the Messier row itself
 */

/**
 * Reads the OpenNGC and Messier rows and indexes them by designation, however
 * it is spelled ("NGC 6205", "NGC6205"). A Messier row is found under its own
 * name ("M 13") and under the NGC/IC object it stands for, which it names in
 * its `commonName` or shares its exact position with.
 *
 * @param {Database} db
 * @param {readonly string[]} columns - Extra columns to read besides id, catalog, name, commonName, type, ra, dec
 * @returns {NamedRowIndex}
 */
export function indexNamedRows(db, columns) {
  const rows = db
    .prepare(
      `SELECT id, catalog, name, commonName, type, ra, dec, ${columns.join(", ")}
         FROM objects WHERE catalog IN (?, ?)`,
    )
    .all(OPEN_NGC_CATALOG, MESSIER_CATALOG);

  const byKey = new Map();
  const add = (key, row) => {
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  };
  const positionKey = (row) => `${row.ra}|${row.dec}`;
  const ngcNamesByPosition = new Map();
  for (const row of rows) {
    if (row.catalog !== OPEN_NGC_CATALOG) continue;
    add(galaxyMatchKey(row.name), row);
    const names = ngcNamesByPosition.get(positionKey(row)) ?? [];
    ngcNamesByPosition.set(positionKey(row), [...names, row.name]);
  }
  for (const row of rows) {
    if (row.catalog !== MESSIER_CATALOG) continue;
    add(galaxyMatchKey(row.name), row);
    for (const parent of messierParentDesignations(row, ngcNamesByPosition.get(positionKey(row)) ?? [])) {
      add(galaxyMatchKey(parent), row);
    }
  }
  return {
    rows,
    rowsFor: (designation) => byKey.get(galaxyMatchKey(designation)) ?? [],
  };
}
