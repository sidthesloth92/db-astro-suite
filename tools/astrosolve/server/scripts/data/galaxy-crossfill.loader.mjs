import {
  CATALOG_SOURCE_KEYS,
  GALAXY_CROSS_FILL_COLUMNS,
} from "../../src/constants/catalog-build.constants.js";
import {
  GALAXY_SURVEY_CATALOG,
  MESSIER_CATALOG,
  OPEN_NGC_CATALOG,
} from "../../src/constants/catalog.constants.js";
import { formatDesignation, normalizeName } from "../../src/utils/designation-key.util.js";
import {
  galaxyMatchKey,
  isGalaxyType,
  messierParentDesignations,
  planGalaxyCrossFill,
} from "../../src/utils/galaxy-crossfill.util.js";
import { FAMOUS_DISTANCE_BY_KEY } from "./famous-object-distances.constants.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Cross-fill of the OpenNGC and Messier galaxy rows (source key
 * `ngc_from_hyperleda_v1`). A third of the NGC/IC galaxies have no distance
 * of their own; their HyperLEDA row, loaded just before, has one. This step
 * copies the missing magnitude, distance, redshift, morphology, axis ratio and
 * position angle onto the OpenNGC and Messier rows, so they are complete even
 * when the HyperLEDA row is not part of the answer for a field.
 */

/**
 * @typedef {Object} GalaxyCrossFillOptions
 * @property {number} [minRows] - Fewest matched galaxies to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 * @property {ReadonlyMap<string, number>} [curatedDistances] - Curated literature distances in
 *   light-years by normalised designation (defaults to the famous-object table)
 */

/**
 * Reads the HyperLEDA galaxies that carry an NGC or IC designation, keyed for
 * matching.
 *
 * @param {Database} db
 * @returns {Map<string, Object>} Match key to HyperLEDA row
 */
function readHyperLedaNgcRows(db) {
  const rows = db
    .prepare(
      `SELECT name, ${GALAXY_CROSS_FILL_COLUMNS.join(", ")} FROM objects
        WHERE catalog = ? AND (name LIKE 'NGC %' OR name LIKE 'IC %')`,
    )
    .iterate(GALAXY_SURVEY_CATALOG);
  const byKey = new Map();
  for (const row of rows) byKey.set(galaxyMatchKey(row.name), row);
  return byKey;
}

/**
 * Fills the missing values of every OpenNGC and Messier galaxy row from the
 * HyperLEDA row of the same galaxy. An OpenNGC row is matched by its
 * designation; a Messier row through the NGC/IC object it stands for. Existing
 * values are never overwritten and a curated literature distance wins over the
 * HyperLEDA one. Runs as one atomic step, after `hyperleda_v2`.
 *
 * @param {Database} db
 * @param {GalaxyCrossFillOptions} [options]
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function crossFillGalaxiesFromHyperLeda(
  db,
  { minRows, rebuild, curatedDistances = FAMOUS_DISTANCE_BY_KEY } = {},
) {
  return runAtomicStep(db, {
    source: CATALOG_SOURCE_KEYS.ngcFromHyperLeda,
    label: "NGC/IC and Messier galaxies from HyperLEDA",
    minRows,
    rebuild,
    requires: [CATALOG_SOURCE_KEYS.hyperLeda],
    apply: () => {
      const hyperLeda = readHyperLedaNgcRows(db);
      const targets = db
        .prepare(
          `SELECT id, catalog, name, commonName, type, ra, dec, ${GALAXY_CROSS_FILL_COLUMNS.join(", ")}
             FROM objects WHERE catalog IN (?, ?)`,
        )
        .all(OPEN_NGC_CATALOG, MESSIER_CATALOG);

      // A Messier row sits at the exact position of the NGC/IC row it was
      // copied from, which is how one with a popular name finds its NGC id.
      const positionKey = (row) => `${row.ra}|${row.dec}`;
      const ngcNamesByPosition = new Map();
      for (const row of targets) {
        if (row.catalog !== OPEN_NGC_CATALOG) continue;
        const names = ngcNamesByPosition.get(positionKey(row)) ?? [];
        ngcNamesByPosition.set(positionKey(row), [...names, row.name]);
      }

      const update = db.prepare(
        `UPDATE objects SET ${GALAXY_CROSS_FILL_COLUMNS.map((column) => `${column} = @${column}`).join(", ")}
          WHERE id = @id`,
      );
      const stats = { galaxies: 0, matched: 0, updated: 0, magnitude: 0, distance: 0 };
      for (const target of targets) {
        if (!isGalaxyType(target.type)) continue;
        stats.galaxies++;
        const designations =
          target.catalog === MESSIER_CATALOG
            ? messierParentDesignations(target, ngcNamesByPosition.get(positionKey(target)) ?? [])
            : [target.name];
        const source = designations
          .map((designation) => hyperLeda.get(galaxyMatchKey(designation)))
          .find((row) => row !== undefined);
        if (!source) continue;
        stats.matched++;

        const curated = curatedDistances.get(normalizeName(formatDesignation(target.name)));
        const changes = planGalaxyCrossFill(target, source, curated ?? null);
        if (changes === null) continue;
        update.run({
          id: target.id,
          ...Object.fromEntries(GALAXY_CROSS_FILL_COLUMNS.map((column) => [column, target[column]])),
          ...changes,
        });
        stats.updated++;
        if ("magnitude" in changes) stats.magnitude++;
        if ("distanceLy" in changes) stats.distance++;
      }
      console.log(
        `  cross-fill: ${stats.galaxies} NGC/IC and Messier galaxy rows, ${stats.matched} matched in HyperLEDA, ` +
          `${stats.updated} updated (${stats.magnitude} gained a magnitude, ${stats.distance} a distance).`,
      );
      return stats.matched;
    },
  });
}
