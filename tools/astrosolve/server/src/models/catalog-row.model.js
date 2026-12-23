/**
 * Shape of one row of the catalogue's `objects` table as the builder writes
 * it. Every column is present on a row; a value the source does not have is
 * null. The `id` primary key is assigned by SQLite.
 *
 * @typedef {Object} CatalogRow
 * @property {string} catalog - Catalogue tag (for example "PGC")
 * @property {string} entryId - Catalogue-specific entry id
 * @property {string} name - Primary designation
 * @property {string | null} commonName - Popular name, when the object has one
 * @property {string} type - Object type code (for example "G", "QSO", "Star")
 * @property {number} ra - Right ascension, degrees
 * @property {number} dec - Declination, degrees
 * @property {number | null} magnitude - Apparent magnitude
 * @property {number | null} sizeArcmin - Major axis in arcminutes
 * @property {number | null} distanceLy - Light-travel distance in light-years
 * @property {string | null} altName - Second designation of the same row
 * @property {string | null} magBand - Band of `magnitude`; null means the catalogue default
 * @property {string | null} distanceMethod - How `distanceLy` was obtained
 * @property {number | null} redshift - Heliocentric redshift z
 * @property {string | null} morphType - Galaxy morphology (for example "SABc")
 * @property {number | null} axisRatio - Minor / major axis ratio, 0 to 1
 * @property {number | null} positionAngle - Major axis position angle, degrees east of north
 * @property {number | null} flags - Bit mask of CATALOG_FLAG values
 */

export {};
