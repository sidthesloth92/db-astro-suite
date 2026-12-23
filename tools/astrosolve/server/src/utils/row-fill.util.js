import { CATALOG_FLAG } from "../constants/catalog.constants.js";

/**
 * The shared rule of every catalogue fill step: a row takes a value it lacks
 * from another source and never gives up one it has.
 */

/**
 * @typedef {Object} FillValues
 * @property {number | null} [magnitude]
 * @property {string | null} [magBand]
 * @property {number | null} [distanceLy]
 * @property {string | null} [distanceMethod]
 */

/**
 * Plans the fill of a row's missing magnitude and distance from a source:
 *
 * - the magnitude, when the row has none, together with its band;
 * - the distance, when the row has none, together with its method and the
 *   "distance from another row" flag.
 *
 * @param {FillValues & { flags?: number | null }} target - The row to fill
 * @param {FillValues} source - Where the values come from
 * @returns {Object | null} The columns to set, or null when nothing is missing or on offer
 */
export function planMagnitudeAndDistanceFill(target, source) {
  const changes = {};
  if (target.magnitude == null && source.magnitude != null) {
    changes.magnitude = source.magnitude;
    changes.magBand = source.magBand ?? null;
  }
  if (target.distanceLy == null && source.distanceLy != null) {
    changes.distanceLy = source.distanceLy;
    changes.distanceMethod = source.distanceMethod ?? null;
    changes.flags = (target.flags ?? 0) | CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
