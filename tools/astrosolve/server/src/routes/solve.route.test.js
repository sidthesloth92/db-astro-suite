/**
 * Route-level integration tests for POST /api/v1/solve and GET /api/v1/limits.
 *
 * Drives a real Fastify instance via `app.inject()`. External collaborators
 * (multipart parser, solve pipeline, DAOs) are replaced with mocks so the
 * tests stay deterministic and never touch the filesystem, SQLite, the
 * astrometry CLI, or the SIMBAD HTTP endpoint.
 *
 * Every assertion is grounded in the public API contract `{ code, message,
 * details }` and (for success responses) the frontend's `AstroSolveResponse`
 * shape declared in `tools/astrogram/src/app/services/models/astrosolve.response.ts`.
 */
import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import PQueue from "p-queue";
import crypto from "crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildTestApp } from "../test/build-test-app.util.js";
import {
  buildMultipart,
  buildSingleImageMultipart,
} from "../test/multipart.util.js";
import { SolveError, AstrometryError } from "../models/errors.model.js";
import {
  SolveResult,
  SolveMetadata,
  CatalogObject,
} from "../models/solve.model.js";
import { MeasurementSummary } from "../models/image-measure.model.js";

const VALID_KEY = "test-plain-key";
const VALID_KEY_HASH = crypto
  .createHash("sha256")
  .update(VALID_KEY)
  .digest("hex");

/**
 * Builds a SolveResult that mirrors the shape `processSolveRequest` produces,
 * including the analytics-only fields the route reads into `request.analytics`.
 *
 * @param {object} [overrides]
 * @returns {SolveResult & {solveStats:object, catalogStats:object, diagnostics:object, objectBreakdown:object}}
 */
