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
  hyperLeda: "hyperleda_v3",
  /** OpenNGC and Messier galaxy rows filled from their HyperLEDA row. */
  ngcFromHyperLeda: "ngc_from_hyperleda_v2",
  /** Milliquas quasars with their redshift. */
  milliquas: "milliquas_v2",
  /** Every Gaia tile checked against the archive's own row count, short ones refetched. */
  gaiaVerify: "gaia_verify_v1",
  /** Star rows without a distance filled from the Hipparcos or Gaia row of the same star. */
  starDistanceFill: "star_distance_fill_v1",
  /** GLADE+ galaxies that HyperLEDA does not list. */
  glade: "glade_v1",
  /** Harris globular clusters with integrated magnitude and distance. */
  globulars: "globulars_v2",
  /** OpenNGC and Messier open cluster rows given the distance of their MWSC row. */
  clustersFill: "clusters_fill_v1",
  /** Abell clusters with a measured or estimated redshift distance. */
  abell: "aco_v2",
  /** The three Messier objects OpenNGC does not list, and a distance on all 110. */
  messierComplete: "messier_complete_v1",
  /** Second pass over OpenNGC: B magnitudes labelled, duplicate entries linked, non-existent ones removed. */
  openNgcFill: "openngc_fill_v1",
  /** Deep-sky distances without a recorded method labelled as literature values. */
  distanceMethodBackfill: "distance_method_backfill_v1",
  /** Green's catalogue of Galactic supernova remnants. */
  snr: "snr_v1",
  /** Van den Bergh's reflection nebulae. */
  vdb: "vdb_v1",
  /** Hickson's compact groups of galaxies. */
  hickson: "hcg_v1",
  /** Arp's peculiar galaxies. */
  arp: "arp_v1",
  /** The Strasbourg-ESO planetary nebulae. */
  planetaryNebulae: "pn_v1",
  /** Integrated V magnitudes of open clusters (Kharchenko et al. 2009). */
  clusterMagnitudes: "cluster_magnitudes_v1",
  /** Popular names ("Heart Nebula") put on the rows that have none. */
  commonNames: "common_names_v1",
  /** The spatial indexes, rebuilt after any source changed the objects. */
  spatialIndexes: "spatial_indexes_v1",
  /**
   * The star tier of the spatial indexes on its own. It is built before the
   * steps that search the stars by position and stays current through every
   * step that neither adds, removes nor moves a star.
   */
  starIndex: "star_index_v1",
});

/**
 * Progress keys of earlier loader versions, by the versioned key that replaces
 * them. They are removed in the same transaction that records the new key.
 */
