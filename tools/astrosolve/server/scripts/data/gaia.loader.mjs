import axios from "axios";
import {
  CATALOG_SOURCE_KEYS,
  GAIA_ARCHIVE,
} from "../../src/constants/catalog-build.constants.js";
import { CatalogBuildError } from "../../src/models/errors.model.js";
import { minimumRowsFor } from "../../src/utils/catalog-build.util.js";
import {
  gaiaCountQuery,
  gaiaDataQuery,
  gaiaGroupedCountQuery,
  gaiaStarToRowValues,
  gaiaTileKey,
  gaiaTileKeyOf,
  gaiaTileStrips,
  gaiaTiles,
  parseGaiaCount,
  parseGaiaGroupedCounts,
  parseGaiaStars,
} from "../../src/utils/gaia-tiles.util.js";
import { isLoaded, markLoaded, markSpatialIndexesStale } from "./load-progress.util.mjs";

/** @typedef {import("better-sqlite3").Database} Database */
/** @typedef {import("../../src/utils/gaia-tiles.util.js").SkyBox} SkyBox */
/** @typedef {import("../../src/utils/gaia-tiles.util.js").GaiaStar} GaiaStar */

/**
 * The Gaia DR3 stars of the catalogue (G <= 15, about 37 million): the sweep
 * that loads them tile by tile, and the verification that compares every tile
 * with the archive's own count and refetches the ones that came up short.
 *
 * The first full sweep lost 460,000 stars in the densest Milky Way tiles
 * without any error: the archive cuts an answer short silently. Every fetch
 * here therefore sends `MAXREC`, splits a dense tile into strips, and only
 * accepts a tile when the rows received add up to the archive's count.
 */

/**
 * Access to the Gaia archive, as the loader needs it.
 *
 * @typedef {Object} GaiaArchive
 * @property {() => Promise<Map<string, number>>} countByTile - Star count of every tile, by tile key
 * @property {(box: SkyBox) => Promise<number>} countBox - Star count of one box
 * @property {(box: SkyBox) => Promise<GaiaStar[]>} fetchBox - The stars of one box
 */

/**
 * @typedef {Object} GaiaOptions
 * @property {GaiaArchive} [archive] - Archive access (defaults to the ESA service)
 * @property {SkyBox[]} [tiles] - Tiles to work on (defaults to the whole sky)
 * @property {boolean} [rebuild] - Overrides the builder's rebuild setting
 */

/**
 * Runs one ADQL query against the ESA archive and returns the CSV body,
 * retrying transient failures with a linear backoff.
 *
 * @param {string} adql
 * @returns {Promise<string>}
 * @throws {CatalogBuildError} When every attempt failed
 */
async function queryEsaArchive(adql) {
  let lastError = null;
  for (let attempt = 1; attempt <= GAIA_ARCHIVE.maxAttempts; attempt++) {
    try {
      const response = await axios.get(GAIA_ARCHIVE.url, {
        params: {
          REQUEST: "doQuery",
          LANG: "ADQL",
          FORMAT: "csv",
          MAXREC: GAIA_ARCHIVE.maxRec,
          QUERY: adql,
        },
        responseType: "text",
        timeout: GAIA_ARCHIVE.timeoutMs,
      });
      return String(response.data);
    } catch (err) {
      lastError = err;
      if (attempt < GAIA_ARCHIVE.maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * GAIA_ARCHIVE.backoffMs));
      }
    }
  }
  throw new CatalogBuildError(
    CATALOG_SOURCE_KEYS.gaiaVerify,
    `The Gaia archive could not be reached after ${GAIA_ARCHIVE.maxAttempts} attempts: ${lastError?.message}`,
  );
}

/**
 * Fails an archive answer that could not be parsed.
 *
 * @template T
 * @param {T | null} parsed
 * @param {string} what - What was asked for, for the error
 * @returns {T}
 * @throws {CatalogBuildError} When `parsed` is null
 */
