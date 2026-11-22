/**
 * Shared constants for celestial catalog processing.
 */

/**
 * Set of SIMBAD/local object type codes that represent stars (as opposed to DSOs).
 * Used for deduplication and merge logic.
 */
export const STAR_TYPES = new Set([
  "*",
  "**",
  "V*",
  "Ce*",
  "RR*",
  "LP*",
  "Mi*",
  "WR*",
  "C*",
  "Be*",
  "HB*",
  "WD*",
  "No*",
  "SN*",
  "Star",
]);

/**
 * Accuracy/label priority for local star catalog sources — higher value wins
 * when two entries are the same star. Named (proper IAU name) beats HD-numbered
 * Hipparcos/Tycho, which beat anonymous Gaia survey stars. Gaia is lowest
 * because it contains essentially every bright star too, so it duplicates the
 * HD/named entries we already have with a friendlier label.
 */
export const CATALOG_PRIORITY = Object.freeze({ Named: 4, HIP: 3, TYC: 2, Gaia: 1 });

/**
 * Label priority across ALL catalogs (stars + DSOs), used when coincident
 * objects are merged into one annotation to pick which name shows by default.
 * Higher wins. Proper names and canonical DSO designations (Messier, NGC/IC,
 * Caldwell) outrank survey/anonymous catalog IDs (PGC, Milliquas, Gaia).
 * Catalogs not listed default to 0.
 */
export const CATALOG_LABEL_PRIORITY = Object.freeze({
  Named: 100,
  M: 90,
  "NGC/IC": 80,
  C: 75,
  Sh2: 60,
  LBN: 55,
  LDN: 55,
  Barnard: 55,
  ACO: 50,
  OCL: 50,
  Neb: 45,
  HIP: 30,
  TYC: 20,
  MILLIQUAS: 15,
  PGC: 12,
  Gaia: 5,
});

/**
 * Spatial match threshold for star deduplication: 30 arcseconds expressed in degrees.
 */
export const MATCH_DEG = 30 / 3600;

/**
 * Tighter threshold (5 arcseconds) for collapsing two star entries that are
 * literally the same star across catalogs (e.g. an HD star and its Gaia twin
 * sit <1 arcsec apart). Kept tight so genuinely separate close stars are not
 * merged away.
 */
export const STAR_COINCIDENCE_DEG = 5 / 3600;

/**
 * Floor radius (10 arcseconds) within which two DIFFERENT-catalogue, same-kind
 * DSOs are treated as the same object even when neither carries a size — covers
 * catalogue position jitter for sizeless/point sources.
 */
export const DSO_MERGE_BASE_DEG = 10 / 3600;

/**
 * Additional, size-aware merge allowance for extended DSOs: two same-kind,
 * different-catalogue designations also merge when within this fraction of the
 * SMALLER object's angular diameter. A large galaxy's catalogue rows can sit
 * several arcsec apart (e.g. M 81's NGC vs PGC centres are 6.3″ apart); using
 * the smaller size stops a big galaxy from swallowing a small distinct
 * neighbour.
 */
export const DSO_MERGE_SIZE_FRACTION = 0.25;

/** Catalog code of the OpenNGC rows (NGC and IC objects). */
export const OPEN_NGC_CATALOG = "NGC/IC";

/** Catalog code of the Messier cross-reference rows. */
export const MESSIER_CATALOG = "M";

/**
 * Catalog code of the bulk galaxy survey rows (HyperLEDA / PGC). A wide field
 * holds thousands of them, so they are queried as their own ranked, capped
 * class instead of sharing a budget with the showpiece catalogues.
 */
export const GALAXY_SURVEY_CATALOG = "PGC";

/**
 * Catalog code of the bulk quasar survey rows (Milliquas). Like the PGC rows
 * they are queried as their own ranked, capped class.
 */
export const QUASAR_SURVEY_CATALOG = "MILLIQUAS";

/**
 * Safety cap on "showpiece" deep-sky rows returned from the local catalog for
 * a single field: every non-star row outside the two bulk survey catalogues
 * (Messier, NGC/IC, Caldwell, Sharpless, LBN, LDN, Barnard, Abell, open and
 * globular clusters, named nebulae). These are the targets people actually
 * photograph, so they must never be crowded out by survey rows: they have
 * their own budget, and it is set far above what a real field holds (the
 * whole class is only a few tens of thousands of rows across the entire sky).
 * It exists purely to bound the response if the catalogue ever grows. When it
 * does bite, the largest (then brightest) objects are kept.
 */
export const SHOWPIECE_RESULT_CAP = 5000;

/**
 * Maximum number of PGC survey galaxies returned from the local catalog for a
 * single field. A wide field holds thousands of them, far more than can be
 * drawn or read, so they are ranked largest first and trimmed from the small
 * end: the galaxies big enough to be seen in the frame survive. Angular size
 * is the only ranking signal because PGC rows carry no magnitude.
 */
export const GALAXY_RESULT_CAP = 1500;

/**
 * Maximum number of Milliquas quasars returned from the local catalog for a
 * single field. Quasars are point-like, extremely numerous and rarely the
 * subject of a photo, so they get a small budget (brightest first) that keeps
 * them available as a curiosity without displacing galaxies.
 */
export const QUASAR_RESULT_CAP = 300;

