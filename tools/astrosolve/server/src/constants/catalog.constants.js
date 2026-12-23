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
  SNR: 58,
  PN: 58,
  vdB: 55,
  ACO: 50,
  HCG: 50,
  OCL: 50,
  GCL: 50,
  Neb: 45,
  Arp: 40,
  HIP: 30,
  TYC: 20,
  MILLIQUAS: 15,
  PGC: 12,
  GLADE: 6,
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

/** Type literal the local catalogue uses for every stellar row. */
export const STAR_TYPE = "Star";

/** Catalog code of the HyperLEDA galaxy rows (the Principal Galaxies Catalogue). */
export const HYPERLEDA_CATALOG = "PGC";

/** Catalog code of the GLADE+ deep galaxy rows (galaxies HyperLEDA does not list). */
export const GLADE_CATALOG = "GLADE";

/**
 * Catalog codes of the bulk galaxy survey rows. A wide field holds thousands
 * of them, so they are queried as their own ranked, capped class instead of
 * sharing a budget with the showpiece catalogues.
 */
export const GALAXY_SURVEY_CATALOGS = Object.freeze([HYPERLEDA_CATALOG, GLADE_CATALOG]);

/**
 * Catalog code of the bulk quasar survey rows (Milliquas). Like the survey
 * galaxies they are queried as their own ranked, capped class.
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
 * Maximum number of survey galaxies (HyperLEDA and GLADE+ together) returned
 * from the local catalog for a single field. A wide field holds thousands of
 * them, far more than can be drawn or read, so they are ranked and trimmed
 * from the far end. In the tiered catalogue layout the ranking is brightest
 * first on the B scale, then largest, so the galaxies that actually show in
 * the frame survive. A legacy catalogue ranks largest first, because its PGC
 * rows carry no magnitude.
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
  /**
   * The source listed a redshift that was not believed, so the row has neither
   * a redshift nor a redshift distance: it implied an impossible luminosity,
   * or it was very high and the row has no magnitude to check it against.
   */
  REDSHIFT_REJECTED: 4,
  /**
   * The source is not sure what the object is (HyperLEDA object type `?`). It
   * is loaded as a galaxy because it has a magnitude or a size, and many such
   * rows are real, well visible dwarf galaxies.
   */
  NATURE_UNCERTAIN: 8,
});

/**
 * Brightest absolute magnitude (B scale) a galaxy can plausibly have. The most
 * luminous cluster galaxies reach about -24; a row whose own magnitude and
 * redshift distance imply more than this carries a wrong redshift.
 */
export const MAX_GALAXY_LUMINOSITY_B_MAGNITUDE = -25.0;

/**
 * Highest redshift believed for a galaxy that has no magnitude at all. Beyond
 * it the redshift cannot be checked against the galaxy's brightness, and the
 * bad ones (bright survey galaxies with a misidentified line) sit exactly there.
 */
export const MAX_UNVERIFIED_GALAXY_REDSHIFT = 1.0;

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

/**
 * The three spatial tiers the catalogue is indexed in. Every row with a
 * position sits in exactly one:
 *
 * - `STARS`: every stellar row;
 * - `DSO_BRIGHT`: the deep-sky rows worth showing in a field of any width;
 * - `DSO_FAINT`: the faint survey galaxies and quasars, which only matter in
 *   a narrow field and would otherwise cost a wide one seconds to read.
 */
export const SPATIAL_TIER = Object.freeze({
  STARS: "stars",
  DSO_BRIGHT: "dso_bright",
  DSO_FAINT: "dso_faint",
});

/** R-tree table of each spatial tier (columns: id, minRA, maxRA, minDec, maxDec). */
export const SPATIAL_TIER_TABLES = Object.freeze({
  [SPATIAL_TIER.STARS]: "rtree_stars",
  [SPATIAL_TIER.DSO_BRIGHT]: "rtree_dso_bright",
  [SPATIAL_TIER.DSO_FAINT]: "rtree_dso_faint",
});

/** The single R-tree of the old catalogue layout, replaced by the three tiers. */
export const LEGACY_SPATIAL_TABLE = "objects_rtree";

/** A survey galaxy at least this large (arcminutes) is in the bright tier. */
export const BRIGHT_TIER_MIN_GALAXY_SIZE_ARCMIN = 0.5;

/** A survey galaxy at least this bright (B-equivalent magnitude) is in the bright tier. */
export const BRIGHT_TIER_MAX_GALAXY_B_MAGNITUDE = 15.5;

/** A survey quasar at least this bright (its own magnitude) is in the bright tier. */
export const BRIGHT_TIER_MAX_QUASAR_MAGNITUDE = 16;

/**
 * Widest search radius (degrees) for which the faint tier is read. Beyond it
 * a field is too wide to show a 17th magnitude galaxy anyway.
 */
export const FAINT_TIER_MAX_RADIUS_DEG = 2.5;

/**
 * Offsets that bring a galaxy magnitude of another band onto the B scale, so
 * survey galaxies measured in different bands can be compared: a typical
 * galaxy is 0.8 mag fainter in B than in V, 1.8 than in I, 3.5 than in K and
 * 4.0 than in W1.
 */
export const B_EQUIVALENT_OFFSETS = Object.freeze({
  [MAGNITUDE_BAND.B]: 0,
  [MAGNITUDE_BAND.V]: 0.8,
  [MAGNITUDE_BAND.I]: 1.8,
  [MAGNITUDE_BAND.K]: 3.5,
  [MAGNITUDE_BAND.W1]: 4.0,
});

/**
 * Band of a magnitude whose row records none (`magBand` is NULL): the band
 * the catalogue publishes its magnitudes in. A catalogue that is not listed
 * has no default, so its magnitudes are reported without a band.
 */
export const CATALOG_DEFAULT_MAGNITUDE_BAND = Object.freeze({
  Gaia: MAGNITUDE_BAND.G,
  HIP: MAGNITUDE_BAND.V,
  TYC: MAGNITUDE_BAND.V,
  Named: MAGNITUDE_BAND.V,
  [OPEN_NGC_CATALOG]: MAGNITUDE_BAND.V,
  [MESSIER_CATALOG]: MAGNITUDE_BAND.V,
  [QUASAR_SURVEY_CATALOG]: MAGNITUDE_BAND.R,
  ACO: MAGNITUDE_BAND.M10,
});
