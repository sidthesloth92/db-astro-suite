import { idempotentAlter } from "../../src/dao/sqlite-migration.util.js";
import { missingColumns } from "../../src/utils/catalog-build.util.js";
import {
  CATALOG_BASE_COLUMNS,
  CATALOG_EXTENSION_COLUMNS,
} from "../../src/constants/catalog.constants.js";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("better-sqlite3").Statement} Statement */

/**
 * Schema of the catalogue database: creation on a new file and in-place
 * upgrade of an existing one.
 */

/**
 * @typedef {Object} CatalogRow
 * @property {string} catalog - Catalogue tag (for example "PGC")
 * @property {string} entryId - Catalogue-specific entry id
 * @property {string} name - Primary designation
 * @property {string | null} commonName
 * @property {string} type - Object type code
 * @property {number} ra - Right ascension, degrees
 * @property {number} dec - Declination, degrees
 * @property {number | null} magnitude
 * @property {number | null} sizeArcmin
 * @property {number | null} distanceLy
 * @property {string | null} altName
 * @property {string | null} magBand
 * @property {string | null} distanceMethod
 * @property {number | null} redshift
 * @property {string | null} morphType
 * @property {number | null} axisRatio
 * @property {number | null} positionAngle
 * @property {number | null} flags
 */

/**
 * Creates the catalogue tables on a new database and brings an existing one
 * up to date. The `objects` table is created in its original shape and every
 * later column is then added with `ALTER TABLE ... ADD COLUMN` when it is
 * missing. Adding a column only rewrites the schema, never the rows, so a
 * 38 million row catalogue upgrades in place in milliseconds and keeps every
 * row it has (no Gaia reload). Safe to call on every run.
 *
 * @param {Database} db
 * @returns {string[]} Names of the columns that were added by this call
 */
export function ensureCatalogSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      catalog TEXT,
      entryId TEXT,
      name TEXT,
      commonName TEXT,
      type TEXT,
      ra REAL,
      dec REAL,
      magnitude REAL,
      sizeArcmin REAL
    );
    CREATE INDEX IF NOT EXISTS idx_coords ON objects (ra, dec);
    CREATE TABLE IF NOT EXISTS load_progress (
      source TEXT PRIMARY KEY,
      rows INTEGER,
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS gaia_tiles (
      tile_key TEXT PRIMARY KEY,
      rows INTEGER,
      completed_at TEXT
    );
  `);
  const existing = db
    .prepare("PRAGMA table_info(objects)")
    .all()
    .map((column) => column.name);
  const added = missingColumns(existing, CATALOG_EXTENSION_COLUMNS);
  for (const { name, sqlType } of added) {
    idempotentAlter(db, `ALTER TABLE objects ADD COLUMN ${name} ${sqlType}`);
  }
  return added.map((column) => column.name);
}

/**
 * Prepares the insert statement for a full catalogue row, bound by name: pass
 * a {@link CatalogRow} to `run`. Every column must be present on the row
 * (null when unknown).
 *
 * @param {Database} db
 * @returns {Statement}
 */
export function prepareCatalogRowInsert(db) {
  const columns = [
    ...CATALOG_BASE_COLUMNS,
    ...CATALOG_EXTENSION_COLUMNS.map((column) => column.name),
  ];
  return db.prepare(
    `INSERT INTO objects (${columns.join(", ")})
     VALUES (${columns.map((column) => `@${column}`).join(", ")})`,
  );
}
