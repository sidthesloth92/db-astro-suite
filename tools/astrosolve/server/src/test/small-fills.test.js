/**
 * Tests of the smaller fill steps of the catalogue builder: the Harris
 * globular clusters, the open cluster distances, the Abell clusters and the
 * completion of the Messier catalogue.
 */
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { loadGlobulars } from "../../scripts/data/globulars.loader.mjs";
import { fillOpenClusterDistances } from "../../scripts/data/cluster-fill.loader.mjs";
import { loadAbell } from "../../scripts/data/abell.loader.mjs";
import { completeMessier } from "../../scripts/data/messier.loader.mjs";
import { hasProgress, markLoaded } from "../../scripts/data/load-progress.util.mjs";
import { makeCatalogue, rowNamed, stubFetcher } from "./catalog-fixture.util.js";

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
});
afterEach(() => mock.restoreAll());

describe("loadGlobulars", () => {
  const HARRIS = [
    "_RAJ2000\t_DEJ2000\tID\tName\tRsun\tVt",
    "deg\tdeg\t \t \tkpc\tmag",
    "250.421667\t+36.459722\tNGC 6205 \tM 13       \t  7.7\t 5.78",
    "255.303333\t-30.113611\tNGC 6273 \tM 19       \t  8.6\t 6.77",
    "229.021667\t -0.111389\tPal 5    \t           \t 22.6\t11.75",
    "006.021667\t-72.080833\tNGC 104  \t47 Tuc     \t  4.3\t 3.95",
  ];
  const ROWS = [
    // M 13: the NGC row has neither value, the Messier row has a distance already.
    { catalog: "NGC/IC", name: "NGC6205", commonName: "Hercules Globular Cluster", type: "GCl", ra: 250.4235, dec: 36.4613 },
    { catalog: "M", name: "M 13", commonName: "Hercules Globular Cluster", type: "GCl", ra: 250.4235, dec: 36.4613, magnitude: 5.8, distanceLy: 22_180 },
    // M 19: no distance on either row.
    { catalog: "NGC/IC", name: "NGC6273", type: "GCl", ra: 255.657, dec: -26.268, magnitude: 6.8 },
    { catalog: "M", name: "M 19", commonName: "NGC6273", type: "GCl", ra: 255.657, dec: -26.268, magnitude: 6.8 },
    // Rows of the earlier loader.
    { catalog: "GCL", name: "47 Tuc", type: "GlC", ra: 6.02, dec: -72.08, distanceLy: 14_000 },
    { catalog: "GCL", name: "M 13", type: "GlC", ra: 250.42, dec: 36.46, distanceLy: 25_000 },
  ];
  const run = (db, extra = {}) =>
    loadGlobulars(db, { fetcher: stubFetcher({ "VII/202/catalog": HARRIS }), minRows: 4, ...extra });

  it("fills the NGC and Messier rows of a cluster with what they lack", async () => {
    const db = makeCatalogue(ROWS);
    assert.equal(await run(db), true);
    const ngc = rowNamed(db, "NGC6205");
    assert.equal(ngc.magnitude, 5.78);
    assert.equal(ngc.magBand, "V");
    assert.equal(ngc.distanceMethod, "standard-candle");
    assert.ok(Math.abs(ngc.distanceLy - 25_114) < 5);
    assert.equal(ngc.flags, 2);
    // The Messier row keeps its own magnitude and distance.
    const m13 = rowNamed(db, "M 13", "M");
    assert.equal(m13.magnitude, 5.8);
    assert.equal(m13.distanceLy, 22_180);
  });

  it("gives a Messier globular without a distance the Harris distance", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const m19 = rowNamed(db, "M 19");
    assert.ok(Math.abs(m19.distanceLy - 28_049) < 5);
    assert.equal(m19.distanceMethod, "standard-candle");
    assert.equal(m19.magnitude, 6.8);
    assert.equal(rowNamed(db, "NGC6273").distanceMethod, "standard-candle");
  });

  it("inserts a cluster that is not an NGC/IC object, with its magnitude", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const pal5 = rowNamed(db, "Pal 5");
    assert.equal(pal5.catalog, "GCL");
    assert.equal(pal5.type, "GlC");
    assert.equal(pal5.magnitude, 11.75);
    assert.equal(pal5.magBand, "V");
    assert.equal(pal5.distanceMethod, "standard-candle");
    // NGC 104 has no OpenNGC row in this catalogue, so it is inserted under its own id.
    assert.equal(rowNamed(db, "NGC 104").commonName, "47 Tuc");
  });

  it("replaces the rows and the key of the earlier loader", async () => {
    const db = makeCatalogue(ROWS);
    markLoaded(db, "globulars", 46);
    await run(db);
    assert.deepEqual(
      db.prepare("SELECT name FROM objects WHERE catalog = 'GCL' ORDER BY name").all().map((r) => r.name),
      ["NGC 104", "Pal 5"],
    );
    assert.equal(hasProgress(db, "globulars"), false);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'globulars_v2'").get().rows, 4);
  });

  it("keeps everything and discards the cache when the table is short", async () => {
    const db = makeCatalogue(ROWS);
    const fetcher = stubFetcher({ "VII/202/catalog": HARRIS });
    assert.equal(await loadGlobulars(db, { fetcher }), false);
    assert.equal(rowNamed(db, "47 Tuc").catalog, "GCL");
    assert.equal(rowNamed(db, "NGC6205").magnitude, null);
    assert.deepEqual(fetcher.discarded, ["vizier/VII_202_catalog.tsv"]);
  });
});