function requireParsed(parsed, what) {
  if (parsed === null) {
    throw new CatalogBuildError(
      CATALOG_SOURCE_KEYS.gaiaVerify,
      `The Gaia archive answered ${what} with something that is not the expected table.`,
    );
  }
  return parsed;
}

/**
 * Creates the access to the ESA Gaia archive.
 *
 * @param {Object} [options]
 * @param {(adql: string) => Promise<string>} [options.query] - Runs one ADQL query, returns CSV
 * @returns {GaiaArchive}
 */
export function createGaiaArchive({ query = queryEsaArchive } = {}) {
  return Object.freeze({
    async countByTile() {
      return requireParsed(
        parseGaiaGroupedCounts(await query(gaiaGroupedCountQuery())),
        "the count of every tile",
      );
    },
    async countBox(box) {
      return requireParsed(parseGaiaCount(await query(gaiaCountQuery(box))), "a count");
    },
    async fetchBox(box) {
      return requireParsed(parseGaiaStars(await query(gaiaDataQuery(box))), "a star query");
    },
  });
}

/**
 * Fetches every star of a tile, strip by strip, and only returns them when
 * they add up to the archive's count of the tile.
 *
 * @param {GaiaArchive} archive
 * @param {SkyBox} tile
 * @param {number} expected - The archive's star count of the tile
 * @returns {Promise<GaiaStar[]>}
 * @throws {CatalogBuildError} When the rows received do not match the count
 */
async function fetchTileStars(archive, tile, expected) {
  const stars = [];
  for (const strip of gaiaTileStrips(tile, expected)) {
    const part = await archive.fetchBox(strip);
    if (part.length >= GAIA_ARCHIVE.maxRec) {
      throw new CatalogBuildError(
        CATALOG_SOURCE_KEYS.gaiaVerify,
        `Gaia tile ${gaiaTileKey(tile)}: a strip returned ${part.length} rows, the row cap. It was cut short.`,
      );
    }
    for (const star of part) stars.push(star);
  }
  if (stars.length !== expected) {
    throw new CatalogBuildError(
      CATALOG_SOURCE_KEYS.gaiaVerify,
      `Gaia tile ${gaiaTileKey(tile)}: received ${stars.length} stars, the archive counts ${expected}.`,
    );
  }
  return stars;
}

/**
 * Creates the bookkeeping table of verified tiles when it is missing. A tile
 * is listed once its local row count equals the archive's.
 *
 * @param {Database} db
 * @returns {void}
 */
function ensureTileCheckTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS gaia_tile_checks (
      tile_key TEXT PRIMARY KEY,
      archive_rows INTEGER,
      verified_at TEXT
    )
  `);
}

/**
 * Replaces the Gaia rows of one tile with the given stars and records the
 * tile as loaded and verified, all in one transaction. The new rows change
 * the star positions on disk, so the spatial indexes are marked stale.
 *
 * @param {Database} db
 * @param {SkyBox} tile
 * @param {GaiaStar[]} stars
 * @returns {number} Rows the tile held before
 */
function replaceTile(db, tile, stars) {
  const key = gaiaTileKey(tile);
  return db.transaction(() => {
    const removed = db
      .prepare(
        "DELETE FROM objects WHERE catalog = 'Gaia' AND ra >= ? AND ra < ? AND dec >= ? AND dec < ?",
      )
      .run(tile.raLo, tile.raHi, tile.decLo, tile.decHi).changes;
    const insert = db.prepare(
      `INSERT INTO objects (catalog, entryId, name, commonName, type, ra, dec, magnitude, sizeArcmin, distanceLy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const star of stars) insert.run(...gaiaStarToRowValues(star));
    db.prepare(
      `INSERT INTO gaia_tiles (tile_key, rows, completed_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(tile_key) DO UPDATE SET rows = excluded.rows, completed_at = excluded.completed_at`,
    ).run(key, stars.length);
    markTileVerified(db, key, stars.length);
    markSpatialIndexesStale(db);
    return removed;
  })();
}

