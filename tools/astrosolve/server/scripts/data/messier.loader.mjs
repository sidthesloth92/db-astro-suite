import {
  CATALOG_SOURCE_KEYS,
  MAGNITUDE_DISTANCE_FILL_COLUMNS,
  MESSIER_102,
  MISSING_MESSIER_ROWS,
} from "../../src/constants/catalog-build.constants.js";
import {
  CATALOG_BASE_COLUMNS,
  CATALOG_EXTENSION_COLUMNS,
  DISTANCE_METHOD,
  MESSIER_CATALOG,
  OPEN_NGC_CATALOG,
} from "../../src/constants/catalog.constants.js";
import { normalizeName } from "../../src/utils/designation-key.util.js";
import { planMagnitudeAndDistanceFill } from "../../src/utils/row-fill.util.js";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { FAMOUS_DISTANCE_BY_KEY } from "./famous-object-distances.constants.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";
import { indexNamedRows } from "./named-rows.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Completion of the Messier catalogue (source key `messier_complete_v1`).
 * OpenNGC's main table has no row for M 40 (a double star), M 45 (the
 * Pleiades) and M 102 (NGC 5866), so the catalogue held 107 Messier objects;
 * and a few of those had no distance. This step adds the three and makes sure
 * all 110 have a distance.
 */

/**
 * @typedef {Object} MessierOptions
 * @property {number} [minRows] - Fewest Messier rows with a distance to accept (defaults to 110)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {ReadonlyMap<string, number>} [curatedDistances] - Curated literature distances in
 *   light-years by normalised designation (defaults to the famous-object table)
 */

/**
 * Adds the Messier rows that are missing and gives every Messier row without
 * a distance one: from the NGC/IC object it stands for, else from the curated
 * literature table. One atomic step; the count it records is the number of
 * Messier rows that have a distance, which must be all 110.
 *
 * @param {Database} db
 * @param {MessierOptions} [options]
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function completeMessier(
  db,
  { minRows, rebuild, curatedDistances = FAMOUS_DISTANCE_BY_KEY } = {},
) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.messierComplete,
    label: "Messier catalogue",
    minRows,
    rebuild,
    keepsStarIndex: true,
    apply: () => {
      const allColumns = [
        ...CATALOG_BASE_COLUMNS,
        ...CATALOG_EXTENSION_COLUMNS.map((column) => column.name),
      ];
      const insert = prepareCatalogRowInsert(db);
      const hasMessier = db.prepare("SELECT 1 FROM objects WHERE catalog = ? AND name = ?");
      const blank = Object.fromEntries(allColumns.map((column) => [column, null]));
      const added = [];
      for (const row of MISSING_MESSIER_ROWS) {
        if (hasMessier.get(MESSIER_CATALOG, row.name)) continue;
        insert.run({ ...blank, ...row, catalog: MESSIER_CATALOG });
        added.push(row.name);
      }
      if (!hasMessier.get(MESSIER_CATALOG, MESSIER_102.name)) {
        // Like every Messier row, M 102 is a copy of the NGC row it stands for.
        const parent = db
          .prepare(`SELECT ${allColumns.join(", ")} FROM objects WHERE catalog = ? AND name = ?`)
          .get(OPEN_NGC_CATALOG, MESSIER_102.parent);
        if (parent) {
          insert.run({
            ...parent,
            catalog: MESSIER_CATALOG,
            entryId: MESSIER_102.entryId,
            name: MESSIER_102.name,
            commonName: parent.commonName || parent.name,
          });
          added.push(MESSIER_102.name);
        }
      }

      const named = indexNamedRows(db, MAGNITUDE_DISTANCE_FILL_COLUMNS);
      // The NGC/IC object each Messier row stands for, when it has a distance.
      const parentOf = new Map();
      for (const row of named.rows) {
        if (row.catalog !== OPEN_NGC_CATALOG || row.distanceLy == null) continue;
        for (const candidate of named.rowsFor(row.name)) {
          if (candidate.catalog === MESSIER_CATALOG && !parentOf.has(candidate.id)) {
            parentOf.set(candidate.id, row);
          }
        }
      }
      const update = db.prepare(
        "UPDATE objects SET distanceLy = @distanceLy, distanceMethod = @distanceMethod, flags = @flags WHERE id = @id",
      );
      const filled = [];
      for (const row of named.rows) {
        if (row.catalog !== MESSIER_CATALOG || row.distanceLy != null) continue;
        const parent = parentOf.get(row.id);
        const curated = curatedDistances.get(normalizeName(row.name));
        let changes = null;
        if (parent) {
          changes = planMagnitudeAndDistanceFill(
            { distanceLy: null, flags: row.flags },
            { distanceLy: parent.distanceLy, distanceMethod: parent.distanceMethod },
          );
        } else if (curated != null) {
          changes = { distanceLy: curated, distanceMethod: DISTANCE_METHOD.LITERATURE, flags: row.flags };
        }
        if (changes === null) continue;
        update.run({ id: row.id, ...changes });
        filled.push(row.name);
      }

      const without = db
        .prepare("SELECT name FROM objects WHERE catalog = ? AND distanceLy IS NULL ORDER BY name")
        .all(MESSIER_CATALOG)
        .map((row) => row.name);
      const withDistance = db
        .prepare("SELECT COUNT(DISTINCT name) n FROM objects WHERE catalog = ? AND distanceLy IS NOT NULL")
        .get(MESSIER_CATALOG).n;
      console.log(
        `  Messier: added ${added.length === 0 ? "nothing" : added.join(", ")}; ` +
          `${filled.length} rows gained a distance${filled.length > 0 ? ` (${filled.join(", ")})` : ""}; ` +
          `${withDistance} Messier objects have a distance` +
          (without.length > 0 ? `, still without one: ${without.join(", ")}.` : "."),
      );
      return withDistance;
    },
  });
}
