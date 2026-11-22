/**
 * Domain model classes and JSDoc type definitions for the Astrosolve domain.
 *
 * These classes are the primary contract between the service layer and the
 * route layer. The JSDoc `@typedef` annotations are retained for IDE support.
 */

/** @typedef {import("./wcs-solution.model.js").ImagePosition} ImagePosition */
/** @typedef {import("./image-measure.model.js").ObjectVisibility} ObjectVisibility */

/**
 * Metadata produced by the Astrometry.net plate-solve step.
 */
export class SolveMetadata {
  /**
   * @param {number} ra - Right Ascension of the image center in degrees
   * @param {number} dec - Declination of the image center in degrees
   * @param {number | null} scale - Image scale derived from the CD matrix (degrees/pixel)
   * @param {string} wcs - Raw WCS FITS header string produced by solve-field
   * @param {number} radius_searched - Catalog search radius in degrees
   */
  constructor(ra, dec, scale, wcs, radius_searched) {
    this.ra = ra;
    this.dec = dec;
    this.scale = scale;
    this.wcs = wcs;
    this.radius_searched = radius_searched;
  }
}

/**
 * One designation contributing to a merged celestial object — i.e. how a
 * single sky position is identified across catalogs (e.g. the same star as
 * "Navi", "HD 5394", and "Gaia DR3 ...").
 *
 * @typedef {Object} ObjectAlias
 * @property {string} name - The designation/name from this catalog
 * @property {string} type - Object type code for this entry
 * @property {number | null} magnitude - Magnitude from this entry (null if unknown)
 * @property {'local' | 'simbad'} source - Which service provided it
 * @property {string} [catalog] - Catalog tag (e.g. "Named", "PGC", "Gaia")
 */

/**
 * The measured details of a catalogue object beyond its position, magnitude
 * and size. The first four are part of the API response; the last four stay
 * on the server (see {@link CatalogObject#toJSON}).
 *
 * @typedef {Object} CatalogObjectDetails
 * @property {string | null} [magnitudeBand] - Band of `magnitude` ("V", "B", "G", "R", "I",
 *   "K", "W1" or "m10"); null when there is no magnitude or the band is unknown
 * @property {string | null} [distanceMethod] - How `distanceLy` was obtained ("parallax",
 *   "redshift", "photometric-redshift", "standard-candle", "literature" or "estimated")
 * @property {number | null} [redshift] - Heliocentric redshift z
 * @property {string | null} [morphType] - Galaxy morphology (for example "SABc")
 * @property {string | null} [altName] - Second designation of the same catalogue row;
 *   server side, it reaches the response through the alias list
 * @property {number | null} [axisRatio] - Minor / major axis ratio, 0 to 1 (server side)
 * @property {number | null} [positionAngle] - Major axis position angle, degrees east of
 *   north (server side)
 * @property {number | null} [flags] - Bit mask of CATALOG_FLAG values (server side)
 */

/**
 * A single celestial object returned by a catalog query (local or SIMBAD).
 *
 * After merging, an object may represent several coincident catalog entries:
 * `aliases` lists every contributing designation and `categories` the distinct
 * human-readable type labels, so the UI can let the user pick which name to
 * show and see what the object is.
 */
export class CatalogObject {
  /**
   * @param {string} name - Primary identifier (e.g. "NGC 224", "Sirius")
   * @param {string} type - SIMBAD object type code (e.g. "*", "G", "PN")
   * @param {number} ra - Right Ascension in degrees
   * @param {number} dec - Declination in degrees
   * @param {number | null} magnitude - Apparent magnitude (null if unknown), in the band
   *   given by `details.magnitudeBand`
   * @param {'local' | 'simbad'} source - Which catalog provided this record
   * @param {string} [catalog] - Local catalog name (e.g. "Named", "HIP", "TYC")
   * @param {string} [entryId] - Catalog-specific entry ID
   * @param {string} [commonName] - Human-readable common name if available
   * @param {number | null} [sizeArcmin] - Angular size in arcminutes if known
   * @param {ObjectAlias[]} [aliases] - All coincident designations (incl. this one)
   * @param {string[]} [categories] - Distinct human-readable category labels
   * @param {number | null} [distanceLy] - Light-travel distance in light-years if known
   * @param {CatalogObjectDetails} [details] - Band, distance method, redshift, morphology
   *   and the server-side shape fields; every one defaults to null
   */
  constructor(
    name,
    type,
    ra,
    dec,
    magnitude,
    source,
    catalog,
    entryId,
    commonName,
    sizeArcmin,
    aliases,
    categories,
    distanceLy,
    details = {},
  ) {
    this.name = name;
    this.type = type;
    this.ra = ra;
    this.dec = dec;
    this.magnitude = magnitude;
    this.source = source;
    this.catalog = catalog;
    this.entryId = entryId;
    this.commonName = commonName;
    this.sizeArcmin = sizeArcmin;
    this.aliases = aliases;
    this.categories = categories;
    this.distanceLy = distanceLy;
    this.magnitudeBand = details.magnitudeBand ?? null;
    this.distanceMethod = details.distanceMethod ?? null;
    this.redshift = details.redshift ?? null;
    this.morphType = details.morphType ?? null;
    this.altName = details.altName ?? null;
    this.axisRatio = details.axisRatio ?? null;
    this.positionAngle = details.positionAngle ?? null;
    this.flags = details.flags ?? null;
  }

  /**
   * A copy of this object that also carries what the solved picture says
   * about it. The solve service calls this for every object it returns, so
   * both fields are part of each object of the API response.
   *
   * @param {ImagePosition | null} position - Where the object sits in the
   *   picture, as fractions of its width and height; null when the plate
   *   solution could not be read
   * @param {ObjectVisibility | null} visibility - Verdict of the image
   *   measurement; null when the object was not measured
   * @returns {CatalogObject} A new object; this one is left unchanged
   */
  withImageData(position, visibility) {
    return Object.assign(Object.create(CatalogObject.prototype), this, {
      position,
      visibility,
    });
  }

  /**
   * The object as it is sent in the API response: every field except the ones
   * that stay on the server. `altName` is already part of `aliases`, and
   * `axisRatio`, `positionAngle` and `flags` are kept for the solve service
   * (which measures the image with them) until the API exposes them.
   *
   * @returns {Object} The public fields of this object
   */
  toJSON() {
    const { altName, axisRatio, positionAngle, flags, ...publicFields } = this;
    return publicFields;
  }
}

/**
 * The aggregated result returned by `processSolveRequest`.
 */
export class SolveResult {
  /**
   * @param {SolveMetadata} metadata - Astrometric solution metadata
   * @param {CatalogObject[]} objects - Merged list of celestial objects in the field
   * @param {string[]} warnings - Non-fatal warnings (e.g. SIMBAD unavailable)
   */
  constructor(metadata, objects, warnings) {
    this.metadata = metadata;
    this.objects = objects;
    this.warnings = warnings;
  }
}
