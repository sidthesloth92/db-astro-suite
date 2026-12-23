import { solveWithAstrometry } from "./astrometry.service.js";
import { querySimbad } from "./simbad.service.js";
import { findObjectsInRadius } from "./local-catalog.service.js";
import { measureObjectsInImage } from "./image-measure.service.js";
import { mergeObjects } from "../utils/catalog-merge.util.js";
import { fieldRadiusDeg } from "../utils/field-radius.util.js";
import { placeObjectsInFrame } from "../utils/frame-placement.util.js";
import { parseWcsHeader } from "../utils/wcs-projection.util.js";
import {
  classifyType,
  OBJECT_BUCKETS,
} from "../utils/object-classifier.util.js";
import { LocalCatalogDao } from "../dao/local-catalog.dao.js";
import { SolveResult, SolveMetadata } from "../models/solve.model.js";
import {
  MeasurementStatus,
  MeasurementSummary,
} from "../models/image-measure.model.js";
import { CatalogError } from "../models/errors.model.js";
import config from "../config.js";

/** @typedef {import("../models/solve.model.js").CatalogObject} CatalogObject */

/**
 * Collaborators of {@link processSolveRequest} that a test can replace. In
 * production every one of them keeps its default.
 *
 * @typedef {Object} SolveDependencies
 * @property {typeof solveWithAstrometry} [solveWithAstrometry] - Runs the plate solve
 * @property {typeof measureObjectsInImage} [measureObjectsInImage] - Measures the picture
 */

/**
 * Wraps a catalog query so it always produces a `diagnostics` payload —
 * `{status: "ok", elapsed_ms, row_count, ...context}` on success, the
 * `err.details` payload on failure. Errors that aren't `CatalogError`
 * propagate (they indicate a programming bug, not a third-party fault).
 *
 * @template T
 * @param {string} source - Subsystem name ('simbad' | 'local_catalog')
 * @param {() => Promise<T[]>} fn - The catalog call to time
 * @param {Object} contextOnSuccess - Extra fields to merge into the
 *   success diagnostics (request URL, query params, etc.)
 * @returns {Promise<{objects: T[], diagnostics: Object, error?: CatalogError}>}
 *   On a `CatalogError` failure, `error` is populated and `objects` is empty.
 *   On success, `error` is absent.
 */
async function timedCatalog(source, fn, contextOnSuccess) {
  const startedAt = Date.now();
  try {
    const objects = await fn();
    return {
      objects,
      diagnostics: {
        status: "ok",
        elapsed_ms: Date.now() - startedAt,
        row_count: objects.length,
        ...contextOnSuccess,
      },
    };
  } catch (err) {
    if (!(err instanceof CatalogError)) throw err;
    return {
      objects: [],
      diagnostics: err.details ?? {
        status: "error",
        elapsed_ms: Date.now() - startedAt,
        error_message: err.message,
      },
      error: err,
    };
  }
}

/**
 * Computes the per-type and per-source breakdown of a merged object list.
 * Pure helper — no I/O, no mutation of the input array. Returned shape is
 * stable: every bucket in OBJECT_BUCKETS is always present (zero-valued
 * when no objects of that type were returned).
 *
 * @param {Array<{type: string, source: string}>} objects
 * @returns {{stars: number, galaxies: number, quasars: number, nebulae: number, clusters: number, other: number, fromLocal: number, fromSimbad: number}}
 */
function buildObjectBreakdown(objects) {
  const typeTally = Object.fromEntries(OBJECT_BUCKETS.map((b) => [b, 0]));
  let fromLocal = 0;
  let fromSimbad = 0;
  for (const obj of objects) {
    typeTally[classifyType(obj.type)] += 1;
    if (obj.source === "local") fromLocal += 1;
    else if (obj.source === "simbad") fromSimbad += 1;
  }
  return {
    stars: typeTally.stars,
    galaxies: typeTally.galaxies,
    quasars: typeTally.quasars,
    nebulae: typeTally.nebulae,
    clusters: typeTally.clusters,
    other: typeTally.other,
    fromLocal,
    fromSimbad,
  };
}

