/**
 * Tests of the Gaia loader and the Gaia verification
 * (`scripts/data/gaia.loader.mjs`) against a fake archive.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { createGaiaArchive, loadGaia, verifyGaia } from "../../scripts/data/gaia.loader.mjs";
import { ensureCatalogSchema } from "../../scripts/data/catalog-schema.util.mjs";
import { hasProgress, markLoaded } from "../../scripts/data/load-progress.util.mjs";
import { CatalogBuildError } from "../models/errors.model.js";
import { GAIA_ARCHIVE } from "../constants/catalog-build.constants.js";
import { gaiaTileKey } from "../utils/gaia-tiles.util.js";

const SPARSE = { raLo: 0, raHi: 10, decLo: 0, decHi: 10 };
const DENSE = { raLo: 270, raHi: 280, decLo: -30, decHi: -20 };
const EMPTY = { raLo: 100, raHi: 110, decLo: 40, decHi: 50 };

/**
 * Makes `count` stars spread over a tile.
 *
 * @param {Object} tile
 * @param {number} count
 * @param {number} firstId
 * @returns {Object[]}
 */
function starsIn(tile, count, firstId) {
  return Array.from({ length: count }, (_, i) => ({
    sourceId: String(firstId + i),
    ra: tile.raLo + ((i + 0.5) / count) * (tile.raHi - tile.raLo),
    dec: tile.decLo + ((i * 7 + 3) % 10) + 0.5,
    magnitude: 10 + (i % 5),
    parallax: i % 3 === 0 ? null : 2.5,
  }));
}

/**
 * A fake archive holding a fixed set of stars. It answers the three calls
 * the loader makes and records them.
 *
 * @param {Object[]} stars
 * @param {Object} [faults]
 * @param {boolean} [faults.down] - Every call fails
 * @param {number} [faults.dropFromEachAnswer] - Stars silently cut from every data answer
 * @returns {Object}
 */
