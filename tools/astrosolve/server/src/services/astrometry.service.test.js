import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createAstrometryCommand,
  parseSolveFieldStdout,
  removeSolverByProducts,
  solveWithAstrometry,
} from "./astrometry.service.js";
import { AstrometryError } from "../models/errors.model.js";
import { IC342_WCS_HEADER } from "../test/fixtures/ic342-wcs.fixture.js";
import {
  FOV_SCALE_RANGES,
  FOV_PRESET,
  DOWNSAMPLE,
  SOLVE_DEPTH,
} from "../constants/solve-field.constants.js";

const FILE = "/tmp/uploads/abc.jpg";

describe("createAstrometryCommand — FOV scale range", () => {
  it("uses the full AUTO blind range when no preset is supplied", () => {
    const cmd = createAstrometryCommand(FILE, {});
    const { low, high } = FOV_SCALE_RANGES[FOV_PRESET.AUTO];
    assert.match(cmd, new RegExp(`--scale-low ${low} --scale-high ${high}`));
  });

  it("narrows the scale range for the WIDE preset", () => {
    const cmd = createAstrometryCommand(FILE, { fov_preset: "wide" });
    const { low, high } = FOV_SCALE_RANGES[FOV_PRESET.WIDE];
    assert.match(cmd, new RegExp(`--scale-low ${low} --scale-high ${high}`));
  });

  it("narrows the scale range for the MEDIUM preset", () => {
    const cmd = createAstrometryCommand(FILE, { fov_preset: "medium" });
    const { low, high } = FOV_SCALE_RANGES[FOV_PRESET.MEDIUM];
    assert.match(cmd, new RegExp(`--scale-low ${low} --scale-high ${high}`));
  });

  it("narrows the scale range for the NARROW preset", () => {
    const cmd = createAstrometryCommand(FILE, { fov_preset: "narrow" });
    const { low, high } = FOV_SCALE_RANGES[FOV_PRESET.NARROW];
    assert.match(cmd, new RegExp(`--scale-low ${low} --scale-high ${high}`));
  });

  it("falls back to AUTO for an unrecognised preset", () => {
    const cmd = createAstrometryCommand(FILE, { fov_preset: "bogus" });
    const { low, high } = FOV_SCALE_RANGES[FOV_PRESET.AUTO];
    assert.match(cmd, new RegExp(`--scale-low ${low} --scale-high ${high}`));
  });
});

describe("createAstrometryCommand — adaptive downsample", () => {
  it("uses the aggressive factor for a large image", () => {
    const cmd = createAstrometryCommand(FILE, {
      image_max_dim_px: DOWNSAMPLE.LARGE_IMAGE_MIN_DIM_PX,
    });
    assert.match(cmd, new RegExp(`--downsample ${DOWNSAMPLE.LARGE_FACTOR}\\b`));
  });

  it("uses the gentle factor for a small image", () => {
    const cmd = createAstrometryCommand(FILE, {
      image_max_dim_px: DOWNSAMPLE.LARGE_IMAGE_MIN_DIM_PX - 1,
    });
    assert.match(cmd, new RegExp(`--downsample ${DOWNSAMPLE.SMALL_FACTOR}\\b`));
  });

  it("defaults to the gentle factor when the dimension is unknown", () => {
    const cmd = createAstrometryCommand(FILE, {});
    assert.match(cmd, new RegExp(`--downsample ${DOWNSAMPLE.SMALL_FACTOR}\\b`));
  });
});

describe("createAstrometryCommand — depth and position hints", () => {
  it("includes the configured solve depth schedule", () => {
    const cmd = createAstrometryCommand(FILE, {});
    assert.match(cmd, new RegExp(`--depth ${SOLVE_DEPTH}\\b`));
  });

  it("applies position hints when both ra and dec are finite", () => {
    const cmd = createAstrometryCommand(FILE, { ra_hint: 83.8, dec_hint: -5.4 });
    assert.match(cmd, /--ra 83\.8 --dec -5\.4 --radius 5/);
  });

  it("omits position hints when ra/dec are absent", () => {
    const cmd = createAstrometryCommand(FILE, {});
    assert.doesNotMatch(cmd, /--ra /);
  });
});

