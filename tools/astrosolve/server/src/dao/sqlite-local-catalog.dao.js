import Database from "better-sqlite3";
import config from "../config.js";
import { SqliteBaseDao } from "./sqlite-base.dao.js";
import { CatalogError } from "../models/errors.model.js";
import {
  GALAXY_RESULT_CAP,
  GALAXY_SURVEY_CATALOG,
  QUASAR_RESULT_CAP,
  QUASAR_SURVEY_CATALOG,
  SHOWPIECE_RESULT_CAP,
  STAR_RESULT_CAP,
} from "../constants/catalog.constants.js";
import {
  starMagnitudeCutoff,
  decBounds,
  raRanges,
  compareBySizeDesc,
  compareByMagnitudeAsc,
  compareBySizeThenMagnitude,
  rankAndCap,
} from "../utils/catalog-query.util.js";

const BASE_SELECT_COLUMNS =
  "catalog, entryId, name, commonName, type, ra, dec, magnitude, sizeArcmin";

/** Optional column present only after a distance-aware catalog re-ingest. */
const DISTANCE_COLUMN = "distanceLy";

/**
 * SQLite-backed implementation of the LocalCatalogDao interface contract.
 * Extends {@link SqliteBaseDao} for shared database lifecycle management.
 *
 * Use the static {@link SqliteLocalCatalogDao.create} factory for production.
 * Pass an in-memory `Database` to the constructor directly in tests.
 */
export class SqliteLocalCatalogDao extends SqliteBaseDao {
  /** Whether an R-tree spatial index (`objects_rtree`) is present. */
  #hasRtree;

  /** Whether the optional `distanceLy` column exists (distance-aware ingest). */
  #hasDistanceLy;

