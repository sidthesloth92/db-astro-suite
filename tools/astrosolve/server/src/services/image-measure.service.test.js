import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import {
  decodeWorkingImage,
  measureObjectsInImage,
} from "./image-measure.service.js";
import { CatalogObject } from "../models/solve.model.js";
import { WcsSolution } from "../models/wcs-solution.model.js";
import { MeasurementError } from "../models/errors.model.js";
import { settleWithin } from "../utils/deadline.util.js";
import {
  createNoisySky,
  paintSource,
  toRgbPixels,
} from "../test/synthetic-sky.util.js";

/** Side of the synthetic test picture in pixels. */
const SIDE = 600;

/** Where the synthetic galaxies are painted (pixel positions). */
const GALAXIES = [
  { x: 120, y: 140 },
  { x: 300.5, y: 210.25 },
  { x: 470, y: 380 },
  { x: 200, y: 460 },
];

/**
 * Location of a test worker script.
 *
 * @param {string} name - File name inside `src/test/fixtures`
 * @returns {URL}
 */
const fixture = (name) => new URL(`../test/fixtures/${name}`, import.meta.url);

/**
 * A plate solution for a picture of the given size at 2 arcsec per pixel.
 *
 * @param {number} width
 * @param {number} height
 * @returns {WcsSolution}
 */
function wcsFor(width, height) {
  const degPerPixel = 2 / 3600;
  return new WcsSolution({
    crval1: 10,
    crval2: 0,
    crpix1: width / 2 + 0.5,
    crpix2: height / 2 + 0.5,
    cd11: -degPerPixel,
    cd12: 0,
    cd21: 0,
    cd22: -degPerPixel,
    imageWidth: width,
    imageHeight: height,
  });
}

/**
 * A catalogue object; only the fields the measurement reads matter here.
 *
 * @param {string} name
 * @param {string} type
 * @param {{ magnitude?: number | null, sizeArcmin?: number | null }} [fields]
 * @returns {CatalogObject}
 */
function catalogObject(name, type, { magnitude = null, sizeArcmin = null } = {}) {
  return new CatalogObject(name, type, 10, 0, magnitude, "local", "PGC", name, null, sizeArcmin);
}

/**
 * Position of a pixel as fractions of the test picture.
 *
 * @param {{ x: number, y: number }} pixel
 * @returns {{ x: number, y: number }}
 */
const fractionOf = (pixel) => ({ x: (pixel.x + 0.5) / SIDE, y: (pixel.y + 0.5) / SIDE });

/**
 * A logger that records what it is given.
 *
 * @returns {{ info: Function, warn: Function, error: Function, entries: { level: string, context: object, message: string }[] }}
 */
function recordingLog() {
  const entries = [];
  const at = (level) => (context, message) => entries.push({ level, context, message });
  return { info: at("info"), warn: at("warn"), error: at("error"), entries };
}