/**
 * Places the objects of a solve in the picture and measures the picture at
 * the faint ones.
 *
 * Every object is projected with the plate solution; objects of the search
 * circle that are not in the picture are left out (a large object that
 * overlaps it from outside is kept). The picture is then measured at each
 * galaxy and quasar. Each returned object carries its `position` and its
 * `visibility` (null when it was not measured).
 *
 * This step never fails a solve. When the measurement does not complete the
 * objects come back all the same, with `visibility: null`; when the plate
 * solution cannot be read they come back unfiltered, with `position: null`.
 *
 * @param {Object} request
 * @param {string} request.filePath - Absolute path to the uploaded picture
 * @param {string} request.wcsText - WCS header text of the solve
 * @param {CatalogObject[]} request.objects - Merged objects of the search circle
 * @param {Object} request.log - Fastify-compatible logger (request.log)
 * @param {typeof measureObjectsInImage} [measure] - The measurement to run
 * @returns {Promise<{ objects: CatalogObject[], measurement: MeasurementSummary, diagnostics: Object }>}
 */
export async function placeAndMeasureObjects(
  { filePath, wcsText, objects, log },
  measure = measureObjectsInImage,
) {
  const wcs = parseWcsHeader(wcsText);
  if (!wcs) {
    log.warn(
      "The plate solution could not be read; objects are returned without a position and unmeasured",
    );
    return {
      objects: objects.map((object) => object.withImageData(null, null)),
      measurement: new MeasurementSummary(MeasurementStatus.SKIPPED, 0),
      diagnostics: {
        status: MeasurementStatus.SKIPPED,
        error_message: "The WCS header of the solve is not a usable plate solution.",
        objects_in_search_circle: objects.length,
        objects_outside_picture: 0,
      },
    };
  }

  const frame = placeObjectsInFrame(objects, wcs);
  const placement = {
    objects_in_search_circle: objects.length,
    objects_outside_picture: frame.outsideCount,
  };
  const withPositionsOnly = () =>
    frame.objects.map((object, index) => object.withImageData(frame.positions[index], null));

  let outcome;
  try {
    outcome = await measure({
      filePath,
      wcs,
      objects: frame.objects,
      positions: frame.positions,
      log,
    });
  } catch (err) {
    // The measurement reports its own failures; this guards the solve against
    // anything it did not foresee.
    log.warn({ err }, "Image measurement threw; the solve is returned without it");
    return {
      objects: withPositionsOnly(),
      measurement: new MeasurementSummary(MeasurementStatus.FAILED, 0),
      diagnostics: {
        status: MeasurementStatus.FAILED,
        error_message: err?.message ?? String(err),
        ...placement,
      },
    };
  }

  return {
    objects: frame.objects.map((object, index) =>
      object.withImageData(frame.positions[index], outcome.visibilities[index] ?? null),
    ),
    measurement: outcome.summary,
    diagnostics: { ...outcome.diagnostics, ...placement },
  };
}

/**
 * Orchestrates the full plate-solve pipeline: astrometry → catalog queries →
 * merge → placement in the picture → image measurement.
 *
 * @param {string} filePath - Absolute path to the saved image file
 * @param {Object} hints - Solving hints extracted from the request
 * @param {LocalCatalogDao | null} localCatalogDao - DAO for the local catalog
 * @param {Object} log - Fastify-compatible logger (request.log)
 * @param {AbortSignal} [signal] - Aborts the underlying solve (and kills its
 *   process group) when the client disconnects.
 * @param {SolveDependencies} [deps] - Overrides for tests; production passes nothing
 * @returns {Promise<SolveResult & { solveStats: Object, catalogStats: Object, diagnostics: Object, objectBreakdown: Object, measurement: MeasurementSummary }>}
 */
