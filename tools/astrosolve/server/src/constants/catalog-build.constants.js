/**
 * Constants for the offline catalogue builder (`scripts/data/`): the versioned
 * progress keys, the minimum row count each source must deliver, the mirror
 * endpoints of the remote services, and the request tuning values.
 *
 * They live under `src/` so the pure builder helpers in `src/utils/` (and
 * their tests) can share them with the builder modules.
 */

/** Catalogue database path, relative to the server package root. */
export const DEFAULT_CATALOG_DB_PATH = "data/local-catalog/celestial.sqlite";

/** Download cache directory, relative to the server package root (git-ignored). */
export const DEFAULT_CATALOG_CACHE_DIR = "data/local-catalog/cache";

/**
 * Versioned `load_progress` keys of the sources whose loader has been
 * rewritten. A key carries a version suffix so a changed loader runs again on
 * an existing database, while every source whose key is unchanged (above all
 * the Gaia sweep) is skipped.
 */
export const CATALOG_SOURCE_KEYS = Object.freeze({
  /** HyperLEDA galaxies read from the live `meandata` table. */
  hyperLeda: "hyperleda_v2",
  /** OpenNGC and Messier galaxy rows filled from their HyperLEDA row. */
  ngcFromHyperLeda: "ngc_from_hyperleda_v1",
  /** Milliquas quasars with their redshift. */
  milliquas: "milliquas_v2",
  /** The spatial indexes, rebuilt after any source changed the objects. */
  spatialIndexes: "spatial_indexes_v1",
});

/**
 * Progress keys of earlier loader versions, by the versioned key that replaces
 * them. They are removed in the same transaction that records the new key.
 */
export const SUPERSEDED_SOURCE_KEYS = Object.freeze({
  [CATALOG_SOURCE_KEYS.hyperLeda]: Object.freeze(["hyperleda"]),
  [CATALOG_SOURCE_KEYS.milliquas]: Object.freeze(["milliquas"]),
});

/**
 * Fewest rows a source may deliver and still be recorded as loaded. A source
 * that returns fewer fails its step loudly and is retried on the next run, so
 * a truncated download or an error page can never pass for a full catalogue.
 * The legacy sources sit a few percent under the counts of the last full
 * build; a source that is not listed only has to return one row. For the
 * cross-fill of the OpenNGC and Messier galaxies the count is the number of
 * rows that found their HyperLEDA galaxy, whether or not anything was missing.
 */
export const CATALOG_SOURCE_MIN_ROWS = Object.freeze({
  openngc: 13_000,
  sh2: 300,
  aco: 2_500,
  hip: 95_000,
  tyc: 100_000,
  named: 400,
  special_dso: 2,
  nebula_lbn: 1_000,
  nebula_ldn: 1_700,
  nebula_barnard: 340,
  clusters: 2_900,
  globulars: 40,
  [CATALOG_SOURCE_KEYS.hyperLeda]: 3_300_000,
  [CATALOG_SOURCE_KEYS.ngcFromHyperLeda]: 8_000,
  [CATALOG_SOURCE_KEYS.milliquas]: 900_000,
});

/** Row minimum of a source that has no entry in {@link CATALOG_SOURCE_MIN_ROWS}. */
export const DEFAULT_SOURCE_MIN_ROWS = 1;

/**
 * VizieR `asu-tsv` endpoints, primary first. The CDS Strasbourg hosts have
 * been unreachable for long stretches, so the CfA mirror is always tried next.
 */
export const VIZIER_TSV_ENDPOINTS = Object.freeze([
  "https://vizier.cds.unistra.fr/viz-bin/asu-tsv",
  "https://vizier.cfa.harvard.edu/viz-bin/asu-tsv",
]);

/** SIMBAD TAP sync endpoints, primary (CDS Strasbourg) first, then the CfA mirror. */
export const SIMBAD_TAP_ENDPOINTS = Object.freeze([
  "http://simbad.u-strasbg.fr/simbad/sim-tap/sync",
  "https://simbad.cfa.harvard.edu/simbad/sim-tap/sync",
]);

