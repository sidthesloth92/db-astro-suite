import PQueue from "p-queue";
import fs from "fs/promises";
import defaultConfig from "../config.js";
import { SOLVE_KEY_RATE_LIMIT } from "../constants/rate-limit.constants.js";
import { SolveError, AstrometryError } from "../models/errors.model.js";
import {
  SolveSuccessResponse,
  SolveErrorResponse,
} from "../models/solve-response.model.js";
import { parseMultipartRequest as defaultParseMultipartRequest } from "../services/upload.service.js";
import { processSolveRequest as defaultProcessSolveRequest } from "../services/solve.service.js";
import { solveAuthHook as defaultSolveAuthHook } from "../hooks/solve-auth.hook.js";
import {
  initSolveAnalytics,
  recordSolveAnalytics,
} from "../hooks/solve-analytics.hook.js";
import { SolveEventOutcome } from "../models/solve-event.model.js";
import { AccessKeyDao } from "../dao/access-key.dao.js";
import { LocalCatalogDao } from "../dao/local-catalog.dao.js";
import { SolveEventDao } from "../dao/solve-event.dao.js";

/**
 * Fastify route plugin — registers the POST /api/v1/solve endpoint.
 *
 * Production wiring (`src/index.js`) supplies only the three DAOs and lets the
 * plugin fall back to its module-level defaults for config, multipart parsing,
 * solve orchestration, auth hook, and the concurrency queue. The test harness
 * (`src/test/build-test-app.util.js`) injects mocks for those same seams via
 * the optional opts below — keeping the production call site unchanged while
 * making every collaborator substitutable (DIP).
 *
 * @param fastify - Fastify instance
 * @param {{
 *   accessKeyDao: AccessKeyDao,
 *   localCatalogDao: LocalCatalogDao,
 *   solveEventDao: SolveEventDao,
 *   config?: typeof defaultConfig,
 *   parseMultipartRequest?: typeof defaultParseMultipartRequest,
 *   processSolveRequest?: typeof defaultProcessSolveRequest,
 *   solveAuthHook?: typeof defaultSolveAuthHook,
 *   solveQueue?: PQueue,
 * }} opts
 */
