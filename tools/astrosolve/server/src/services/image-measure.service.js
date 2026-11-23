import { Worker } from "node:worker_threads";
import sharp from "sharp";
import config from "../config.js";
import {
  EMPTY_SKY,
  MEASURE_WORKER_URL,
  MEASURE_WORKING_MAX_SIDE_PX,
  SNR_DECIMALS,
} from "../constants/image-measure.constants.js";
import {
  MeasurementOutcome,
  MeasurementStatus,
  MeasurementSummary,
} from "../models/image-measure.model.js";
import { MeasurementError } from "../models/errors.model.js";
import { selectMeasureCandidates } from "../utils/measure-candidates.util.js";
import { settleWithin } from "../utils/deadline.util.js";
import { runWorkerOnce } from "../utils/worker-runner.util.js";

/** @typedef {import("../models/solve.model.js").CatalogObject} CatalogObject */
/** @typedef {import("../models/wcs-solution.model.js").ImagePosition} ImagePosition */
/** @typedef {import("../models/wcs-solution.model.js").WcsSolution} WcsSolution */
/** @typedef {import("../models/image-measure.model.js").MeasureJob} MeasureJob */

/**
 * A decoded upload at the working size.
 *
 * @typedef {Object} DecodedImage
 * @property {Uint8Array} pixels - 8 bits per channel, interleaved, row by row from the top
 * @property {number} width - Width in working pixels
 * @property {number} height - Height in working pixels
 * @property {number} channels - Channels per pixel (1 to 4)
 */

/**
 * Collaborators of {@link measureObjectsInImage} that a test can replace.
 *
 * @typedef {Object} MeasureDependencies
 * @property {boolean} [enabled] - Whether the measurement runs at all
 * @property {number} [timeoutMs] - Time limit of the whole step (milliseconds)
 * @property {(filePath: string, options: Object) => Promise<DecodedImage>} [decodeImage]
 * @property {(job: MeasureJob) => Worker} [createWorker] - Starts the worker for a job
 */

// Every upload is a different file that is deleted right after the solve, so
// the operation cache of libvips could only hold on to memory and to open
// handles of deleted files.
sharp.cache(false);

/**
 * Decodes an uploaded picture straight to the working size: the long side is
 * reduced to at most `maxSidePx` while decoding (a JPEG is shrunk in the
 * decoder itself, so a large upload never exists at full size in memory) and
 * a smaller picture is never enlarged. The picture is not rotated by its EXIF
 * orientation, which matches how solve-field reads it.
 *
 * @param {string} filePath - Absolute path to the uploaded JPEG or PNG
 * @param {Object} [options]
 * @param {number} [options.maxSidePx] - Longest allowed side of the result
 * @param {number} [options.maxInputPixels] - Largest accepted source picture (pixels)
 * @param {number} [options.timeoutSeconds] - Time after which decoding is abandoned
 * @returns {Promise<DecodedImage>} Rejects when the file cannot be decoded
 */
export async function decodeWorkingImage(filePath, options = {}) {
  const maxSidePx = options.maxSidePx ?? MEASURE_WORKING_MAX_SIDE_PX;
  const { data, info } = await sharp(filePath, {
    failOn: "error",
    limitInputPixels: options.maxInputPixels ?? config.uploadMaxDimension ** 2,
  })
    .resize({
      width: maxSidePx,
      height: maxSidePx,
      fit: "inside",
      withoutEnlargement: true,
    })
    .raw()
    .timeout({ seconds: options.timeoutSeconds ?? Math.ceil(config.measureTimeoutMs / 1000) })
    .toBuffer({ resolveWithObject: true });
  return { pixels: data, width: info.width, height: info.height, channels: info.channels };
}

/**
 * Measures the uploaded picture at the position of every catalogued galaxy
 * and quasar and reports, per object, whether light is really there.
 *
 * The step can never fail or hold up a solve: it does not throw, and it ends
 * within the configured time limit whatever happens. The outcome says how it
 * ended:
 *  - `measured`: the verdicts are in `visibilities`;
 *  - `skipped`: the picture could not be read, nothing was measured;
 *  - `failed`: the measurement raised an error;
 *  - `timeout`: the time limit passed and the worker was terminated;
 *  - `disabled`: the step is switched off in the configuration.
 * In every case `visibilities` has one entry per object handed in.
 *
 * @param {Object} request
 * @param {string} request.filePath - Absolute path to the uploaded picture
 * @param {WcsSolution} request.wcs - Plate solution of the picture
 * @param {ReadonlyArray<CatalogObject>} request.objects - Objects in the picture
 * @param {ReadonlyArray<ImagePosition | null>} request.positions - Position of
 *   each object, same order as `objects`
 * @param {Object} request.log - Fastify-compatible logger (request.log)
 * @param {MeasureDependencies} [deps] - Overrides for tests; production uses the defaults
 * @returns {Promise<MeasurementOutcome>}
 */
