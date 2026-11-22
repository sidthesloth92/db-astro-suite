import fs from "fs";
import path from "path";
import readline from "readline";
import zlib from "zlib";
import {
  CATALOG_SOURCE_KEYS,
  GLADE_SOURCE,
  GLADE_TARGET_STATE,
} from "../../src/constants/catalog-build.constants.js";
import {
  CATALOG_FLAG,
  GLADE_CATALOG,
  HYPERLEDA_CATALOG,
  SPATIAL_TIER,
  SPATIAL_TIER_TABLES,
} from "../../src/constants/catalog.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { decBounds, raRanges } from "../../src/utils/catalog-query.util.js";
import {
  failsHostGuard,
  failsLatitudeRule,
  gladeCatalogRow,
  hostGuardRadiusDeg,
  isGladeQuasar,
  isListedInHyperLeda,
  parseGladeLine,
  planHyperLedaFill,
} from "../../src/utils/glade.util.js";
import {
  ARCSEC_PER_DEG,
  SkyPointIndex,
  angularSeparationDeg,
  galacticLatitudeDeg,
} from "../../src/utils/sky-geometry.util.js";
import { fileExists } from "./catalog-fetch.util.mjs";
import { prepareCatalogRowInsert } from "./catalog-schema.util.mjs";
import { hasProgress, runAtomicStep } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/glade.util.js").GladeRow} GladeRow */

/**
 * Loader of the GLADE+ deep galaxies (source key `glade_v1`). HyperLEDA holds
 * 3.4 million galaxies; GLADE+ adds the 2MASS and WISExSuperCOSMOS galaxies it
 * does not list, most of them with a photometric redshift. The 23 million
 * line file is streamed from the cache; nothing is fetched.
 *
 * What a line becomes, in this order:
 * 1. a quasar is skipped (Milliquas covers quasars);
 * 2. a galaxy HyperLEDA lists is never inserted; its HyperLEDA row takes the
 *    magnitude or distance it lacks;
 * 3. any other galaxy within 3 arcsec of a HyperLEDA galaxy is that galaxy:
 *    same treatment;
 * 4. within 2 arcsec of a catalogue star it is taken for the star and skipped;
 * 5. without a 2MASS name and within 20 degrees of the galactic plane it is
 *    skipped (those are mostly stars);
 * 6. inside the disc of a large HyperLEDA galaxy it is skipped, unless a
 *    spectroscopic redshift shows a background galaxy;
 * 7. otherwise it is inserted as a `GLADE` galaxy.
 */

/**
 * @typedef {Object} GladeLoadOptions
 * @property {string} cacheDir - Absolute path of the download cache
 * @property {number} [maxLines] - Stop after this many lines (smoke tests)
 * @property {number} [minRows] - Fewest inserted galaxies to accept (defaults to the source's constant)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Reads the HyperLEDA rows into memory: what each still lacks, where it is,
 * and the large ones that act as hosts.
 *
 * @param {Database} db
 * @returns {Object} Lookup structures over the HyperLEDA rows
 */
