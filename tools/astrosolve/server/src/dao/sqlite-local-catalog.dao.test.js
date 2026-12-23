import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { SqliteLocalCatalogDao } from "./sqlite-local-catalog.dao.js";
import {
  FAINT_TIER_MAX_RADIUS_DEG,
  GALAXY_RESULT_CAP,
  QUASAR_RESULT_CAP,
  SHOWPIECE_RESULT_CAP,
  STAR_RESULT_CAP,
} from "../constants/catalog.constants.js";
import { spatialTier } from "../utils/catalog-tier.util.js";

/** Columns every catalogue file has. */
const BASE_COLUMNS = [
  "catalog", "entryId", "name", "commonName", "type", "ra", "dec", "magnitude", "sizeArcmin",
];

/** Columns added by the catalogue rebuild, with their SQL types. */
const NEW_COLUMNS = {
  altName: "TEXT", magBand: "TEXT", distanceMethod: "TEXT", redshift: "REAL",
  morphType: "TEXT", axisRatio: "REAL", positionAngle: "REAL", flags: "INTEGER",
};

/** R-tree table of each spatial tier of the new layout. */
const TIER_TABLES = {
  stars: "rtree_stars",
  dso_bright: "rtree_dso_bright",
  dso_faint: "rtree_dso_faint",
};

/**
 * The three spatial layouts a catalogue file can have. The whole query
 * contract must hold for each of them.
 */
const LAYOUTS = [
  { layout: "scan", label: "with range-scan fallback" },
  { layout: "legacy", label: "with the legacy R-tree index" },
  { layout: "tiered", label: "with the tiered R-tree indexes" },
];

/**
 * Creates an in-memory catalog DB seeded with the given rows, in one of the
 * three spatial layouts: `scan` has no spatial index (the DAO falls back to a
 * bounded range scan), `legacy` has the single `objects_rtree`, and `tiered`
 * has the three R-trees of the rebuilt catalogue, each row filed in the tier
 * the builder would give it. All three must return the same rows wherever the
 * tiers do not come into play.
 *
 * @param {Array<Object>} rows
 * @param {"scan" | "legacy" | "tiered"} layout
 * @param {Object} [columns]
 * @param {boolean} [columns.distance=false] - Table has the `distanceLy` column
 * @param {boolean} [columns.extended=false] - Table also has every column of the rebuilt catalogue
 * @returns {SqliteLocalCatalogDao}
 */