export async function measureObjectsInImage({ filePath, wcs, objects, positions, log }, deps = {}) {
  const enabled = deps.enabled ?? config.measureEnabled;
  const timeoutMs = deps.timeoutMs ?? config.measureTimeoutMs;
  const decodeImage = deps.decodeImage ?? decodeWorkingImage;
  const createWorker =
    deps.createWorker ?? ((job) => new Worker(MEASURE_WORKER_URL, { workerData: job }));

  const startedAt = performance.now();
  const elapsedMs = () => Math.round(performance.now() - startedAt);
  const remainingMs = () => timeoutMs - (performance.now() - startedAt);
  const diagnostics = {};
  const visibilities = objects.map(() => null);

  /**
   * Builds the outcome for a step that ended without verdicts and logs why.
   *
   * @param {string} status
   * @param {Error} [error]
   * @returns {MeasurementOutcome}
   */
  const endWithout = (status, error) => {
    const summary = new MeasurementSummary(status, elapsedMs());
    const report = {
      status,
      elapsed_ms: summary.durationMs,
      ...diagnostics,
      ...(error ? { error_message: error.message } : {}),
    };
    if (status !== MeasurementStatus.DISABLED) {
      log.warn(
        { err: error, measurement: report },
        "Image measurement did not complete; the solve is returned without it",
      );
    }
    return new MeasurementOutcome(summary, objects.map(() => null), report);
  };

  if (!enabled) return endWithout(MeasurementStatus.DISABLED);

  try {
    const candidates = selectMeasureCandidates(objects, positions);
    diagnostics.candidates = candidates.targetIndexes.length;
    diagnostics.stars_masked = candidates.stars.length / 3;

    if (candidates.targetIndexes.length > 0) {
      // Decode at the working size. sharp works off the event loop; the time
      // limit covers it too.
      let decoding;
      try {
        decoding = await settleWithin(
          decodeImage(filePath, {
            maxSidePx: MEASURE_WORKING_MAX_SIDE_PX,
            timeoutSeconds: Math.max(1, Math.ceil(timeoutMs / 1000)),
          }),
          remainingMs(),
        );
      } catch (decodeError) {
        return endWithout(MeasurementStatus.SKIPPED, decodeError);
      }
      if (decoding.timedOut) return endWithout(MeasurementStatus.TIMEOUT);
      const decoded = decoding.value;
      diagnostics.decode_ms = elapsedMs();
      diagnostics.working_width = decoded.width;
      diagnostics.working_height = decoded.height;

      // The positions are fractions of the solved picture, so the decoded
      // picture must be that picture: same proportions, reduced by one factor.
      const reduction = Math.min(
        1,
        MEASURE_WORKING_MAX_SIDE_PX / Math.max(wcs.imageWidth, wcs.imageHeight),
      );
      if (
        Math.abs(decoded.width - wcs.imageWidth * reduction) > 1 ||
        Math.abs(decoded.height - wcs.imageHeight * reduction) > 1
      ) {
        return endWithout(
          MeasurementStatus.SKIPPED,
          new MeasurementError(
            `The decoded picture (${decoded.width} x ${decoded.height}) does not match the solved one (${wcs.imageWidth} x ${wcs.imageHeight}).`,
          ),
        );
      }

      const arcsecPerPixel = (wcs.arcsecPerPixel * wcs.imageWidth) / decoded.width;
      diagnostics.arcsec_per_working_pixel = arcsecPerPixel;
      const run = await runWorkerOnce(
        () =>
          createWorker({
            pixels: decoded.pixels,
            width: decoded.width,
            height: decoded.height,
            channels: decoded.channels,
            arcsecPerPixel,
            stars: candidates.stars,
            targets: candidates.targets,
            globulars: candidates.globulars,
            seed: EMPTY_SKY.SEED,
          }),
        remainingMs(),
        log,
      );
      if (run.status === "timeout") return endWithout(MeasurementStatus.TIMEOUT);
      if (run.status === "error") return endWithout(MeasurementStatus.FAILED, run.error);

      const result = run.result;
      if (!Array.isArray(result?.visibilities) || result.visibilities.length !== candidates.targetIndexes.length) {
        return endWithout(
          MeasurementStatus.FAILED,
          new MeasurementError("The measurement worker returned a result that does not match its job."),
        );
      }
      result.visibilities.forEach((visibility, index) => {
        if (!visibility) return;
        visibilities[candidates.targetIndexes[index]] = {
          snr: visibility.snr === null ? null : Number(visibility.snr.toFixed(SNR_DECIMALS)),
          confirmed: visibility.confirmed === true,
        };
      });
      diagnostics.compute_ms = elapsedMs() - diagnostics.decode_ms;
      diagnostics.masked_fraction = result.maskedFraction;
      diagnostics.thresholds = result.thresholds.map((entry) => ({
        radius_px: entry.radiusPx,
        threshold: Number(entry.threshold.toFixed(SNR_DECIMALS)),
        samples: entry.samples,
      }));
      if (Number.isFinite(result.compactThreshold)) {
        diagnostics.compact_threshold = Number(result.compactThreshold.toFixed(SNR_DECIMALS));
      }
      if (result.pointSource) {
        diagnostics.stellar_locus_reliable = result.pointSource.locusReliable;
        diagnostics.stellar_locus_scatter = Number.isFinite(result.pointSource.locusRelativeScatter)
          ? Number(result.pointSource.locusRelativeScatter.toFixed(3))
          : null;
        diagnostics.stellar_locus_sources = result.pointSource.locusSources;
        diagnostics.held_back_as_possible_stars = result.pointSource.heldBack;
      }
    }

    const measured = visibilities.filter((visibility) => visibility !== null);
    const summary = new MeasurementSummary(
      MeasurementStatus.MEASURED,
      elapsedMs(),
      measured.length,
      measured.filter((visibility) => visibility.confirmed).length,
    );
    const report = {
      status: summary.status,
      elapsed_ms: summary.durationMs,
      ...diagnostics,
      measured: summary.measured,
      confirmed: summary.confirmed,
    };
    log.info({ measurement: report }, "Image measurement completed");
    return new MeasurementOutcome(summary, visibilities, report);
  } catch (unexpected) {
    // Nothing here may reach the solve: an error is an outcome, not a failure.
    return endWithout(MeasurementStatus.FAILED, unexpected);
  }
}