describe("parseSolveFieldStdout", () => {
  it("extracts field size, sources, rotation, match count and index", () => {
    const stdout = [
      "simplexy: found 973 sources.",
      "Field size: 46.0677 x 57.5913 arcminutes",
      "Field rotation angle: up is 20.8236 degrees E of N",
      "log-odds ratio 93.5234 (4.13723e+40), 11 match, 0 conflict, 9 distractors, 15 index.",
      "Field 1: solved with index index-4109.fits.",
    ].join("\n");
    const r = parseSolveFieldStdout(stdout);
    assert.equal(r.sources_found, 973);
    assert.equal(r.field_width_arcmin, 46.0677);
    assert.equal(r.field_height_arcmin, 57.5913);
    assert.equal(r.match_count, 11);
    assert.equal(r.index_used, "index-4109");
  });

  it("extracts the true field center and pixel scale (not the CRVAL reference pixel)", () => {
    // Real IC63 solve output: 'Field center' is the authoritative image center,
    // distinct from the WCS CRVAL reference pixel.
    const stdout = [
      "  RA,Dec = (14.9047,60.9463), pixel scale 3.08398 arcsec/pix.",
      "Field center: (RA,Dec) = (14.903380, 60.946762) deg.",
      "Field size: 55.5315 x 74.039 arcminutes",
    ].join("\n");
    const r = parseSolveFieldStdout(stdout);
    assert.equal(r.field_center_ra, 14.90338);
    assert.equal(r.field_center_dec, 60.946762);
    assert.equal(r.pixel_scale_arcsec, 3.08398);
  });

  it("reads the field size in arcminutes whichever unit solve-field prints", () => {
    // solve-field prints degrees once the shorter side passes one degree
    // (real IC 342 solve output) and arcseconds for the smallest fields.
    const cases = [
      { line: "Field size: 1.10351 x 1.38084 degrees", width: 66.2106, height: 82.8504 },
      { line: "Field size: 22.3403 x 27.9471 arcminutes", width: 22.3403, height: 27.9471 },
      { line: "Field size: 45 x 54 arcseconds", width: 0.75, height: 0.9 },
    ];
    for (const { line, width, height } of cases) {
      const r = parseSolveFieldStdout(line);
      assert.ok(Math.abs(r.field_width_arcmin - width) < 1e-6, line);
      assert.ok(Math.abs(r.field_height_arcmin - height) < 1e-6, line);
    }
  });

  it("returns all-null for empty stdout", () => {
    const r = parseSolveFieldStdout("");
    assert.equal(r.field_width_arcmin, null);
    assert.equal(r.sources_found, null);
    assert.equal(r.field_center_ra, null);
    assert.equal(r.field_center_dec, null);
    assert.equal(r.pixel_scale_arcsec, null);
  });
});

describe("solver cleanup", () => {
  /** A logger that records the errors it is given. */
  const log = {
    errors: [],
    info() {},
    warn() {},
    error(context, message) {
      this.errors.push({ context, message });
    },
  };
  let directory;
  let uploadPath;

  /**
   * Writes a file into the test uploads directory.
   *
   * @param {string} name
   * @param {string} [content]
   * @returns {Promise<string>} Path of the file
   */
  async function plant(name, content = "x") {
    const filePath = path.join(directory, name);
    await fs.writeFile(filePath, content);
    return filePath;
  }

  /**
   * @returns {Promise<string[]>} Names of the files left in the directory, sorted
   */
  const remaining = async () => (await fs.readdir(directory)).sort();

  beforeEach(async () => {
    log.errors = [];
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "astrosolve-cleanup-"));
    uploadPath = await plant("3f2c9a.jpg", "the uploaded picture");
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  it("removes the files the solver left behind and keeps the uploaded image", async () => {
    for (const name of ["3f2c9a.axy", "3f2c9a.corr", "3f2c9a.match", "3f2c9a.rdls", "3f2c9a.solved", "3f2c9a.wcs", "3f2c9a-indx.xyls"]) {
      await plant(name);
    }
    await removeSolverByProducts(uploadPath, log);
    assert.deepEqual(await remaining(), ["3f2c9a.jpg"]);
    assert.equal(await fs.readFile(uploadPath, "utf8"), "the uploaded picture");
    assert.equal(log.errors.length, 0);
  });

  it("leaves the files of other uploads alone", async () => {
    await plant("3f2c9a.axy");
    await plant("77b1e0.png");
    await plant("77b1e0.axy");
    await removeSolverByProducts(uploadPath, log);
    assert.deepEqual(await remaining(), ["3f2c9a.jpg", "77b1e0.axy", "77b1e0.png"]);
  });

  it("logs a failed cleanup instead of throwing", async () => {
    await removeSolverByProducts(path.join(directory, "no-such-folder", "3f2c9a.jpg"), log);
    assert.equal(log.errors.length, 1);
    assert.equal(log.errors[0].message, "Cleanup of astrometry intermediate files failed");
  });

  it("keeps the uploaded image after a solve, whether it succeeds or fails", async () => {
    // A .wcs next to the upload stands in for the solver's output: on a
    // machine without solve-field the command fails at once and the service
    // reads this file; with solve-field installed the fake picture cannot be
    // solved and the service throws AstrometryError. Either way the cleanup
    // in `finally` runs, which is what this test is about.
    await plant("3f2c9a.wcs", IC342_WCS_HEADER);
    await plant("3f2c9a.axy");
    await plant("3f2c9a.corr");

    let result = null;
    try {
      result = await solveWithAstrometry(uploadPath, {}, log);
    } catch (err) {
      assert.ok(err instanceof AstrometryError, `unexpected error: ${err}`);
    }

    assert.deepEqual(await remaining(), ["3f2c9a.jpg"]);
    assert.equal(await fs.readFile(uploadPath, "utf8"), "the uploaded picture");
    if (result) {
      assert.equal(result.status, "success");
      assert.equal(result.wcsData, IC342_WCS_HEADER);
    }
  });
});