function makeDao(rows, layout, { distance = false, extended = false } = {}) {
  const optional = [
    ...(distance || extended ? [["distanceLy", "REAL"]] : []),
    ...(extended ? Object.entries(NEW_COLUMNS) : []),
  ];
  const columns = [...BASE_COLUMNS, ...optional.map(([name]) => name)];
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      catalog TEXT, entryId TEXT, name TEXT, commonName TEXT, type TEXT,
      ra REAL, dec REAL, magnitude REAL, sizeArcmin REAL${optional.map(([name, type]) => `, ${name} ${type}`).join("")}
    );
  `);
  const insert = db.prepare(`
    INSERT INTO objects (${columns.join(", ")})
    VALUES (${columns.map((name) => `@${name}`).join(", ")})
  `);
  const insertTier = Object.fromEntries(
    layout === "tiered"
      ? Object.entries(TIER_TABLES).map(([tier, table]) => [
          tier,
          db
            .exec(`CREATE VIRTUAL TABLE ${table} USING rtree(id, minRA, maxRA, minDec, maxDec)`)
            .prepare(`INSERT INTO ${table} (id, minRA, maxRA, minDec, maxDec) VALUES (?, ?, ?, ?, ?)`),
        ])
      : [],
  );
  const insertMany = db.transaction((items) => {
    for (const r of items) {
      const row = Object.fromEntries(columns.map((name) => [name, r[name] ?? null]));
      row.entryId = r.entryId ?? r.name;
      const { lastInsertRowid } = insert.run(row);
      if (layout === "tiered") {
        insertTier[spatialTier(r)].run(lastInsertRowid, r.ra, r.ra, r.dec, r.dec);
      }
    }
  });
  insertMany(rows);

  if (layout === "legacy") {
    db.exec(`
      CREATE VIRTUAL TABLE objects_rtree USING rtree(id, minRA, maxRA, minDec, maxDec);
      INSERT INTO objects_rtree (id, minRA, maxRA, minDec, maxDec)
        SELECT id, ra, ra, dec, dec FROM objects;
    `);
  }
  return new SqliteLocalCatalogDao(db);
}

/** Centre of the default test field; generated rows sit exactly on it. */
const FIELD_CENTRE = Object.freeze({ ra: 10, dec: 0 });

/**
 * Builds `count` showpiece (NGC/IC) galaxies, WORST first: row `i` is `i + 1`
 * arcmin across, so the last row is the largest.
 *
 * @param {number} count
 * @returns {Array<Object>}
 */
function showpieceGalaxies(count) {
  return Array.from({ length: count }, (_, i) => ({
    catalog: "NGC/IC",
    name: `NGC ${i}`,
    type: "G",
    ...FIELD_CENTRE,
    sizeArcmin: i + 1,
  }));
}

/**
 * Builds `count` PGC survey galaxies, WORST first: row `i` is `i + 1` arcmin
 * across, so the last row is the largest. Like the real catalogue rows they
 * carry no magnitude.
 *
 * @param {number} count
 * @returns {Array<Object>}
 */
function pgcGalaxies(count) {
  return Array.from({ length: count }, (_, i) => ({
    catalog: "PGC",
    name: `PGC ${i}`,
    type: "G",
    ...FIELD_CENTRE,
    sizeArcmin: i + 1,
  }));
}

/**
 * Builds `count` Milliquas quasars, WORST first: magnitudes fall from the
 * first row to the last, so the last row is the brightest. Like the real
 * catalogue rows they carry no size.
 *
 * @param {number} count
 * @returns {Array<Object>}
 */
function quasars(count) {
  return Array.from({ length: count }, (_, i) => ({
    catalog: "MILLIQUAS",
    name: `QSO ${i}`,
    type: "QSO",
    ...FIELD_CENTRE,
    magnitude: 15 + (count - 1 - i) * 0.01,
  }));
}

/** Rows over the cap seeded by the cap tests; these are the ones dropped. */
const OVERFLOW = 50;

/**
 * One case per ranked deep-sky class: its cap, a worst-first row builder, a
 * row with no ranking value at all (it must be the first one dropped), and the
 * `types` values that name the class's own catalog and type.
 */
const CAP_CASES = [
  {
    behaviour: "returns showpieces largest first and drops the smallest over the safety cap",
    cap: SHOWPIECE_RESULT_CAP,
    build: showpieceGalaxies,
    unmeasured: { catalog: "NGC/IC", name: "NGC unmeasured", type: "G", ...FIELD_CENTRE },
    types: ["NGC/IC", "G"],
  },
  {
    behaviour: "returns PGC galaxies largest first and drops the smallest over the cap",
    cap: GALAXY_RESULT_CAP,
    build: pgcGalaxies,
    unmeasured: { catalog: "PGC", name: "PGC unmeasured", type: "G", ...FIELD_CENTRE },
    types: ["PGC", "G"],
  },
  {
    behaviour: "returns quasars brightest first and drops the faintest over the cap",
    cap: QUASAR_RESULT_CAP,
    build: quasars,
    unmeasured: { catalog: "MILLIQUAS", name: "QSO unmeasured", type: "QSO", ...FIELD_CENTRE },
    types: ["MILLIQUAS", "QSO"],
  },
];

/** Ranking within one class, including where unmeasured rows land. */
const RANKING_CASES = [
  {
    behaviour: "ranks showpieces largest first, then brightest, with unmeasured rows last",
    rows: [
      { catalog: "NGC/IC", name: "no size, no mag", type: "G" },
      { catalog: "OCL", name: "no size, mag 2", type: "OCl", magnitude: 2 },
      { catalog: "NGC/IC", name: "size 5, no mag", type: "G", sizeArcmin: 5 },
      { catalog: "NGC/IC", name: "size 5, mag 10", type: "G", sizeArcmin: 5, magnitude: 10 },
      { catalog: "M", name: "size 5, mag 8", type: "G", sizeArcmin: 5, magnitude: 8 },
      { catalog: "M", name: "size 190, mag 3.4", type: "G", sizeArcmin: 190, magnitude: 3.4 },
    ],
    expected: [
      "size 190, mag 3.4",
      "size 5, mag 8",
      "size 5, mag 10",
      "size 5, no mag",
      "no size, mag 2",
      "no size, no mag",
    ],
  },
  {
    behaviour: "ranks PGC galaxies largest first with unsized rows last",
    rows: [
      { catalog: "PGC", name: "unsized", type: "G" },
      { catalog: "PGC", name: "size 0.4", type: "G", sizeArcmin: 0.4 },
      { catalog: "PGC", name: "size 3", type: "G", sizeArcmin: 3 },
    ],
    expected: ["size 3", "size 0.4", "unsized"],
  },
  {
    behaviour: "ranks quasars brightest first with unmeasured rows last",
    rows: [
      { catalog: "MILLIQUAS", name: "no mag", type: "QSO" },
      { catalog: "MILLIQUAS", name: "mag 19", type: "QSO", magnitude: 19 },
      { catalog: "MILLIQUAS", name: "mag 16.5", type: "QSO", magnitude: 16.5 },
    ],
    expected: ["mag 16.5", "mag 19", "no mag"],
  },
];

// Run the whole contract against every spatial layout.
for (const { layout, label } of LAYOUTS) {

  describe(`SqliteLocalCatalogDao.queryObjectsInRegion (${label})`, () => {
    it("returns DSOs and bright stars inside the box", () => {
      const dao = makeDao(
        [
          { name: "NGC 224", type: "G", ra: 10.0, dec: 41.0, magnitude: 3.4, sizeArcmin: 190 },
          { catalog: "Named", name: "BrightStar", type: "Star", ra: 10.1, dec: 41.1, magnitude: 2.0 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 41, radiusDeg: 1 });
      const names = rows.map((r) => r.name).sort();
      assert.deepEqual(names, ["BrightStar", "NGC 224"]);
    });

    it("excludes objects outside the bounding box", () => {
      const dao = makeDao(
        [
          { name: "Inside", type: "G", ra: 10, dec: 0, magnitude: 5 },
          { name: "FarAway", type: "G", ra: 200, dec: 0, magnitude: 5 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.deepEqual(rows.map((r) => r.name), ["Inside"]);
    });

    it("drops stars fainter than the field-size cutoff but keeps faint DSOs", () => {
      const dao = makeDao(
        [
          // Wide field (radius 5° → star cutoff 12). A mag-14 star is dropped…
          { name: "FaintStar", type: "Star", ra: 10, dec: 0, magnitude: 14 },
          { name: "BrightStar", type: "Star", ra: 10, dec: 0, magnitude: 4 },
          // …but a mag-14 galaxy is always kept (DSOs are never mag-filtered).
          { name: "FaintGalaxy", type: "G", ra: 10, dec: 0, magnitude: 14 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 5 });
      const names = rows.map((r) => r.name).sort();
      assert.deepEqual(names, ["BrightStar", "FaintGalaxy"]);
    });

    it("returns stars brightest-first and applies the star cap", () => {
      const stars = [];
      for (let i = 0; i < STAR_RESULT_CAP + 50; i++) {
        // Narrow field cutoff is 15; keep all under it. Magnitudes ascend.
        stars.push({ name: `S${i}`, type: "Star", ra: 10, dec: 0, magnitude: 1 + i * 0.001 });
      }
      const dao = makeDao(stars, layout);
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 0.2 });
      assert.equal(rows.length, STAR_RESULT_CAP);
      // Brightest retained, faintest-over-cap dropped.
      const mags = rows.map((r) => r.magnitude);
      assert.equal(Math.min(...mags), 1);
      assert.ok(Math.max(...mags) < 1 + STAR_RESULT_CAP * 0.001);
    });

    it("handles RA wraparound at the 0/360° seam", () => {
      const dao = makeDao(
        [
          { name: "SeamLeft", type: "G", ra: 359, dec: 0, magnitude: 5 },
          { name: "SeamRight", type: "G", ra: 1, dec: 0, magnitude: 5 },
          { name: "Opposite", type: "G", ra: 180, dec: 0, magnitude: 5 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 0, dec: 0, radiusDeg: 2 });
      const names = rows.map((r) => r.name).sort();
      assert.deepEqual(names, ["SeamLeft", "SeamRight"]);
    });

    it("does not double-count a star when 'Star' is passed in types", () => {
      // A star matches the star tier; the DSO tier must strip 'Star' so the
      // row is not also pulled in there and returned twice.
      const dao = makeDao(
        [{ catalog: "Named", name: "X", type: "Star", ra: 10, dec: 0, magnitude: 3 }],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1, types: ["Star"] });
      assert.equal(rows.length, 1);
    });

    it("includes an explicitly requested DSO type via the types extension", () => {
      const dao = makeDao(
        [{ catalog: "MyCat", name: "Custom", type: "WeirdType", ra: 10, dec: 0, magnitude: 9 }],
        layout,
      );
      // 'WeirdType' is non-'Star' so it is already a DSO; confirm it is returned.
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1, types: ["WeirdType"] });
      assert.deepEqual(rows.map((r) => r.name), ["Custom"]);
    });

    it("keeps every Messier and NGC/IC row when quasars and PGC galaxies both overflow their caps", () => {
      const showpieces = [
        { catalog: "M", name: "M 87", type: "G", ...FIELD_CENTRE, magnitude: 8.6, sizeArcmin: 8.3 },
        { catalog: "NGC/IC", name: "NGC4486", type: "G", ...FIELD_CENTRE, magnitude: 9, sizeArcmin: 8.3 },
        // Fainter than every quasar and smaller than every PGC galaxy below:
        // showpieces do not compete with the survey rows for a place.
        { catalog: "NGC/IC", name: "IC3443", type: "G", ...FIELD_CENTRE, magnitude: 25, sizeArcmin: 0.05 },
        // Not even measured, and still kept.
        { catalog: "NGC/IC", name: "NGC4471", type: "G", ...FIELD_CENTRE },
      ];
      const stars = [
        { catalog: "HIP", name: "HD 1", type: "Star", ...FIELD_CENTRE, magnitude: 6 },
        { catalog: "Named", name: "Vindemiatrix", type: "Star", ...FIELD_CENTRE, magnitude: 2.8 },
      ];
      const dao = makeDao(
        [
          // Survey rows go in first, so a "first N rows" query returns only them.
          ...quasars(QUASAR_RESULT_CAP + 200),
          ...pgcGalaxies(GALAXY_RESULT_CAP + 200),
          ...showpieces,
          ...stars,
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });

      const namesIn = (catalogs) =>
        rows.filter((r) => catalogs.includes(r.catalog)).map((r) => r.name);
      assert.deepEqual(
        namesIn(["M", "NGC/IC"]).sort(),
        showpieces.map((r) => r.name).sort(),
      );
      assert.equal(namesIn(["PGC"]).length, GALAXY_RESULT_CAP);
      assert.equal(namesIn(["MILLIQUAS"]).length, QUASAR_RESULT_CAP);
      // The star tier is untouched by the deep-sky caps: brightest first.
      assert.deepEqual(namesIn(["HIP", "Named"]), ["Vindemiatrix", "HD 1"]);
      assert.equal(
        rows.length,
        showpieces.length + GALAXY_RESULT_CAP + QUASAR_RESULT_CAP + stars.length,
      );
    });

    for (const { behaviour, cap, build, unmeasured } of CAP_CASES) {
      it(behaviour, () => {
        // Seeded worst first, so insertion order is the reverse of the ranking.
        // The unmeasured row ranks below every measured one: it is dropped too.
        const measured = build(cap + OVERFLOW);
        const dao = makeDao([unmeasured, ...measured], layout);
        const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 0.5 });
        const bestFirst = measured.map((r) => r.name).reverse();
        assert.deepEqual(rows.map((r) => r.name), bestFirst.slice(0, cap));
      });
    }

    it("breaks showpiece size ties by brightness when over the safety cap", () => {
      // Every row is the same size, so only the magnitude decides who stays.
      // Seeded faintest first, behind one row with no magnitude at all.
      const count = SHOWPIECE_RESULT_CAP + OVERFLOW;
      const sameSize = Array.from({ length: count }, (_, i) => ({
        catalog: "NGC/IC",
        name: `NGC ${i}`,
        type: "G",
        ...FIELD_CENTRE,
        sizeArcmin: 5,
        magnitude: 8 + (count - 1 - i) * 0.001,
      }));
      const noMagnitude = { catalog: "NGC/IC", name: "NGC no mag", type: "G", ...FIELD_CENTRE, sizeArcmin: 5 };
      const dao = makeDao([noMagnitude, ...sameSize], layout);
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 0.5 });
      const brightestFirst = sameSize.map((r) => r.name).reverse();
      assert.deepEqual(rows.map((r) => r.name), brightestFirst.slice(0, SHOWPIECE_RESULT_CAP));
    });

    for (const { behaviour, rows: seeded, expected } of RANKING_CASES) {
      it(behaviour, () => {
        const dao = makeDao(
          seeded.map((r) => ({ ...FIELD_CENTRE, ...r })),
          layout,
        );
        const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
        assert.deepEqual(rows.map((r) => r.name), expected);
      });
    }

    it("ranks and caps every class across the 0/360° seam", () => {
      // Each survey class is seeded with twice its cap, alternating sides of
      // the seam by rank, so the best `cap` rows are split evenly between the
      // two RA ranges and can only be found by re-ranking the merged set.
      const sideOf = (rank) => (rank % 2 === 1 ? 359 : 1);
      const galaxies = Array.from({ length: GALAXY_RESULT_CAP * 2 }, (_, i) => ({
        catalog: "PGC",
        name: `PGC ${i + 1}`,
        type: "G",
        ra: sideOf(i + 1),
        dec: 0,
        sizeArcmin: i + 1,
      }));
      const seamQuasars = Array.from({ length: QUASAR_RESULT_CAP * 2 }, (_, i) => ({
        catalog: "MILLIQUAS",
        name: `QSO ${i + 1}`,
        type: "QSO",
        ra: sideOf(i + 1),
        dec: 0,
        magnitude: 15 + (i + 1) * 0.01,
      }));
      const dao = makeDao(
        [
          ...galaxies,
          ...seamQuasars,
          { catalog: "NGC/IC", name: "Left small", type: "G", ra: 359, dec: 0, sizeArcmin: 10 },
          { catalog: "NGC/IC", name: "Right tiny", type: "G", ra: 1, dec: 0, sizeArcmin: 5 },
          { catalog: "M", name: "Left big", type: "G", ra: 359, dec: 0, sizeArcmin: 30 },
          { catalog: "NGC/IC", name: "Right mid", type: "G", ra: 1, dec: 0, sizeArcmin: 20 },
          { catalog: "Named", name: "Left star", type: "Star", ra: 359, dec: 0, magnitude: 5 },
          { catalog: "Named", name: "Right star", type: "Star", ra: 1, dec: 0, magnitude: 3 },
          // The far side of the sky must stay out of every class.
          { catalog: "M", name: "Opposite showpiece", type: "G", ra: 180, dec: 0, sizeArcmin: 99 },
          { catalog: "PGC", name: "Opposite galaxy", type: "G", ra: 180, dec: 0, sizeArcmin: 99999 },
          { catalog: "MILLIQUAS", name: "Opposite quasar", type: "QSO", ra: 180, dec: 0, magnitude: 1 },
          { catalog: "Named", name: "Opposite star", type: "Star", ra: 180, dec: 0, magnitude: -1 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 0, dec: 0, radiusDeg: 2 });

      const namesIn = (catalogs) =>
        rows.filter((r) => catalogs.includes(r.catalog)).map((r) => r.name);
      assert.deepEqual(namesIn(["M", "NGC/IC"]), [
        "Left big",
        "Right mid",
        "Left small",
        "Right tiny",
      ]);
      // Largest first: ranks 2·cap down to cap + 1.
      assert.deepEqual(
        namesIn(["PGC"]),
        Array.from({ length: GALAXY_RESULT_CAP }, (_, i) => `PGC ${GALAXY_RESULT_CAP * 2 - i}`),
      );
      // Brightest first: ranks 1 up to cap.
      assert.deepEqual(
        namesIn(["MILLIQUAS"]),
        Array.from({ length: QUASAR_RESULT_CAP }, (_, i) => `QSO ${i + 1}`),
      );
      assert.deepEqual(namesIn(["Named"]), ["Right star", "Left star"]);
    });

    it("returns each row exactly once when types names the survey catalogues and their types", () => {
      const dao = makeDao(
        [
          { catalog: "M", name: "M 51", type: "G", ...FIELD_CENTRE, magnitude: 8.4, sizeArcmin: 11 },
          { catalog: "PGC", name: "PGC 47404", type: "G", ...FIELD_CENTRE, sizeArcmin: 11 },
          { catalog: "MILLIQUAS", name: "QSO J1", type: "QSO", ...FIELD_CENTRE, magnitude: 17 },
          { catalog: "Named", name: "Alkaid", type: "Star", ...FIELD_CENTRE, magnitude: 1.9 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({
        ra: 10,
        dec: 0,
        radiusDeg: 1,
        types: ["PGC", "MILLIQUAS", "G", "QSO", "M", "Star"],
      });
      assert.deepEqual(rows.map((r) => r.name).sort(), [
        "Alkaid",
        "M 51",
        "PGC 47404",
        "QSO J1",
      ]);
    });

    it("returns a survey-catalogue row typed as a star once, from the star tier only", () => {
      const dao = makeDao(
        [
          { catalog: "PGC", name: "PGC star", type: "Star", ...FIELD_CENTRE, magnitude: 5 },
          { catalog: "MILLIQUAS", name: "QSO star", type: "Star", ...FIELD_CENTRE, magnitude: 6 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.deepEqual(rows.map((r) => r.name), ["PGC star", "QSO star"]);
    });

    for (const { cap, build, types } of CAP_CASES) {
      it(`keeps the cap and returns no row twice when types asks for ${types.join(" and ")}`, () => {
        // Naming a class's own catalog or type must not pull its rows in a
        // second time through the showpiece class, nor lift its cap.
        const dao = makeDao(build(cap + OVERFLOW), layout);
        const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 0.5, types });
        assert.equal(rows.length, cap);
        assert.equal(new Set(rows.map((r) => r.name)).size, cap);
      });
    }

    it("returns distanceLy for every class when the catalogue has the column", () => {
      const dao = makeDao(
        [
          { catalog: "M", name: "M 31", type: "G", ...FIELD_CENTRE, sizeArcmin: 190, distanceLy: 2.5e6 },
          { catalog: "PGC", name: "PGC 2557", type: "G", ...FIELD_CENTRE, sizeArcmin: 190, distanceLy: 2.4e6 },
          { catalog: "MILLIQUAS", name: "QSO J1", type: "QSO", ...FIELD_CENTRE, magnitude: 17 },
          { catalog: "HIP", name: "HD 1", type: "Star", ...FIELD_CENTRE, magnitude: 5, distanceLy: 97 },
        ],
        layout,
        { distance: true },
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.deepEqual(
        Object.fromEntries(rows.map((r) => [r.name, r.distanceLy])),
        { "M 31": 2.5e6, "PGC 2557": 2.4e6, "QSO J1": null, "HD 1": 97 },
      );
    });

    it("omits distanceLy for every class when the catalogue predates the column", () => {
      const dao = makeDao(
        [
          { catalog: "M", name: "M 31", type: "G", ...FIELD_CENTRE, sizeArcmin: 190 },
          { catalog: "PGC", name: "PGC 2557", type: "G", ...FIELD_CENTRE, sizeArcmin: 190 },
          { catalog: "MILLIQUAS", name: "QSO J1", type: "QSO", ...FIELD_CENTRE, magnitude: 17 },
          { catalog: "HIP", name: "HD 1", type: "Star", ...FIELD_CENTRE, magnitude: 5 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.equal(rows.length, 4);
      assert.ok(rows.every((r) => !("distanceLy" in r)));
    });
  });
}

/** Every column of the rebuilt catalogue, as stored on M 101's HyperLEDA row. */
const M101_HYPERLEDA = Object.freeze({
  catalog: "PGC", name: "NGC 5457", entryId: "PGC 50063", type: "G", ...FIELD_CENTRE,
  magnitude: 8.361, sizeArcmin: 23.99, distanceLy: 23_139_068,
  altName: "PGC 50063", magBand: "B", distanceMethod: "standard-candle", redshift: 0.00079,
  morphType: "SABc", axisRatio: 0.96, positionAngle: 28, flags: 0,
});

for (const { layout, label } of LAYOUTS) {
  describe(`SqliteLocalCatalogDao columns of the rebuilt catalogue (${label})`, () => {
    it("returns the new columns for every class when the catalogue has them", () => {
      const dao = makeDao(
        [
          M101_HYPERLEDA,
          { catalog: "NGC/IC", name: "NGC5457", type: "G", ...FIELD_CENTRE, magnitude: 7.9, sizeArcmin: 24, distanceLy: 22_667_842, morphType: "SABc" },
          { catalog: "MILLIQUAS", name: "QSO J1", type: "QSO", ...FIELD_CENTRE, magnitude: 15.9, magBand: "R", redshift: 0.845, distanceLy: 7.05e9, distanceMethod: "redshift" },
          { catalog: "HIP", name: "HD 1", type: "Star", ...FIELD_CENTRE, magnitude: 5, distanceLy: 97, distanceMethod: "parallax", flags: 2 },
        ],
        layout,
        { extended: true },
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      const byName = Object.fromEntries(rows.map((r) => [r.name, r]));

      const { ra: _ra, dec: _dec, ...expected } = { commonName: null, ...M101_HYPERLEDA };
      const { ra: _r, dec: _d, ...galaxy } = byName["NGC 5457"];
      assert.deepEqual(galaxy, expected);
      assert.equal(byName["NGC5457"].morphType, "SABc");
      assert.equal(byName["NGC5457"].magBand, null);
      assert.equal(byName["QSO J1"].redshift, 0.845);
      assert.equal(byName["QSO J1"].distanceMethod, "redshift");
      assert.equal(byName["HD 1"].distanceMethod, "parallax");
      assert.equal(byName["HD 1"].flags, 2);
    });

    it("omits the new columns when the catalogue predates them", () => {
      const dao = makeDao(
        [
          { catalog: "PGC", name: "PGC 50063", type: "G", ...FIELD_CENTRE, sizeArcmin: 21.9, distanceLy: 1 },
          { catalog: "HIP", name: "HD 1", type: "Star", ...FIELD_CENTRE, magnitude: 5, distanceLy: 97 },
        ],
        layout,
        { distance: true },
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.equal(rows.length, 2);
      for (const row of rows) {
        assert.ok("distanceLy" in row);
        for (const column of Object.keys(NEW_COLUMNS)) assert.ok(!(column in row), column);
      }
    });
  });
}

describe("SqliteLocalCatalogDao.queryObjectsInRegion (tiered layout only)", () => {
  /** A field with one row per tier decision, all at the centre. */
  const TIERED_FIELD = [
    { catalog: "M", name: "M 51", type: "G", ...FIELD_CENTRE, magnitude: 8.4, sizeArcmin: 11 },
    { catalog: "PGC", name: "bright galaxy", type: "G", ...FIELD_CENTRE, magnitude: 14.2, magBand: "B", sizeArcmin: 0.3 },
    { catalog: "PGC", name: "large galaxy", type: "G", ...FIELD_CENTRE, sizeArcmin: 1.2 },
    { catalog: "PGC", name: "faint galaxy", type: "G", ...FIELD_CENTRE, magnitude: 18.9, magBand: "B", sizeArcmin: 0.2 },
    { catalog: "GLADE", name: "faint deep galaxy", type: "G", ...FIELD_CENTRE, magnitude: 15.1, magBand: "W1" },
    { catalog: "MILLIQUAS", name: "bright quasar", type: "QSO", ...FIELD_CENTRE, magnitude: 15.8, magBand: "R" },
    { catalog: "MILLIQUAS", name: "faint quasar", type: "QSO", ...FIELD_CENTRE, magnitude: 19.5, magBand: "R" },
    { catalog: "Gaia", name: "field star", type: "Star", ...FIELD_CENTRE, magnitude: 11 },
  ];
  const namesAt = (radiusDeg) =>
    makeDao(TIERED_FIELD, "tiered", { extended: true })
      .queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg })
      .map((r) => r.name)
      .sort();

  it("returns the faint survey galaxies and quasars of a narrow field", () => {
    assert.deepEqual(namesAt(1), TIERED_FIELD.map((r) => r.name).sort());
  });

  it("still reads the faint tier at exactly the faint radius", () => {
    assert.ok(namesAt(FAINT_TIER_MAX_RADIUS_DEG).includes("faint galaxy"));
    assert.ok(namesAt(FAINT_TIER_MAX_RADIUS_DEG).includes("faint quasar"));
  });

  it("leaves the faint tier out of a wider field but keeps every bright row", () => {
    assert.deepEqual(namesAt(FAINT_TIER_MAX_RADIUS_DEG + 0.1), [
      "M 51",
      "bright galaxy",
      "bright quasar",
      "field star",
      "large galaxy",
    ]);
    assert.deepEqual(namesAt(18), ["M 51", "bright galaxy", "bright quasar", "field star", "large galaxy"]);
  });

  it("ranks survey galaxies brightest first on the B scale, then largest, unmeasured last", () => {
    const dao = makeDao(
      [
        { catalog: "PGC", name: "no mag, no size", type: "G", ...FIELD_CENTRE },
        { catalog: "PGC", name: "no mag, size 3", type: "G", ...FIELD_CENTRE, sizeArcmin: 3 },
        { catalog: "PGC", name: "B 14.0", type: "G", ...FIELD_CENTRE, magnitude: 14.0, magBand: "B", sizeArcmin: 9 },
        // K 10.0 is B 13.5: brighter than the B 14.0 row despite the larger number there.
        { catalog: "GLADE", name: "K 10.0", type: "G", ...FIELD_CENTRE, magnitude: 10.0, magBand: "K" },
        // V 13.0 is B 13.8.
        { catalog: "PGC", name: "V 13.0", type: "G", ...FIELD_CENTRE, magnitude: 13.0, magBand: "V" },
        { catalog: "PGC", name: "B 13.8, size 2", type: "G", ...FIELD_CENTRE, magnitude: 13.8, magBand: "B", sizeArcmin: 2 },
      ],
      "tiered",
      { extended: true },
    );
    const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
    assert.deepEqual(rows.map((r) => r.name), [
      "K 10.0",
      "B 13.8, size 2",
      "V 13.0",
      "B 14.0",
      "no mag, size 3",
      "no mag, no size",
    ]);
  });

  it("holds HyperLEDA and GLADE galaxies to one shared cap, apart from the showpieces", () => {
    const survey = Array.from({ length: GALAXY_RESULT_CAP + OVERFLOW }, (_, i) => ({
      catalog: i % 2 === 0 ? "PGC" : "GLADE",
      name: `survey ${i}`,
      type: "G",
      ...FIELD_CENTRE,
      // Seeded faintest first.
      magnitude: 19 - i * 0.001,
      magBand: "B",
    }));
    const dao = makeDao(
      [...survey, { catalog: "NGC/IC", name: "NGC 1", type: "G", ...FIELD_CENTRE, magnitude: 25 }],
      "tiered",
      { extended: true },
    );
    const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
    const surveyRows = rows.filter((r) => r.catalog === "PGC" || r.catalog === "GLADE");
    assert.equal(surveyRows.length, GALAXY_RESULT_CAP);
    assert.ok(surveyRows.some((r) => r.catalog === "GLADE"));
    // The brightest survive: the last ones seeded.
    assert.equal(surveyRows[0].name, `survey ${GALAXY_RESULT_CAP + OVERFLOW - 1}`);
    assert.ok(rows.some((r) => r.name === "NGC 1"));
  });

  it("applies the star magnitude cutoff of a wide field in the star tier", () => {
    const dao = makeDao(
      [
        { catalog: "Gaia", name: "mag 14", type: "Star", ...FIELD_CENTRE, magnitude: 14 },
        { catalog: "Gaia", name: "mag 11", type: "Star", ...FIELD_CENTRE, magnitude: 11 },
        { catalog: "Gaia", name: "no mag", type: "Star", ...FIELD_CENTRE },
      ],
      "tiered",
      { extended: true },
    );
    assert.deepEqual(
      dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 5 }).map((r) => r.name),
      ["mag 11"],
    );
    assert.deepEqual(
      dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 }).map((r) => r.name),
      ["mag 11", "mag 14"],
    );
  });

  it("reads a catalogue whose build stopped after the star tier the legacy way", () => {
    const dao = makeDao(TIERED_FIELD, "tiered", { extended: true });
    // Only the star tier is left, as between the star index and the final index build.
    dao.db.exec("DROP TABLE rtree_dso_bright; DROP TABLE rtree_dso_faint;");
    const again = new SqliteLocalCatalogDao(dao.db);
    const names = again.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 18 }).map((r) => r.name).sort();
    // The range-scan fallback knows no tiers: every row comes back.
    assert.deepEqual(names, TIERED_FIELD.map((r) => r.name).sort());
  });

  it("prefers the tiered indexes when a leftover legacy index is still in the file", () => {
    const dao = makeDao(TIERED_FIELD, "tiered", { extended: true });
    // An empty leftover index: if the DAO read it, nothing would come back.
    dao.db.exec("CREATE VIRTUAL TABLE objects_rtree USING rtree(id, minRA, maxRA, minDec, maxDec)");
    const again = new SqliteLocalCatalogDao(dao.db);
    assert.equal(again.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 }).length, TIERED_FIELD.length);
  });
});

for (const { layout, label } of LAYOUTS.filter((l) => l.layout !== "tiered")) {
  describe(`SqliteLocalCatalogDao legacy behaviour is unchanged (${label})`, () => {
    it("returns faint survey rows at any radius, as before the tiers existed", () => {
      const dao = makeDao(
        [
          { catalog: "PGC", name: "faint galaxy", type: "G", ...FIELD_CENTRE, sizeArcmin: 0.2 },
          { catalog: "MILLIQUAS", name: "faint quasar", type: "QSO", ...FIELD_CENTRE, magnitude: 19.5 },
        ],
        layout,
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 18 });
      assert.deepEqual(rows.map((r) => r.name), ["faint galaxy", "faint quasar"]);
    });

    it("keeps ranking survey galaxies by size, even on an upgraded schema with magnitudes", () => {
      const dao = makeDao(
        [
          { catalog: "PGC", name: "small but bright", type: "G", ...FIELD_CENTRE, magnitude: 9, magBand: "B", sizeArcmin: 1 },
          { catalog: "PGC", name: "large but faint", type: "G", ...FIELD_CENTRE, magnitude: 16, magBand: "B", sizeArcmin: 5 },
        ],
        layout,
        { extended: true },
      );
      const rows = dao.queryObjectsInRegion({ ra: 10, dec: 0, radiusDeg: 1 });
      assert.deepEqual(rows.map((r) => r.name), ["large but faint", "small but bright"]);
    });
  });
}
