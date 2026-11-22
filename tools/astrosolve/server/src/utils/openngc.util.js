import { parse } from "csv-parse/sync";
import { CATALOG_FLAG } from "../constants/catalog.constants.js";
import { formatDesignation } from "./designation-key.util.js";

/**
 * Pure helpers for re-reading the OpenNGC table: which entry a duplicate
 * points to, which magnitudes are really B magnitudes, and what a duplicate
 * row takes from the entry it duplicates.
 */

/**
 * One record of `NGC.csv`, keyed by the column names of its header ("Name",
 * "Type", "V-Mag", "B-Mag", "M", "NGC", "IC", ...).
 *
 * @typedef {Object<string, string>} OpenNgcRecord
 */

/** How many duplicate-of-a-duplicate hops are followed before giving up. */
const MAX_DUPLICATE_HOPS = 5;

/**
 * Parses the semicolon-separated OpenNGC table.
 *
 * @param {string} text - Content of `NGC.csv`
 * @returns {OpenNgcRecord[]}
 */
export function parseOpenNgcCsv(text) {
  return parse(String(text ?? ""), { columns: true, skip_empty_lines: true, delimiter: ";" });
}

/**
 * Name of the entry a duplicate entry points to, in the spelling OpenNGC uses
 * for names ("NGC0281", "IC1234"). The table gives the target as a number in
 * its `NGC` or `IC` column.
 *
 * @param {OpenNgcRecord} record
 * @returns {string | null} The target name, or null when the record names none
 */
export function openNgcDuplicateTarget(record) {
  const ngc = (record.NGC ?? "").trim();
  if (ngc !== "") return `NGC${ngc}`;
  const ic = (record.IC ?? "").trim();
  return ic === "" ? null : `IC${ic}`;
}

/**
 * Follows duplicate-of-a-duplicate chains to the entry that carries the data.
 *
 * @param {string} name - Name of a duplicate entry
 * @param {ReadonlyMap<string, string>} targets - Duplicate name to target name
 * @returns {string | null} The final target, or null when the chain loops or leads nowhere
 */
export function resolveDuplicateTarget(name, targets) {
  let current = targets.get(name) ?? null;
  for (let hop = 0; current !== null && hop < MAX_DUPLICATE_HOPS; hop++) {
    const next = targets.get(current);
    if (next === undefined) return current;
    current = next === name ? null : next;
  }
  return null;
}

/**
 * The B magnitude of a record whose magnitude is a B magnitude: the catalogue
 * loader prefers V and falls back to B, so a record with no V magnitude and a
 * B magnitude was stored with the B value.
 *
 * @param {OpenNgcRecord} record
 * @returns {number | null} The B magnitude, or null when the record's magnitude is V or missing
 */
export function openNgcBFallbackMagnitude(record) {
  if (Number.isFinite(Number.parseFloat(record["V-Mag"]))) return null;
  const b = Number.parseFloat(record["B-Mag"]);
  return Number.isFinite(b) ? b : null;
}

/**
 * True when a stored magnitude is the record's B magnitude and its band has
 * not been recorded yet.
 *
 * @param {{ magnitude: number | null, magBand: string | null }} row
 * @param {number} bMagnitude
 * @returns {boolean}
 */
export function needsBBand(row, bMagnitude) {
  return row.magBand == null && row.magnitude != null && Math.abs(row.magnitude - bMagnitude) < 1e-6;
}

/**
 * Plans what a duplicate row takes from the entry it duplicates: its type,
 * and the magnitude (with band), size and distance (with method) the
 * duplicate lacks. The target's designation becomes the duplicate's second
 * designation, which is what lets the two rows be recognised as one object.
 *
 * @param {Object} duplicate - The duplicate's row
 * @param {Object} target - The row of the entry it duplicates
 * @returns {Object} The columns to set on the duplicate
 */
export function planDuplicateFill(duplicate, target) {
  const changes = { type: target.type, altName: formatDesignation(target.name) };
  if (duplicate.magnitude == null && target.magnitude != null) {
    changes.magnitude = target.magnitude;
    changes.magBand = target.magBand ?? null;
  }
  if (duplicate.sizeArcmin == null && target.sizeArcmin != null) {
    changes.sizeArcmin = target.sizeArcmin;
  }
  if (duplicate.distanceLy == null && target.distanceLy != null) {
    changes.distanceLy = target.distanceLy;
    changes.distanceMethod = target.distanceMethod ?? null;
    changes.flags = (duplicate.flags ?? 0) | CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
  }
  return changes;
}