function readHyperLedaState(db) {
  const count = db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = ?").get(HYPERLEDA_CATALOG).n;
  const ids = new Int32Array(count);
  const ra = new Float64Array(count);
  const dec = new Float64Array(count);
  const state = new Uint8Array(count);
  const pgcNumbers = new Int32Array(count);
  const hosts = [];
  let maxPgc = 0;
  let i = 0;
  for (const row of db
    .prepare(
      `SELECT id, entryId, ra, dec, magnitude, distanceLy, redshift, sizeArcmin, flags
         FROM objects WHERE catalog = ?`,
    )
    .iterate(HYPERLEDA_CATALOG)) {
    ids[i] = row.id;
    ra[i] = row.ra;
    dec[i] = row.dec;
    state[i] =
      (row.magnitude === null ? GLADE_TARGET_STATE.NEEDS_MAGNITUDE : 0) |
      (row.distanceLy === null ? GLADE_TARGET_STATE.NEEDS_DISTANCE : 0) |
      ((row.flags ?? 0) & CATALOG_FLAG.REDSHIFT_REJECTED ? GLADE_TARGET_STATE.REDSHIFT_REJECTED : 0);
    const pgc = Number.parseInt(String(row.entryId).replace(/^PGC\s*/i, ""), 10);
    pgcNumbers[i] = Number.isFinite(pgc) ? pgc : -1;
    if (pgc > maxPgc) maxPgc = pgc;
    const guardRadiusDeg = hostGuardRadiusDeg(row.sizeArcmin);
    if (guardRadiusDeg > 0) hosts.push({ ra: row.ra, dec: row.dec, guardRadiusDeg, redshift: row.redshift });
    i++;
  }
  const byPgc = new Int32Array(maxPgc + 1).fill(-1);
  for (let k = 0; k < count; k++) if (pgcNumbers[k] >= 0) byPgc[pgcNumbers[k]] = k;

  // Hosts whose guard radius fits one cell go into a point index; the few
  // giants (the Magellanic Clouds, M 31...) are checked one by one.
  const indexedHosts = hosts.filter((host) => host.guardRadiusDeg <= GLADE_SOURCE.hostCellDeg);
  const giantHosts = hosts.filter((host) => host.guardRadiusDeg > GLADE_SOURCE.hostCellDeg);
  return {
    ids,
    state,
    byPgc,
    positions: new SkyPointIndex(ra, dec, GLADE_SOURCE.positionCellDeg),
    indexedHosts,
    hostIndex: new SkyPointIndex(
      indexedHosts.map((host) => host.ra),
      indexedHosts.map((host) => host.dec),
      GLADE_SOURCE.hostCellDeg,
    ),
    giantHosts,
  };
}

/**
 * Prepares the star veto: is there a catalogue star within 2 arcsec of a
 * position? Answered from the star tier of the spatial indexes.
 *
 * @param {Database} db
 * @returns {(ra: number, dec: number) => boolean}
 */
function starVeto(db) {
  const radiusDeg = GLADE_SOURCE.starVetoArcsec / ARCSEC_PER_DEG;
  const inBox = db
    .prepare(
      `SELECT minRA, minDec FROM ${SPATIAL_TIER_TABLES[SPATIAL_TIER.STARS]}
        WHERE maxRA >= ? AND minRA <= ? AND maxDec >= ? AND minDec <= ?`,
    )
    .raw();
  return (ra, dec) => {
    const { minDec, maxDec } = decBounds(dec, radiusDeg);
    for (const { minRA, maxRA } of raRanges(ra, dec, radiusDeg)) {
      for (const [starRa, starDec] of inBox.all(minRA, maxRA, minDec, maxDec)) {
        if (angularSeparationDeg(ra, dec, starRa, starDec) <= radiusDeg) return true;
      }
    }
    return false;
  };
}

/**
 * Finds the large HyperLEDA galaxy whose disc a position lies in, if any.
 *
 * @param {Object} hyperLeda - Structures from {@link readHyperLedaState}
 * @param {number} ra
 * @param {number} dec
 * @returns {{ redshift: number | null } | null} The host, or null when the position is in no disc
 */
function hostAt(hyperLeda, ra, dec) {
  let found = null;
  hyperLeda.hostIndex.forEachWithin(ra, dec, GLADE_SOURCE.hostCellDeg, (index, separation) => {
    const host = hyperLeda.indexedHosts[index];
    if (found === null && separation <= host.guardRadiusDeg) found = host;
  });
  if (found !== null) return found;
  for (const host of hyperLeda.giantHosts) {
    if (angularSeparationDeg(ra, dec, host.ra, host.dec) <= host.guardRadiusDeg) return host;
  }
  return null;
}

/**
 * Loads the GLADE+ galaxies as one atomic step. Needs the HyperLEDA galaxies
 * (to recognise the ones it already has) and a current star index (for the
 * star veto). Rows of an earlier, interrupted load are replaced.
 *
 * @param {Database} db
 * @param {GladeLoadOptions} options
 * @returns {Promise<boolean>} True when the galaxies were (re)loaded this run
 */
