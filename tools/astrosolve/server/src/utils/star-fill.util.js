import {
  CATALOG_DEFAULT_MAGNITUDE_BAND,
  CATALOG_FLAG,
  DISTANCE_METHOD,
} from "../constants/catalog.constants.js";
import { STAR_FILL } from "../constants/catalog-build.constants.js";
import { ARCSEC_PER_DEG, angularSeparationDeg } from "./sky-geometry.util.js";

/**
 * Pure helpers of the star fill: a star row that has no distance (or, for the
 * stars the NGC lists, no magnitude) takes it from the row of the same star
 * in a catalogue that measured it.
 */

/**
 * A star row near the target, as the fill reads it.
 *
 * @typedef {Object} StarNeighbour
 * @property {number} id
 * @property {string} catalog
 * @property {number} ra
 * @property {number} dec
 * @property {number | null} magnitude
 * @property {string | null} [magBand]
 * @property {number | null} distanceLy
 */

/**
 * The row to fill.
 *
 * @typedef {Object} StarFillTarget
 * @property {number} id
 * @property {number} ra
 * @property {number} dec
 * @property {number | null} magnitude
 * @property {number | null} distanceLy
 * @property {number | null} [flags]
 */

/** Radius within which two star rows are the same star, in degrees. */
export const STAR_FILL_RADIUS_DEG = STAR_FILL.radiusArcsec / ARCSEC_PER_DEG;

/**
 * Picks the star row a value is copied from: among the neighbours within the
 * radius that have the value, the nearest one of the most trusted catalogue.
 *
 * @param {{ id?: number, ra: number, dec: number }} target
 * @param {readonly StarNeighbour[]} neighbours - Star rows around the target
 * @param {readonly string[]} catalogs - Catalogues to take from, most trusted first
 * @param {(neighbour: StarNeighbour) => boolean} hasValue
 * @param {number} [radiusDeg] - Match radius in degrees (defaults to the star fill radius)
 * @returns {StarNeighbour | null}
 */
export function pickNearestStar(target, neighbours, catalogs, hasValue, radiusDeg = STAR_FILL_RADIUS_DEG) {
  for (const catalog of catalogs) {
    let best = null;
    let bestSeparation = Infinity;
    for (const neighbour of neighbours) {
      if (neighbour.id === target.id || neighbour.catalog !== catalog || !hasValue(neighbour)) continue;
      const separation = angularSeparationDeg(target.ra, target.dec, neighbour.ra, neighbour.dec);
      if (separation <= radiusDeg && separation < bestSeparation) {
        best = neighbour;
        bestSeparation = separation;
      }
    }
    if (best !== null) return best;
  }
  return null;
}

/**
 * Plans the fill of one star row from the star rows around it. Only missing
 * values are filled:
 *
 * - the distance comes from the nearest Hipparcos row within 5 arcsec that has
 *   one, else from the nearest Gaia row; it is a parallax distance and carries
 *   the "distance from another row" flag;
 * - the magnitude (only when `fillMagnitude` is set, for the stars the NGC
 *   lists) comes from the nearest Hipparcos, Tycho or Gaia row, in that order,
 *   with the band of that catalogue.
 *
 * @param {StarFillTarget} target
 * @param {readonly StarNeighbour[]} neighbours - Star rows around the target
 * @param {Object} [options]
 * @param {boolean} [options.fillMagnitude=false]
 * @returns {Object | null} The columns to set, or null when nothing can be filled
 */
export function planStarFill(target, neighbours, { fillMagnitude = false } = {}) {
  const changes = {};
  if (target.distanceLy == null) {
    const donor = pickNearestStar(target, neighbours, STAR_FILL.distanceCatalogs, (n) => n.distanceLy != null);
    if (donor !== null) {
      changes.distanceLy = donor.distanceLy;
      changes.distanceMethod = DISTANCE_METHOD.PARALLAX;
      changes.flags = (target.flags ?? 0) | CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
    }
  }
  if (fillMagnitude && target.magnitude == null) {
    const donor = pickNearestStar(target, neighbours, STAR_FILL.magnitudeCatalogs, (n) => n.magnitude != null);
    if (donor !== null) {
      changes.magnitude = donor.magnitude;
      changes.magBand = donor.magBand ?? CATALOG_DEFAULT_MAGNITUDE_BAND[donor.catalog] ?? null;
    }
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