/**
 * Maximum number of stars returned from the local catalog for a single
 * field. Stars are returned brightest-first, so the cap keeps the densest
 * Gaia regions from overwhelming the response without dropping the stars a
 * viewer actually notices. Tuned up for deep-field use, where users want
 * faint field stars rendered around their targets.
 */
export const STAR_RESULT_CAP = 2500;

/**
 * Field-size-aware faint-magnitude cutoff for stars. A very wide field would
 * pull in an unmanageable number of faint Gaia stars, so the widest fields
 * still trim to brighter stars; narrow and medium fields (the deep-field case)
 * keep faint stars down to the catalog's G≤15 floor. Entries are evaluated in
 * order; the first whose `maxRadiusDeg` is at least the search radius wins.
 * The final entry is the catch-all for the widest fields.
 *
 * Radius here is the half-diagonal of the frame (see field-radius.util.js):
 *   narrow (≲0.5°, long focal length) → faint stars (mag ≤ 15)
 *   medium (≲3°)                      → faint stars (mag ≤ 15)
 *   wide   (>3°, short focal length)  → moderately faint (mag ≤ 12)
 *
 * NOTE: this cutoff only ever trims anonymous field STARS. Deep-sky objects
 * (galaxies, quasars, nebulae, clusters) are never subject to it. They are
 * bounded only by their own per-class caps (SHOWPIECE_RESULT_CAP,
 * GALAXY_RESULT_CAP, QUASAR_RESULT_CAP).
 */
export const STAR_MAGNITUDE_CUTOFFS = Object.freeze([
  Object.freeze({ maxRadiusDeg: 0.5, magnitude: 15 }),
  Object.freeze({ maxRadiusDeg: 3.0, magnitude: 15 }),
  Object.freeze({ maxRadiusDeg: Infinity, magnitude: 12 }),
]);

/**
 * SIMBAD TAP row cap. Raised from the original 500 so the deep field returns
 * a richer object list; SIMBAD remains the secondary source behind the local
 * catalog after the deep-catalog ingest.
 */
export const SIMBAD_RESULT_CAP = 1500;

/**
 * Data columns of the `objects` table in its original shape (the `id` primary
 * key comes first and is assigned by SQLite). Every catalogue file has them.
 */
export const CATALOG_BASE_COLUMNS = Object.freeze([
  "catalog",
  "entryId",
  "name",
  "commonName",
  "type",
  "ra",
  "dec",
  "magnitude",
  "sizeArcmin",
]);

/**
 * Columns of the `objects` table that later catalogue builds added to the
 * original ten, with their SQL types. All are nullable. The builder adds the
 * missing ones with `ALTER TABLE` so an existing database upgrades in place,
 * and the DAO selects each one only when the catalogue file has it.
 *
 * - `distanceLy`: light-travel distance in light-years.
 * - `altName`: second designation of the same row (the PGC number of a galaxy
 *   listed under its UGC name, or the survey name of one listed under its PGC number).
 * - `magBand`: band of `magnitude`; NULL means the catalogue's default band.
 * - `distanceMethod`: how `distanceLy` was obtained (see {@link DISTANCE_METHOD}).
 * - `redshift`: heliocentric redshift z.
 * - `morphType`: galaxy morphology (for example "SABc").
 * - `axisRatio`: minor / major axis ratio, 0 to 1.
 * - `positionAngle`: major axis position angle, degrees east of north.
 * - `flags`: bit mask of {@link CATALOG_FLAG} values.
 */
export const CATALOG_EXTENSION_COLUMNS = Object.freeze([
  Object.freeze({ name: "distanceLy", sqlType: "REAL" }),
  Object.freeze({ name: "altName", sqlType: "TEXT" }),
  Object.freeze({ name: "magBand", sqlType: "TEXT" }),
  Object.freeze({ name: "distanceMethod", sqlType: "TEXT" }),
  Object.freeze({ name: "redshift", sqlType: "REAL" }),
  Object.freeze({ name: "morphType", sqlType: "TEXT" }),
  Object.freeze({ name: "axisRatio", sqlType: "REAL" }),
  Object.freeze({ name: "positionAngle", sqlType: "REAL" }),
  Object.freeze({ name: "flags", sqlType: "INTEGER" }),
]);

/**
 * Bits of the `objects.flags` column.
 */
export const CATALOG_FLAG = Object.freeze({
  /** The source could not rule out that the row is a star (possible star). */
  UNVERIFIED: 1,
  /** `distanceLy` was copied from another catalogue's row of the same object. */
  DISTANCE_FROM_OTHER_ROW: 2,
});

/**
 * Values of the `objects.distanceMethod` column: how a distance was obtained.
 */
export const DISTANCE_METHOD = Object.freeze({
  PARALLAX: "parallax",
  REDSHIFT: "redshift",
  PHOTOMETRIC_REDSHIFT: "photometric-redshift",
  STANDARD_CANDLE: "standard-candle",
  LITERATURE: "literature",
  ESTIMATED: "estimated",
});

/**
 * Values of the `objects.magBand` column: the photometric band of a magnitude.
 * `M10` is the Abell catalogue's magnitude of the tenth brightest cluster member.
 */
export const MAGNITUDE_BAND = Object.freeze({
  V: "V",
  B: "B",
  G: "G",
  R: "R",
  I: "I",
  K: "K",
  W1: "W1",
  M10: "m10",
});
