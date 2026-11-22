/**
 * Tests of the OpenNGC second pass (`scripts/data/openngc-fill.loader.mjs`)
 * and of the distance method backfill (`scripts/data/distance-method.loader.mjs`).
 */
import { describe, it, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { fillFromOpenNgc } from "../../scripts/data/openngc-fill.loader.mjs";
import { backfillDistanceMethods } from "../../scripts/data/distance-method.loader.mjs";
import { hasProgress } from "../../scripts/data/load-progress.util.mjs";
import { makeCatalogue, rowNamed } from "./catalog-fixture.util.js";

const HEADER =
  "Name;Type;RA;Dec;Const;MajAx;MinAx;PosAng;B-Mag;V-Mag;J-Mag;H-Mag;K-Mag;SurfBr;Hubble;Pax;Pm-RA;Pm-Dec;RadVel;Redshift;Cstar U-Mag;Cstar B-Mag;Cstar V-Mag;M;NGC;IC;Cstar Names;Identifiers;Common names;NED notes;OpenNGC notes;Sources";

/**
 * Writes one OpenNGC record with the given columns.
 *
 * @param {Object<string, string>} values
 * @returns {string}
 */
function record(values) {
  return HEADER.split(";").map((column) => values[column] ?? "").join(";");
}

const CSV = [
  HEADER,
  record({ Name: "IC0002", Type: "G", "B-Mag": "15.46" }),
  record({ Name: "NGC0224", Type: "G", "B-Mag": "4.36", "V-Mag": "3.44", M: "031" }),
  record({ Name: "NGC5457", Type: "G", "B-Mag": "8.46", M: "101" }),
  record({ Name: "NGC0281", Type: "Cl+N", "V-Mag": "7.4" }),
  record({ Name: "IC0011", Type: "Dup", NGC: "0281" }),
  record({ Name: "IC0100", Type: "Dup", IC: "0011" }),
  record({ Name: "IC0500", Type: "Dup", NGC: "9999" }),
  record({ Name: "NGC0412", Type: "NonEx" }),
].join("\n");

const ROWS = [
  // A magnitude that is a B magnitude.
  { catalog: "NGC/IC", name: "IC0002", type: "G", ra: 2.75, dec: -12.82, magnitude: 15.46, sizeArcmin: 0.98 },
  // A V magnitude: nothing to label.
  { catalog: "NGC/IC", name: "NGC0224", type: "G", ra: 10.68, dec: 41.27, magnitude: 3.44 },
  // A B magnitude copied onto the Messier row.
  { catalog: "NGC/IC", name: "NGC5457", type: "G", ra: 210.80225, dec: 54.3489444, magnitude: 8.46 },
  { catalog: "M", name: "M 101", commonName: "NGC5457", type: "G", ra: 210.80225, dec: 54.3489444, magnitude: 8.46 },
  // An entry and its duplicates.
  { catalog: "NGC/IC", name: "NGC0281", commonName: "Pacman Nebula", type: "Cl+N", ra: 13.2, dec: 56.62, magnitude: 7.4, sizeArcmin: 35, distanceLy: 9_200, distanceMethod: "literature" },
  { catalog: "NGC/IC", name: "IC0011", type: "Dup", ra: 13.2472917, dec: 56.6218889 },
  { catalog: "NGC/IC", name: "IC0100", type: "Dup", ra: 13.25, dec: 56.62, distanceLy: 9_000 },
  { catalog: "NGC/IC", name: "IC0500", type: "Dup", ra: 20, dec: 20 },
  // An object that does not exist.
  { catalog: "NGC/IC", name: "NGC0412", type: "NonEx", ra: 17.585, dec: -20.016 },
  // Another catalogue's row is never touched.
  { catalog: "PGC", name: "PGC 143", type: "G", ra: 0.49, dec: -15.46, magnitude: 15.46 },
];

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("fillFromOpenNgc", () => {
  /** @type {string} */
  let cacheDir;
  before(async () => {
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "openngc-test-"));
    await fs.promises.mkdir(path.join(cacheDir, "openngc"));
    await fs.promises.writeFile(path.join(cacheDir, "openngc", "NGC.csv"), CSV);
  });
  after(async () => {
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });
  const unexpectedDownload = async () => assert.fail("the table must be read from the cache");
  const run = (db, extra = {}) =>
    fillFromOpenNgc(db, { cacheDir, minRows: 3, minRecords: 5, download: unexpectedDownload, ...extra });

  it("labels the magnitudes that came from the B fallback, on the NGC and the Messier row", async () => {
    const db = makeCatalogue(ROWS);
    assert.equal(await run(db), true);
    assert.equal(rowNamed(db, "IC0002").magBand, "B");
    assert.equal(rowNamed(db, "NGC5457").magBand, "B");
    assert.equal(rowNamed(db, "M 101").magBand, "B");
    // A V magnitude stays unlabelled (the catalogue default is V).
    assert.equal(rowNamed(db, "NGC0224").magBand, null);
    assert.equal(rowNamed(db, "PGC 143").magBand, null);
  });

  it("leaves a magnitude that was replaced since the first load alone", async () => {
    const db = makeCatalogue(ROWS);
    db.prepare("UPDATE objects SET magnitude = 14.9 WHERE name = 'IC0002'").run();
    await run(db);
    assert.equal(rowNamed(db, "IC0002").magBand, null);
  });

  it("gives a duplicate the type, magnitude, size and distance of its entry, and that entry's name", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const duplicate = rowNamed(db, "IC0011");
    assert.equal(duplicate.type, "Cl+N");
    assert.equal(duplicate.altName, "NGC 281");
    assert.equal(duplicate.magnitude, 7.4);
    assert.equal(duplicate.sizeArcmin, 35);
    assert.equal(duplicate.distanceLy, 9_200);
    assert.equal(duplicate.distanceMethod, "literature");
    assert.equal(duplicate.flags, 2);
    // Its own position is kept.
    assert.equal(duplicate.ra, 13.2472917);
  });

  it("follows a duplicate of a duplicate and keeps a distance the duplicate already has", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const second = rowNamed(db, "IC0100");
    assert.equal(second.type, "Cl+N");
    assert.equal(second.altName, "NGC 281");
    assert.equal(second.distanceLy, 9_000);
    assert.equal(second.flags, null);
  });

  it("leaves a duplicate whose entry is not in the catalogue as it was", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const orphan = rowNamed(db, "IC0500");
    assert.equal(orphan.type, "Dup");
    assert.equal(orphan.altName, null);
  });

  it("removes the entries of objects that do not exist", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    assert.equal(rowNamed(db, "NGC0412"), undefined);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE type = 'NonEx'").get().n, 0);
  });

  it("records the changed rows and is skipped on the next run", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    // 1 removed, 3 labelled, 2 duplicates linked.
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'openngc_fill_v1'").get().rows, 6);
    assert.equal(await run(db), false);
  });

  it("downloads the table into the cache when it is not there", async () => {
    const empty = await fs.promises.mkdtemp(path.join(os.tmpdir(), "openngc-empty-"));
    try {
      const db = makeCatalogue(ROWS);
      let downloads = 0;
      const download = async () => {
        downloads++;
        return CSV;
      };
      // The real table has thousands of records; a short one is refused and discarded.
      assert.equal(await fillFromOpenNgc(db, { cacheDir: empty, minRows: 3, download }), false);
      assert.equal(downloads, 1);
      assert.equal(fs.existsSync(path.join(empty, "openngc", "NGC.csv")), false);
      assert.match(console.error.mock.calls[0].arguments[0], /fewer than the 13000 expected/);
      assert.equal(rowNamed(db, "NGC0412").type, "NonEx");
    } finally {
      await fs.promises.rm(empty, { recursive: true, force: true });
    }
  });
});

