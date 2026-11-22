import { LocalCatalogDao } from "../dao/local-catalog.dao.js";
import { CatalogObject } from "../models/solve.model.js";
import { CatalogError } from "../models/errors.model.js";
import { raSeparationDeg } from "../utils/catalog-query.util.js";
import { isBareNgcIcId } from "../utils/designation-key.util.js";
import {
  resolveDistanceMethod,
  resolveMagnitudeBand,
} from "../utils/catalog-row.util.js";

/** Regex used to normalise OpenNGC compact names (e.g. NGC2023 → NGC 2023, IC0434 → IC 434). */
const NAME_NORMALISE_RE = /^(NGC|IC)0*(\d+)$/;

/**
 * Finds celestial objects within a given radius of the given coordinates using a
 * two-step conical search: a fast bounding-box SQL pre-filter followed by an
 * accurate spherical distance check.
 *
 * When `localCatalogDao` is `null` (local catalog not configured), returns an
 * empty array gracefully so the caller can fall back to remote catalog data.
 *
 * @param {LocalCatalogDao | null} localCatalogDao - DAO instance for the local catalog,
 *   or null if the local catalog is not configured
 * @param {Object} params - Search parameters
 * @param {number} params.ra - Right Ascension of the search center (degrees)
 * @param {number} params.dec - Declination of the search center (degrees)
 * @param {number} params.radiusDeg - Search radius in degrees
 * @param {string[]} [params.types=[]] - Object type codes to additionally include
 * @param {Object} params.log - Fastify-compatible structured logger
 * @returns {Promise<CatalogObject[]>} Matching celestial objects, or an empty array if the
 *   local catalog is unavailable
 */
export async function findObjectsInRadius(
  localCatalogDao,
  { ra, dec, radiusDeg, types = [], log },
) {
  if (!localCatalogDao) {
    log.info("Local catalog DAO not configured — skipping local catalog query.");
    return [];
  }

  const cosDec = Math.cos((dec * Math.PI) / 180.0);

  let candidates;
  try {
    candidates = localCatalogDao.queryObjectsInRegion({
      ra,
      dec,
      radiusDeg,
      types,
    });
  } catch (err) {
    // Wrap DAO errors in CatalogError with rich detail so analytics can
    // record exactly why the local catalog returned nothing (missing
    // column after a bad migration, locked DB, etc.) without leaving the
    // operator to grep logs.
    throw new CatalogError(
      "local",
      `Local catalog query failed: ${err.message}`,
      {
        status: "error",
        error_class: err.constructor?.name ?? "Error",
        error_message: err.message,
        params: { ra, dec, radiusDeg, types },
      },
    );
  }

  // Refine with accurate spherical distance check (conical). RA separation is
  // computed across the 0/360° seam so a field straddling it is not truncated.
  return candidates
    .filter((obj) => {
      const dRA = raSeparationDeg(obj.ra, ra) * cosDec;
      const dDec = obj.dec - dec;
      return dRA * dRA + dDec * dDec <= radiusDeg * radiusDeg;
    })
    .map((obj) => {
      // Normalise OpenNGC syntax: IC0434 → IC 434, NGC2023 → NGC 2023
      let cleanName = obj.name;
      if (cleanName && NAME_NORMALISE_RE.test(cleanName)) {
        cleanName = cleanName.replace(NAME_NORMALISE_RE, "$1 $2");
      }
      return new CatalogObject(
        cleanName,
        obj.type,
        obj.ra,
        obj.dec,
        obj.magnitude ?? null,
        "local",
        obj.catalog,
        obj.entryId,
        // A catalogue id is not a common name (see isBareNgcIcId): drop it so the
        // best designation (for example "M 101") leads the label instead.
        isBareNgcIcId(obj.commonName) ? null : obj.commonName,
        obj.sizeArcmin ?? null,
        undefined, // aliases (assembled later by the merge)
        undefined, // categories (assembled later by the merge)
        obj.distanceLy ?? null,
        {
          // The band and the method are only stored where the catalogue does
          // not already imply them (see catalog-row.util.js).
          magnitudeBand: resolveMagnitudeBand(obj),
          distanceMethod: resolveDistanceMethod(obj),
          redshift: obj.redshift ?? null,
          morphType: obj.morphType ?? null,
          altName: obj.altName ?? null,
          axisRatio: obj.axisRatio ?? null,
          positionAngle: obj.positionAngle ?? null,
          flags: obj.flags ?? null,
        },
      );
    });
}
