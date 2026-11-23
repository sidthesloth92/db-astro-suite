import { MAGNITUDE_BAND } from "../constants/catalog.constants.js";

/**
 * Pure mapping of the integrated open cluster magnitudes of Kharchenko et al.
 * 2009 (VizieR J/A+A/504/681).
 */

/**
 * @typedef {Object} ClusterMagnitude
 * @property {string} name - Cluster name ("Berkeley 58", "NGC 7801")
 * @property {number} magnitude - Apparent integrated V magnitude
 * @property {string} magBand - Always "V"
 */

/**
 * Maps one data line of the table (tab-separated `Name`, `DM(V)`, `I(M.V)`)
 * to a cluster magnitude. `I(M.V)` is the integrated ABSOLUTE magnitude and
 * `DM(V)` the apparent distance modulus, so the apparent integrated magnitude
 * is their sum (Berkeley 58: -4.669 + 14.555 = 9.89). Returns null for a line
 * without a name or without both numbers (the header and unit lines).
 *
 * @param {string} line
 * @returns {ClusterMagnitude | null}
 */
export function clusterMagnitudeOfLine(line) {
  const [name, modulus, absolute] = String(line ?? "").split("\t").map((field) => field.trim());
  if (!name || modulus === undefined || absolute === undefined || modulus === "" || absolute === "") {
    return null;
  }
  const distanceModulus = Number(modulus);
  const absoluteMagnitude = Number(absolute);
  if (!Number.isFinite(distanceModulus) || !Number.isFinite(absoluteMagnitude)) return null;
  return {
    name: name.replace(/_/g, " ").replace(/\s+/g, " "),
    magnitude: Math.round((absoluteMagnitude + distanceModulus) * 1000) / 1000,
    magBand: MAGNITUDE_BAND.V,
  };
}