export async function processSolveRequest(
  filePath,
  hints,
  localCatalogDao,
  log,
  signal,
  deps = {},
) {
  const solve = deps.solveWithAstrometry ?? solveWithAstrometry;
  const warnings = [];

  // Step 1: Plate Solve using local Astrometry.net
  // On failure this throws AstrometryError, which the route handler
  // unpacks. On success it carries its own diagnostics payload.
  const solveResult = await solve(filePath, hints, log, signal);

  // Step 2: Hybrid Search (Local + SIMBAD)
  // Size the search radius to the actual solved field: the half-diagonal of
  // the frame, so wide fields search wide and zoomed fields search tight.
  // Falls back to 2° when solve-field did not report field dimensions.
  const radius = fieldRadiusDeg(
    solveResult.field_width_arcmin,
    solveResult.field_height_arcmin,
  );

  // The local catalog is the primary (and, by default, only) source — it now
  // covers every object niche. SIMBAD is an optional supplement, gated behind
  // `config.simbadEnabled`; when off we skip the network call entirely and feed
  // the merge an empty SIMBAD set. Each call is wrapped so we always get a
  // diagnostics payload regardless of outcome.
  const localPromise = timedCatalog(
    "local_catalog",
    () =>
      findObjectsInRadius(localCatalogDao, {
        ra: solveResult.ra,
        dec: solveResult.dec,
        radiusDeg: radius,
        types: hints.types,
        log,
      }),
    {
      params: {
        ra: solveResult.ra,
        dec: solveResult.dec,
        radiusDeg: radius,
        types: hints.types,
      },
    },
  );
  const simbadPromise = config.simbadEnabled
    ? timedCatalog(
        "simbad",
        () =>
          querySimbad(
            solveResult.ra,
            solveResult.dec,
            radius,
            hints.min_magnitude,
          ),
        {
          request_url: "http://simbad.u-strasbg.fr/simbad/sim-tap/sync",
        },
      )
    : Promise.resolve({
        objects: [],
        diagnostics: { status: "disabled", row_count: 0 },
      });
  const [localResult, simbadResult] = await Promise.all([
    localPromise,
    simbadPromise,
  ]);

  if (localResult.error) {
    log.error({ err: localResult.error }, "Local catalog query failed");
  }
  if (simbadResult.error) {
    log.warn(
      { err: simbadResult.error },
      "SIMBAD query failed; falling back to local catalog only",
    );
    warnings.push(
      "Catalog service (SIMBAD) was unavailable; displayed objects may be incomplete.",
    );
  }

  const localObjects = localResult.objects;
  const simbadObjects = simbadResult.objects;
  const simbadAvailable = config.simbadEnabled && !simbadResult.error;

  // Step 3: Deduplication & Merging
  const merged = mergeObjects(localObjects, simbadObjects);

  // Step 4: Placement and image measurement. The catalogue is searched in a
  // circle around the picture; only what is in the picture is returned, each
  // object with its position, and the picture itself is measured at the faint
  // galaxies and quasars. Never throws and never outlasts its time limit.
  const placed = await placeAndMeasureObjects(
    { filePath, wcsText: solveResult.wcsData, objects: merged, log },
    deps.measureObjectsInImage,
  );
  const objects = placed.objects;

  const result = new SolveResult(
    new SolveMetadata(
      solveResult.ra,
      solveResult.dec,
      solveResult.scale,
      solveResult.wcsData, // astrometry DTO uses wcsData; SolveMetadata.wcs is the public field
      radius,
    ),
    objects,
    warnings,
  );

  // Attach analytics-only fields. These are not part of the public response
  // schema — the route reads them into request.analytics and strips them
  // when building the JSON reply.
  result.solveStats = solveResult.solveStats ?? null;
  result.catalogStats = {
    local_count: localObjects.length,
    simbad_count: simbadObjects.length,
    simbad_available: simbadAvailable,
  };
  // Per-subsystem diagnostics — populated for both success and failure
  // paths so every solve_events row carries a comparable breakdown.
  // The route handler folds this into request.analytics.diagnostics.
  result.diagnostics = {
    astrometry: solveResult.diagnostics ?? null,
    simbad: simbadResult.diagnostics,
    local_catalog: localResult.diagnostics,
    measurement: placed.diagnostics,
  };
  // Per-type and per-source tally of the *post-merge*, *post-dedup* object
  // list, after the objects outside the picture were left out. Computed here
  // (not in the route handler) so the route stays routing-only and analytics
  // consumers get a stable shape.
  result.objectBreakdown = buildObjectBreakdown(objects);
  // Summary of the image measurement, sent as `details.measurement`.
  result.measurement = placed.measurement;

  return result;
}
