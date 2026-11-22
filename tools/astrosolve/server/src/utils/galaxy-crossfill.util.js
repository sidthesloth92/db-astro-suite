import { CATALOG_FLAG, DISTANCE_METHOD } from "../constants/catalog.constants.js";
import { CROSS_FILL_POSITION } from "../constants/catalog-build.constants.js";
import { classifyType } from "./object-classifier.util.js";
import { isBareNgcIcId, normalizeName } from "./designation-key.util.js";
import { ARCSEC_PER_DEG, angularSeparationDeg } from "./sky-geometry.util.js";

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

/**
 * Radius within which a galaxy row without a designation match looks for its
 * HyperLEDA galaxy: 10 arcsec, or a tenth of the row's size when that is more.
 *
 * @param {number | null | undefined} sizeArcmin - Major axis of the row, arcminutes
 * @returns {number} Radius in degrees
 */
export function crossFillSearchRadiusDeg(sizeArcmin) {
  const bySize = ((sizeArcmin ?? 0) * 60 * CROSS_FILL_POSITION.sizeFraction) / ARCSEC_PER_DEG;
  return Math.max(CROSS_FILL_POSITION.minRadiusArcsec / ARCSEC_PER_DEG, bySize);
}

/**
 * Picks the HyperLEDA galaxy a row stands for by position: the only candidate
 * within the search radius. With none, or with two or more, there is no match:
 * a pair of galaxies inside the radius cannot be told apart by position alone.
 *
 * @template {{ ra: number, dec: number }} T
 * @param {{ ra: number, dec: number, sizeArcmin?: number | null }} target - The OpenNGC or Messier row
 * @param {readonly T[]} candidates - HyperLEDA rows around it
 * @returns {T | null}
 */
export function pickGalaxyByPosition(target, candidates) {
  const radiusDeg = crossFillSearchRadiusDeg(target.sizeArcmin);
  const inside = candidates.filter(
    (candidate) =>
      angularSeparationDeg(target.ra, target.dec, candidate.ra, candidate.dec) <= radiusDeg,
  );
  return inside.length === 1 ? inside[0] : null;
}

/**
 * Plans the withdrawal of values an earlier cross-fill copied from a HyperLEDA
 * row whose redshift has since been rejected: the copied redshift, and a
 * redshift distance that carries the "distance from another row" flag. A
 * value the row had on its own is never touched.
 *
 * @param {GalaxyValues} target - The OpenNGC or Messier row
 * @param {GalaxyValues} source - The HyperLEDA row of the same galaxy, as it is now
 * @returns {Partial<GalaxyValues> | null} The columns to clear, or null when nothing is stale
 */
export function planCrossFillWithdrawal(target, source) {
  if (!((source.flags ?? 0) & CATALOG_FLAG.REDSHIFT_REJECTED)) return null;
  const changes = {};
  if (target.redshift != null) changes.redshift = null;
  const copiedDistance =
    target.distanceLy != null &&
    target.distanceMethod === DISTANCE_METHOD.REDSHIFT &&
    ((target.flags ?? 0) & CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW) !== 0;
  if (copiedDistance) {
    const remaining = (target.flags ?? 0) & ~CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
    changes.distanceLy = null;
    changes.distanceMethod = null;
    changes.flags = remaining === 0 ? null : remaining;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
