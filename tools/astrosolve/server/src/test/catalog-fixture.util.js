/**
 * Test helper: small catalogue databases for the builder step tests.
 */
import Database from "better-sqlite3";
import {
  ensureCatalogSchema,
  prepareCatalogRowInsert,
} from "../../scripts/data/catalog-schema.util.mjs";

/** Every optional column of a row, empty. */
export const BLANK_ROW = Object.freeze({
  entryId: null, commonName: null, magnitude: null, sizeArcmin: null, distanceLy: null,
  altName: null, magBand: null, distanceMethod: null, redshift: null, morphType: null,
  axisRatio: null, positionAngle: null, flags: null,
});

/**
 * Creates an in-memory catalogue with the full schema holding the given rows.
 * A row only needs the columns that matter to the test; `entryId` defaults to
 * the name.
 *
 * @param {Object[]} rows
 * @returns {Database.Database}
 */
export function makeCatalogue(rows) {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = prepareCatalogRowInsert(db);
  for (const row of rows) insert.run({ ...BLANK_ROW, entryId: row.name, ...row });
  return db;
}

/**
 * Builds a stub of the builder's fetcher that serves fixed VizieR lines per
 * table and records what it was asked for.
 *
 * @param {Object<string, string[] | Error>} tables - Lines (or an error to throw) by VizieR table id
 * @returns {Object}
 */
export function stubFetcher(tables) {
  const stub = {
    requests: [],
    discarded: [],
    async readVizierTsvCached(relativePath, source, out, max) {
      stub.requests.push({ relativePath, source, out, max });
      const answer = tables[source];
      if (answer instanceof Error) throw answer;
      return answer ?? [];
    },
    async discardCached(relativePath) {
      stub.discarded.push(relativePath);
    },
  };
  return stub;
}

/**
 * @param {Database.Database} db
 * @param {string} name
 * @param {string} [catalog]
 * @returns {Object | undefined} The row of that name (in that catalogue)
 */
export function rowNamed(db, name, catalog) {
  return catalog === undefined
    ? db.prepare("SELECT * FROM objects WHERE name = ?").get(name)
    : db.prepare("SELECT * FROM objects WHERE name = ? AND catalog = ?").get(name, catalog);
}