describe("image measurement service", () => {
  let directory;
  let skyPath;

  /** Four galaxies, one star, one nebula and one galaxy too large to measure. */
  const objects = [
    catalogObject("galaxy 0", "G", { sizeArcmin: 0.4 }),
    catalogObject("star", "Star", { magnitude: 11 }),
    catalogObject("galaxy 1", "G", { sizeArcmin: 0.4 }),
    catalogObject("nebula", "HII", { sizeArcmin: 0.4 }),
    catalogObject("galaxy 2", "G"),
    catalogObject("empty sky", "QSO"),
    catalogObject("galaxy 3", "G", { sizeArcmin: 0.4 }),
    catalogObject("main galaxy", "G", { sizeArcmin: 12 }),
  ];
  const positions = [
    fractionOf(GALAXIES[0]),
    fractionOf({ x: 520, y: 90 }),
    fractionOf(GALAXIES[1]),
    fractionOf({ x: 60, y: 300 }),
    fractionOf(GALAXIES[2]),
    fractionOf({ x: 380, y: 100 }),
    fractionOf(GALAXIES[3]),
    fractionOf({ x: 300, y: 300 }),
  ];

  /**
   * The request every test starts from.
   *
   * @param {object} [overrides]
   * @returns {object}
   */
  const request = (overrides = {}) => ({
    filePath: skyPath,
    wcs: wcsFor(SIDE, SIDE),
    objects,
    positions,
    log: recordingLog(),
    ...overrides,
  });

  before(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "astrosolve-measure-"));
    const sky = createNoisySky({ width: SIDE, height: SIDE, seed: 31 });
    for (const { x, y } of GALAXIES) paintSource(sky, x, y, 25, 2.5);
    paintSource(sky, 520, 90, 220, 1.6); // the star
    skyPath = path.join(directory, "sky.png");
    await sharp(Buffer.from(toRgbPixels(sky)), { raw: { width: SIDE, height: SIDE, channels: 3 } })
      .png()
      .toFile(skyPath);
  });

  after(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  describe("measureObjectsInImage", () => {
    it("measures the galaxies and quasars of a real picture in a worker thread", async () => {
      const log = recordingLog();
      const outcome = await measureObjectsInImage(request({ log }));

      assert.equal(outcome.summary.status, "measured");
      assert.equal(outcome.summary.measured, 5);
      assert.equal(outcome.summary.confirmed, 4);
      assert.ok(Number.isInteger(outcome.summary.durationMs) && outcome.summary.durationMs >= 0);
      assert.deepEqual(Object.keys(outcome.summary), ["status", "durationMs", "measured", "confirmed"]);

      assert.equal(outcome.visibilities.length, objects.length);
      for (const index of [0, 2, 4, 6]) {
        assert.equal(outcome.visibilities[index].confirmed, true, objects[index].name);
        assert.ok(outcome.visibilities[index].snr > 5, objects[index].name);
      }
      assert.equal(outcome.visibilities[1], null, "a star is not measured");
      assert.equal(outcome.visibilities[3], null, "a nebula is not measured");
      assert.equal(outcome.visibilities[7], null, "an object over 120 px across is not measured");
      assert.equal(outcome.visibilities[5].confirmed, false, "empty sky is not confirmed");
      assert.equal(typeof outcome.visibilities[5].snr, "number");

      assert.equal(log.entries.filter((entry) => entry.level === "warn").length, 0);
      assert.equal(log.entries.at(-1).message, "Image measurement completed");
    });

    it("rounds the signal-to-noise to two decimals", async () => {
      const { visibilities } = await measureObjectsInImage(request());
      for (const visibility of visibilities.filter(Boolean)) {
        assert.equal(visibility.snr, Number(visibility.snr.toFixed(2)));
      }
    });

    it("keeps server-side diagnostics: working size, thresholds and timings", async () => {
      const { diagnostics } = await measureObjectsInImage(request());
      assert.equal(diagnostics.status, "measured");
      assert.equal(diagnostics.working_width, SIDE);
      assert.equal(diagnostics.working_height, SIDE);
      assert.ok(Math.abs(diagnostics.arcsec_per_working_pixel - 2) < 1e-9);
      assert.equal(diagnostics.candidates, 6);
      assert.equal(diagnostics.stars_masked, 1);
      assert.deepEqual(diagnostics.thresholds.map((entry) => entry.radius_px), [3, 4, 8, 14]);
      assert.ok(diagnostics.thresholds.every((entry) => entry.threshold >= 3));
      assert.ok(diagnostics.masked_fraction > 0);
      assert.equal(typeof diagnostics.decode_ms, "number");
      assert.equal(typeof diagnostics.compute_ms, "number");
    });

    it("gives the same verdicts on every run", async () => {
      const first = await measureObjectsInImage(request());
      const second = await measureObjectsInImage(request());
      assert.deepEqual(second.visibilities, first.visibilities);
      assert.deepEqual(second.diagnostics.thresholds, first.diagnostics.thresholds);
    });

    it("reports 'skipped' for a file that cannot be decoded, with every object left unmeasured", async () => {
      const brokenPath = path.join(directory, "broken.jpg");
      await fs.writeFile(brokenPath, "this is not a picture");
      const log = recordingLog();
      const outcome = await measureObjectsInImage(request({ filePath: brokenPath, log }));
      assert.equal(outcome.summary.status, "skipped");
      assert.equal(outcome.summary.measured, 0);
      assert.equal(outcome.summary.confirmed, 0);
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
      assert.equal(typeof outcome.diagnostics.error_message, "string");
      const warning = log.entries.find((entry) => entry.level === "warn");
      assert.match(warning.message, /Image measurement did not complete/);
    });

    it("reports 'skipped' for a missing file", async () => {
      const outcome = await measureObjectsInImage(
        request({ filePath: path.join(directory, "gone.png") }),
      );
      assert.equal(outcome.summary.status, "skipped");
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
    });

    it("reports 'skipped' when the picture is not the one that was solved", async () => {
      const outcome = await measureObjectsInImage(request({ wcs: wcsFor(SIDE, 900) }));
      assert.equal(outcome.summary.status, "skipped");
      assert.match(outcome.diagnostics.error_message, /does not match the solved one/);
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
    });

    it("reports 'timeout' within the limit when the worker hangs, and terminates the worker", async () => {
      let exited;
      const log = recordingLog();
      const startedAt = performance.now();
      const outcome = await measureObjectsInImage(request({ log }), {
        timeoutMs: 400,
        createWorker: (job) => {
          const worker = new Worker(fixture("hanging.worker.js"), { workerData: job });
          exited = new Promise((resolve) => worker.on("exit", resolve));
          return worker;
        },
      });
      const waited = performance.now() - startedAt;

      assert.equal(outcome.summary.status, "timeout");
      assert.ok(waited < 1500, `the measurement returned after ${waited} ms for a 400 ms limit`);
      assert.ok(outcome.summary.durationMs >= 390 && outcome.summary.durationMs < 1500);
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
      assert.ok(log.entries.some((entry) => entry.level === "warn"));

      // The spinning thread must be gone: a leaked worker would never exit.
      const exit = await settleWithin(exited, 5000);
      assert.equal(exit.timedOut, false, "the hung worker thread was not terminated");
    });

    it("reports 'timeout' when decoding alone uses up the limit", async () => {
      let workerStarted = false;
      const startedAt = performance.now();
      const outcome = await measureObjectsInImage(request(), {
        timeoutMs: 150,
        decodeImage: () => delay(3000, null, { ref: false }),
        createWorker: () => {
          workerStarted = true;
          return new Worker(fixture("echo.worker.js"));
        },
      });
      assert.equal(outcome.summary.status, "timeout");
      assert.ok(performance.now() - startedAt < 1000);
      assert.equal(workerStarted, false);
    });

    it("reports 'failed' when the worker throws, with every object left unmeasured", async () => {
      const log = recordingLog();
      const outcome = await measureObjectsInImage(request({ log }), {
        createWorker: (job) => new Worker(fixture("throwing.worker.js"), { workerData: job }),
      });
      assert.equal(outcome.summary.status, "failed");
      assert.match(outcome.diagnostics.error_message, /synthetic failure inside the worker/);
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
      assert.ok(log.entries.some((entry) => entry.level === "warn"));
    });

    it("reports 'failed' when the worker answers with something else than verdicts", async () => {
      const outcome = await measureObjectsInImage(request(), {
        createWorker: (job) => new Worker(fixture("echo.worker.js"), { workerData: { size: job.width } }),
      });
      assert.equal(outcome.summary.status, "failed");
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
    });

    it("reports 'failed' instead of throwing when a collaborator breaks unexpectedly", async () => {
      const outcome = await measureObjectsInImage(request({ positions: null }));
      assert.equal(outcome.summary.status, "failed");
      assert.equal(outcome.visibilities.length, objects.length);
    });

    it("reports 'disabled' without touching the picture when switched off", async () => {
      let decoded = false;
      const log = recordingLog();
      const outcome = await measureObjectsInImage(request({ log }), {
        enabled: false,
        decodeImage: async () => {
          decoded = true;
          throw new MeasurementError("must not be called");
        },
      });
      assert.equal(outcome.summary.status, "disabled");
      assert.equal(outcome.summary.durationMs, 0);
      assert.deepEqual(outcome.visibilities, objects.map(() => null));
      assert.equal(decoded, false);
      assert.equal(log.entries.length, 0, "a switched-off step is not worth a warning");
    });

    it("does not decode the picture when there is nothing to measure", async () => {
      let decoded = false;
      const onlyStars = [objects[1], objects[3]];
      const outcome = await measureObjectsInImage(
        request({ objects: onlyStars, positions: [positions[1], positions[3]] }),
        {
          decodeImage: async () => {
            decoded = true;
            throw new MeasurementError("must not be called");
          },
        },
      );
      assert.equal(outcome.summary.status, "measured");
      assert.equal(outcome.summary.measured, 0);
      assert.equal(outcome.summary.confirmed, 0);
      assert.deepEqual(outcome.visibilities, [null, null]);
      assert.equal(decoded, false);
    });

    it("does not change the objects it is given", async () => {
      const frozen = objects.map((object) => Object.freeze(Object.assign(Object.create(CatalogObject.prototype), object)));
      const outcome = await measureObjectsInImage(request({ objects: frozen }));
      assert.equal(outcome.summary.status, "measured");
      assert.equal(Object.prototype.hasOwnProperty.call(frozen[0], "visibility"), false);
    });
  });

  describe("decodeWorkingImage", () => {
    /**
     * Writes a plain picture of the given size.
     *
     * @param {string} name - File name; the extension picks the format
     * @param {number} width
     * @param {number} height
     * @param {object} [options]
     * @param {number} [options.channels=3]
     * @param {number} [options.orientation] - EXIF orientation to store
     * @returns {Promise<string>} Path of the file
     */
    async function writePicture(name, width, height, { channels = 3, orientation } = {}) {
      const filePath = path.join(directory, name);
      let image = sharp({
        create: {
          width,
          height,
          channels,
          background: channels === 4 ? { r: 40, g: 80, b: 120, alpha: 0.5 } : { r: 40, g: 80, b: 120 },
        },
      });
      if (orientation) image = image.withMetadata({ orientation });
      await image.toFile(filePath);
      return filePath;
    }

    it("reduces a large upload so that its long side is 2,500 px", async () => {
      const decoded = await decodeWorkingImage(await writePicture("large.jpg", 5000, 3000));
      assert.equal(decoded.width, 2500);
      assert.equal(decoded.height, 1500);
      assert.equal(decoded.channels, 3);
      assert.equal(decoded.pixels.length, 2500 * 1500 * 3);
    });

    it("reduces a tall upload by its height", async () => {
      const decoded = await decodeWorkingImage(await writePicture("tall.png", 1500, 3750));
      assert.equal(decoded.width, 1000);
      assert.equal(decoded.height, 2500);
    });

    it("never enlarges a picture smaller than the working size", async () => {
      const decoded = await decodeWorkingImage(await writePicture("small.jpg", 1200, 1000));
      assert.equal(decoded.width, 1200);
      assert.equal(decoded.height, 1000);
    });

    it("returns 8-bit pixels with the values of the picture", async () => {
      const decoded = await decodeWorkingImage(await writePicture("flat.png", 1000, 1000));
      assert.deepEqual([...decoded.pixels.subarray(0, 3)], [40, 80, 120]);
      assert.deepEqual([...decoded.pixels.subarray(decoded.pixels.length - 3)], [40, 80, 120]);
    });

    it("keeps the alpha channel of a PNG as a fourth channel for the caller to ignore", async () => {
      const decoded = await decodeWorkingImage(await writePicture("alpha.png", 1000, 1000, { channels: 4 }));
      assert.equal(decoded.channels, 4);
      assert.deepEqual([...decoded.pixels.subarray(0, 3)], [40, 80, 120]);
    });

    it("does not rotate a picture by its EXIF orientation, like solve-field", async () => {
      const decoded = await decodeWorkingImage(
        await writePicture("rotated.jpg", 1200, 1000, { orientation: 6 }),
      );
      assert.equal(decoded.width, 1200);
      assert.equal(decoded.height, 1000);
    });

    it("rejects a file that is not a picture", async () => {
      const filePath = path.join(directory, "text.png");
      await fs.writeFile(filePath, "not a picture");
      await assert.rejects(decodeWorkingImage(filePath));
    });

    it("rejects a picture with more pixels than allowed", async () => {
      const filePath = await writePicture("too-many.png", 1200, 1000);
      await assert.rejects(decodeWorkingImage(filePath, { maxInputPixels: 1000 * 1000 }));
    });
  });
});
