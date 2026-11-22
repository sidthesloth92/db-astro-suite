/**
 * Unit tests for the solve service domain model contract.
 *
 * Domain model tests verify that SolveResult / SolveMetadata / CatalogObject
 * conform to the shape that solve.route.js spreads into the response and that
 * the Angular frontend expects as the solve payload.
 *
 * The pipeline tests further down run `processSolveRequest` with a stand-in
 * for solve-field and a stub catalogue, on a synthetic picture written to a
 * temporary folder, so placement and image measurement are exercised for real.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import sharp from "sharp";
import {
  SolveResult,
  SolveMetadata,
  CatalogObject,
} from "../models/solve.model.js";
import {
  MeasurementOutcome,
  MeasurementSummary,
} from "../models/image-measure.model.js";
import { MeasurementError } from "../models/errors.model.js";
import {
  placeAndMeasureObjects,
  processSolveRequest,
} from "./solve.service.js";
import { measureObjectsInImage } from "./image-measure.service.js";
import { settleWithin } from "../utils/deadline.util.js";
import { IC342_WCS_HEADER } from "../test/fixtures/ic342-wcs.fixture.js";
import { buildCentredTanHeader } from "../test/wcs-header.util.js";
import {
  createNoisySky,
  paintSource,
  toRgbPixels,
} from "../test/synthetic-sky.util.js";

const FAKE_WCS = "SIMPLE  =                    T\nCTYPE1  = 'RA---TAN'\n";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Constructs a SolveResult the same way processSolveRequest does, using the
 * concrete domain model classes.
 *
 * @returns {SolveResult}
 */
function buildFakeSolveResult() {
  return new SolveResult(
    new SolveMetadata(
      83.82, // ra
      -5.39, // dec
      0.00125, // scale
      FAKE_WCS, // wcs  ← mapped from solveResult.wcsData
      2.0, // radius_searched
    ),
    [
      new CatalogObject(
        "NGC 1976",
        "HII",
        83.82,
        -5.39,
        4.0,
        "local",
        "NGC/IC",
        "NGC1976",
        "Orion Nebula",
        65,
      ),
    ],
    [],
  );
}

// ---------------------------------------------------------------------------
// Domain model tests
// ---------------------------------------------------------------------------

describe("SolveResult domain model — service return type", () => {
  it("processSolveRequest returns a SolveResult instance (not a plain object)", () => {
    const result = buildFakeSolveResult();
    assert.ok(
      result instanceof SolveResult,
      "service must return new SolveResult(...), not a plain {} literal",
    );
  });

  it("result.metadata is a SolveMetadata instance", () => {
    const result = buildFakeSolveResult();
    assert.ok(
      result.metadata instanceof SolveMetadata,
      "result.metadata must be new SolveMetadata(...), not a plain {} literal",
    );
  });

  it("SolveMetadata exposes wcs (not wcsData) — the field the frontend expects", () => {
    const meta = new SolveMetadata(1, 2, 0.001, FAKE_WCS, 2.0);
    assert.equal(
      meta.wcs,
      FAKE_WCS,
      "SolveMetadata.wcs must hold the WCS header string (mapped from solveResult.wcsData)",
    );
    assert.equal(
      meta.wcsData,
      undefined,
      "SolveMetadata must NOT expose a wcsData field — that name belongs to the astrometry DTO only",
    );
  });

  it("SolveMetadata carries all fields required by the frontend SolveMetadata interface", () => {
    const meta = new SolveMetadata(83.82, -5.39, 0.00125, FAKE_WCS, 2.0);
    assert.equal(meta.ra, 83.82);
    assert.equal(meta.dec, -5.39);
    assert.equal(meta.scale, 0.00125);
    assert.equal(meta.wcs, FAKE_WCS);
    assert.equal(meta.radius_searched, 2.0);
  });
});

