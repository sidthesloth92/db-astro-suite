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
      // One pass over the named rows answers every lookup below; the objects
      // table has no index on names.
      const existing = indexNamedRows(db, allColumns.filter((column) => !["catalog", "name", "commonName", "type", "ra", "dec"].includes(column)));
      const hasMessier = (name) => existing.rowsFor(name).some((row) => row.catalog === MESSIER_CATALOG);
      const blank = Object.fromEntries(allColumns.map((column) => [column, null]));
      const added = [];
      for (const row of MISSING_MESSIER_ROWS) {
        if (hasMessier(row.name)) continue;
        insert.run({ ...blank, ...row, catalog: MESSIER_CATALOG });
        added.push(row.name);
      }
      if (!hasMessier(MESSIER_102.name)) {
        // Like every Messier row, M 102 is a copy of the NGC row it stands for.
        const parent = existing
          .rowsFor(MESSIER_102.parent)
          .find((row) => row.catalog === OPEN_NGC_CATALOG);
        if (parent) {
          insert.run({
            ...Object.fromEntries(allColumns.map((column) => [column, parent[column] ?? null])),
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

      const messier = indexNamedRows(db, ["distanceLy"]).rows.filter((row) => row.catalog === MESSIER_CATALOG);
      const without = messier.filter((row) => row.distanceLy == null).map((row) => row.name).sort();
      const withDistance = new Set(messier.filter((row) => row.distanceLy != null).map((row) => row.name)).size;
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
