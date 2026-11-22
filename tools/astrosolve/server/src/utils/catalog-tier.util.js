import {
  B_EQUIVALENT_OFFSETS,
  BRIGHT_TIER_MAX_GALAXY_B_MAGNITUDE,
  BRIGHT_TIER_MAX_QUASAR_MAGNITUDE,
  BRIGHT_TIER_MIN_GALAXY_SIZE_ARCMIN,
  GALAXY_SURVEY_CATALOGS,
  QUASAR_SURVEY_CATALOG,
  SPATIAL_TIER,
  STAR_TYPE,
} from "../constants/catalog.constants.js";

/**
 * The rule that sorts every catalogue row into one of the three spatial
 * tiers. It is the single definition used by the builder (to fill the three
 * R-trees) and by the DAO (to rank survey galaxies), so the two cannot drift.
 */

/**
 * @typedef {Object} TierInput
 * @property {string | null} [catalog] - Catalogue tag
 * @property {string | null} [type] - Object type code
 * @property {number | null} [magnitude] - Apparent magnitude
 * @property {string | null} [magBand] - Band of the magnitude
 * @property {number | null} [sizeArcmin] - Major axis in arcminutes
 */

/**
 * Brings a galaxy magnitude onto the B scale so magnitudes measured in
 * different bands can be compared: `B` as is, `V` + 0.8, `I` + 1.8, `K` + 3.5,
 * `W1` + 4.0. A magnitude in any other band, or with no band recorded, is
 * returned as is.
 *
 * @param {number | null | undefined} magnitude
 * @param {string | null | undefined} band
 * @returns {number | null} B-equivalent magnitude, or null when there is no magnitude
 */
export function bEquivalentMagnitude(magnitude, band) {
  if (magnitude == null || !Number.isFinite(magnitude)) return null;
  return magnitude + (B_EQUIVALENT_OFFSETS[band] ?? 0);
}

/**
 * Decides which spatial tier a catalogue row belongs to:
 *
 * - a stellar row goes to the star tier, whatever its catalogue;
 * - a survey galaxy (HyperLEDA, GLADE+) is bright when it is at least 0.5
 *   arcmin across or its B-equivalent magnitude is 15.5 or brighter, else faint;
 * - a survey quasar (Milliquas) is bright at magnitude 16 or brighter, else faint;
 * - every other deep-sky row (Messier, NGC/IC, nebulae, clusters...) is bright.
 *
 * @param {TierInput} row
 * @returns {string} One of the {@link SPATIAL_TIER} values
 */
export function spatialTier({ catalog, type, magnitude, magBand, sizeArcmin }) {
  if (type === STAR_TYPE) return SPATIAL_TIER.STARS;
  if (GALAXY_SURVEY_CATALOGS.includes(catalog)) {
    const bMagnitude = bEquivalentMagnitude(magnitude, magBand);
    const isLarge = sizeArcmin != null && sizeArcmin >= BRIGHT_TIER_MIN_GALAXY_SIZE_ARCMIN;
    const isBright = bMagnitude !== null && bMagnitude <= BRIGHT_TIER_MAX_GALAXY_B_MAGNITUDE;
    return isLarge || isBright ? SPATIAL_TIER.DSO_BRIGHT : SPATIAL_TIER.DSO_FAINT;
  }
  if (catalog === QUASAR_SURVEY_CATALOG) {
    return magnitude != null && magnitude <= BRIGHT_TIER_MAX_QUASAR_MAGNITUDE
      ? SPATIAL_TIER.DSO_BRIGHT
      : SPATIAL_TIER.DSO_FAINT;
  }
  return SPATIAL_TIER.DSO_BRIGHT;
}