/**
 * How many times the whole mirror list is tried before a fetch gives up. Each
 * round tries every endpoint once, the one that last worked first.
 */
export const MIRROR_FETCH_ROUNDS = 3;

/** Pause before the next round of mirror attempts, multiplied by the round number. */
export const MIRROR_FETCH_BACKOFF_MS = 5_000;

/**
 * Socket idle timeout of one VizieR request. Kept well under the old five
 * minutes so a dead primary costs two minutes once, not a quarter of an hour.
 */
export const VIZIER_REQUEST_TIMEOUT_MS = 120_000;

/** Socket idle timeout of one SIMBAD TAP batch request. */
export const SIMBAD_REQUEST_TIMEOUT_MS = 120_000;

/**
 * Page cache of the builder's SQLite connection, in KiB (a negative
 * `PRAGMA cache_size`). The default of about 2 MB makes every insert into a
 * 38 million row table wait on the disk for an index page.
 */
export const BUILD_PAGE_CACHE_KIB = 1_048_576;

/** Suffix of a cache file that is still being written. */
export const CACHE_PART_SUFFIX = ".part";

/**
 * The HyperLEDA `meandata` query the galaxy loader runs once per declination
 * band. The response of each band is kept in the cache as
 * `hyperleda/dec_<lo>.csv`.
 */
export const HYPERLEDA_QUERY = Object.freeze({
  /** CGI endpoint of the HyperLEDA SQL interface. */
  url: "http://atlas.obs-hp.fr/hyperleda/fG.cgi",
  /** Fixed request parameters (table, output style, CSV with a comma separator). */
  params: Object.freeze({
    n: "meandata",
    c: "o",
    of: "1,leda,simbad",
    nra: "l",
    nakd: "1",
    ob: "",
    a: "csv[,]",
  }),
  /** Fields requested for every galaxy, in this order. */
  fields: Object.freeze([
    "pgc", "objname", "objtype", "al2000", "de2000", "type", "t", "logd25",
    "logr25", "pa", "bt", "vt", "it", "kt", "v", "modbest", "mod0", "modz",
  ]),
  /** Field list of the row count query that verifies a fresh download. */
  countField: "count(*)",
  /** Object types asked for: galaxies plus the multiple-system group ids. */
  objectTypeFilter: "objtype in ('G','M2','M3','MG','MC')",
  /** Height of one declination band in degrees. */
  bandDeg: 2,
  /** Cache sub-directory of the band files. */
  cacheDir: "hyperleda",
  /** Attempts at downloading and verifying one band before the step fails. */
  maxAttempts: 4,
  /** Pause before the next attempt, multiplied by the attempt number. */
  backoffMs: 5_000,
  /** Socket idle timeout of one request. */
  timeoutMs: 300_000,
});

/** The only HyperLEDA `objtype` that is stored: a single galaxy. */
export const HYPERLEDA_GALAXY_TYPE = "G";

/**
 * Columns the galaxy cross-fill reads on the HyperLEDA row and may set on the
 * OpenNGC or Messier row of the same galaxy.
 */
export const GALAXY_CROSS_FILL_COLUMNS = Object.freeze([
  "magnitude",
  "magBand",
  "distanceLy",
  "distanceMethod",
  "redshift",
  "morphType",
  "axisRatio",
  "positionAngle",
  "flags",
]);

/**
 * The Milliquas (Million Quasars, Flesch 2023) table on VizieR and the
 * columns the quasar loader reads, in this order. `z` is the redshift from
 * the literature, or an estimate where none has been measured.
 */
export const MILLIQUAS_SOURCE = Object.freeze({
  /** VizieR table id. */
  table: "VII/294/catalog",
  /** Requested columns: position, name, red magnitude, redshift. */
  columns: "_RAJ2000,_DEJ2000,Name,Rmag,z",
  /** Row cap of the request, well above the table's one million rows. */
  maxRows: 4_000_000,
  /** Cache file of the downloaded table, relative to the cache directory. */
  cacheFile: "milliquas/VII_294_catalog.tsv",
});
