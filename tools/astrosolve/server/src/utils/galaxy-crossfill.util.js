import { CATALOG_FLAG, DISTANCE_METHOD } from "../constants/catalog.constants.js";
import { classifyType } from "./object-classifier.util.js";
import { isBareNgcIcId, normalizeName } from "./designation-key.util.js";

/**
 * Pure helpers of the step that fills the gaps of the OpenNGC and Messier
 * galaxy rows from the HyperLEDA row of the same galaxy.
 */

/**
 * The columns the cross-fill reads on both rows and may set on the target.
 *
 * @typedef {Object} GalaxyValues
 * @property {number | null} magnitude
 * @property {string | null} magBand
 * @property {number | null} distanceLy
 * @property {string | null} distanceMethod
 * @property {number | null} redshift
 * @property {string | null} morphType
 * @property {number | null} axisRatio
 * @property {number | null} positionAngle
 * @property {number | null} [flags]
 */

/** Columns copied on their own whenever the target has no value. */
const PLAIN_FILL_COLUMNS = Object.freeze(["redshift", "morphType", "axisRatio", "positionAngle"]);

/**
 * True when a catalogue row is a galaxy (or a pair, triplet or group of
 * galaxies) by its type code.
 *
 * @param {string | null | undefined} type
 * @returns {boolean}
 */
export function isGalaxyType(type) {
  return classifyType(type) === "galaxies";
}

/**
 * Key under which an NGC/IC designation is matched between catalogues:
 * `NGC5457`, `NGC 5457` and `NGC05457` all give `NGC5457`.
 *
 * @param {string | null | undefined} designation
 * @returns {string}
 */
export function galaxyMatchKey(designation) {
  return normalizeName(designation);
}

/**
 * Lists the NGC/IC designations a Messier row may stand for, most reliable
 * first. The loader stores the NGC/IC id in `commonName` when the object has
 * no popular name (M 101 carries "NGC5457"); otherwise the id is only known
 * through the NGC/IC row at the very same position, which the Messier row was
 * copied from.
 *
 * @param {{ commonName?: string | null }} messierRow
 * @param {readonly string[]} designationsAtPosition - Names of the NGC/IC rows at the row's exact position
 * @returns {string[]} Candidate designations, without duplicates
 */
export function messierParentDesignations(messierRow, designationsAtPosition) {
  const candidates = [];
  if (isBareNgcIcId(messierRow.commonName)) candidates.push(messierRow.commonName.trim());
  for (const designation of designationsAtPosition) {
    if (!candidates.some((known) => galaxyMatchKey(known) === galaxyMatchKey(designation))) {
      candidates.push(designation);
    }
  }
  return candidates;
}

/**
 * Plans the fill of one OpenNGC or Messier galaxy row from the HyperLEDA row
 * of the same galaxy. Only missing values are filled; a value the row already
 * has is never overwritten:
 *
 * - `magnitude`, together with the band it is in;
 * - `distanceLy`, together with its method. A curated literature distance for
 *   the designation wins over the HyperLEDA one; a distance taken from
 *   HyperLEDA sets the "distance from another row" flag;
 * - `redshift`, `morphType`, `axisRatio` and `positionAngle`, each on its own.
 *
 * @param {GalaxyValues} target - The OpenNGC or Messier row
 * @param {GalaxyValues} source - The HyperLEDA row of the same galaxy
 * @param {number | null} [curatedDistanceLy] - Curated distance for the target's designation
 * @returns {Partial<GalaxyValues> | null} The columns to set, or null when nothing is missing
 */
export function planGalaxyCrossFill(target, source, curatedDistanceLy = null) {
  const changes = {};
  if (target.magnitude == null && source.magnitude != null) {
    changes.magnitude = source.magnitude;
    changes.magBand = source.magBand ?? null;
  }
  if (target.distanceLy == null) {
    if (curatedDistanceLy != null) {
      changes.distanceLy = curatedDistanceLy;
      changes.distanceMethod = DISTANCE_METHOD.LITERATURE;
    } else if (source.distanceLy != null) {
      changes.distanceLy = source.distanceLy;
      changes.distanceMethod = source.distanceMethod ?? null;
      changes.flags = (target.flags ?? 0) | CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
    }
  }
  for (const column of PLAIN_FILL_COLUMNS) {
    if (target[column] == null && source[column] != null) changes[column] = source[column];
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
