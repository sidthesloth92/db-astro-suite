import {
  MAX_GALAXY_LUMINOSITY_B_MAGNITUDE,
  MAX_UNVERIFIED_GALAXY_REDSHIFT,
} from "../constants/catalog.constants.js";
import { bEquivalentMagnitude } from "./catalog-tier.util.js";

/**
 * Plausibility checks for the redshift a galaxy catalogue lists. A redshift
 * distance is only as good as the redshift, and the large surveys carry a
 * tail of wrong ones (a misidentified line puts a bright nearby galaxy ten
 * billion light-years away). The galaxy's own brightness exposes most of them.
 */

/** Why a redshift was not believed. */
export const REDSHIFT_REJECTION = Object.freeze({
  /** Magnitude and redshift distance together imply an impossible luminosity. */
  TOO_LUMINOUS: "too-luminous",
  /** Very high redshift on a row with no magnitude to check it against. */
  UNVERIFIABLE: "unverifiable",
});

/**
 * Distance modulus of a luminosity distance: `5 * log10(d_L / 10 pc)`.
 *
 * @param {number | null | undefined} dLMpc - Luminosity distance in megaparsecs
 * @returns {number | null} The modulus, or null when the distance is missing or not positive
 */
export function distanceModulusOfMpc(dLMpc) {
  if (dLMpc == null || !Number.isFinite(dLMpc) || dLMpc <= 0) return null;
  return 5 * Math.log10(dLMpc) + 25;
}

/**
 * Absolute magnitude on the B scale implied by an apparent magnitude and a
 * distance modulus. No K-correction and no extinction: at high redshift this
 * understates the luminosity, which only makes the check more lenient.
 *
 * @param {number | null | undefined} magnitude - Apparent magnitude
 * @param {string | null | undefined} band - Band of the magnitude
 * @param {number | null | undefined} distanceModulus
 * @returns {number | null} Absolute B-equivalent magnitude, or null when either input is missing
 */
export function absoluteBMagnitude(magnitude, band, distanceModulus) {
  const apparent = bEquivalentMagnitude(magnitude, band);
  if (apparent === null || distanceModulus == null || !Number.isFinite(distanceModulus)) {
    return null;
  }
  return apparent - distanceModulus;
}

/**
 * Decides whether a galaxy's redshift distance can be believed:
 *
 * - with a magnitude: the absolute B-equivalent magnitude it implies must not
 *   be brighter than {@link MAX_GALAXY_LUMINOSITY_B_MAGNITUDE} (-25), which no
 *   galaxy reaches;
 * - without a magnitude there is nothing to check, so a redshift above
 *   {@link MAX_UNVERIFIED_GALAXY_REDSHIFT} (1) is not believed either.
 *
 * @param {Object} galaxy
 * @param {number | null} [galaxy.magnitude] - Apparent magnitude
 * @param {string | null} [galaxy.magBand] - Band of the magnitude
 * @param {number | null} [galaxy.distanceModulus] - Distance modulus of the redshift distance
 * @param {number | null} [galaxy.redshift] - The redshift itself
 * @returns {string | null} A {@link REDSHIFT_REJECTION} value, or null when the redshift is plausible
 */
export function redshiftRejection({ magnitude, magBand, distanceModulus, redshift }) {
  const absolute = absoluteBMagnitude(magnitude, magBand, distanceModulus);
  if (absolute !== null) {
    return absolute < MAX_GALAXY_LUMINOSITY_B_MAGNITUDE ? REDSHIFT_REJECTION.TOO_LUMINOUS : null;
  }
  const hasMagnitude = bEquivalentMagnitude(magnitude, magBand) !== null;
  if (!hasMagnitude && redshift != null && redshift > MAX_UNVERIFIED_GALAXY_REDSHIFT) {
    return REDSHIFT_REJECTION.UNVERIFIABLE;
  }
  return null;
}