export const SUPERSEDED_SOURCE_KEYS = Object.freeze({
  [CATALOG_SOURCE_KEYS.hyperLeda]: Object.freeze(["hyperleda", "hyperleda_v2"]),
  [CATALOG_SOURCE_KEYS.ngcFromHyperLeda]: Object.freeze(["ngc_from_hyperleda_v1"]),
  [CATALOG_SOURCE_KEYS.milliquas]: Object.freeze(["milliquas"]),
  [CATALOG_SOURCE_KEYS.globulars]: Object.freeze(["globulars"]),
  [CATALOG_SOURCE_KEYS.abell]: Object.freeze(["aco"]),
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
  hip: 95_000,
  tyc: 100_000,
  named: 400,
  special_dso: 2,
  nebula_lbn: 1_000,
  nebula_ldn: 1_700,
  nebula_barnard: 340,
  clusters: 2_900,
  [CATALOG_SOURCE_KEYS.hyperLeda]: 3_300_000,
  [CATALOG_SOURCE_KEYS.ngcFromHyperLeda]: 8_000,
  [CATALOG_SOURCE_KEYS.milliquas]: 900_000,
  // Counted in tiles: all 648 must match the archive.
  [CATALOG_SOURCE_KEYS.gaiaVerify]: 648,
  // Counted in rows filled (about 108,000 on the full catalogue).
  [CATALOG_SOURCE_KEYS.starDistanceFill]: 95_000,
  // Counted in galaxies inserted.
  [CATALOG_SOURCE_KEYS.glade]: 10_000_000,
  // Counted in clusters read from the Harris catalogue.
  [CATALOG_SOURCE_KEYS.globulars]: 140,
  // Counted in open cluster rows that found their MWSC row.
  [CATALOG_SOURCE_KEYS.clustersFill]: 400,
  [CATALOG_SOURCE_KEYS.abell]: 2_500,
  // Counted in Messier rows that have a distance: all 110.
  [CATALOG_SOURCE_KEYS.messierComplete]: 110,
  // Counted in rows changed (about 7,900 on the full catalogue).
  [CATALOG_SOURCE_KEYS.openNgcFill]: 6_000,
  // May legitimately change nothing; listed so a build that never reached it is reported.
  [CATALOG_SOURCE_KEYS.distanceMethodBackfill]: 0,
  [CATALOG_SOURCE_KEYS.snr]: 280,
  [CATALOG_SOURCE_KEYS.vdb]: 150,
  [CATALOG_SOURCE_KEYS.hickson]: 95,
  [CATALOG_SOURCE_KEYS.arp]: 300,
  [CATALOG_SOURCE_KEYS.planetaryNebulae]: 1_000,
  // Counted in clusters read from the table.
  [CATALOG_SOURCE_KEYS.clusterMagnitudes]: 600,
  // Counted in rows that carry a name of the list after the step (about 1,100
  // on the full catalogue), whether or not this run changed them, so running
  // the step again on a named catalogue passes too.
  [CATALOG_SOURCE_KEYS.commonNames]: 800,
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
  /**
   * The rows of uncertain nature (object type `?`) that are loaded besides the
   * galaxies: the ones with a magnitude or a size, one query over the whole
   * sky, kept in the cache beside the bands.
   */
  uncertain: Object.freeze({
    file: "uncertain.csv",
    filter: "objtype='?' and (bt is not null or logd25 is not null)",
    objectType: "?",
    /** Fewest such rows a complete answer holds (3,461 at the time of writing). */
    minRows: 3_000,
  }),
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
 * HyperLEDA objnames that are not loaded. `GALAXY` is the Milky Way itself,
 * listed as a galaxy at the position of the galactic centre.
 */
export const HYPERLEDA_SKIPPED_OBJNAMES = Object.freeze(["GALAXY"]);

/**
 * Positional fallback of the galaxy cross-fill: an OpenNGC or Messier galaxy
 * row that no HyperLEDA row shares a designation with takes the single
 * HyperLEDA galaxy within the larger of this floor (arcseconds) and this
 * fraction of the row's own size. Two candidates mean no match.
 */
export const CROSS_FILL_POSITION = Object.freeze({
  minRadiusArcsec: 10,
  sizeFraction: 0.1,
});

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

/**
 * The ESA Gaia archive and how the builder reads Gaia DR3 from it. The sky is
 * swept in square tiles; a tile is fetched in right ascension strips and the
 * rows received must add up to the archive's own count of the tile, because
 * the service cuts an answer short without saying so (at 50,000 rows when
 * `MAXREC` is not sent).
 */
export const GAIA_ARCHIVE = Object.freeze({
  /** TAP synchronous query endpoint. */
  url: "https://gea.esac.esa.int/tap-server/tap/sync",
  /** Table the stars are read from. */
  table: "gaiadr3.gaia_source",
  /** Faintest G magnitude ingested (about 37 million stars). */
  magnitudeLimit: 15,
  /** Edge of one sky tile in degrees. */
  tileDeg: 10,
  /** Row cap sent with every data query. The service accepts it; a full tile needs under one million. */
  maxRec: 3_000_000,
  /** Most rows asked for in one request; a denser tile is fetched in several strips. */
  rowsPerRequest: 250_000,
  /** Tiles fetched at the same time. */
  concurrency: 6,
  /** Attempts per request before the tile fails. */
  maxAttempts: 3,
  /** Pause before the next attempt, multiplied by the attempt number. */
  backoffMs: 5_000,
  /** Socket idle timeout of one request. */
  timeoutMs: 300_000,
});

/**
 * The star fill: which rows take a distance (or magnitude) from the row of
 * the same star in another catalogue, and from which catalogues.
 */
export const STAR_FILL = Object.freeze({
  /** Two star rows this close (arcseconds) are the same star. */
  radiusArcsec: 5,
  /** Star catalogues whose rows are filled when they have no distance. */
  targetCatalogs: Object.freeze(["Named", "HIP", "TYC"]),
  /** Catalogues a distance is taken from, most trusted first. */
  distanceCatalogs: Object.freeze(["HIP", "Gaia"]),
  /** Catalogues a magnitude is taken from, most trusted first. */
  magnitudeCatalogs: Object.freeze(["HIP", "TYC", "Gaia"]),
  /** OpenNGC types that are a star (or a double star) and are filled the same way. */
  ngcStarTypes: Object.freeze(["*", "**"]),
});

/**
 * GLADE+ (Dalya et al. 2022, VizieR VII/291): 23 million galaxies and quasars
 * merged from GWGC, HyperLEDA, 2MASS XSC, WISExSuperCOSMOS and SDSS-DR16Q. The
 * loader reads the fixed-width file from the cache and adds the galaxies
 * HyperLEDA does not list.
 */
export const GLADE_SOURCE = Object.freeze({
  /** Cache file, relative to the cache directory (gzip of `gladep.dat`). */
  cacheFile: "glade/gladep.dat.gz",
  /** Where the file comes from, for the error shown when it is missing. */
  downloadUrl: "http://vizier.nao.ac.jp/ftp/VII/291/gladep.dat.gz",
  /**
   * Fields read from a line: first and last byte, 1-based and inclusive, as in
   * the "Byte-by-byte Description of file: gladep.dat" of the ReadMe.
   */
  fields: Object.freeze({
    pgc: Object.freeze([10, 16]),
    hyperLeda: Object.freeze([47, 75]),
    twoMass: Object.freeze([77, 92]),
    wise: Object.freeze([94, 112]),
    type: Object.freeze([133, 133]),
    ra: Object.freeze([135, 155]),
    dec: Object.freeze([157, 179]),
    bMag: Object.freeze([181, 198]),
    kMag: Object.freeze([310, 327]),
    w1Mag: Object.freeze([348, 365]),
    bjMag: Object.freeze([400, 417]),
    redshift: Object.freeze([425, 447]),
    dLMpc: Object.freeze([521, 543]),
    dLFlag: Object.freeze([566, 566]),
  }),
  /** Object type flag of a quasar; quasars come from Milliquas instead. */
  quasarType: "Q",
  /** A row this close (arcseconds) to a HyperLEDA galaxy is that galaxy. */
  hyperLedaMatchArcsec: 3,
  /** A row this close (arcseconds) to a catalogue star is taken for the star. */
  starVetoArcsec: 2,
  /** Below this galactic latitude (degrees) a row without a 2MASS name is not trusted at all. */
  latitudeVetoDeg: 20,
  /** Below this galactic latitude (degrees) a row without a 2MASS name is kept but flagged unverified. */
  unverifiedLatitudeDeg: 30,
  /** Host guard: a HyperLEDA galaxy at least this large (arcminutes)... */
  hostMinSizeArcmin: 1.5,
  /** ...swallows the rows within this fraction of its diameter... */
  hostRadiusFraction: 0.4,
  /** ...unless a spectroscopic redshift sets the row apart by more than this velocity (km/s). */
  hostVelocityGapKmS: 600,
  /** Value of the distance flag for a spectroscopic redshift. */
  spectroscopicFlag: 3,
  /** Cell (degrees) of the in-memory index of HyperLEDA positions; searches use a few arcseconds. */
  positionCellDeg: 0.05,
  /**
   * Cell (degrees) of the in-memory index of host galaxies, which is also the
   * largest guard radius it serves; the few larger hosts are checked one by one.
   */
  hostCellDeg: 0.25,
});

/**
 * What a HyperLEDA row still lacks while GLADE+ is read, as bits of one byte
 * per row.
 */
export const GLADE_TARGET_STATE = Object.freeze({
  NEEDS_MAGNITUDE: 1,
  NEEDS_DISTANCE: 2,
  REDSHIFT_REJECTED: 4,
});

/**
 * The Harris catalogue of Milky Way globular clusters on VizieR and the
 * columns read from it, in this order.
 */
export const HARRIS_SOURCE = Object.freeze({
  table: "VII/202/catalog",
  columns: "_RAJ2000,_DEJ2000,ID,Name,Rsun,Vt",
  maxRows: 9_999,
  cacheFile: "vizier/VII_202_catalog.tsv",
});

/**
 * The northern Abell catalogue on VizieR and the columns read from it, in
 * this order. `z` is the redshift of Struble and Rood (1987) where the
 * catalogue has one.
 */
export const ABELL_SOURCE = Object.freeze({
  table: "VII/110A/table3",
  columns: "_RAJ2000,_DEJ2000,ACO,m10,z",
  maxRows: 9_999,
  cacheFile: "vizier/VII_110A_table3.tsv",
});

/** Columns a magnitude and distance fill reads and may set on the row it fills. */
export const MAGNITUDE_DISTANCE_FILL_COLUMNS = Object.freeze([
  "magnitude",
  "magBand",
  "distanceLy",
  "distanceMethod",
  "flags",
]);

/** OpenNGC types of the rows the open cluster distance fill covers. */
export const OPEN_CLUSTER_TYPES = Object.freeze(["OCl", "Cl+N", "*Ass"]);

/** Catalogue code of the MWSC open cluster rows, the source of those distances. */
export const OPEN_CLUSTER_CATALOG = "OCL";

/** Catalogue code and type of the Harris globular clusters that are not NGC/IC objects. */
export const GLOBULAR_CLUSTER_CATALOG = "GCL";
export const GLOBULAR_CLUSTER_TYPE = "GlC";

/**
 * The Messier objects OpenNGC's main table does not list, as rows to add.
 * M 102 is NGC 5866 and is copied from that row instead.
 */
export const MISSING_MESSIER_ROWS = Object.freeze([
  Object.freeze({
    entryId: "M40",
    name: "M 40",
    commonName: "Winnecke 4",
    type: "**",
    ra: 185.567083, // 12h22m16.1s
    dec: 58.084444, // +58d05m04s
    magnitude: 8.0,
    magBand: "V",
    sizeArcmin: null,
  }),
  Object.freeze({
    entryId: "M45",
    name: "M 45",
    commonName: "Pleiades",
    type: "OCl",
    ra: 56.869167, // 03h47m28.6s
    dec: 24.105278, // +24d06m19s
    magnitude: 1.2,
    magBand: "V",
    sizeArcmin: 150,
  }),
]);

/** The Messier number that is a second entry of an NGC object, and that object. */
export const MESSIER_102 = Object.freeze({ entryId: "M102", name: "M 102", parent: "NGC5866" });

/** Number of Messier objects. */
export const MESSIER_COUNT = 110;

/**
 * The OpenNGC table, re-read by the second pass over the NGC/IC rows.
 */
export const OPEN_NGC_SOURCE = Object.freeze({
  /** Raw file of the OpenNGC repository. */
  url: "https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/NGC.csv",
  /** Cache file, relative to the cache directory. */
  cacheFile: "openngc/NGC.csv",
  /** Fewest records a complete table holds. */
  minRecords: 13_000,
  /** Column of the table that lists an object's popular names, separated by commas. */
  commonNamesColumn: "Common names",
  /** OpenNGC type of an entry that only repeats another entry. */
  duplicateType: "Dup",
  /** OpenNGC type of an entry for which no object exists. */
  nonexistentType: "NonEx",
  /** Socket idle timeout of the download. */
  timeoutMs: 120_000,
});

/**
 * The small object catalogues loaded straight from VizieR, one step each.
 * Every table is asked for the J2000 position VizieR computes (the older
 * catalogues are in B1950) and kept in the download cache.
 *
 * - `tables`: the VizieR tables read, by the name the row mapper knows them under;
 * - `starDistanceArcsec`: when set, a row takes the parallax distance of the
 *   nearest catalogue star within that radius (the star that lights a
 *   reflection nebula);
 * - `starDistanceCatalogs`: the star catalogues that distance is taken from,
 *   most trusted first. Gaia leads here: these stars are hundreds to
 *   thousands of light years away, where a Hipparcos parallax is mostly
 *   noise (HD 42050 in vdB 70: 8,583 ly from Hipparcos, 2,828 ly from Gaia).
 */
export const VIZIER_CATALOGUES = Object.freeze({
  snr: Object.freeze({
    source: CATALOG_SOURCE_KEYS.snr,
    label: "Supernova remnants (Green)",
    catalog: "SNR",
    tables: Object.freeze({
      main: Object.freeze({ table: "VII/297/snrs", columns: "_RAJ2000,_DEJ2000,SNR,MajDiam,Names", cacheFile: "vizier/VII_297_snrs.tsv" }),
    }),
  }),
  vdb: Object.freeze({
    source: CATALOG_SOURCE_KEYS.vdb,
    label: "Reflection nebulae (van den Bergh)",
    catalog: "vdB",
    starDistanceArcsec: 10,
    starDistanceCatalogs: Object.freeze(["Gaia", "HIP"]),
    tables: Object.freeze({
      main: Object.freeze({ table: "VII/21/catalog", columns: "_RAJ2000,_DEJ2000,VdB,BRadMax,RRadMax", cacheFile: "vizier/VII_21_catalog.tsv" }),
    }),
  }),
  hickson: Object.freeze({
    source: CATALOG_SOURCE_KEYS.hickson,
    label: "Compact groups (Hickson)",
    catalog: "HCG",
    tables: Object.freeze({
      groups: Object.freeze({ table: "VII/213/groups", columns: "_RAJ2000,_DEJ2000,HCG,AngSize,Totmag,z", cacheFile: "vizier/VII_213_groups.tsv" }),
      dynamics: Object.freeze({ table: "VII/213/dynamics", columns: "HCG,z", cacheFile: "vizier/VII_213_dynamics.tsv" }),
    }),
  }),
  arp: Object.freeze({
    source: CATALOG_SOURCE_KEYS.arp,
    label: "Peculiar galaxies (Arp)",
    catalog: "Arp",
    tables: Object.freeze({
      views: Object.freeze({ table: "VII/192/arpord", columns: "_RAJ2000,_DEJ2000,Arp,Name", cacheFile: "vizier/VII_192_arpord.tsv" }),
      galaxies: Object.freeze({ table: "VII/192/arplist", columns: "Arp,VT,dim1", cacheFile: "vizier/VII_192_arplist.tsv" }),
    }),
  }),
  planetaryNebulae: Object.freeze({
    source: CATALOG_SOURCE_KEYS.planetaryNebulae,
    label: "Planetary nebulae (Strasbourg-ESO)",
    catalog: "PN",
    tables: Object.freeze({
      main: Object.freeze({ table: "V/84/main", columns: "_RAJ2000,_DEJ2000,PNG,Name", cacheFile: "vizier/V_84_main.tsv" }),
      diameters: Object.freeze({ table: "V/84/diam", columns: "PNG,oDiam", cacheFile: "vizier/V_84_diam.tsv" }),
      distances: Object.freeze({ table: "V/84/dist", columns: "PNG,Dist", cacheFile: "vizier/V_84_dist.tsv" }),
    }),
  }),
});

/** Row cap of the small VizieR tables. */
export const VIZIER_CATALOGUE_MAX_ROWS = 99_999;

/** Lines a VizieR table always starts with besides its data: column names and units. */
export const VIZIER_TSV_HEADER_LINES = 2;

/**
 * Integrated magnitudes of open clusters: Kharchenko et al. 2009 (VizieR
 * J/A+A/504/681). `I(M.V)` is the integrated ABSOLUTE V magnitude and `DM(V)`
 * the apparent distance modulus, so the apparent integrated magnitude is
 * their sum.
 */
export const CLUSTER_MAGNITUDE_SOURCE = Object.freeze({
  table: "J/A+A/504/681/catalog",
  columns: "Name,DM(V),I(M.V)",
  maxRows: 9_999,
  cacheFile: "vizier/J_A+A_504_681_catalog.tsv",
});

/**
 * Popular names of deep-sky objects: the name list of the Stellarium
 * planetarium (`nebulae/default/names.dat`, GPL), which gathers the names
 * observers use and cites its sources line by line. OpenNGC names only about
 * 130 of its 14,000 objects, lists an object's names alphabetically (Messier
 * 17 led with "Checkmark Nebula") and the other catalogues carry no names at
 * all, so a picture of the Heart Nebula was titled "Sh2 190".
 */
export const COMMON_NAME_SOURCE = Object.freeze({
  /** The list as shipped with a tagged Stellarium release, so a rebuild reads the same names. */
  url: "https://raw.githubusercontent.com/Stellarium/stellarium/v25.2/nebulae/default/names.dat",
  /** Cache file, relative to the cache directory. */
  cacheFile: "stellarium/names.dat",
  /** Fewest named designations a complete list holds. */
  minDesignations: 700,
  /** Socket idle timeout of the download. */
  timeoutMs: 120_000,
  /** Most names kept per object; the first one is the one drawn as the label. */
  maxNamesPerObject: 3,
  /**
   * Catalogue prefix of the list, mapped to the start of the designation the
   * local catalogue uses for the same object. A prefix that is not listed
   * (Cederblad, RCW, the old PK numbers and so on) has no rows here.
   */
  designationPrefixes: Object.freeze({
    NGC: "NGC ",
    IC: "IC ",
    M: "M ",
    B: "B ",
    SH2: "Sh2 ",
    VDB: "vdB ",
    LDN: "LDN ",
    LBN: "LBN ",
    CR: "Collinder ",
    MEL: "Melotte ",
    TR: "Trumpler ",
    ST: "Stock ",
    PGC: "PGC ",
    UGC: "UGC ",
    ESO: "ESO ",
    ACO: "Abell ",
    ARP: "Arp ",
    HCG: "HCG ",
    PNG: "PN G",
  }),
  /**
   * Catalogues whose rows may take a name. Stars are left out (they have
   * their own name list), and so are the deep surveys without classical
   * designations (GLADE+, Milliquas). Messier rows are matched as well (the
   * list names a few objects by their Messier number only) and then follow
   * the NGC/IC row they were copied from.
   */
  catalogs: Object.freeze([
    "NGC/IC",
    "Sh2",
    "LBN",
    "LDN",
    "Barnard",
    "OCL",
    "GCL",
    "PGC",
    "ACO",
    "Arp",
    "HCG",
    "vdB",
    "PN",
  ]),
  /**
   * Progress keys of every source whose rows the step names. All of them
   * must be loaded first: a source that failed its download is retried on
   * the next run, and the names step must not be recorded as done before its
   * rows exist, or they would stay unnamed for good.
   */
  requires: Object.freeze([
    "sh2",
    "nebula_lbn",
    "nebula_ldn",
    "nebula_barnard",
    "clusters",
    CATALOG_SOURCE_KEYS.hyperLeda,
    CATALOG_SOURCE_KEYS.globulars,
    CATALOG_SOURCE_KEYS.abell,
    CATALOG_SOURCE_KEYS.messierComplete,
    CATALOG_SOURCE_KEYS.openNgcFill,
    CATALOG_SOURCE_KEYS.vdb,
    CATALOG_SOURCE_KEYS.hickson,
    CATALOG_SOURCE_KEYS.arp,
    CATALOG_SOURCE_KEYS.planetaryNebulae,
  ]),
  /**
   * Type codes of a single galaxy, lower-cased. Only these rows are refused
   * the name of a group ("Markarian's Chain" is not the name of Messier 86);
   * a pair, a group or a cluster row keeps such a name.
   */
  singleGalaxyTypes: Object.freeze(["g", "emg", "sy1", "sy2", "sy*", "liner"]),
  /** Words that mark the name of a group of galaxies. */
  groupNameWords: /\b(group|cluster|chain|trio|triplet|quartet|quintet|sextet|septet|nonet)\b/i,
  /**
   * A name that ends in the kind of object it names ("Carina Nebula") reads
   * as a full name. One that does not ("Gem A", "Sculptor Filament") gives
   * way to the list's name for the same object.
   */
  fullNameEnding: /\b(nebula|nebulae|galaxy|galaxies|cluster|cloud|clouds)$/i,
  /**
   * A Sharpless region with no name of its own takes the name of the named
   * NGC/IC nebula it is centred on (Sh2 190 is the Heart Nebula, which the
   * list names under IC 1805).
   */
  inheritance: Object.freeze({
    /** Catalogue of the regions that may inherit. */
    regionCatalog: "Sh2",
    /** Catalogue of the rows a name is inherited from. */
    donorCatalog: "NGC/IC",
    /** Type code of a cluster with nebulosity, which may give its name like a nebula. */
    clusterWithNebulaType: "cl+n",
    /** The named object's centre lies within this fraction of the region's radius. */
    centreFraction: 0.5,
    /** The named object is at least this fraction of the region's size, so a small knot does not name it. */
    minSizeRatio: 0.2,
  }),
});
