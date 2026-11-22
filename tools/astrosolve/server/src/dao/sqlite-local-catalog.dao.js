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

/** Type literal the local catalogue uses for every stellar row. */
const STAR_TYPE = "Star";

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
   * a row. All three come from ONE scan of the box, split by class in code, so
   * the box is not re-read per class. Handles RA wraparound at the 0/360° seam
   * by issuing one deep-sky scan and one star query per non-wrapping RA range,
   * then ranking and capping each class across the ranges.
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
      // ONE scan of the box for every deep-sky row, split by class here. A
      // query per class would rescan the whole box (stars included) each time,
      // which costs seconds on very wide Milky Way fields.
      for (const row of this.#iterateDeepSky({ minRA, maxRA, minDec, maxDec, types })) {
        if (row.catalog === GALAXY_SURVEY_CATALOG) {
          if (row.type !== STAR_TYPE) galaxyRows.push(row);
        } else if (row.catalog === QUASAR_SURVEY_CATALOG) {
          if (row.type !== STAR_TYPE) quasarRows.push(row);
        } else {
          showpieceRows.push(row);
        }
      }
      starRows.push(
        ...this.#queryStars({ minRA, maxRA, minDec, maxDec, starCutoff }),
      );
    }

    // Rank each class across all ranges, then cap it, so the cap always keeps
    // the best rows of the whole field.
    starRows.sort((a, b) => (a.magnitude ?? Infinity) - (b.magnitude ?? Infinity));
    return [
      ...rankAndCap(showpieceRows, compareBySizeThenMagnitude, SHOWPIECE_RESULT_CAP),
      ...rankAndCap(galaxyRows, compareBySizeDesc, GALAXY_RESULT_CAP),
      ...rankAndCap(quasarRows, compareByMagnitudeAsc, QUASAR_RESULT_CAP),
      ...starRows.slice(0, STAR_RESULT_CAP),
    ];
  }

  /**
   * Iterates every deep-sky row inside the bounding box in one scan: each row
   * that is not a star (type other than the stellar literal 'Star'), plus any
   * explicitly requested types/catalogs. Unordered and uncapped on purpose:
   * the caller splits the rows into classes and ranks and caps each class, so
   * the box is read once instead of once per class.
   *
   * @param {{minRA:number,maxRA:number,minDec:number,maxDec:number,types:string[]}} box
   * @returns {IterableIterator<Object>}
   */
  #iterateDeepSky({ minRA, maxRA, minDec, maxDec, types }) {
    const { spatialClause, spatialParams } = this.#spatialPrefilter({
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
      SELECT ${this.#selectList()}
      FROM objects o${this.#rtreeJoin()}
      WHERE ${spatialClause}
        AND ${typeClause}
    `;
    return this.db.prepare(sql).iterate(...spatialParams, ...dsoTypes, ...dsoTypes);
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
        AND o.type = '${STAR_TYPE}'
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
