import {
  CATALOG_SOURCE_KEYS,
  STAR_FILL,
} from "../../src/constants/catalog-build.constants.js";
import {
  DISTANCE_METHOD,
  OPEN_NGC_CATALOG,
  SPATIAL_TIER,
  SPATIAL_TIER_TABLES,
} from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { decBounds, raRanges } from "../../src/utils/catalog-query.util.js";
import { STAR_FILL_RADIUS_DEG, planStarFill } from "../../src/utils/star-fill.util.js";
import { hasProgress, runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */

/**
 * Star distance fill (source key `star_distance_fill_v1`). Tycho and the
 * named stars carry no parallax of their own, so their rows had no distance
 * and relied on being merged with a Gaia row at runtime. This step copies the
 * distance onto the row itself from the row of the same star (within 5
 * arcsec) in Hipparcos or Gaia, and gives the stars the NGC lists their
 * magnitude and distance the same way.
 */

/**
 * @typedef {Object} StarFillOptions
 * @property {number} [minRows] - Fewest filled rows to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Prepares the lookup of the star rows around a position, through the star
 * tier of the spatial indexes.
 *
 * @param {Database} db
 * @returns {(target: { ra: number, dec: number }) => Object[]}
 */
function starNeighbourLookup(db) {
  const inBox = db.prepare(
    `SELECT o.id, o.catalog, o.ra, o.dec, o.magnitude, o.magBand, o.distanceLy
       FROM ${SPATIAL_TIER_TABLES[SPATIAL_TIER.STARS]} r JOIN objects o ON o.id = r.id
      WHERE r.maxRA >= ? AND r.minRA <= ? AND r.maxDec >= ? AND r.minDec <= ?`,
  );
  return (target) => {
    const { minDec, maxDec } = decBounds(target.dec, STAR_FILL_RADIUS_DEG);
    return raRanges(target.ra, target.dec, STAR_FILL_RADIUS_DEG).flatMap(({ minRA, maxRA }) =>
      inBox.all(minRA, maxRA, minDec, maxDec),
    );
  };
}

/**
 * Fills star distances in place, as one atomic step:
 *
 * 1. every Hipparcos, Tycho or named star row that already has a distance of
 *    its own gets the `parallax` method (the 36 million Gaia rows are left
 *    alone; the API derives their method);
 * 2. every such row without a distance takes it from the Hipparcos or Gaia row
 *    of the same star;
 * 3. every NGC/IC row of type `*` or `**` takes its missing magnitude and
 *    distance from the star rows at its position.
 *
 * The step reads the star tier of the spatial indexes, which the builder
 * brings up to date just before, and moves no star, so that tier stays
 * current.
 *
 * @param {Database} db
 * @param {StarFillOptions} [options]
 * @returns {Promise<boolean>} True when the step ran this time
 */
export function fillStarDistances(db, { minRows, rebuild } = {}) {
  const source = CATALOG_SOURCE_KEYS.starDistanceFill;
  return runAtomicStep(db, {
    source,
    label: "Star distances",
    minRows,
    rebuild,
    keepsStarIndex: true,
    apply: () => {
      if (!hasProgress(db, CATALOG_SOURCE_KEYS.starIndex)) {
        throw new CatalogBuildError(source, `${source} needs the star index, which is not current.`);
      }
      const starCatalogs = STAR_FILL.targetCatalogs;
      const placeholders = starCatalogs.map(() => "?").join(", ");
      const ownParallax = db
        .prepare(
          `UPDATE objects SET distanceMethod = ?
            WHERE catalog IN (${placeholders}) AND distanceLy IS NOT NULL AND distanceMethod IS NULL`,
        )
        .run(DISTANCE_METHOD.PARALLAX, ...starCatalogs).changes;

      const neighbours = starNeighbourLookup(db);
      const update = db.prepare(
        `UPDATE objects SET distanceLy = @distanceLy, distanceMethod = @distanceMethod, flags = @flags,
                magnitude = @magnitude, magBand = @magBand
          WHERE id = @id`,
      );
      const columns = "id, catalog, type, ra, dec, magnitude, magBand, distanceLy, distanceMethod, flags";
      const targets = [
        ...db
          .prepare(`SELECT ${columns} FROM objects WHERE catalog IN (${placeholders}) AND distanceLy IS NULL`)
          .all(...starCatalogs),
        ...db
          .prepare(
            `SELECT ${columns} FROM objects WHERE catalog = ? AND type IN (${STAR_FILL.ngcStarTypes.map(() => "?").join(", ")})
              AND (distanceLy IS NULL OR magnitude IS NULL)`,
          )
          .all(OPEN_NGC_CATALOG, ...STAR_FILL.ngcStarTypes),
      ];

      const stats = new Map();
      let filled = 0;
      for (const target of targets) {
        const isNgcStar = target.catalog === OPEN_NGC_CATALOG;
        const entry = stats.get(target.catalog) ?? { rows: 0, distance: 0, magnitude: 0 };
        stats.set(target.catalog, entry);
        entry.rows++;
        const changes = planStarFill(target, neighbours(target), { fillMagnitude: isNgcStar });
        if (changes === null) continue;
        update.run({
          id: target.id,
          distanceLy: target.distanceLy,
          distanceMethod: target.distanceMethod,
          flags: target.flags,
          magnitude: target.magnitude,
          magBand: target.magBand,
          ...changes,
        });
        filled++;
        if (changes.distanceLy != null) entry.distance++;
        if (changes.magnitude != null) entry.magnitude++;
      }
      console.log(`  star fill: ${ownParallax} rows with a parallax of their own labelled.`);
      for (const [catalog, entry] of stats) {
        console.log(
          `  star fill: ${catalog}: ${entry.rows} rows to fill, ${entry.distance} gained a distance` +
            (catalog === OPEN_NGC_CATALOG ? `, ${entry.magnitude} a magnitude.` : "."),
        );
      }
      return filled;
    },
  });
}
