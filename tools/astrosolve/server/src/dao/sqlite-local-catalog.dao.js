import Database from "better-sqlite3";
import config from "../config.js";
import { SqliteBaseDao } from "./sqlite-base.dao.js";
import { CatalogError } from "../models/errors.model.js";
import {
  CATALOG_BASE_COLUMNS,
  CATALOG_EXTENSION_COLUMNS,
  FAINT_TIER_MAX_RADIUS_DEG,
  GALAXY_RESULT_CAP,
  GALAXY_SURVEY_CATALOGS,
  LEGACY_SPATIAL_TABLE,
  QUASAR_RESULT_CAP,
  QUASAR_SURVEY_CATALOG,
  SHOWPIECE_RESULT_CAP,
  SPATIAL_TIER,
  SPATIAL_TIER_TABLES,
  STAR_RESULT_CAP,
  STAR_TYPE,
} from "../constants/catalog.constants.js";
import {
  starMagnitudeCutoff,
  decBounds,
  raRanges,
  compareBySizeDesc,
  compareByMagnitudeAsc,
  compareBySizeThenMagnitude,
  compareByBEquivalentThenSize,
  rankAndCap,
} from "../utils/catalog-query.util.js";

/**
 * SQLite-backed implementation of the LocalCatalogDao interface contract.
 * Extends {@link SqliteBaseDao} for shared database lifecycle management.
 *
 * Two catalogue layouts are supported, detected once when the DAO is created:
 *
 * - **tiered** (all three tier tables exist): three R-trees, one for the
 *   stars, one for the bright deep-sky rows and one for the faint survey
 *   galaxies and quasars. The faint tier is only read for narrow fields.
 * - **legacy** (anything else): the single `objects_rtree` over every row, or
 *   a bounded range scan when the file has no spatial index at all. A legacy
 *   catalogue is queried exactly as it was before the tiers existed.
 *
 * Use the static {@link SqliteLocalCatalogDao.create} factory for production.
 * Pass an in-memory `Database` to the constructor directly in tests.
 */
export class SqliteLocalCatalogDao extends SqliteBaseDao {
  /** Whether the catalogue has the three tiered R-trees (new layout). */
  #isTiered;

  /** Whether the single legacy R-tree (`objects_rtree`) is present. */
  #hasLegacyRtree;

  /**
   * The qualified column list every query selects: the base columns plus
   * each later column this catalogue file actually has.
   */
  #selectList;

  /**
   * @param {Database} db - Open better-sqlite3 catalog database
   */
  constructor(db) {
    super(db);
    // All three tiers or none: a build that was interrupted after the star tier
    // leaves a catalogue that is still read the legacy way.
    this.#isTiered = Object.values(SPATIAL_TIER_TABLES).every((table) => this.#hasTable(table));
    this.#hasLegacyRtree = this.#hasTable(LEGACY_SPATIAL_TABLE);
    this.#selectList = this.#buildSelectList();
  }

  /**
   * Opens the local celestial catalog SQLite database in read-only mode and
   * returns a ready-to-use dao instance.
   *
   * @returns {SqliteLocalCatalogDao}
   * @throws {CatalogError} If the database file is missing or cannot be opened
   */
  static create() {
    try {
      const db = new Database(config.localCatalogDbPath, {
        readonly: true,
        fileMustExist: true,
      });
      return new SqliteLocalCatalogDao(db);
    } catch (err) {
      throw new CatalogError(
        "local",
        `Failed to open local catalog DB at "${config.localCatalogDbPath}": ${err.message}`,
      );
    }
  }