describe("solve route response payload — frontend contract", () => {
  it("payload shape matches {status, message, metadata, objects}", () => {
    const result = buildFakeSolveResult();

    // Reproduce what solve.route.js sends
    const payload = {
      status: "success",
      message: "Plate solve completed successfully.",
      metadata: result.metadata,
      objects: result.objects,
      ...(result.warnings?.length ? { warnings: result.warnings } : {}),
    };

    assert.equal(payload.status, "success");
    assert.ok(
      typeof payload.metadata.ra === "number",
      "metadata.ra must be a number",
    );
    assert.ok(
      typeof payload.metadata.dec === "number",
      "metadata.dec must be a number",
    );
    assert.ok(
      typeof payload.metadata.wcs === "string",
      "metadata.wcs must be a string",
    );
    assert.ok(
      typeof payload.metadata.radius_searched === "number",
      "metadata.radius_searched must be a number",
    );
    assert.ok(Array.isArray(payload.objects), "objects must be an array");
  });

  it("warnings key is absent from payload when there are no warnings", () => {
    const result = buildFakeSolveResult(); // warnings = []
    const payload = {
      status: "success",
      message: "Plate solve completed successfully.",
      metadata: result.metadata,
      objects: result.objects,
      ...(result.warnings?.length ? { warnings: result.warnings } : {}),
    };
    assert.equal(
      Object.prototype.hasOwnProperty.call(payload, "warnings"),
      false,
      "warnings key must be omitted when the array is empty",
    );
  });

  it("warnings key is present in payload when the service emits warnings", () => {
    const result = new SolveResult(
      new SolveMetadata(1, 2, 0.001, FAKE_WCS, 2.0),
      [],
      [
        "Catalog service (SIMBAD) was unavailable; displayed objects may be incomplete.",
      ],
    );
    const payload = {
      status: "success",
      message: "Plate solve completed successfully.",
      metadata: result.metadata,
      objects: result.objects,
      ...(result.warnings?.length ? { warnings: result.warnings } : {}),
    };
    assert.ok(
      Object.prototype.hasOwnProperty.call(payload, "warnings"),
      "warnings key must be present when the service emits warnings",
    );
    assert.equal(payload.warnings.length, 1);
  });
});

// ---------------------------------------------------------------------------
// Placement and image measurement
// ---------------------------------------------------------------------------

/**
 * A logger that records what it is given.
 *
 * @returns {{ info: Function, warn: Function, error: Function, entries: { level: string, message: string }[] }}
 */
function recordingLog() {
  const entries = [];
  const at = (level) => (context, message) =>
    entries.push({ level, message: typeof context === "string" ? context : message });
  return { info: at("info"), warn: at("warn"), error: at("error"), entries };
}

/**
 * A catalogue object at a sky position.
 *
 * @param {string} name
 * @param {string} type
 * @param {number} ra
 * @param {number} dec
 * @param {{ sizeArcmin?: number | null, magnitude?: number | null }} [fields]
 * @returns {CatalogObject}
 */
function objectAt(name, type, ra, dec, { sizeArcmin = null, magnitude = null } = {}) {
  return new CatalogObject(name, type, ra, dec, magnitude, "local", "PGC", name, null, sizeArcmin);
}

/**
 * A measurement stand-in that confirms every galaxy it is handed.
 *
 * @param {object[]} calls - Receives each request, for assertions
 * @returns {Function}
 */
function confirmingMeasure(calls) {
  return async (request) => {
    calls.push(request);
    const visibilities = request.objects.map((object) =>
      object.type === "G" ? { snr: 12.34, confirmed: true } : null,
    );
    const measured = visibilities.filter(Boolean).length;
    return new MeasurementOutcome(
      new MeasurementSummary("measured", 7, measured, measured),
      visibilities,
      { status: "measured", elapsed_ms: 7 },
    );
  };
}