/**
 * Records a tile as matching the archive.
 *
 * @param {Database} db
 * @param {string} key
 * @param {number} archiveRows
 * @returns {void}
 */
function markTileVerified(db, key, archiveRows) {
  db.prepare(
    `INSERT INTO gaia_tile_checks (tile_key, archive_rows, verified_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(tile_key) DO UPDATE SET archive_rows = excluded.archive_rows, verified_at = excluded.verified_at`,
  ).run(key, archiveRows);
}

/**
 * Runs a task for every item with a bounded number in flight. The tasks only
 * overlap while they wait on the network; database writes are synchronous.
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => Promise<void>} task
 * @returns {Promise<void>}
 */
async function inPool(items, task) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(
    Array.from({ length: Math.min(GAIA_ARCHIVE.concurrency, items.length) }, worker),
  );
}

/**
 * Loads the Gaia tiles that are not in the catalogue yet. Each tile is counted
 * on the archive, fetched in strips with an explicit row cap, checked against
 * the count and stored with its completion record in one transaction, so the
 * sweep resumes where it stopped. A tile that keeps failing is reported and
 * left for the next run; it does not stop the others.
 *
 * @param {Database} db
 * @param {GaiaOptions} [options]
 * @returns {Promise<boolean>} True when stars were loaded this run
 */
export async function loadGaia(db, { archive = createGaiaArchive(), tiles = gaiaTiles(), rebuild } = {}) {
  ensureTileCheckTable(db);
  const done = rebuild
    ? new Set()
    : new Set(db.prepare("SELECT tile_key FROM gaia_tiles").all().map((row) => row.tile_key));
  const pending = tiles.filter((tile) => !done.has(gaiaTileKey(tile)));
  if (pending.length === 0) {
    console.log(`✓ Gaia already loaded (${tiles.length} tiles), skipping.`);
    return false;
  }
  console.log(
    `Downloading Gaia DR3 G<=${GAIA_ARCHIVE.magnitudeLimit}: ${pending.length} of ${tiles.length} tiles remaining ` +
      `(${GAIA_ARCHIVE.tileDeg} degrees, ${GAIA_ARCHIVE.concurrency} at a time)...`,
  );
  const progress = { stars: 0, tiles: 0, failed: 0 };
  await inPool(pending, async (tile) => {
    try {
      const expected = await archive.countBox(tile);
      const stars = await fetchTileStars(archive, tile, expected);
      replaceTile(db, tile, stars);
      progress.stars += stars.length;
    } catch (err) {
      if (!(err instanceof CatalogBuildError)) throw err;
      progress.failed++;
      console.warn(`  Gaia tile ${gaiaTileKey(tile)} failed, left for the next run: ${err.message}`);
    }
    progress.tiles++;
    if (progress.tiles % 25 === 0 || progress.tiles === pending.length) {
      console.log(
        `  Gaia progress: ${progress.tiles}/${pending.length} tiles, ${progress.stars} stars (${progress.failed} failed).`,
      );
    }
  });
  console.log(
    `Gaia DR3 loaded this run: ${progress.stars} stars in ${progress.tiles - progress.failed} tiles (${progress.failed} failed).`,
  );
  return progress.stars > 0;
}

/**
 * Counts the Gaia rows of the catalogue per tile, in one pass over the table.
 *
 * @param {Database} db
 * @returns {Map<string, number>} Row count by tile key
 */
function countLocalTiles(db) {
  const counts = new Map();
  for (const { ra, dec, n } of db
    .prepare(
      `SELECT MIN(ra) AS ra, MIN(dec) AS dec, COUNT(*) AS n FROM objects WHERE catalog = 'Gaia'
        GROUP BY CAST(ra / ${GAIA_ARCHIVE.tileDeg} AS INTEGER), CAST((dec + 90) / ${GAIA_ARCHIVE.tileDeg} AS INTEGER)`,
    )
    .iterate()) {
    const key = gaiaTileKeyOf(ra, dec);
    counts.set(key, (counts.get(key) ?? 0) + n);
  }
  return counts;
}