export default async function (fastify, opts) {
  const { accessKeyDao, localCatalogDao, solveEventDao } = opts;
  const config = opts.config ?? defaultConfig;
  const parseMultipartRequest =
    opts.parseMultipartRequest ?? defaultParseMultipartRequest;
  const processSolveRequest =
    opts.processSolveRequest ?? defaultProcessSolveRequest;
  const solveAuthHook = opts.solveAuthHook ?? defaultSolveAuthHook;
  // Concurrency queue protects backend execution. A fresh queue is created
  // per plugin instantiation so test harnesses get isolated queue state.
  const solveQueue =
    opts.solveQueue ?? new PQueue({ concurrency: config.queueConcurrency });

  await fs.mkdir(config.uploadsDir, { recursive: true });

  // Analytics hooks are scoped to this plugin via Fastify encapsulation,
  // so they only fire for the routes registered below.
  fastify.addHook("onRequest", initSolveAnalytics);
  fastify.addHook("onResponse", recordSolveAnalytics(solveEventDao));

  // Stack a per-access-key rate-limit on top of the global per-IP one
  // (SOLVE_RATE_LIMIT in index.js). The global limit catches sustained
  // abuse from one IP; this one catches a single key bouncing across IPs
  // (NAT, mobile carriers, VPN rotation). Whichever fires first wins.
  const routeOptions = {
    config: { rateLimit: SOLVE_KEY_RATE_LIMIT },
  };

  if (config.solveApiKeyRequired) {
    routeOptions.preHandler = solveAuthHook(config, accessKeyDao);
  }

  fastify.post("/api/v1/solve", routeOptions, async (request, reply) => {
    request.log.info("POST /api/v1/solve handler entered");
    // `a` is populated by the initSolveAnalytics onRequest hook. Default to an
    // empty object so the rest of the handler can write to it unconditionally
    // even if the hook didn't run for some reason — we never want analytics
    // bookkeeping to mask the actual error.
    const a = request.analytics ?? {};
    if (!request.analytics) {
      request.log.warn(
        "request.analytics was not initialised; analytics will not be persisted for this request",
      );
    }

    // Tracked at handler scope so the single `finally` can always delete the
    // upload temp file on every exit path (success, error, timeout, abort,
    // queue-full) rather than relying on the queued task body to run.
    let filePath = null;
    // abortOnClientDisconnect is intentionally not wired here: Docker Desktop's
    // virtual network proxy closes the container-side socket at the HTTP
    // request/response boundary (~1ms after body consumption), firing a
    // spurious 'close' that aborts every solve before it starts. On a real
    // Linux host the socket stays open and the feature works correctly — it
    // should be re-enabled once tested outside Docker Desktop. The queue-slot
    // leak is fixed by command-runner.util.js (process-group kill) and the
    // per-task queue timeout backstop, which are independent of this feature.
    const signal = new AbortController().signal;

    try {
      request.log.info("Parsing multipart request...");
      const upload = await parseMultipartRequest(request, config.uploadsDir);
      filePath = upload.filePath;
      a.file_size_bytes = upload.fileSizeBytes;
      a.image_width_px = upload.imageWidthPx;
      a.image_height_px = upload.imageHeightPx;
      a.file_extension = upload.fileExtension;
      a.ra_hint_deg = upload.hints.ra_hint ?? null;
      a.dec_hint_deg = upload.hints.dec_hint ?? null;

      const { hints } = upload;

      request.log.info(`Multipart parsed, starting queue for ${filePath}`);

      a.queue_depth_on_enqueue = solveQueue.size + solveQueue.pending;
      if (a.queue_depth_on_enqueue >= config.queueMaxSize) {
        a.outcome = SolveEventOutcome.QUEUE_FULL;
        a.response_code = "SERVER_BUSY";
        a.error_message = "Solver queue is full.";
        return reply
          .code(503)
          .send(
            new SolveErrorResponse(
              "SERVER_BUSY",
              "Solver queue is full. Please retry in a minute.",
            ),
          );
      }

      const enqueuedAt = Date.now();
      const result = await solveQueue.add(
        async () => {
          a.queue_wait_ms = Date.now() - enqueuedAt;
          request.log.info("Queue executing processSolveRequest...");
          const res = await processSolveRequest(
            filePath,
            hints,
            localCatalogDao,
            request.log,
            signal,
          );
          request.log.info("processSolveRequest completed.");
          return res;
        },
        // Backstop the slot: if a task ever fails to settle within this budget,
        // p-queue reclaims its slot regardless (timeout > solveExecTimeoutMs so
        // the clean astrometry-error path wins under normal operation).
        // Note: signal is currently inert (abortOnClientDisconnect not wired —
        // see comment above). The slot parameter is kept so re-wiring the feature
        // requires only restoring that one call; no other changes are needed.
        {
          timeout: config.solveTaskTimeoutMs,
          throwOnTimeout: true,
          signal,
        },
      );

      // Copy solve + catalog metrics into analytics.
      const md = result.metadata;
      a.solve_ra_deg = md.ra;
      a.solve_dec_deg = md.dec;
      // md.scale is degrees/pixel from the WCS CD matrix; convert to arcsec/pixel for legibility.
      a.solve_pixel_scale_arcsec_px = md.scale == null ? null : md.scale * 3600;
      a.solve_field_width_arcmin = result.solveStats?.field_width_arcmin ?? null;
      a.solve_field_height_arcmin =
        result.solveStats?.field_height_arcmin ?? null;
      a.solve_field_rotation_deg =
        result.solveStats?.field_rotation_deg ?? null;
      a.solve_match_count = result.solveStats?.match_count ?? null;
      a.solve_log_odds = result.solveStats?.log_odds ?? null;
      a.solve_index_used = result.solveStats?.index_used ?? null;
      a.solve_duration_ms = result.solveStats?.duration_ms ?? null;
      a.solve_sources_found = result.solveStats?.sources_found ?? null;
      a.local_catalog_count = result.catalogStats?.local_count ?? null;
      a.simbad_count = result.catalogStats?.simbad_count ?? null;
      a.simbad_available =
        result.catalogStats?.simbad_available == null
          ? null
          : result.catalogStats.simbad_available
            ? 1
            : 0;
      a.objects_returned = result.objects.length;

      // Per-type and per-source breakdown is computed by the service so
      // the route stays routing-only. See solve.service.buildObjectBreakdown.
      const breakdown = result.objectBreakdown;
      a.objects_returned_stars = breakdown.stars;
      a.objects_returned_galaxies = breakdown.galaxies;
      a.objects_returned_quasars = breakdown.quasars;
      a.objects_returned_nebulae = breakdown.nebulae;
      a.objects_returned_clusters = breakdown.clusters;
      a.objects_returned_other = breakdown.other;
      a.objects_returned_from_local = breakdown.fromLocal;
      a.objects_returned_from_simbad = breakdown.fromSimbad;

      // Outcome of the image measurement step ("is it really in the picture?").
      a.measure_status = result.measurement?.status ?? null;
      a.measure_duration_ms = result.measurement?.durationMs ?? null;
      a.objects_measured = result.measurement?.measured ?? null;
      a.objects_confirmed = result.measurement?.confirmed ?? null;

      // Fold per-subsystem diagnostics — populated for every subsystem
      // that ran, even on the happy path. The hook serialises to JSON
      // and writes to `solve_events.diagnostics`.
      if (result.diagnostics) {
        const mergedDiagnostics = { ...a.diagnostics };
        for (const [key, value] of Object.entries(result.diagnostics)) {
          if (value != null) mergedDiagnostics[key] = value;
        }
        a.diagnostics = mergedDiagnostics;
      }

      a.outcome = SolveEventOutcome.SUCCESS;
      a.response_code = "SOLVE_SUCCESS";

      request.log.info("Sending reply...");
      return reply.send(
        new SolveSuccessResponse(
          result.metadata,
          result.objects,
          result.warnings,
          result.measurement,
        ),
      );
    } catch (e) {
      // Client disconnected before we could respond — the signal already
      // aborted the queued/running task and freed the slot. Nothing is
      // listening, but we still resolve the handler so the analytics row is
      // recorded with a CLIENT_ABORTED outcome.
      if (signal.aborted) {
        a.outcome = SolveEventOutcome.CLIENT_ABORTED;
        a.response_code = "CLIENT_CLOSED_REQUEST";
        a.error_message = "Client disconnected before the solve completed.";
        request.log.warn("Solve request aborted: client disconnected");
        return reply
          .code(499)
          .send(
            new SolveErrorResponse(
              "CLIENT_CLOSED_REQUEST",
              "Client closed the request before the solve completed.",
            ),
          );
      }

      // Per-task backstop timeout fired — p-queue has already reclaimed the
      // slot. Surface a 504 rather than a generic 500 so the cause is legible.
      if (e?.name === "TimeoutError") {
        a.outcome = SolveEventOutcome.SOLVE_TIMEOUT;
        a.response_code = "SOLVE_TIMEOUT";
        a.error_message = `Solve exceeded the ${config.solveTaskTimeoutMs} ms task budget.`;
        request.log.error({ err: e }, "Solve task timed out (queue backstop)");
        return reply
          .code(504)
          .send(
            new SolveErrorResponse(
              "SOLVE_TIMEOUT",
              "The plate-solve took too long and was aborted. Please retry.",
            ),
          );
      }

      // Always log the error first so a downstream analytics bookkeeping
      // failure can never swallow the original cause.
      if (e instanceof SolveError) {
        request.log.warn({ err: e }, "Solve request rejected (validation)");
      } else if (e instanceof AstrometryError) {
        request.log.error({ err: e }, "Astrometry plate-solve failed");
      } else {
        request.log.error({ err: e }, "Unhandled error in /api/v1/solve");
      }

      if (e instanceof SolveError) {
        a.outcome = SolveEventOutcome.VALIDATION_ERROR;
        a.response_code = "VALIDATION_ERROR";
        a.error_message = e.message;
        return reply
          .code(e.statusCode)
          .send(new SolveErrorResponse("VALIDATION_ERROR", e.message));
      }

      if (e instanceof AstrometryError) {
        a.outcome = SolveEventOutcome.SOLVE_FAILED;
        a.response_code = "SOLVE_FAILED";
        a.error_message = e.message;
        // Partial solver telemetry — emitted by solve-field before it gave up.
        // Lets the admin dashboard distinguish "image too sparse" from "lots
        // of stars but no catalog match" without having to dig through logs.
        const ps = e.solveStats;
        if (ps) {
          a.solve_duration_ms = ps.duration_ms ?? null;
          a.solve_sources_found = ps.sources_found ?? null;
          a.solve_field_width_arcmin = ps.field_width_arcmin ?? null;
          a.solve_field_height_arcmin = ps.field_height_arcmin ?? null;
          a.solve_field_rotation_deg = ps.field_rotation_deg ?? null;
          a.solve_match_count = ps.match_count ?? null;
          a.solve_log_odds = ps.log_odds ?? null;
          a.solve_index_used = ps.index_used ?? null;
        }
        // Free-form failure context (command, exit code, signal, stdout
        // tail, etc.) goes into the JSON diagnostics blob. Future-me
        // should be able to triage from the row alone.
        if (e.diagnostics) {
          a.diagnostics = { ...a.diagnostics, astrometry: e.diagnostics };
        }
        return reply
          .code(500)
          .send(
            new SolveErrorResponse(
              "SOLVE_FAILED",
              "Internal processing error during astrometry solving.",
            ),
          );
      }

      a.outcome = SolveEventOutcome.INTERNAL_ERROR;
      a.response_code = "SOLVE_FAILED";
      a.error_message = e?.message ?? String(e);
      return reply
        .code(500)
        .send(
          new SolveErrorResponse(
            "SOLVE_FAILED",
            "Internal processing error during astrometry solving.",
          ),
        );
    } finally {
      // Single cleanup point for the upload temp file, covering every exit
      // path. ENOENT is expected when a validation path already removed it;
      // anything else is logged.
      if (filePath) {
        await fs.unlink(filePath).catch((err) => {
          if (err.code !== "ENOENT") {
            request.log.error(
              { err, filePath },
              "Failed to delete uploaded file after processing",
            );
          }
        });
      }
    }
  });
}