describe("placeAndMeasureObjects on the IC 342 solve", () => {
  // The picture is 1440 x 1802 px at 2.76 arcsec per pixel.
  const nucleus = objectAt("IC 342", "G", 56.70214, 68.09611, { sizeArcmin: 19.77 });
  const inside = objectAt("UGC 2826", "G", 55.940833, 68.301389, { sizeArcmin: 1.2 });
  const star = objectAt("HD 23401", "Star", 56.0, 68.0, { magnitude: 8.1 });
  const outsideGalaxy = objectAt("PGC 2702588", "G", 54.6059, 67.591, { sizeArcmin: 0.31 });
  const outsideStar = objectAt("far star", "Star", 58.5, 68.9, { magnitude: 9 });
  // (54.9, 67.4) is 302 px left of the picture: a 30 arcmin nebula reaches in, a 2 arcmin galaxy does not.
  const overlapping = objectAt("big nebula", "HII", 54.9, 67.4, { sizeArcmin: 30 });
  const notOverlapping = objectAt("small far galaxy", "G", 54.9, 67.4, { sizeArcmin: 2 });
  const all = [nucleus, outsideGalaxy, inside, outsideStar, star, overlapping, notOverlapping];

  const run = (measure, objects = all, wcsText = IC342_WCS_HEADER, log = recordingLog()) =>
    placeAndMeasureObjects({ filePath: "/tmp/unused.jpg", wcsText, objects, log }, measure);

  it("drops the objects of the search circle that are outside the picture", async () => {
    const { objects, diagnostics } = await run(confirmingMeasure([]));
    assert.deepEqual(
      objects.map((object) => object.name),
      ["IC 342", "UGC 2826", "HD 23401", "big nebula"],
    );
    assert.equal(diagnostics.objects_in_search_circle, 7);
    assert.equal(diagnostics.objects_outside_picture, 3);
  });

  it("keeps a large off-centre object that overlaps the picture", async () => {
    const { objects } = await run(confirmingMeasure([]));
    const nebula = objects.find((object) => object.name === "big nebula");
    assert.ok(nebula, "the overlapping nebula was dropped");
    assert.ok(nebula.position.x < 0, "its centre is left of the picture");
    assert.equal(objects.some((object) => object.name === "small far galaxy"), false);
  });

  it("gives every returned object its position in the picture", async () => {
    const { objects } = await run(confirmingMeasure([]));
    for (const object of objects) {
      assert.equal(typeof object.position.x, "number", object.name);
      assert.equal(typeof object.position.y, "number", object.name);
    }
    const placed = objects.find((object) => object.name === "IC 342");
    assert.ok(Math.abs(placed.position.x - 0.47282) < 1e-4, String(placed.position.x));
    assert.ok(Math.abs(placed.position.y - 0.48883) < 1e-4, String(placed.position.y));
  });

  it("hands the measurement only the objects in the picture, with their positions", async () => {
    const calls = [];
    await run(confirmingMeasure(calls));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].filePath, "/tmp/unused.jpg");
    assert.deepEqual(calls[0].objects.map((object) => object.name), ["IC 342", "UGC 2826", "HD 23401", "big nebula"]);
    assert.equal(calls[0].positions.length, 4);
    assert.equal(calls[0].wcs.imageWidth, 1440);
  });

  it("attaches the verdict to measured objects and null to the others", async () => {
    const { objects, measurement } = await run(confirmingMeasure([]));
    const byName = Object.fromEntries(objects.map((object) => [object.name, object]));
    assert.deepEqual(byName["UGC 2826"].visibility, { snr: 12.34, confirmed: true });
    assert.equal(byName["HD 23401"].visibility, null);
    assert.equal(byName["big nebula"].visibility, null);
    assert.deepEqual({ ...measurement }, { status: "measured", durationMs: 7, measured: 2, confirmed: 2 });
  });

  it("returns new objects and leaves the merged ones untouched", async () => {
    const { objects } = await run(confirmingMeasure([]));
    assert.notEqual(objects[0], nucleus);
    assert.ok(objects[0] instanceof CatalogObject);
    assert.equal(Object.prototype.hasOwnProperty.call(nucleus, "position"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(nucleus, "visibility"), false);
  });

  for (const status of ["skipped", "failed", "timeout", "disabled"]) {
    it(`still returns the objects, placed but unmeasured, when the measurement ends as '${status}'`, async () => {
      const measure = async (request) =>
        new MeasurementOutcome(
          new MeasurementSummary(status, 3),
          request.objects.map(() => null),
          { status, elapsed_ms: 3 },
        );
      const { objects, measurement, diagnostics } = await run(measure);
      assert.equal(objects.length, 4);
      assert.ok(objects.every((object) => object.visibility === null));
      assert.ok(objects.every((object) => object.position !== null));
      assert.deepEqual({ ...measurement }, { status, durationMs: 3, measured: 0, confirmed: 0 });
      assert.equal(diagnostics.status, status);
      assert.equal(diagnostics.objects_outside_picture, 3);
    });
  }

  it("still returns the objects when the measurement throws", async () => {
    const log = recordingLog();
    const measure = async () => {
      throw new MeasurementError("unforeseen");
    };
    const { objects, measurement, diagnostics } = await run(measure, all, IC342_WCS_HEADER, log);
    assert.equal(objects.length, 4);
    assert.ok(objects.every((object) => object.visibility === null && object.position !== null));
    assert.equal(measurement.status, "failed");
    assert.equal(diagnostics.error_message, "unforeseen");
    assert.ok(log.entries.some((entry) => entry.level === "warn"));
  });

  it("returns every object without a position when the plate solution cannot be read", async () => {
    const calls = [];
    const log = recordingLog();
    const { objects, measurement, diagnostics } = await run(
      confirmingMeasure(calls),
      all,
      "SIMPLE  =                    T",
      log,
    );
    assert.equal(objects.length, all.length, "nothing can be dropped without a projection");
    assert.ok(objects.every((object) => object.position === null && object.visibility === null));
    assert.equal(measurement.status, "skipped");
    assert.equal(diagnostics.objects_outside_picture, 0);
    assert.equal(calls.length, 0, "the measurement is not attempted");
    assert.ok(log.entries.some((entry) => entry.level === "warn"));
  });
});