describe("fillOpenClusterDistances", () => {
  const ROWS = [
    { catalog: "OCL", name: "NGC 7801", type: "OpC", ra: 0.1, dec: 50.7, distanceLy: 4_500 },
    { catalog: "OCL", name: "IC 4725", type: "OpC", ra: 277.94, dec: -19.11, distanceLy: 2_050 },
    { catalog: "OCL", name: "NGC 6205", type: "OpC", ra: 250.4, dec: 36.4, distanceLy: 99 },
    { catalog: "OCL", name: "Berkeley 58", type: "OpC", ra: 0.05, dec: 60.9, distanceLy: 8_800 },
    { catalog: "NGC/IC", name: "NGC7801", type: "OCl", ra: 0.1, dec: 50.7, magnitude: 9 },
    { catalog: "NGC/IC", name: "IC4725", type: "OCl", ra: 277.944875, dec: -19.1149444, distanceLy: 2_000 },
    { catalog: "M", name: "M 25", commonName: "IC4725", type: "OCl", ra: 277.944875, dec: -19.1149444 },
    // Same name as an MWSC row, but a globular cluster: not an open cluster row.
    { catalog: "NGC/IC", name: "NGC6205", type: "GCl", ra: 250.4, dec: 36.4 },
  ];
  const run = (db, extra = {}) => fillOpenClusterDistances(db, { minRows: 2, ...extra });

  it("gives an OpenNGC open cluster the distance of its MWSC row", async () => {
    const db = makeCatalogue(ROWS);
    assert.equal(await run(db), true);
    const cluster = rowNamed(db, "NGC7801");
    assert.equal(cluster.distanceLy, 4_500);
    assert.equal(cluster.distanceMethod, "literature");
    assert.equal(cluster.flags, 2);
    assert.equal(cluster.magnitude, 9);
  });

  it("reaches a Messier row through the NGC/IC object it stands for and keeps existing distances", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    assert.equal(rowNamed(db, "M 25").distanceLy, 2_050);
    assert.equal(rowNamed(db, "IC4725").distanceLy, 2_000);
  });

  it("leaves rows of another kind alone and records the matched rows", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    assert.equal(rowNamed(db, "NGC6205").distanceLy, null);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'clusters_fill_v1'").get().rows, 3);
  });
});

describe("loadAbell", () => {
  const TABLE = [
    "_RAJ2000\t_DEJ2000\tACO\tm10\tz",
    "deg\tdeg\t \tmag\t ",
    "001.8930\t+16.5116\t   1\t17.1\t 0.1249",
    "002.1126\t-19.6384\t   2\t17.3\t       ",
    "194.9530\t+27.9807\t1656\t13.5\t 0.0231",
    "258.1200\t+64.0610\t2255\t15.3\t 0.0806",
  ];
  const ROWS = [
    { catalog: "ACO", name: "Abell 1", type: "GClus", ra: 1.893, dec: 16.5116, magnitude: 17.1 },
    { catalog: "ACO", name: "Abell 9999", type: "GClus", ra: 5, dec: 5, magnitude: 17 },
    { catalog: "NGC/IC", name: "NGC4889", type: "G", ra: 195.03, dec: 27.98, magnitude: 11.5 },
  ];
  const run = (db, extra = {}) =>
    loadAbell(db, { fetcher: stubFetcher({ "VII/110A/table3": TABLE }), minRows: 4, ...extra });

  it("replaces the old rows with clusters that carry a distance", async () => {
    const db = makeCatalogue(ROWS);
    markLoaded(db, "aco", 2712);
    assert.equal(await run(db), true);
    assert.deepEqual(
      db.prepare("SELECT name FROM objects WHERE catalog = 'ACO' ORDER BY id").all().map((r) => r.name),
      ["Abell 1", "Abell 2", "Abell 1656", "Abell 2255"],
    );
    assert.equal(hasProgress(db, "aco"), false);
    assert.equal(hasProgress(db, "aco_v2"), true);
    assert.equal(rowNamed(db, "NGC4889").magnitude, 11.5);
  });

  it("stores a measured redshift with a redshift distance and the m10 band", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const coma = rowNamed(db, "Abell 1656");
    assert.equal(coma.type, "GClus");
    assert.equal(coma.magnitude, 13.5);
    assert.equal(coma.magBand, "m10");
    assert.equal(coma.redshift, 0.0231);
    assert.equal(coma.distanceMethod, "redshift");
    assert.ok(Math.abs(coma.distanceLy - 318e6) < 4e6);
  });

  it("estimates the distance of a cluster without a redshift from the fitted relation", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const estimated = rowNamed(db, "Abell 2");
    assert.equal(estimated.redshift, null);
    assert.equal(estimated.distanceMethod, "estimated");
    // m10 17.3 lies just beyond Abell 1 (m10 17.1, z 0.125): a little farther.
    const abell1 = rowNamed(db, "Abell 1");
    assert.ok(estimated.distanceLy > abell1.distanceLy && estimated.distanceLy < 1.5 * abell1.distanceLy);
  });
});

