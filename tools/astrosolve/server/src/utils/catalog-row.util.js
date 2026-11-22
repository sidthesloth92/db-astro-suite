import {
  CATALOG_DEFAULT_MAGNITUDE_BAND,
  DISTANCE_METHOD,
  STAR_TYPE,
} from "../constants/catalog.constants.js";

/**
 * Pure helpers that read the meaning of a local catalogue row for the API:
 * which band its magnitude is in and how its distance was obtained. The
 * builder stores both only where they are not implied by the catalogue, so a
 * 36 million row star table does not repeat the same two strings on every row.
 */

/**
 * Band of a catalogue row's magnitude: the band recorded on the row, or the
 * catalogue's default band (`Gaia` gives `G`; `HIP`, `TYC`, `Named`, `NGC/IC`
 * and `M` give `V`; `MILLIQUAS` gives `R`; `ACO` gives `m10`). Null when the
 * row has no magnitude, or the catalogue has no default.
 *
 * @param {{ catalog?: string | null, magnitude?: number | null, magBand?: string | null }} row
 * @returns {string | null}
 */
export function resolveMagnitudeBand({ catalog, magnitude, magBand }) {
  if (magnitude == null) return null;
  return magBand ?? CATALOG_DEFAULT_MAGNITUDE_BAND[catalog] ?? null;
}

/**
 * How a catalogue row's distance was obtained: the method recorded on the
 * row, or `parallax` for a star row that has a distance (every stellar
 * distance in the catalogue comes from a parallax). Null otherwise.
 *
 * @param {{ type?: string | null, distanceLy?: number | null, distanceMethod?: string | null }} row
 * @returns {string | null}
 */
export function resolveDistanceMethod({ type, distanceLy, distanceMethod }) {
  if (distanceMethod != null) return distanceMethod;
  return type === STAR_TYPE && distanceLy != null ? DISTANCE_METHOD.PARALLAX : null;
}