describe("processSolveRequest with a stand-in solver, on a synthetic picture", () => {
  /** Side of the picture (pixels) and its scale: a field of 20 x 20 arcmin. */
  const SIDE = 600;
  const ARCSEC_PER_PIXEL = 2;
  const CENTRE = { ra: 10, dec: 0 };
  const WCS_TEXT = buildCentredTanHeader({ width: SIDE, height: SIDE, arcsecPerPixel: ARCSEC_PER_PIXEL, ...CENTRE });

  /**
   * Sky position of a pixel of the picture (north up, east left, on the equator).
   *
   * @param {number} x - Pixel along X (first pixel centre is 0)
   * @param {number} y - Pixel along Y
   * @returns {{ ra: number, dec: number }}
   */
  const skyOf = (x, y) => ({
    ra: CENTRE.ra - ((x - (SIDE - 1) / 2) * ARCSEC_PER_PIXEL) / 3600,
    dec: CENTRE.dec - ((y - (SIDE - 1) / 2) * ARCSEC_PER_PIXEL) / 3600,
  });

  /** Pixel positions of the three faint galaxies painted on the picture. */
  const GALAXY_PIXELS = [
    { x: 140, y: 150 },
    { x: 430, y: 220 },
    { x: 260, y: 470 },
  ];
  const STAR_PIXEL = { x: 500, y: 480 };

  /** Catalogue rows as the local catalogue DAO returns them. */
  const rows = [
    { catalog: "M", entryId: "M999", name: "M 999", type: "G", ...skyOf(300, 300), magnitude: 8, sizeArcmin: 12 },
    ...GALAXY_PIXELS.map((pixel, index) => ({
      catalog: "PGC",
      entryId: `PGC${1001 + index}`,
      name: `PGC ${1001 + index}`,
      type: "G",
      ...skyOf(pixel.x, pixel.y),
      magnitude: 17,
      sizeArcmin: 0.4,
    })),
    // Catalogued, but nothing is painted there.
    { catalog: "PGC", entryId: "PGC1999", name: "PGC 1999", type: "G", ...skyOf(90, 420), magnitude: 19, sizeArcmin: 0.4 },
    { catalog: "Gaia", entryId: "G1", name: "Gaia DR3 1", type: "Star", ...skyOf(STAR_PIXEL.x, STAR_PIXEL.y), magnitude: 11 },
    // In the search circle (half-diagonal 14.1 arcmin) but 12 arcmin east of the centre: outside the picture.
    { catalog: "PGC", entryId: "PGC2001", name: "PGC 2001", type: "G", ...skyOf(-60, 300), magnitude: 16, sizeArcmin: 0.5 },
    { catalog: "Gaia", entryId: "G2", name: "Gaia DR3 2", type: "Star", ...skyOf(300, 665), magnitude: 9 },
    // Centred at the same place outside, but 10 arcmin across: its disc reaches into the picture.
    { catalog: "Sh2", entryId: "Sh2-999", name: "Sh2-999", type: "HII", ...skyOf(-62, 310), magnitude: null, sizeArcmin: 10 },
  ];

  const localCatalogDao = { queryObjectsInRegion: () => rows };
  const hints = { types: [], min_magnitude: 20 };

  /**
   * Stand-in for solve-field: reports the solution of the synthetic picture.
   *
   * @returns {Promise<object>}
   */
  const solveWithAstrometry = async () => ({
    status: "success",
    ...CENTRE,
    scale: ARCSEC_PER_PIXEL / 3600,
    wcsData: WCS_TEXT,
    field_width_arcmin: 20,
    field_height_arcmin: 20,
    solveStats: { duration_ms: 1200, field_width_arcmin: 20, field_height_arcmin: 20 },
    diagnostics: { status: "ok" },
  });

  let directory;
  let picturePath;

  before(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "astrosolve-solve-"));
    const sky = createNoisySky({ width: SIDE, height: SIDE, seed: 77 });
    for (const { x, y } of GALAXY_PIXELS) paintSource(sky, x, y, 25, 2.5);
    paintSource(sky, STAR_PIXEL.x, STAR_PIXEL.y, 220, 1.6);
    picturePath = path.join(directory, "upload.png");
    await sharp(Buffer.from(toRgbPixels(sky)), { raw: { width: SIDE, height: SIDE, channels: 3 } })
      .png()
      .toFile(picturePath);
  });

  after(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  /**
   * Runs the pipeline on the synthetic picture.
   *
   * @param {object} [deps] - Extra dependencies (for example a failing measurement)
   * @param {string} [filePath]
   * @returns {Promise<object>}
   */
  const solve = (deps = {}, filePath = picturePath) =>
    processSolveRequest(filePath, hints, localCatalogDao, recordingLog(), undefined, {
      solveWithAstrometry,
      ...deps,
    });

  /** Names every solve of this picture must return, whatever the measurement does. */
  const IN_PICTURE = ["M 999", "PGC 1001", "PGC 1002", "PGC 1003", "PGC 1999", "Sh2-999", "Gaia DR3 1"];

  it("returns the objects in the picture, placed and measured", async () => {
    const result = await solve();
    assert.ok(result instanceof SolveResult);
    assert.deepEqual(result.objects.map((object) => object.name).sort(), [...IN_PICTURE].sort());

    const byName = Object.fromEntries(result.objects.map((object) => [object.name, object]));
    for (const [index, pixel] of GALAXY_PIXELS.entries()) {
      const galaxy = byName[`PGC ${1001 + index}`];
      assert.ok(Math.abs(galaxy.position.x - (pixel.x + 0.5) / SIDE) < 1e-4, galaxy.name);
      assert.ok(Math.abs(galaxy.position.y - (pixel.y + 0.5) / SIDE) < 1e-4, galaxy.name);
      assert.equal(galaxy.visibility.confirmed, true, `${galaxy.name} snr ${galaxy.visibility.snr}`);
    }
    assert.equal(byName["PGC 1999"].visibility.confirmed, false, "nothing is painted there");
    assert.equal(typeof byName["PGC 1999"].visibility.snr, "number");
    assert.equal(byName["M 999"].visibility, null, "the main galaxy is too large to measure");
    assert.equal(byName["Gaia DR3 1"].visibility, null);
    assert.equal(byName["Sh2-999"].visibility, null);
    assert.ok(byName["Sh2-999"].position.x < 0);
  });

  it("reports the measurement summary and keeps the counts consistent", async () => {
    const result = await solve();
    assert.deepEqual(Object.keys(result.measurement), ["status", "durationMs", "measured", "confirmed"]);
    assert.equal(result.measurement.status, "measured");
    assert.equal(result.measurement.measured, 4);
    assert.equal(result.measurement.confirmed, 3);
    assert.ok(result.measurement.durationMs >= 0 && result.measurement.durationMs < 3000);

    // The catalogue returned nine rows; two of them are outside the picture.
    assert.equal(result.catalogStats.local_count, 9);
    assert.equal(result.diagnostics.measurement.objects_in_search_circle, 9);
    assert.equal(result.diagnostics.measurement.objects_outside_picture, 2);
    assert.deepEqual(result.objectBreakdown, {
      stars: 1,
      galaxies: 5,
      quasars: 0,
      nebulae: 1,
      clusters: 0,
      other: 0,
      fromLocal: 7,
      fromSimbad: 0,
    });
    assert.equal(result.metadata.wcs, WCS_TEXT);
    assert.ok(Math.abs(result.metadata.radius_searched - Math.sqrt(800) / 2 / 60) < 1e-9);
  });

  it("sends position and visibility on every object, next to the fields it sent before", async () => {
    const result = await solve();
    const json = JSON.parse(JSON.stringify(result.objects));
    for (const object of json) {
      assert.equal(typeof object.position.x, "number", object.name);
      assert.ok(Object.prototype.hasOwnProperty.call(object, "visibility"), object.name);
      for (const field of ["name", "type", "ra", "dec", "magnitude", "source", "catalog", "aliases", "categories"]) {
        assert.ok(Object.prototype.hasOwnProperty.call(object, field), `${object.name} lost ${field}`);
      }
      assert.equal(Object.prototype.hasOwnProperty.call(object, "flags"), false);
    }
  });

  it("returns the same objects with 'skipped' when the upload cannot be decoded", async () => {
    const brokenPath = path.join(directory, "broken.png");
    await fs.writeFile(brokenPath, "not a picture");
    const result = await solve({}, brokenPath);
    assert.equal(result.measurement.status, "skipped");
    assert.deepEqual(result.objects.map((object) => object.name).sort(), [...IN_PICTURE].sort());
    assert.ok(result.objects.every((object) => object.visibility === null && object.position !== null));
    assert.equal(result.diagnostics.measurement.status, "skipped");
  });

  it("returns the same objects with 'timeout', within the limit, when the worker hangs", async () => {
    let exited;
    const startedAt = performance.now();
    const result = await solve({
      measureObjectsInImage: (request) =>
        measureObjectsInImage(request, {
          timeoutMs: 400,
          createWorker: (job) => {
            const worker = new Worker(new URL("../test/fixtures/hanging.worker.js", import.meta.url), {
              workerData: job,
            });
            exited = new Promise((resolve) => worker.on("exit", resolve));
            return worker;
          },
        }),
    });
    const waited = performance.now() - startedAt;
    assert.equal(result.measurement.status, "timeout");
    assert.ok(waited < 2000, `the solve took ${waited} ms with a 400 ms measurement limit`);
    assert.deepEqual(result.objects.map((object) => object.name).sort(), [...IN_PICTURE].sort());
    assert.ok(result.objects.every((object) => object.visibility === null && object.position !== null));
    assert.equal((await settleWithin(exited, 5000)).timedOut, false, "the hung worker was not terminated");
  });

  it("returns the same objects with 'failed' when the measurement raises an error", async () => {
    const result = await solve({
      measureObjectsInImage: (request) =>
        measureObjectsInImage(request, {
          createWorker: (job) =>
            new Worker(new URL("../test/fixtures/throwing.worker.js", import.meta.url), { workerData: job }),
        }),
    });
    assert.equal(result.measurement.status, "failed");
    assert.deepEqual(result.objects.map((object) => object.name).sort(), [...IN_PICTURE].sort());
    assert.ok(result.objects.every((object) => object.visibility === null && object.position !== null));
    assert.match(result.diagnostics.measurement.error_message, /synthetic failure inside the worker/);
  });

  it("lets a failed plate solve through unchanged", async () => {
    await assert.rejects(
      solve({
        solveWithAstrometry: async () => {
          throw new MeasurementError("stand-in for AstrometryError");
        },
      }),
      /stand-in for AstrometryError/,
    );
  });
});