describe("completeMessier", () => {
  const ROWS = [
    { catalog: "NGC/IC", name: "NGC5866", type: "G", ra: 226.622917, dec: 55.763222, magnitude: 9.89, sizeArcmin: 6.31, distanceLy: 48_000_000, distanceMethod: "literature", morphType: "S0-a" },
    { catalog: "NGC/IC", name: "NGC6273", type: "GCl", ra: 255.657, dec: -26.268, magnitude: 6.8, distanceLy: 28_049, distanceMethod: "standard-candle" },
    { catalog: "M", name: "M 19", commonName: "NGC6273", type: "GCl", ra: 255.657, dec: -26.268, magnitude: 6.8 },
    { catalog: "M", name: "M 24", commonName: "Small Sgr Star Cloud", type: "*Ass", ra: 274.2338, dec: -18.5146, magnitude: 4.5 },
    { catalog: "M", name: "M 31", commonName: "Andromeda Galaxy", type: "G", ra: 10.6848, dec: 41.2691, magnitude: 3.44, distanceLy: 2_526_078 },
  ];
  const CURATED = new Map([["M24", 10_000], ["M40", 1_140], ["M45", 444]]);
  const run = (db, extra = {}) => completeMessier(db, { minRows: 6, curatedDistances: CURATED, ...extra });

  it("adds M 40, M 45 and M 102", async () => {
    const db = makeCatalogue(ROWS);
    assert.equal(await run(db), true);
    const m40 = rowNamed(db, "M 40");
    assert.equal(m40.catalog, "M");
    assert.equal(m40.type, "**");
    assert.equal(m40.commonName, "Winnecke 4");
    assert.equal(m40.magnitude, 8.0);
    const m45 = rowNamed(db, "M 45");
    assert.equal(m45.type, "OCl");
    assert.equal(m45.commonName, "Pleiades");
    assert.equal(m45.sizeArcmin, 150);
    const m102 = rowNamed(db, "M 102");
    assert.equal(m102.catalog, "M");
    assert.equal(m102.entryId, "M102");
    assert.equal(m102.commonName, "NGC5866");
    assert.equal(m102.type, "G");
    assert.equal(m102.ra, 226.622917);
    assert.equal(m102.magnitude, 9.89);
    assert.equal(m102.morphType, "S0-a");
  });

  it("gives every Messier row a distance: its NGC object's, else the curated one", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    const m19 = rowNamed(db, "M 19");
    assert.equal(m19.distanceLy, 28_049);
    assert.equal(m19.distanceMethod, "standard-candle");
    assert.equal(m19.flags, 2);
    assert.deepEqual(
      [rowNamed(db, "M 24").distanceLy, rowNamed(db, "M 24").distanceMethod],
      [10_000, "literature"],
    );
    assert.equal(rowNamed(db, "M 40").distanceLy, 1_140);
    assert.equal(rowNamed(db, "M 45").distanceLy, 444);
    assert.equal(rowNamed(db, "M 102").distanceLy, 48_000_000);
    assert.equal(rowNamed(db, "M 31").distanceLy, 2_526_078);
    assert.equal(db.prepare("SELECT rows FROM load_progress WHERE source = 'messier_complete_v1'").get().rows, 6);
  });

  it("adds nothing twice", async () => {
    const db = makeCatalogue(ROWS);
    await run(db);
    assert.equal(await run(db, { rebuild: true }), true);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM objects WHERE catalog = 'M'").get().n, 6);
  });

  it("fails and rolls back while a Messier object still has no distance", async () => {
    const db = makeCatalogue(ROWS);
    assert.equal(await run(db, { curatedDistances: new Map() }), false);
    assert.equal(rowNamed(db, "M 40"), undefined);
    assert.equal(hasProgress(db, "messier_complete_v1"), false);
    assert.match(console.error.mock.calls[0].arguments[0], /Messier catalogue FAILED: messier_complete_v1 delivered 3 rows/);
  });
});
