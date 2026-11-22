import {
  CATALOG_SOURCE_KEYS,
  GALAXY_CROSS_FILL_COLUMNS,
  SUPERSEDED_SOURCE_KEYS,
} from "../../src/constants/catalog-build.constants.js";
import {
  HYPERLEDA_CATALOG,
  MESSIER_CATALOG,
  OPEN_NGC_CATALOG,
} from "../../src/constants/catalog.constants.js";
import { formatDesignation, normalizeName } from "../../src/utils/designation-key.util.js";
import { decBounds, raRanges } from "../../src/utils/catalog-query.util.js";
import {
  crossFillSearchRadiusDeg,
  galaxyMatchKey,
  isGalaxyType,
  messierParentDesignations,
  pickGalaxyByPosition,
  planCrossFillWithdrawal,
  planGalaxyCrossFill,
} from "../../src/utils/galaxy-crossfill.util.js";
import { FAMOUS_DISTANCE_BY_KEY } from "./famous-object-distances.constants.mjs";
import { runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Cross-fill of the OpenNGC and Messier galaxy rows (source key
 * `ngc_from_hyperleda_v2`). A third of the NGC/IC galaxies have no distance
 * of their own; their HyperLEDA row, loaded just before, has one. This step
 * copies the missing magnitude, distance, redshift, morphology, axis ratio and
 * position angle onto the OpenNGC and Messier rows, so they are complete even
 * when the HyperLEDA row is not part of the answer for a field.
 *
 * A row finds its HyperLEDA galaxy by designation, or failing that by
 * position (the single HyperLEDA galaxy within 10 arcsec or a tenth of the
 * row's size). Version 2 added the positional match and withdraws what
 * version 1 copied from a HyperLEDA redshift that has since been rejected.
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
    .iterate(HYPERLEDA_CATALOG);
  const byKey = new Map();
  for (const row of rows) byKey.set(galaxyMatchKey(row.name), row);
  return byKey;
}

/**
 * Prepares the lookup of the HyperLEDA galaxies around a position, through
 * the coordinate index of the objects table.
 *
 * @param {Database} db
 * @returns {(target: { ra: number, dec: number, sizeArcmin?: number | null }) => Object[]}
 */
function hyperLedaNeighbourLookup(db) {
  const inBox = db.prepare(
    `SELECT name, ra, dec, ${GALAXY_CROSS_FILL_COLUMNS.join(", ")} FROM objects
      WHERE ra BETWEEN ? AND ? AND dec BETWEEN ? AND ? AND catalog = ?`,
  );
  return (target) => {
    const radiusDeg = crossFillSearchRadiusDeg(target.sizeArcmin);
    const { minDec, maxDec } = decBounds(target.dec, radiusDeg);
    return raRanges(target.ra, target.dec, radiusDeg).flatMap(({ minRA, maxRA }) =>
      inBox.all(minRA, maxRA, minDec, maxDec, HYPERLEDA_CATALOG),
    );
  };
}

/**
 * Fills the missing values of every OpenNGC and Messier galaxy row from the
 * HyperLEDA row of the same galaxy. An OpenNGC row is matched by its
 * designation; a Messier row through the NGC/IC object it stands for; a row
 * without a designation match by position. Existing values are never
 * overwritten and a curated literature distance wins over the HyperLEDA one.
 * Runs as one atomic step, after `hyperleda_v3`.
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
    supersedes: SUPERSEDED_SOURCE_KEYS[CATALOG_SOURCE_KEYS.ngcFromHyperLeda],
    keepsStarIndex: true,
    apply: () => {
      const hyperLeda = readHyperLedaNgcRows(db);
      const neighbours = hyperLedaNeighbourLookup(db);
      const targets = db
        .prepare(
          `SELECT id, catalog, name, commonName, type, ra, dec, sizeArcmin, ${GALAXY_CROSS_FILL_COLUMNS.join(", ")}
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
      const stats = {
        galaxies: 0, matched: 0, byPosition: 0, updated: 0, magnitude: 0, distance: 0, withdrawn: 0,
      };
      for (const target of targets) {
        if (!isGalaxyType(target.type)) continue;
        stats.galaxies++;
        const designations =
          target.catalog === MESSIER_CATALOG
            ? messierParentDesignations(target, ngcNamesByPosition.get(positionKey(target)) ?? [])
            : [target.name];
        let source = designations
          .map((designation) => hyperLeda.get(galaxyMatchKey(designation)))
          .find((row) => row !== undefined);
        if (!source) {
          source = pickGalaxyByPosition(target, neighbours(target)) ?? undefined;
          if (source) stats.byPosition++;
        }
        if (!source) continue;
        stats.matched++;

        // First take back what an earlier version copied from a redshift that
        // is no longer believed, then fill what is missing.
        const withdrawal = planCrossFillWithdrawal(target, source);
        if (withdrawal !== null) stats.withdrawn++;
        const current = { ...target, ...withdrawal };
        const curated = curatedDistances.get(normalizeName(formatDesignation(target.name)));
        const fill = planGalaxyCrossFill(current, source, curated ?? null);
        if (withdrawal === null && fill === null) continue;
        const changes = { ...withdrawal, ...fill };
        update.run({
          id: target.id,
          ...Object.fromEntries(GALAXY_CROSS_FILL_COLUMNS.map((column) => [column, target[column]])),
          ...changes,
        });
        stats.updated++;
        if (changes.magnitude != null) stats.magnitude++;
        if (changes.distanceLy != null) stats.distance++;
      }
      console.log(
        `  cross-fill: ${stats.galaxies} NGC/IC and Messier galaxy rows, ${stats.matched} matched in HyperLEDA ` +
          `(${stats.byPosition} of them by position), ${stats.galaxies - stats.matched} unmatched; ` +
          `${stats.updated} updated (${stats.magnitude} gained a magnitude, ${stats.distance} a distance, ` +
          `${stats.withdrawn} had a value from a rejected redshift withdrawn).`,
      );
      return stats.matched;
    },
  });
}