function fakeArchive(stars, { down = false, dropFromEachAnswer = 0 } = {}) {
  const inBox = (box) =>
    stars.filter((s) => s.ra >= box.raLo && s.ra < box.raHi && s.dec >= box.decLo && s.dec < box.decHi);
  const fake = {
    calls: { countByTile: 0, countBox: 0, fetchBox: [] },
    fail() {
      if (down) throw new CatalogBuildError("gaia_verify_v1", "The Gaia archive could not be reached after 3 attempts: ECONNREFUSED");
    },
    async countByTile() {
      fake.fail();
      fake.calls.countByTile++;
      const counts = new Map();
      for (const s of stars) {
        const raLo = Math.floor(s.ra / 10) * 10;
        const decLo = Math.floor((s.dec + 90) / 10) * 10 - 90;
        const key = gaiaTileKey({ raLo, raHi: raLo + 10, decLo, decHi: decLo + 10 });
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return counts;
    },
    async countBox(box) {
      fake.fail();
      fake.calls.countBox++;
      return inBox(box).length;
    },
    async fetchBox(box) {
      fake.fail();
      fake.calls.fetchBox.push(box);
      const found = inBox(box);
      return found.slice(0, Math.max(0, found.length - dropFromEachAnswer));
    },
  };
  return fake;
}

/**
 * Creates a catalogue holding the given Gaia stars (as the first sweep left
 * them) plus one HIP star and one galaxy that no Gaia step may touch.
 *
 * @param {Object[]} stars
 * @returns {Database.Database}
 */
function makeCatalogue(stars) {
  const db = new Database(":memory:");
  ensureCatalogSchema(db);
  const insert = db.prepare(
    "INSERT INTO objects (catalog, entryId, name, type, ra, dec, magnitude, distanceLy) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  insert.run("HIP", "HD 1", "HD 1", "Star", 275, -25, 6.5, 120);
  insert.run("NGC/IC", "NGC6522", "NGC6522", "GCl", 270.89, -30.03, 8.3, 25000);
  for (const s of stars) insert.run("Gaia", `Gaia DR3 ${s.sourceId}`, `Gaia DR3 ${s.sourceId}`, "Star", s.ra, s.dec, s.magnitude, null);
  return db;
}

/**
 * @param {Database.Database} db
 * @param {Object} tile
 * @returns {number} Gaia rows of the catalogue inside the tile
 */
function localCount(db, tile) {
  return db
    .prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'Gaia' AND ra >= ? AND ra < ? AND dec >= ? AND dec < ?")
    .get(tile.raLo, tile.raHi, tile.decLo, tile.decHi).n;
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("verifyGaia", () => {
  const sparseStars = starsIn(SPARSE, 40, 1000);
  const denseStars = starsIn(DENSE, 300, 5000);
  const TILES = [SPARSE, DENSE, EMPTY];

  it("refetches the tile that came up short and leaves the matching one alone", async () => {
    // The first sweep kept only 180 of the dense tile's 300 stars.
    const db = makeCatalogue([...sparseStars, ...denseStars.slice(0, 180)]);
    const sparseIdsBefore = db.prepare("SELECT id FROM objects WHERE catalog = 'Gaia' AND ra < 10 ORDER BY id").all();
    const archive = fakeArchive([...sparseStars, ...denseStars]);

    assert.equal(await verifyGaia(db, { archive, tiles: TILES }), true);

    assert.equal(localCount(db, DENSE), 300);
    assert.equal(localCount(db, SPARSE), 40);
    assert.deepEqual(
      db.prepare("SELECT id FROM objects WHERE catalog = 'Gaia' AND ra < 10 ORDER BY id").all(),
      sparseIdsBefore,
      "a tile that matches is not rewritten",
    );
    assert.deepEqual(archive.calls.fetchBox, [DENSE]);
    assert.equal(hasProgress(db, "gaia_verify_v1"), true);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gaia_tile_checks").get().n, 3);
    assert.equal(db.prepare("SELECT rows FROM gaia_tiles WHERE tile_key = '270_280_-30_-20'").get().rows, 300);
  });

  it("gives the refetched stars their name and parallax distance, and touches no other catalogue", async () => {
    const db = makeCatalogue(denseStars.slice(0, 10));
    await verifyGaia(db, { archive: fakeArchive(denseStars), tiles: [DENSE] });
    const star = db.prepare("SELECT * FROM objects WHERE name = 'Gaia DR3 5001'").get();
    assert.equal(star.catalog, "Gaia");
    assert.equal(star.type, "Star");
    assert.ok(Math.abs(star.distanceLy - 1304.6) < 0.1); // 2.5 mas
    assert.equal(db.prepare("SELECT distanceLy FROM objects WHERE name = 'Gaia DR3 5000'").get().distanceLy, null);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'HIP'").get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'NGC/IC'").get().n, 1);
  });

  it("marks the spatial indexes stale when it replaces stars, and not otherwise", async () => {
    const short = makeCatalogue(denseStars.slice(0, 10));
    markLoaded(short, "star_index_v1", 1);
    markLoaded(short, "spatial_indexes_v1", 1);
    await verifyGaia(short, { archive: fakeArchive(denseStars), tiles: [DENSE] });
    assert.equal(hasProgress(short, "star_index_v1"), false);
    assert.equal(hasProgress(short, "spatial_indexes_v1"), false);

    const complete = makeCatalogue(denseStars);
    markLoaded(complete, "star_index_v1", 1);
    assert.equal(await verifyGaia(complete, { archive: fakeArchive(denseStars), tiles: [DENSE] }), false);
    assert.equal(hasProgress(complete, "star_index_v1"), true);
    assert.equal(hasProgress(complete, "gaia_verify_v1"), true);
  });

  it("removes rows the archive does not have", async () => {
    const db = makeCatalogue([...sparseStars, ...starsIn(SPARSE, 5, 90000)]);
    await verifyGaia(db, { archive: fakeArchive(sparseStars), tiles: [SPARSE] });
    assert.equal(localCount(db, SPARSE), 40);
  });

  it("fetches a tile too dense for one request in strips and adds them up", async () => {
    // Just over two requests' worth of stars: three strips.
    const count = GAIA_ARCHIVE.rowsPerRequest * 2 + 1;
    const many = starsIn(DENSE, count, 1);
    const db = makeCatalogue([]);
    const archive = fakeArchive(many);
    assert.equal(await verifyGaia(db, { archive, tiles: [DENSE] }), true);
    assert.equal(archive.calls.fetchBox.length, 3);
    assert.equal(archive.calls.fetchBox[0].raLo, 270);
    assert.equal(archive.calls.fetchBox[2].raHi, 280);
    assert.equal(localCount(db, DENSE), count);
  });

  it("fails loudly and stays unrecorded when the archive cannot be reached", async () => {
    const db = makeCatalogue(denseStars.slice(0, 10));
    assert.equal(await verifyGaia(db, { archive: fakeArchive(denseStars, { down: true }), tiles: TILES }), false);
    assert.equal(hasProgress(db, "gaia_verify_v1"), false);
    assert.equal(localCount(db, DENSE), 10);
    assert.match(console.error.mock.calls[0].arguments[0], /Gaia verification FAILED: The Gaia archive could not be reached/);
  });

  it("keeps the old rows of a tile whose refetch is cut short, and repairs the others", async () => {
    const otherDense = { raLo: 260, raHi: 270, decLo: -40, decHi: -30 };
    const otherStars = starsIn(otherDense, 50, 70000);
    const db = makeCatalogue([...denseStars.slice(0, 180), ...otherStars.slice(0, 20)]);
    const archive = fakeArchive([...denseStars, ...otherStars]);
    // Only the big tile's answers come back short.
    const fetchBox = archive.fetchBox;
    archive.fetchBox = async (box) => {
      const stars = await fetchBox(box);
      return box.raLo >= 270 ? stars.slice(0, stars.length - 1) : stars;
    };
    assert.equal(await verifyGaia(db, { archive, tiles: [DENSE, otherDense] }), true);
    assert.equal(localCount(db, DENSE), 180, "the short tile keeps what it had");
    assert.equal(localCount(db, otherDense), 50, "the other tile is repaired");
    assert.equal(hasProgress(db, "gaia_verify_v1"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /1 Gaia tile\(s\) still differ from the archive: 270_280_-30_-20/);
  });

  it("resumes with the tiles that are left", async () => {
    const otherDense = { raLo: 260, raHi: 270, decLo: -40, decHi: -30 };
    const otherStars = starsIn(otherDense, 50, 70000);
    const db = makeCatalogue([...denseStars.slice(0, 180), ...otherStars.slice(0, 20)]);
    const broken = fakeArchive([...denseStars, ...otherStars]);
    const fetchBox = broken.fetchBox;
    broken.fetchBox = async (box) => {
      const stars = await fetchBox(box);
      return box.raLo >= 270 ? stars.slice(0, stars.length - 1) : stars;
    };
    await verifyGaia(db, { archive: broken, tiles: [DENSE, otherDense] });

    const healthy = fakeArchive([...denseStars, ...otherStars]);
    assert.equal(await verifyGaia(db, { archive: healthy, tiles: [DENSE, otherDense] }), true);
    assert.deepEqual(healthy.calls.fetchBox, [DENSE], "the repaired tile is not fetched again");
    assert.equal(localCount(db, DENSE), 300);
    assert.equal(hasProgress(db, "gaia_verify_v1"), true);
  });

  it("is skipped once recorded", async () => {
    const db = makeCatalogue(sparseStars);
    await verifyGaia(db, { archive: fakeArchive(sparseStars), tiles: [SPARSE] });
    const archive = fakeArchive(sparseStars);
    assert.equal(await verifyGaia(db, { archive, tiles: [SPARSE] }), false);
    assert.equal(archive.calls.countByTile, 0);
  });
});

describe("loadGaia", () => {
  const sparseStars = starsIn(SPARSE, 40, 1000);

  it("loads the tiles that are missing and records each as loaded and verified", async () => {
    const db = makeCatalogue([]);
    const archive = fakeArchive(sparseStars);
    assert.equal(await loadGaia(db, { archive, tiles: [SPARSE, EMPTY] }), true);
    assert.equal(localCount(db, SPARSE), 40);
    assert.deepEqual(
      db.prepare("SELECT tile_key, rows FROM gaia_tiles ORDER BY tile_key").all(),
      [{ tile_key: "0_10_0_10", rows: 40 }, { tile_key: "100_110_40_50", rows: 0 }],
    );
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gaia_tile_checks").get().n, 2);
    // A catalogue loaded this way has nothing left to verify.
    const verifyArchive = fakeArchive(sparseStars);
    await verifyGaia(db, { archive: verifyArchive, tiles: [SPARSE, EMPTY] });
    assert.equal(verifyArchive.calls.countByTile, 0);
    assert.equal(hasProgress(db, "gaia_verify_v1"), true);
  });

  it("skips the tiles already loaded", async () => {
    const db = makeCatalogue([]);
    await loadGaia(db, { archive: fakeArchive(sparseStars), tiles: [SPARSE] });
    const archive = fakeArchive(sparseStars);
    assert.equal(await loadGaia(db, { archive, tiles: [SPARSE] }), false);
    assert.equal(archive.calls.countBox, 0);
  });

  it("does not store a tile whose answer was cut short", async () => {
    const db = makeCatalogue([]);
    const archive = fakeArchive(sparseStars, { dropFromEachAnswer: 3 });
    assert.equal(await loadGaia(db, { archive, tiles: [SPARSE] }), false);
    assert.equal(localCount(db, SPARSE), 0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gaia_tiles").get().n, 0);
    assert.match(console.warn.mock.calls[0].arguments[0], /received 37 stars, the archive counts 40/);
  });
});

describe("createGaiaArchive", () => {
  it("sends the three queries and parses their answers", async () => {
    const asked = [];
    const archive = createGaiaArchive({
      query: async (adql) => {
        asked.push(adql);
        if (adql.includes("GROUP BY")) return "ra_bin,dec_bin,n\n27.0,6.0,784175\n";
        if (adql.includes("COUNT(*)")) return "n\n3\n";
        return "source_id,ra,dec,phot_g_mean_mag,parallax\n42,275.5,-25.5,12.5,1.5\n";
      },
    });
    assert.equal((await archive.countByTile()).get("270_280_-30_-20"), 784175);
    assert.equal(await archive.countBox(DENSE), 3);
    assert.deepEqual(await archive.fetchBox(DENSE), [
      { sourceId: "42", ra: 275.5, dec: -25.5, magnitude: 12.5, parallax: 1.5 },
    ]);
    assert.equal(asked.length, 3);
  });

  it("fails an answer that is not the expected table", async () => {
    const archive = createGaiaArchive({ query: async () => "<html>503 Service Unavailable</html>" });
    await assert.rejects(() => archive.countByTile(), CatalogBuildError);
    await assert.rejects(() => archive.fetchBox(DENSE), CatalogBuildError);
  });
});
