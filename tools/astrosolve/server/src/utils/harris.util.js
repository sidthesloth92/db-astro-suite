import { DISTANCE_METHOD, MAGNITUDE_BAND } from "../constants/catalog.constants.js";
import { kiloparsecsToLy } from "./distance.util.js";

/**
 * Pure mapping of the Harris catalogue of Milky Way globular clusters
 * (VizieR VII/202) for the globular cluster step.
 */

/**
 * One globular cluster as Harris lists it.
 *
 * @typedef {Object} HarrisCluster
 * @property {string} id - Cluster identification ("NGC 104", "Pal 5", "Terzan 7")
 * @property {string | null} otherName - Other commonly used name ("47 Tuc", "M 13")
 * @property {number} ra - Right ascension J2000, degrees
 * @property {number} dec - Declination J2000, degrees
 * @property {number | null} magnitude - Integrated V magnitude
 * @property {string | null} magBand - "V" when there is a magnitude
 * @property {number | null} distanceLy - Distance from the Sun, light-years
 * @property {string | null} distanceMethod - "standard-candle" when there is a distance
 */

/**
 * Parses an optional numeric field.
 *
 * @param {string | undefined} field
 * @returns {number | null}
 */
function optionalNumber(field) {
  const text = (field ?? "").trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * Maps one data line of the Harris table (tab-separated `_RAJ2000`,
 * `_DEJ2000`, `ID`, `Name`, `Rsun`, `Vt`) to a cluster. `Rsun` is the distance
 * from the Sun in kiloparsecs, derived from the level of the horizontal
 * branch, hence a standard-candle distance; `Vt` is the integrated V
 * magnitude. Returns null for a line without a position or an id (the header
 * and unit lines).
 *
 * @param {string} line
 * @returns {HarrisCluster | null}
 */
export function harrisLineToCluster(line) {
  const fields = String(line ?? "").split("\t");
  const ra = optionalNumber(fields[0]);
  const dec = optionalNumber(fields[1]);
  const id = (fields[2] ?? "").trim().replace(/\s+/g, " ");
  if (ra === null || dec === null || id === "") return null;
  const magnitude = optionalNumber(fields[5]);
  const distanceLy = kiloparsecsToLy(optionalNumber(fields[4]));
  return {
    id,
    otherName: (fields[3] ?? "").trim().replace(/\s+/g, " ") || null,
    ra,
    dec,
    magnitude,
    magBand: magnitude === null ? null : MAGNITUDE_BAND.V,
    distanceLy,
    distanceMethod: distanceLy === null ? null : DISTANCE_METHOD.STANDARD_CANDLE,
  };
}
