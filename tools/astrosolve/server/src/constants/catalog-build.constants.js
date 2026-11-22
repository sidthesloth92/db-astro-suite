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
  /** The spatial indexes, rebuilt after any source changed the objects. */
  spatialIndexes: "spatial_indexes_v1",
});

/**
 * Progress keys of earlier loader versions, by the versioned key that replaces
 * them. They are removed in the same transaction that records the new key.
 */
export const SUPERSEDED_SOURCE_KEYS = Object.freeze({});

/**
 * Fewest rows a source may deliver and still be recorded as loaded. A source
 * that returns fewer fails its step loudly and is retried on the next run, so
 * a truncated download or an error page can never pass for a full catalogue.
 * The legacy sources sit a few percent under the counts of the last full
 * build; a source that is not listed only has to return one row.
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
  hyperleda: 900_000,
  milliquas: 900_000,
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