describe("backfillDistanceMethods", () => {
  const DISTANCE_ROWS = [
    { catalog: "NGC/IC", name: "NGC5457", type: "G", ra: 1, dec: 1, distanceLy: 22_667_842 },
    { catalog: "OCL", name: "Berkeley 58", type: "OpC", ra: 2, dec: 2, distanceLy: 8_800 },
    { catalog: "PGC", name: "PGC 1", type: "G", ra: 3, dec: 3, distanceLy: 5e8, distanceMethod: "redshift" },
    { catalog: "NGC/IC", name: "NGC0030", type: "*", ra: 4, dec: 4, distanceLy: 2_600 },
    { catalog: "Gaia", name: "Gaia DR3 1", type: "Star", ra: 5, dec: 5, distanceLy: 812 },
    { catalog: "LDN", name: "LDN 1", type: "DNe", ra: 6, dec: 6 },
  ];

  it("labels every deep-sky distance without a method as literature", async () => {
    const db = makeCatalogue(DISTANCE_ROWS);
    assert.equal(await backfillDistanceMethods(db), true);
    assert.equal(rowNamed(db, "NGC5457").distanceMethod, "literature");
    assert.equal(rowNamed(db, "Berkeley 58").distanceMethod, "literature");
    assert.equal(rowNamed(db, "NGC0030").distanceMethod, "literature");
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'distance_method_backfill_v1'").get().rows, 3);
  });

  it("leaves a recorded method, a star row and a row without a distance alone", async () => {
    const db = makeCatalogue(DISTANCE_ROWS);
    await backfillDistanceMethods(db);
    assert.equal(rowNamed(db, "PGC 1").distanceMethod, "redshift");
    assert.equal(rowNamed(db, "Gaia DR3 1").distanceMethod, null);
    assert.equal(rowNamed(db, "LDN 1").distanceMethod, null);
  });

  it("is recorded even when there is nothing to label", async () => {
    const db = makeCatalogue([DISTANCE_ROWS[2]]);
    assert.equal(await backfillDistanceMethods(db), true);
    assert.equal(hasProgress(db, "distance_method_backfill_v1"), true);
    assert.equal(await backfillDistanceMethods(db), false);
  });
});