  /**
   * Queries celestial objects within a cone using the spatial index, applying
   * ranked, capped inclusion per class so no class can crowd out another:
   *
   * 1. showpiece deep-sky catalogues (everything that is neither a star nor a
   *    bulk survey row), largest then brightest first, behind a safety cap;
   * 2. survey galaxies (HyperLEDA and GLADE+): brightest first on the B scale,
   *    then largest, in the tiered layout; largest first in the legacy layout,
   *    whose galaxy rows carry no magnitude;
   * 3. Milliquas quasars, brightest first;
   * 4. stars down to a field-size-aware magnitude cutoff, brightest first.
   *
   * The three deep-sky classes are split by catalogue, so they can never share
   * a row. They are read in ONE pass per index and split by class in code, so
   * a box is not re-read per class. In the tiered layout the faint deep-sky
   * tier is read only when the radius is at most
   * {@link FAINT_TIER_MAX_RADIUS_DEG}: a wider field could not show a 17th
   * magnitude galaxy and would spend seconds reading them. Handles RA
   * wraparound at the 0/360° seam by issuing one deep-sky scan and one star
   * query per non-wrapping RA range, then ranking and capping each class
   * across the ranges.
   *
   * The returned rows are a bounding-box prefilter; the service refines them
   * with an exact spherical-distance (conical) check.
   *
   * @param {Object} params
   * @param {number} params.ra - Right Ascension of the search center (degrees)
   * @param {number} params.dec - Declination of the search center (degrees)
   * @param {number} params.radiusDeg - Search radius (half-diagonal) in degrees
   * @param {string[]} [params.types] - Object type codes to additionally include.
   *   Only the legacy layout needs them; the tiered deep-sky indexes already
   *   hold every row that is not a star.
   * @returns {Array<Object>} Raw rows from the `objects` table
   */
  queryObjectsInRegion({ ra, dec, radiusDeg, types = [] }) {
    const { minDec, maxDec } = decBounds(dec, radiusDeg);
    const ranges = raRanges(ra, dec, radiusDeg);
    const starCutoff = starMagnitudeCutoff(radiusDeg);

    const showpieceRows = [];
    const galaxyRows = [];
    const quasarRows = [];
    const starRows = [];
    for (const { minRA, maxRA } of ranges) {
      const box = { minRA, maxRA, minDec, maxDec };
      // ONE scan of the box for every deep-sky row, split by class here. A
      // query per class would rescan the whole box each time, which costs
      // seconds on very wide Milky Way fields.
      const deepSkyRows = this.#isTiered
        ? this.#iterateTieredDeepSky(box, radiusDeg)
        : this.#iterateLegacyDeepSky(box, types);
      for (const row of deepSkyRows) {
        if (GALAXY_SURVEY_CATALOGS.includes(row.catalog)) {
          if (row.type !== STAR_TYPE) galaxyRows.push(row);
        } else if (row.catalog === QUASAR_SURVEY_CATALOG) {
          if (row.type !== STAR_TYPE) quasarRows.push(row);
        } else {
          showpieceRows.push(row);
        }
      }
      starRows.push(...this.#queryStars(box, starCutoff));
    }

    // Rank each class across all ranges, then cap it, so the cap always keeps
    // the best rows of the whole field.
    starRows.sort((a, b) => (a.magnitude ?? Infinity) - (b.magnitude ?? Infinity));
    const compareGalaxies = this.#isTiered ? compareByBEquivalentThenSize : compareBySizeDesc;
    return [
      ...rankAndCap(showpieceRows, compareBySizeThenMagnitude, SHOWPIECE_RESULT_CAP),
      ...rankAndCap(galaxyRows, compareGalaxies, GALAXY_RESULT_CAP),
      ...rankAndCap(quasarRows, compareByMagnitudeAsc, QUASAR_RESULT_CAP),
      ...starRows.slice(0, STAR_RESULT_CAP),
    ];
  }

  /**
   * Iterates the deep-sky rows of a box in the tiered layout: the bright tier
   * always, the faint tier only for a narrow field. Neither index holds a
   * star, so no type filter is needed. Unordered and uncapped on purpose: the
   * caller splits the rows into classes and ranks and caps each class.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @param {number} radiusDeg - Search radius, which decides whether the faint tier is read
   * @returns {IterableIterator<Object>}
   */
  *#iterateTieredDeepSky({ minRA, maxRA, minDec, maxDec }, radiusDeg) {
    const tiers =
      radiusDeg <= FAINT_TIER_MAX_RADIUS_DEG
        ? [SPATIAL_TIER.DSO_BRIGHT, SPATIAL_TIER.DSO_FAINT]
        : [SPATIAL_TIER.DSO_BRIGHT];
    for (const tier of tiers) {
      const sql = `
        SELECT ${this.#selectList}
        FROM ${SPATIAL_TIER_TABLES[tier]} r JOIN objects o ON o.id = r.id
        WHERE r.maxRA >= ? AND r.minRA <= ? AND r.maxDec >= ? AND r.minDec <= ?
      `;
      yield* this.db.prepare(sql).iterate(minRA, maxRA, minDec, maxDec);
    }
  }