function buildFakeSolveResult(overrides = {}) {
  const result = new SolveResult(
    new SolveMetadata(83.82, -5.39, 0.00125, "SIMPLE = T\n", 2.0),
    overrides.objects ?? [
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
    overrides.warnings ?? [],
  );
  result.solveStats = {
    duration_ms: 1234,
    sources_found: 200,
    field_width_arcmin: 60,
    field_height_arcmin: 40,
    field_rotation_deg: 0,
    match_count: 150,
    log_odds: 200,
    index_used: "index-4119",
  };
  result.catalogStats = {
    local_count: result.objects.length,
    simbad_count: 0,
    simbad_available: true,
  };
  result.diagnostics = {
    astrometry: { status: "ok" },
    simbad: { status: "ok" },
    local_catalog: { status: "ok" },
  };
  result.objectBreakdown = {
    stars: 0,
    galaxies: 0,
    nebulae: result.objects.length,
    clusters: 0,
    other: 0,
    fromLocal: result.objects.length,
    fromSimbad: 0,
  };
  return result;
}

/**
 * Builds an AccessKeyDao mock that recognises a single valid key hash.
 *
 * @param {{ keyId?: number, validHash?: string }} [opts]
 */
function buildAccessKeyDao(opts = {}) {
  const keyId = opts.keyId ?? 42;
  const validHash = opts.validHash ?? VALID_KEY_HASH;
  return {
    findActiveKeyByHash: mock.fn((hash) => (hash === validHash ? keyId : null)),
    incrementKeyUseCount: mock.fn(() => {}),
    insertAccessKey: () => {},
    deactivateAccessKey: () => {},
    rotateAccessKey: () => {},
    listAccessKeys: () => [],
  };
}

/**
 * Asserts a response body conforms to the API contract `{ code, message, details }`.
 *
 * @param {object} body
 */
function assertApiContract(body) {
  assert.equal(typeof body, "object", "body must be an object");
  assert.equal(typeof body.code, "string", "body.code must be a string");
  assert.equal(typeof body.message, "string", "body.message must be a string");
  assert.equal(typeof body.details, "object", "body.details must be an object");
  assert.notEqual(body.details, null, "body.details must not be null");
}

describe("POST /api/v1/solve", () => {
  let app;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it("200 — happy path: returns SolveSuccessResponse matching the AstroSolveResponse shape", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const fakeResult = buildFakeSolveResult();
    const processSolveRequest = mock.fn(async () => fakeResult);
    const parseMultipartRequest = mock.fn(async () => ({
      filePath: "/tmp/fake.jpg",
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    }));

    app = await buildTestApp({
      overrides: {
        accessKeyDao,
        parseMultipartRequest,
        processSolveRequest,
      },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "SOLVE_SUCCESS");

    // Frontend AstroSolveResponse contract: details.metadata + details.objects
    const details = body.details;
    assert.equal(typeof details.metadata.ra, "number");
    assert.equal(typeof details.metadata.dec, "number");
    assert.equal(typeof details.metadata.scale, "number");
    assert.equal(typeof details.metadata.wcs, "string");
    assert.equal(typeof details.metadata.radius_searched, "number");
    assert.ok(Array.isArray(details.objects));
    assert.equal(details.objects[0].source, "local");
    // No warnings field on the empty-warnings happy path
    assert.equal(Object.prototype.hasOwnProperty.call(details, "warnings"), false);

    // Access-key use_count incremented exactly once on the 200 path
    assert.equal(accessKeyDao.incrementKeyUseCount.mock.callCount(), 1);
  });

  it("200 — empty objects + warnings: details.warnings populated, details.objects empty", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const fakeResult = buildFakeSolveResult({
      objects: [],
      warnings: [
        "Catalog service (SIMBAD) was unavailable; displayed objects may be incomplete.",
      ],
    });
    app = await buildTestApp({
      overrides: {
        accessKeyDao,
        parseMultipartRequest: mock.fn(async () => ({
          filePath: "/tmp/fake.jpg",
          hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
          fileSizeBytes: 1024,
          imageWidthPx: 2000,
          imageHeightPx: 2000,
          fileExtension: ".jpg",
        })),
        processSolveRequest: mock.fn(async () => fakeResult),
      },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.details.objects.length, 0);
    assert.ok(Array.isArray(body.details.warnings));
    assert.ok(body.details.warnings.length > 0);
  });

  it("400 — multipart with wrong field name (no 'image' field) maps to VALIDATION_ERROR", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => buildFakeSolveResult());
    app = await buildTestApp({
      overrides: { accessKeyDao, processSolveRequest },
    });

    // Real parseMultipartRequest path with no image part — Fastify multipart
    // will throw, which the route maps to a 400 SolveError envelope.
    const { payload, headers } = buildMultipart([
      { name: "types", value: "star" },
    ]);
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "VALIDATION_ERROR");
    assert.equal(processSolveRequest.mock.callCount(), 0);
    assert.equal(accessKeyDao.incrementKeyUseCount.mock.callCount(), 1); // preHandler ran
  });

  it("400 — disallowed extension (.txt) maps to VALIDATION_ERROR", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => buildFakeSolveResult());
    app = await buildTestApp({
      overrides: { accessKeyDao, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart({
      filename: "notes.txt",
      contentType: "text/plain",
      content: Buffer.from("hello"),
    });
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "VALIDATION_ERROR");
    assert.match(body.message, /extension/i);
    assert.equal(processSolveRequest.mock.callCount(), 0);
  });

  it("400 — file under minDimension maps to VALIDATION_ERROR (via service throwing SolveError)", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => buildFakeSolveResult());
    const parseMultipartRequest = mock.fn(async () => {
      throw new SolveError(
        400,
        "Image resolution is too low (500x500). Minimum 1000x1000 required on both axes.",
      );
    });

    app = await buildTestApp({
      overrides: { accessKeyDao, parseMultipartRequest, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "VALIDATION_ERROR");
    assert.match(body.message, /too low/i);
    assert.equal(processSolveRequest.mock.callCount(), 0);
  });

  it("malformed multipart (no boundary in content-type) is mapped to SOLVE_FAILED (current behaviour)", async () => {
    const accessKeyDao = buildAccessKeyDao();
    app = await buildTestApp({ overrides: { accessKeyDao } });

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: {
        "content-type": "multipart/form-data", // missing boundary
        "x-access-key": VALID_KEY,
      },
      payload: Buffer.from("garbage"),
    });

    // BUG-CANDIDATE (documented, not fixed by this test track):
    // Fastify's multipart parser throws a non-`SolveError` for a malformed
    // body, so the route's catch-all maps it to 500 SOLVE_FAILED instead of
    // the intent-correct 400 VALIDATION_ERROR. The response still conforms
    // to the API contract, so we lock that in and flag the status code as
    // current behaviour for a follow-up fix to address.
    assert.equal(res.statusCode, 500);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "SOLVE_FAILED");
  });

  it("401 — missing x-access-key header returns UNAUTHORIZED", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => buildFakeSolveResult());
    app = await buildTestApp({
      overrides: { accessKeyDao, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers, // no x-access-key
      payload,
    });

    assert.equal(res.statusCode, 401);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "UNAUTHORIZED");
    assert.equal(processSolveRequest.mock.callCount(), 0);
    assert.equal(accessKeyDao.incrementKeyUseCount.mock.callCount(), 0);
  });

  it("401 — invalid key (hash mismatch) returns UNAUTHORIZED without invoking solver", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => buildFakeSolveResult());
    app = await buildTestApp({
      overrides: { accessKeyDao, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": "definitely-wrong" },
      payload,
    });

    assert.equal(res.statusCode, 401);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "UNAUTHORIZED");
    assert.equal(accessKeyDao.findActiveKeyByHash.mock.callCount(), 1);
    assert.equal(accessKeyDao.incrementKeyUseCount.mock.callCount(), 0);
    assert.equal(processSolveRequest.mock.callCount(), 0);
  });

  it("503 — queue saturated returns SERVER_BUSY without invoking solver for the rejected request", async () => {
    const accessKeyDao = buildAccessKeyDao();
    // Solver hangs until we release it — keeps the first request occupying
    // the queue while the second arrives.
    let releaseFirst;
    const firstStarted = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    let resolverCount = 0;
    const processSolveRequest = mock.fn(async () => {
      resolverCount += 1;
      await firstStarted;
      return buildFakeSolveResult();
    });
    const parseMultipartRequest = mock.fn(async () => ({
      filePath: "/tmp/fake.jpg",
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    }));

    // queueMaxSize=1 + concurrency=1: a single in-flight solve occupies the
    // queue depth budget, so the next request hits the QUEUE_FULL branch.
    app = await buildTestApp({
      overrides: {
        accessKeyDao,
        parseMultipartRequest,
        processSolveRequest,
        config: { queueMaxSize: 1 },
        solveQueue: new PQueue({ concurrency: 1 }),
      },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const reqOpts = {
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    };

    const first = app.inject(reqOpts);
    // Wait for the first request to enter the solver before firing the second.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const secondRes = await app.inject(reqOpts);

    assert.equal(secondRes.statusCode, 503);
    const secondBody = secondRes.json();
    assertApiContract(secondBody);
    assert.equal(secondBody.code, "SERVER_BUSY");

    releaseFirst();
    const firstRes = await first;
    assert.equal(firstRes.statusCode, 200);
    assert.equal(resolverCount, 1); // solver only invoked for the first request
  });

  it("500 — solver throws AstrometryError returns SOLVE_FAILED with no stack trace", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => {
      throw new AstrometryError("solve-field exited non-zero", null, {
        exit_code: 1,
      });
    });
    const parseMultipartRequest = mock.fn(async () => ({
      filePath: "/tmp/fake.jpg",
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    }));

    app = await buildTestApp({
      overrides: { accessKeyDao, parseMultipartRequest, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 500);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "SOLVE_FAILED");
    // The response body must NOT leak the raw stack trace or the internal
    // exit_code diagnostics — only the sanitised public message.
    const serialised = JSON.stringify(body);
    assert.ok(!/exit_code/.test(serialised));
    assert.ok(!/AstrometryError/.test(serialised));
  });

  it("500 — solver throws a generic Error returns SOLVE_FAILED", async () => {
    const accessKeyDao = buildAccessKeyDao();
    const processSolveRequest = mock.fn(async () => {
      throw new Error("unexpected blow-up");
    });
    const parseMultipartRequest = mock.fn(async () => ({
      filePath: "/tmp/fake.jpg",
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    }));

    app = await buildTestApp({
      overrides: { accessKeyDao, parseMultipartRequest, processSolveRequest },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 500);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "SOLVE_FAILED");
    assert.ok(!/unexpected blow-up/.test(JSON.stringify(body)));
  });

  it("504 — a solve that exceeds the task timeout returns SOLVE_TIMEOUT and frees the slot", async () => {
    const accessKeyDao = buildAccessKeyDao();
    // Never settles — the per-task backstop timeout must reclaim the slot.
    const processSolveRequest = mock.fn(() => new Promise(() => {}));
    const parseMultipartRequest = mock.fn(async () => ({
      filePath: "/tmp/fake-timeout.jpg",
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    }));

    app = await buildTestApp({
      overrides: {
        accessKeyDao,
        parseMultipartRequest,
        processSolveRequest,
        config: { solveTaskTimeoutMs: 100 },
      },
    });

    const { payload, headers } = buildSingleImageMultipart();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/solve",
      headers: { ...headers, "x-access-key": VALID_KEY },
      payload,
    });

    assert.equal(res.statusCode, 504);
    const body = res.json();
    assertApiContract(body);
    assert.equal(body.code, "SOLVE_TIMEOUT");
  });

  describe("image measurement", () => {
    /** The upload descriptor the multipart parser hands the route. */
    const upload = (filePath) => ({
      filePath,
      hints: { min_magnitude: 20, types: [], ra_hint: null, dec_hint: null },
      fileSizeBytes: 1024,
      imageWidthPx: 2000,
      imageHeightPx: 2000,
      fileExtension: ".jpg",
    });

    /**
     * A solve event DAO that keeps the rows it is given.
     *
     * @returns {{ insertEvent: Function, events: object[] }}
     */
    function recordingSolveEventDao() {
      const events = [];
      return {
        events,
        insertEvent: (event) => events.push(event),
        listRecent: () => [],
        listSince: () => [],
        listRecentFailures: () => [],
        iterateAll: () => [],
      };
    }

    /**
     * Posts one picture to the solve endpoint.
     *
     * @returns {Promise<import("light-my-request").Response>}
     */
    const postSolve = () => {
      const { payload, headers } = buildSingleImageMultipart();
      return app.inject({
        method: "POST",
        url: "/api/v1/solve",
        headers: { ...headers, "x-access-key": VALID_KEY },
        payload,
      });
    };

    it("200 — sends details.measurement and the position and visibility of each object", async () => {
      const galaxy = new CatalogObject("PGC 166076", "G", 55.8725, 68.041, null, "local", "PGC", "PGC166076", null, 0.4);
      const star = new CatalogObject("HD 1", "Star", 55.9, 68.0, 8.2, "local", "HIP", "HD1");
      const fakeResult = buildFakeSolveResult({
        objects: [
          galaxy.withImageData({ x: 0.612345, y: 0.401234 }, { snr: 13.79, confirmed: true }),
          star.withImageData({ x: 0.25, y: 0.75 }, null),
        ],
      });
      fakeResult.measurement = new MeasurementSummary("measured", 412, 1, 1);
      app = await buildTestApp({
        overrides: {
          accessKeyDao: buildAccessKeyDao(),
          parseMultipartRequest: mock.fn(async () => upload("/tmp/fake.jpg")),
          processSolveRequest: mock.fn(async () => fakeResult),
        },
      });

      const res = await postSolve();
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assertApiContract(body);
      assert.deepEqual(body.details.measurement, {
        status: "measured",
        durationMs: 412,
        measured: 1,
        confirmed: 1,
      });
      assert.deepEqual(body.details.objects[0].position, { x: 0.612345, y: 0.401234 });
      assert.deepEqual(body.details.objects[0].visibility, { snr: 13.79, confirmed: true });
      assert.deepEqual(body.details.objects[1].position, { x: 0.25, y: 0.75 });
      assert.equal(body.details.objects[1].visibility, null);
      // The fields the response had before are still there.
      assert.equal(body.details.objects[0].name, "PGC 166076");
      assert.equal(typeof body.details.metadata.wcs, "string");
    });

    it("200 — a measurement that timed out still answers with the objects", async () => {
      const fakeResult = buildFakeSolveResult();
      fakeResult.measurement = new MeasurementSummary("timeout", 5003);
      app = await buildTestApp({
        overrides: {
          accessKeyDao: buildAccessKeyDao(),
          parseMultipartRequest: mock.fn(async () => upload("/tmp/fake.jpg")),
          processSolveRequest: mock.fn(async () => fakeResult),
        },
      });

      const res = await postSolve();
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.code, "SOLVE_SUCCESS");
      assert.equal(body.details.objects.length, 1);
      assert.deepEqual(body.details.measurement, { status: "timeout", durationMs: 5003, measured: 0, confirmed: 0 });
    });

    it("records the measurement in the solve event", async () => {
      const solveEventDao = recordingSolveEventDao();
      const fakeResult = buildFakeSolveResult();
      fakeResult.measurement = new MeasurementSummary("measured", 412, 46, 16);
      fakeResult.diagnostics.measurement = { status: "measured", thresholds: [{ radius_px: 4, threshold: 10.21 }] };
      app = await buildTestApp({
        overrides: {
          accessKeyDao: buildAccessKeyDao(),
          solveEventDao,
          parseMultipartRequest: mock.fn(async () => upload("/tmp/fake.jpg")),
          processSolveRequest: mock.fn(async () => fakeResult),
        },
      });

      const res = await postSolve();
      assert.equal(res.statusCode, 200);
      // The analytics row is written by the onResponse hook, after the reply.
      for (let i = 0; i < 50 && solveEventDao.events.length === 0; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      assert.equal(solveEventDao.events.length, 1);
      const event = solveEventDao.events[0];
      assert.equal(event.measure_status, "measured");
      assert.equal(event.measure_duration_ms, 412);
      assert.equal(event.objects_measured, 46);
      assert.equal(event.objects_confirmed, 16);
      assert.equal(event.outcome, "success");
      assert.deepEqual(JSON.parse(event.diagnostics).measurement, {
        status: "measured",
        thresholds: [{ radius_px: 4, threshold: 10.21 }],
      });
    });

    it("records no measurement for a solve result that carries none", async () => {
      const solveEventDao = recordingSolveEventDao();
      app = await buildTestApp({
        overrides: {
          accessKeyDao: buildAccessKeyDao(),
          solveEventDao,
          parseMultipartRequest: mock.fn(async () => upload("/tmp/fake.jpg")),
          processSolveRequest: mock.fn(async () => buildFakeSolveResult()),
        },
      });

      const res = await postSolve();
      assert.equal(res.statusCode, 200);
      assert.equal(Object.prototype.hasOwnProperty.call(res.json().details, "measurement"), false);
      for (let i = 0; i < 50 && solveEventDao.events.length === 0; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      const event = solveEventDao.events[0];
      assert.equal(event.measure_status, null);
      assert.equal(event.measure_duration_ms, null);
      assert.equal(event.objects_measured, null);
      assert.equal(event.objects_confirmed, null);
    });

    describe("upload cleanup", () => {
      let directory;
      let uploadPath;

      /**
       * @returns {Promise<boolean>} Whether the upload is still on disk
       */
      const uploadExists = () =>
        fs.access(uploadPath).then(
          () => true,
          () => false,
        );

      /**
       * Waits for the route to remove the upload. The handler deletes it in
       * its `finally`, which completes just after the reply has gone out.
       *
       * @returns {Promise<boolean>} True once the upload is gone; false if it
       *   is still on disk after two seconds
       */
      const uploadRemoved = async () => {
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline) {
          if (!(await uploadExists())) return true;
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        return false;
      };

      /**
       * Creates the upload the way the multipart parser does: a real file in
       * a temporary folder.
       *
       * @returns {Promise<void>}
       */
      const createUpload = async () => {
        directory = await fs.mkdtemp(path.join(os.tmpdir(), "astrosolve-route-"));
        uploadPath = path.join(directory, "0f9c2a.jpg");
        await fs.writeFile(uploadPath, "the uploaded picture");
      };

      afterEach(async () => {
        if (directory) await fs.rm(directory, { recursive: true, force: true });
        directory = undefined;
      });

      it("keeps the upload while the solve runs and removes it once the solve has answered", async () => {
        await createUpload();
        let existedDuringSolve = null;
        // The solve pipeline no longer deletes the upload itself (the image
        // measurement reads it after the plate solve): the route must.
        const processSolveRequest = mock.fn(async (filePath) => {
          assert.equal(filePath, uploadPath);
          existedDuringSolve = await uploadExists();
          return buildFakeSolveResult();
        });
        app = await buildTestApp({
          overrides: {
            accessKeyDao: buildAccessKeyDao(),
            parseMultipartRequest: mock.fn(async () => upload(uploadPath)),
            processSolveRequest,
          },
        });

        const res = await postSolve();
        assert.equal(res.statusCode, 200);
        assert.equal(existedDuringSolve, true);
        assert.equal(await uploadRemoved(), true, "the upload was left on disk after a successful solve");
      });

      it("removes the upload when the solve fails", async () => {
        await createUpload();
        app = await buildTestApp({
          overrides: {
            accessKeyDao: buildAccessKeyDao(),
            parseMultipartRequest: mock.fn(async () => upload(uploadPath)),
            processSolveRequest: mock.fn(async () => {
              throw new AstrometryError("no stars");
            }),
          },
        });

        const res = await postSolve();
        assert.equal(res.statusCode, 500);
        assert.equal(await uploadRemoved(), true, "the upload was left on disk after a failed solve");
      });

      it("removes the upload when the queue is full", async () => {
        await createUpload();
        app = await buildTestApp({
          overrides: {
            accessKeyDao: buildAccessKeyDao(),
            parseMultipartRequest: mock.fn(async () => upload(uploadPath)),
            processSolveRequest: mock.fn(async () => buildFakeSolveResult()),
            config: { queueMaxSize: 0 },
          },
        });

        const res = await postSolve();
        assert.equal(res.statusCode, 503);
        assert.equal(await uploadRemoved(), true, "the upload was left on disk after a rejected request");
      });
    });
  });

  // TODO(abort-on-disconnect): The 499 CLIENT_CLOSED_REQUEST path is disabled
  // while the abort-on-disconnect feature is not wired in the route. Docker
  // Desktop's virtual network proxy closes the container-side socket at the
  // HTTP request/response boundary (~1ms after body consumption), making the
  // socket 'close' event unreliable as a disconnect signal in that environment.
  // Re-enable this test when the feature is restored with proper environment
  // isolation or a settle delay that skips the spurious lifecycle close.
});

describe("GET /api/v1/limits", () => {
  let app;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it("200 — returns the UploadLimits payload the frontend consumes", async () => {
    app = await buildTestApp({
      overrides: {
        config: {
          uploadMaxBytes: 5 * 1024 * 1024,
          uploadMinDimension: 800,
          uploadMaxDimension: 6000,
          uploadAllowedExtensions: [".jpg", ".png"],
        },
      },
    });

    const res = await app.inject({ method: "GET", url: "/api/v1/limits" });

    assert.equal(res.statusCode, 200);
    const body = res.json();

    // Today the limits endpoint returns the raw upload-limits object, not the
    // {code,message,details} envelope. Frontend `UploadLimits` model consumes
    // this shape directly — see tools/astrogram/src/app/services/astrosolve.service.ts.
    assert.equal(body.maxBytes, 5 * 1024 * 1024);
    assert.equal(body.minDimension, 800);
    assert.equal(body.maxDimension, 6000);
    assert.deepEqual(body.allowedExtensions, [".jpg", ".png"]);
  });
});