/**
 * Verifies the Gaia stars against the archive (source key `gaia_verify_v1`).
 * Every tile's row count is compared with the archive's count; a tile that
 * differs is deleted and fetched again, in strips, until the rows received
 * equal the count. Each tile is replaced and recorded in its own transaction,
 * so an interrupted run resumes with the tiles that are left.
 *
 * The step needs the archive. When it cannot be reached, or a tile cannot be
 * brought to the archive's count, the failure is reported, the key stays
 * unrecorded (the builder then exits non-zero and names it) and everything
 * verified so far is kept.
 *
 * @param {Database} db
 * @param {GaiaOptions} [options]
 * @returns {Promise<boolean>} True when stars were replaced this run
 */
export async function verifyGaia(db, { archive = createGaiaArchive(), tiles = gaiaTiles(), rebuild } = {}) {
  const source = CATALOG_SOURCE_KEYS.gaiaVerify;
  if (isLoaded(db, source, rebuild)) {
    console.log(`✓ ${source} already loaded, skipping.`);
    return false;
  }
  ensureTileCheckTable(db);
  const startedAt = Date.now();
  let changed = false;
  try {
    const verified = new Set(
      db.prepare("SELECT tile_key FROM gaia_tile_checks").all().map((row) => row.tile_key),
    );
    const pending = tiles.filter((tile) => !verified.has(gaiaTileKey(tile)));
    if (pending.length > 0) {
      console.log(`Verifying ${pending.length} Gaia tile(s) against the archive...`);
      const archiveCounts = await archive.countByTile();
      const localCounts = countLocalTiles(db);
      const differing = [];
      let missing = 0;
      for (const tile of pending) {
        const key = gaiaTileKey(tile);
        const expected = archiveCounts.get(key) ?? 0;
        const local = localCounts.get(key) ?? 0;
        if (local === expected) {
          markTileVerified(db, key, expected);
        } else {
          differing.push({ tile, expected, local });
          missing += expected - local;
        }
      }
      console.log(
        `  ${pending.length - differing.length} tile(s) match the archive, ${differing.length} differ ` +
          `(${missing} stars missing in total).`,
      );
      const failures = [];
      // Largest gaps first, so the tiles that matter most are repaired first.
      differing.sort((a, b) => Math.abs(b.expected - b.local) - Math.abs(a.expected - a.local));
      await inPool(differing, async ({ tile, expected, local }) => {
        const key = gaiaTileKey(tile);
        const tileStartedAt = Date.now();
        try {
          const stars = await fetchTileStars(archive, tile, expected);
          replaceTile(db, tile, stars);
          changed = true;
          console.log(
            `  Gaia tile ${key}: ${local} rows replaced by ${stars.length} ` +
              `in ${((Date.now() - tileStartedAt) / 1000).toFixed(1)}s.`,
          );
        } catch (err) {
          if (!(err instanceof CatalogBuildError)) throw err;
          failures.push(key);
          console.warn(`  Gaia tile ${key} could not be repaired: ${err.message}`);
        }
      });
      if (failures.length > 0) {
        throw new CatalogBuildError(
          source,
          `${failures.length} Gaia tile(s) still differ from the archive: ${failures.join(", ")}.`,
        );
      }
    }
    markLoaded(db, source, minimumRowsFor(source));
    console.log(
      `Gaia verified against the archive (${source}) in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`,
    );
  } catch (err) {
    if (!(err instanceof CatalogBuildError)) throw err;
    console.error(`✗ Gaia verification FAILED: ${err.message}`);
  }
  return changed;
}