  /**
   * Iterates every deep-sky row inside the bounding box of a legacy catalogue
   * in one scan: each row that is not a star (type other than the stellar
   * literal 'Star'), plus any explicitly requested types/catalogs. Unordered
   * and uncapped on purpose: the caller splits the rows into classes and
   * ranks and caps each class, so the box is read once instead of once per
   * class.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @param {string[]} types - Object type codes to additionally include
   * @returns {IterableIterator<Object>}
   */
  #iterateLegacyDeepSky({ minRA, maxRA, minDec, maxDec }, types) {
    const { spatialClause, spatialParams } = this.#legacySpatialPrefilter({
      minRA,
      maxRA,
      minDec,
      maxDec,
    });

    // The `types` extension widens *DSO* inclusion; pure stars already have
    // their own (magnitude-capped) tier, so 'Star' is stripped to avoid a row
    // matching both tiers and being returned twice.
    const dsoTypes = (types ?? []).filter((t) => t !== STAR_TYPE);
    const placeholders = dsoTypes.map(() => "?").join(",");
    const typeClause =
      dsoTypes.length > 0
        ? `(o.type <> '${STAR_TYPE}' OR o.type IN (${placeholders}) OR o.catalog IN (${placeholders}))`
        : `o.type <> '${STAR_TYPE}'`;

    const sql = `
      SELECT ${this.#selectList}
      FROM objects o${this.#legacyRtreeJoin()}
      WHERE ${spatialClause}
        AND ${typeClause}
    `;
    return this.db.prepare(sql).iterate(...spatialParams, ...dsoTypes, ...dsoTypes);
  }

  /**
   * Returns stars (stellar literal 'Star') inside the bounding box no fainter
   * than the cutoff, brightest first, capped. The tiered layout reads them
   * from the star index, which holds nothing else; the legacy layout filters
   * the shared index by type.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @param {number} starCutoff - Faintest magnitude to include
   * @returns {Array<Object>}
   */
  #queryStars({ minRA, maxRA, minDec, maxDec }, starCutoff) {
    if (this.#isTiered) {
      const sql = `
        SELECT ${this.#selectList}
        FROM ${SPATIAL_TIER_TABLES[SPATIAL_TIER.STARS]} r JOIN objects o ON o.id = r.id
        WHERE r.maxRA >= ? AND r.minRA <= ? AND r.maxDec >= ? AND r.minDec <= ?
          AND o.magnitude IS NOT NULL
          AND o.magnitude <= ?
        ORDER BY o.magnitude ASC
        LIMIT ${STAR_RESULT_CAP}
      `;
      return this.db.prepare(sql).all(minRA, maxRA, minDec, maxDec, starCutoff);
    }

    const { spatialClause, spatialParams } = this.#legacySpatialPrefilter({
      minRA,
      maxRA,
      minDec,
      maxDec,
    });
    const sql = `
      SELECT ${this.#selectList}
      FROM objects o${this.#legacyRtreeJoin()}
      WHERE ${spatialClause}
        AND o.type = '${STAR_TYPE}'
        AND o.magnitude IS NOT NULL
        AND o.magnitude <= ?
      ORDER BY o.magnitude ASC
      LIMIT ${STAR_RESULT_CAP}
    `;
    return this.db.prepare(sql).all(...spatialParams, starCutoff);
  }

  /**
   * Builds the spatial-prefilter SQL fragment and its bind params for a legacy
   * catalogue, using the single R-tree when present and falling back to a
   * bounded range scan on the `objects` table otherwise. Both forms select the
   * same set of rows.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @returns {{ spatialClause: string, spatialParams: number[] }}
   */
  #legacySpatialPrefilter({ minRA, maxRA, minDec, maxDec }) {
    if (this.#hasLegacyRtree) {
      // R-tree stores a (degenerate, for point objects) bounding box per id;
      // overlap test selects every object whose box intersects the query box.
      return {
        spatialClause:
          "r.maxRA >= ? AND r.minRA <= ? AND r.maxDec >= ? AND r.minDec <= ?",
        spatialParams: [minRA, maxRA, minDec, maxDec],
      };
    }
    return {
      spatialClause: "o.ra BETWEEN ? AND ? AND o.dec BETWEEN ? AND ?",
      spatialParams: [minRA, maxRA, minDec, maxDec],
    };
  }

  /**
   * @returns {string} The legacy R-tree JOIN clause, or empty when the file has none.
   */
  #legacyRtreeJoin() {
    return this.#hasLegacyRtree ? ` JOIN ${LEGACY_SPATIAL_TABLE} r ON r.id = o.id` : "";
  }

  /**
   * Builds the qualified column list for the objects alias: the base columns,
   * plus each later column (distance, second designation, magnitude band,
   * distance method, redshift, morphology, shape, flags) only when the
   * catalogue file has it, so the queries stay valid against an older catalog
   * file.
   *
   * @returns {string}
   */
  #buildSelectList() {
    const existing = new Set(
      this.db
        .prepare("PRAGMA table_info(objects)")
        .all()
        .map((column) => column.name),
    );
    const optional = CATALOG_EXTENSION_COLUMNS.map((column) => column.name).filter(
      (name) => existing.has(name),
    );
    return [...CATALOG_BASE_COLUMNS, ...optional].map((name) => `o.${name}`).join(", ");
  }

  /**
   * Detects whether a table (or virtual table) exists in this database.
   *
   * @param {string} name
   * @returns {boolean}
   */
  #hasTable(name) {
    const row = this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name);
    return row != null;
  }
}