  /**
   * @param {Database} db - Open better-sqlite3 catalog database
   */
  constructor(db) {
    super(db);
    this.#hasRtree = this.#detectRtree();
    this.#hasDistanceLy = this.#hasColumn("objects", DISTANCE_COLUMN);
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
   * 2. PGC survey galaxies, largest first;
   * 3. Milliquas quasars, brightest first;
   * 4. stars down to a field-size-aware magnitude cutoff, brightest first.
   *
   * The three deep-sky classes are split by catalogue, so they can never share
   * a row. Handles RA wraparound at the 0/360° seam by issuing one query per
   * class per non-wrapping RA range, then re-ranking and capping each class
   * across the ranges.
   *
   * The returned rows are a bounding-box prefilter; the service refines them
   * with an exact spherical-distance (conical) check.
   *
   * @param {Object} params
   * @param {number} params.ra - Right Ascension of the search center (degrees)
   * @param {number} params.dec - Declination of the search center (degrees)
   * @param {number} params.radiusDeg - Search radius (half-diagonal) in degrees
   * @param {string[]} [params.types] - Object type codes to additionally include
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
      showpieceRows.push(
        ...this.#queryShowpieces({ minRA, maxRA, minDec, maxDec, types }),
      );
      galaxyRows.push(...this.#queryGalaxies({ minRA, maxRA, minDec, maxDec }));
      quasarRows.push(...this.#queryQuasars({ minRA, maxRA, minDec, maxDec }));
      starRows.push(
        ...this.#queryStars({ minRA, maxRA, minDec, maxDec, starCutoff }),
      );
    }

    // Every class comes back ranked per range; re-rank the merged set so the
    // global cap keeps the best rows across both ranges, then cap each class.
    starRows.sort((a, b) => (a.magnitude ?? Infinity) - (b.magnitude ?? Infinity));
    return [
      ...rankAndCap(showpieceRows, compareBySizeThenMagnitude, SHOWPIECE_RESULT_CAP),
      ...rankAndCap(galaxyRows, compareBySizeDesc, GALAXY_RESULT_CAP),
      ...rankAndCap(quasarRows, compareByMagnitudeAsc, QUASAR_RESULT_CAP),
      ...starRows.slice(0, STAR_RESULT_CAP),
    ];
  }

  /**
   * Returns the showpiece deep-sky rows inside the bounding box: every row
   * that is not a star (type other than the stellar literal 'Star') and does
   * not belong to a bulk survey catalogue, plus any explicitly requested
   * types/catalogs. Largest first, then brightest, capped.
   *
   * The survey-catalogue exclusion is ANDed in front of the `types` extension,
   * so no requested type or catalog can pull a PGC or Milliquas row into this
   * class: those rows only ever come from their own capped class.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number,types:string[]}} box
   * @returns {Array<Object>}
   */
  #queryShowpieces({ minRA, maxRA, minDec, maxDec, types }) {
    // The `types` extension widens *DSO* inclusion; pure stars already have
    // their own (magnitude-capped) tier, so 'Star' is stripped to avoid a row
    // matching both tiers and being returned twice.
    const dsoTypes = (types ?? []).filter((t) => t !== "Star");
    const placeholders = dsoTypes.map(() => "?").join(",");
    const typeClause =
      dsoTypes.length > 0
        ? `(o.type <> 'Star' OR o.type IN (${placeholders}) OR o.catalog IN (${placeholders}))`
        : "o.type <> 'Star'";

    return this.#queryRanked({
      box: { minRA, maxRA, minDec, maxDec },
      classClause: `(o.catalog IS NULL OR o.catalog NOT IN (?, ?)) AND ${typeClause}`,
      classParams: [
        GALAXY_SURVEY_CATALOG,
        QUASAR_SURVEY_CATALOG,
        ...dsoTypes,
        ...dsoTypes,
      ],
      orderBy: "o.sizeArcmin DESC NULLS LAST, o.magnitude ASC NULLS LAST",
      cap: SHOWPIECE_RESULT_CAP,
    });
  }

  /**
   * Returns the PGC survey galaxies inside the bounding box, largest first,
   * capped. PGC rows carry no magnitude, so angular size is the only ranking
   * signal; the cap trims the smallest.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @returns {Array<Object>}
   */
  #queryGalaxies({ minRA, maxRA, minDec, maxDec }) {
    return this.#queryRanked({
      box: { minRA, maxRA, minDec, maxDec },
      classClause: "o.catalog = ? AND o.type <> 'Star'",
      classParams: [GALAXY_SURVEY_CATALOG],
      orderBy: "o.sizeArcmin DESC NULLS LAST",
      cap: GALAXY_RESULT_CAP,
    });
  }

  /**
   * Returns the Milliquas quasars inside the bounding box, brightest first,
   * capped. The cap trims the faintest.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @returns {Array<Object>}
   */
  #queryQuasars({ minRA, maxRA, minDec, maxDec }) {
    return this.#queryRanked({
      box: { minRA, maxRA, minDec, maxDec },
      classClause: "o.catalog = ? AND o.type <> 'Star'",
      classParams: [QUASAR_SURVEY_CATALOG],
      orderBy: "o.magnitude ASC NULLS LAST",
      cap: QUASAR_RESULT_CAP,
    });
  }

  /**
   * Runs one deep-sky class query: the rows inside the bounding box that match
   * the class predicate, in the class ranking order, limited to the class cap.
   * Uses the same spatial prefilter as every other query, so it works with and
   * without the R-tree index.
   *
   * @param {Object} query
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} query.box
   * @param {string} query.classClause - SQL predicate selecting the class
   * @param {string[]} query.classParams - Bind params for `classClause`
   * @param {string} query.orderBy - SQL ORDER BY expression (the class ranking)
   * @param {number} query.cap - Maximum number of rows to return
   * @returns {Array<Object>}
   */
  #queryRanked({ box, classClause, classParams, orderBy, cap }) {
    const { spatialClause, spatialParams } = this.#spatialPrefilter(box);

    const sql = `
      SELECT ${this.#selectList()}
      FROM objects o${this.#rtreeJoin()}
      WHERE ${spatialClause}
        AND ${classClause}
      ORDER BY ${orderBy}
      LIMIT ${cap}
    `;
    return this.db.prepare(sql).all(...spatialParams, ...classParams);
  }

  /**
   * Returns stars (stellar literal 'Star') inside the bounding box no fainter
   * than the cutoff, brightest first, capped.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number,starCutoff:number}} box
   * @returns {Array<Object>}
   */
  #queryStars({ minRA, maxRA, minDec, maxDec, starCutoff }) {
    const { spatialClause, spatialParams } = this.#spatialPrefilter({
      minRA,
      maxRA,
      minDec,
      maxDec,
    });

    const sql = `
      SELECT ${this.#selectList()}
      FROM objects o${this.#rtreeJoin()}
      WHERE ${spatialClause}
        AND o.type = 'Star'
        AND o.magnitude IS NOT NULL
        AND o.magnitude <= ?
      ORDER BY o.magnitude ASC
      LIMIT ${STAR_RESULT_CAP}
    `;
    return this.db.prepare(sql).all(...spatialParams, starCutoff);
  }

  /**
   * Builds the spatial-prefilter SQL fragment and its bind params, using the
   * R-tree index when present and falling back to a bounded range scan on the
   * `objects` table otherwise. Both forms select the same set of rows.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number}} box
   * @returns {{ spatialClause: string, spatialParams: number[] }}
   */
  #spatialPrefilter({ minRA, maxRA, minDec, maxDec }) {
    if (this.#hasRtree) {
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
   * @returns {string} The qualified column list for the objects alias. Adds the
   *   optional `distanceLy` column only when the catalogue was built with it, so
   *   the query stays valid against an older (distance-free) catalog file.
   */
  #selectList() {
    const cols = this.#hasDistanceLy
      ? `${BASE_SELECT_COLUMNS}, ${DISTANCE_COLUMN}`
      : BASE_SELECT_COLUMNS;
    return cols
      .split(", ")
      .map((c) => `o.${c}`)
      .join(", ");
  }

  /**
   * Detects whether a column exists on a table (via `PRAGMA table_info`).
   *
   * @param {string} table
   * @param {string} column
   * @returns {boolean}
   */
  #hasColumn(table, column) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all();
    return cols.some((c) => c.name === column);
  }

  /**
   * @returns {string} The R-tree JOIN clause, or empty when no R-tree exists.
   */
  #rtreeJoin() {
    return this.#hasRtree ? " JOIN objects_rtree r ON r.id = o.id" : "";
  }

  /**
   * Detects whether the `objects_rtree` virtual table exists in this database.
   *
   * @returns {boolean}
   */
  #detectRtree() {
    const row = this.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'objects_rtree'",
      )
      .get();
    return row != null;
  }
}