export function loadGlade(db, { cacheDir, maxLines = Infinity, minRows, rebuild }) {
  const source = CATALOG_SOURCE_KEYS.glade;
  const file = path.join(cacheDir, GLADE_SOURCE.cacheFile);
  return runAtomicStep(db, {
    source,
    label: "GLADE+ galaxies",
    minRows,
    rebuild,
    requires: [CATALOG_SOURCE_KEYS.hyperLeda],
    keepsStarIndex: true,
    prepare: async () => {
      if (!(await fileExists(file))) {
        throw new CatalogBuildError(
          source,
          `${file} is missing. Download it from ${GLADE_SOURCE.downloadUrl} (1.9 GB) and run the build again.`,
        );
      }
    },
    apply: async () => {
      if (!hasProgress(db, CATALOG_SOURCE_KEYS.starIndex)) {
        throw new CatalogBuildError(source, `${source} needs the star index, which is not current.`);
      }
      const removed = db.prepare("DELETE FROM objects WHERE catalog = ?").run(GLADE_CATALOG).changes;
      if (removed > 0) console.log(`  removed ${removed} old ${GLADE_CATALOG} rows.`);

      const hyperLeda = readHyperLedaState(db);
      console.log(
        `  GLADE+: ${hyperLeda.ids.length} HyperLEDA galaxies in memory, ` +
          `${hyperLeda.indexedHosts.length + hyperLeda.giantHosts.length} of them large enough to guard their disc.`,
      );
      const nearStar = starVeto(db);
      const matchRadiusDeg = GLADE_SOURCE.hyperLedaMatchArcsec / ARCSEC_PER_DEG;
      const insert = prepareCatalogRowInsert(db);
      const fillMagnitude = db.prepare("UPDATE objects SET magnitude = ?, magBand = ? WHERE id = ?");
      const fillDistance = db.prepare(
        `UPDATE objects SET distanceLy = ?, distanceMethod = ?, redshift = COALESCE(redshift, ?),
                flags = COALESCE(flags, 0) | ${CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW}
          WHERE id = ?`,
      );

      const stats = {
        lines: 0, unparsed: 0, quasars: 0,
        listedInHyperLeda: 0, listedNotFound: 0, matchedByPosition: 0,
        filledMagnitude: 0, filledDistance: 0,
        starVeto: 0, latitudeVeto: 0, hostVeto: 0, unnamed: 0,
        inserted: 0, withMagnitude: 0, withDistance: 0, unverified: 0, redshiftRejected: 0,
      };

      /**
       * Lets the HyperLEDA row at `index` take what it lacks from a GLADE+ row.
       *
       * @param {number} index
       * @param {GladeRow} row
       * @returns {void}
       */
      const fillHyperLedaRow = (index, row) => {
        const bits = hyperLeda.state[index];
        const changes = planHyperLedaFill(
          {
            needsMagnitude: (bits & GLADE_TARGET_STATE.NEEDS_MAGNITUDE) !== 0,
            needsDistance: (bits & GLADE_TARGET_STATE.NEEDS_DISTANCE) !== 0,
            redshiftRejected: (bits & GLADE_TARGET_STATE.REDSHIFT_REJECTED) !== 0,
          },
          row,
        );
        if (changes === null) return;
        const id = hyperLeda.ids[index];
        if (changes.magnitude !== undefined) {
          fillMagnitude.run(changes.magnitude, changes.magBand, id);
          hyperLeda.state[index] &= ~GLADE_TARGET_STATE.NEEDS_MAGNITUDE;
          stats.filledMagnitude++;
        }
        if (changes.distanceLy !== undefined) {
          fillDistance.run(changes.distanceLy, changes.distanceMethod, changes.redshift, id);
          hyperLeda.state[index] &= ~GLADE_TARGET_STATE.NEEDS_DISTANCE;
          stats.filledDistance++;
        }
      };

      const compressed = fs.createReadStream(file);
      const text = compressed.pipe(zlib.createGunzip());
      const lines = readline.createInterface({ input: text, crlfDelay: Infinity });
      try {
        await readLines();
      } finally {
        // A smoke run stops early: do not leave the file being read.
        lines.close();
        text.destroy();
        compressed.destroy();
      }

      /**
       * Reads the file line by line and applies the rules.
       *
       * @returns {Promise<void>}
       */
      async function readLines() {
        for await (const line of lines) {
          if (stats.lines >= maxLines) break;
          stats.lines++;
          if (stats.lines % 2_000_000 === 0) {
            console.log(`  ...${stats.lines} lines, ${stats.inserted} galaxies inserted`);
          }
          const row = parseGladeLine(line);
          if (row === null) {
            stats.unparsed++;
            continue;
          }
          if (isGladeQuasar(row)) {
            stats.quasars++;
            continue;
          }
          if (isListedInHyperLeda(row)) {
            stats.listedInHyperLeda++;
            let index = row.pgc !== null && row.pgc < hyperLeda.byPgc.length ? hyperLeda.byPgc[row.pgc] : -1;
            if (index < 0) index = hyperLeda.positions.nearestWithin(row.ra, row.dec, matchRadiusDeg);
            if (index < 0) stats.listedNotFound++;
            else fillHyperLedaRow(index, row);
            continue;
          }
          const index = hyperLeda.positions.nearestWithin(row.ra, row.dec, matchRadiusDeg);
          if (index >= 0) {
            stats.matchedByPosition++;
            fillHyperLedaRow(index, row);
            continue;
          }
          if (nearStar(row.ra, row.dec)) {
            stats.starVeto++;
            continue;
          }
          const latitude = galacticLatitudeDeg(row.ra, row.dec);
          if (failsLatitudeRule(row, latitude)) {
            stats.latitudeVeto++;
            continue;
          }
          const host = hostAt(hyperLeda, row.ra, row.dec);
          if (host !== null && failsHostGuard(row, host.redshift)) {
            stats.hostVeto++;
            continue;
          }
          const catalogRow = gladeCatalogRow(row, latitude);
          if (catalogRow === null) {
            stats.unnamed++;
            continue;
          }
          insert.run(catalogRow);
          stats.inserted++;
          if (catalogRow.magnitude !== null) stats.withMagnitude++;
          if (catalogRow.distanceLy !== null) stats.withDistance++;
          if ((catalogRow.flags ?? 0) & CATALOG_FLAG.UNVERIFIED) stats.unverified++;
          if ((catalogRow.flags ?? 0) & CATALOG_FLAG.REDSHIFT_REJECTED) stats.redshiftRejected++;
        }
      }

      console.log(
        `  GLADE+: ${stats.lines} lines read (${stats.unparsed} unusable). Removed by rule: ` +
          `quasar ${stats.quasars}; listed in HyperLEDA ${stats.listedInHyperLeda} ` +
          `(${stats.listedNotFound} of them not among the loaded galaxies); ` +
          `within ${GLADE_SOURCE.hyperLedaMatchArcsec} arcsec of a HyperLEDA galaxy ${stats.matchedByPosition}; ` +
          `star veto ${stats.starVeto}; latitude rule ${stats.latitudeVeto}; host guard ${stats.hostVeto}; ` +
          `no 2MASS or WISE name ${stats.unnamed}.`,
      );
      console.log(
        `  GLADE+: ${stats.inserted} galaxies inserted, ${stats.withMagnitude} with a magnitude, ` +
          `${stats.withDistance} with a distance, ${stats.unverified} flagged unverified, ` +
          `${stats.redshiftRejected} with their redshift rejected. HyperLEDA rows filled: ` +
          `${stats.filledMagnitude} gained a magnitude, ${stats.filledDistance} a distance.`,
      );
      return stats.inserted;
    },
  });
}
