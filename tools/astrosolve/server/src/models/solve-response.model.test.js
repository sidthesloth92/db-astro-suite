import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SolveSuccessResponse,
  SolveErrorResponse,
} from "./solve-response.model.js";
import { CatalogObject } from "./solve.model.js";
import { MeasurementSummary } from "./image-measure.model.js";

describe("SolveSuccessResponse", () => {
  it("serialises to the API contract { code, message, details }", () => {
    const metadata = { ra: 1, dec: 2, scale: 0.001, wcs: "...", radius_searched: 2 };
    const objects = [{ name: "Sirius", type: "*" }];
    const resp = new SolveSuccessResponse(metadata, objects);

    const json = JSON.parse(JSON.stringify(resp));
    assert.equal(json.code, "SOLVE_SUCCESS");
    assert.equal(json.message, "Plate solve completed successfully.");
    assert.deepEqual(json.details.metadata, metadata);
    assert.deepEqual(json.details.objects, objects);
    assert.equal(Object.prototype.hasOwnProperty.call(json.details, "warnings"), false);
  });

  it("includes warnings in details only when non-empty", () => {
    const metadata = { ra: 1, dec: 2 };
    const respWithWarn = new SolveSuccessResponse(metadata, [], ["SIMBAD unavailable"]);
    const json = JSON.parse(JSON.stringify(respWithWarn));
    assert.deepEqual(json.details.warnings, ["SIMBAD unavailable"]);

    const respEmpty = new SolveSuccessResponse(metadata, [], []);
    const jsonEmpty = JSON.parse(JSON.stringify(respEmpty));
    assert.equal(
      Object.prototype.hasOwnProperty.call(jsonEmpty.details, "warnings"),
      false,
    );
  });
});

describe("SolveSuccessResponse with catalogue objects", () => {
  /** M 101 as the solve service holds it after the merge. */
  const m101 = new CatalogObject(
    "M 101",
    "G",
    210.80225,
    54.3489444,
    7.9,
    "local",
    "M",
    "M101",
    null,
    23.99,
    [
      { name: "M 101", type: "G", magnitude: 7.9, source: "local", catalog: "M" },
      { name: "NGC 5457", type: "G", magnitude: 7.9, source: "local", catalog: "NGC/IC" },
      { name: "PGC 50063", type: "G", magnitude: 8.361, source: "local", catalog: "PGC" },
    ],
    ["Galaxy"],
    22_667_842,
    {
      magnitudeBand: "V",
      distanceMethod: "standard-candle",
      redshift: 0.00079,
      morphType: "SABc",
      altName: "PGC 50063",
      axisRatio: 0.96,
      positionAngle: 28,
      flags: 2,
    },
  );
  const serialise = (object) =>
    JSON.parse(JSON.stringify(new SolveSuccessResponse({ ra: 1, dec: 2 }, [object]))).details.objects[0];

  it("sends the band, the distance method, the redshift and the morphology of an object", () => {
    const json = serialise(m101);
    assert.equal(json.magnitudeBand, "V");
    assert.equal(json.distanceMethod, "standard-candle");
    assert.equal(json.redshift, 0.00079);
    assert.equal(json.morphType, "SABc");
  });

  it("keeps every field the response had before, with the same name and value", () => {
    assert.deepEqual(serialise(m101), {
      name: "M 101",
      type: "G",
      ra: 210.80225,
      dec: 54.3489444,
      magnitude: 7.9,
      source: "local",
      catalog: "M",
      entryId: "M101",
      commonName: null,
      sizeArcmin: 23.99,
      aliases: [
        { name: "M 101", type: "G", magnitude: 7.9, source: "local", catalog: "M" },
        { name: "NGC 5457", type: "G", magnitude: 7.9, source: "local", catalog: "NGC/IC" },
        { name: "PGC 50063", type: "G", magnitude: 8.361, source: "local", catalog: "PGC" },
      ],
      categories: ["Galaxy"],
      distanceLy: 22_667_842,
      magnitudeBand: "V",
      distanceMethod: "standard-candle",
      redshift: 0.00079,
      morphType: "SABc",
    });
  });

  it("does not send the fields that stay on the server", () => {
    const json = serialise(m101);
    for (const field of ["altName", "axisRatio", "positionAngle", "flags"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(json, field), false, field);
    }
    // They are still on the object the solve service holds.
    assert.equal(m101.altName, "PGC 50063");
    assert.equal(m101.axisRatio, 0.96);
    assert.equal(m101.positionAngle, 28);
    assert.equal(m101.flags, 2);
  });

  it("sends null for the new fields of an object that has none", () => {
    const star = new CatalogObject("Sirius", "*", 101.3, -16.7, null, "simbad");
    const json = serialise(star);
    for (const field of ["magnitudeBand", "distanceMethod", "redshift", "morphType"]) {
      assert.equal(json[field], null, field);
    }
  });

  it("keeps the { code, message, details } envelope", () => {
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse({ ra: 1, dec: 2 }, [m101])));
    assert.deepEqual(Object.keys(json), ["code", "message", "details"]);
    assert.deepEqual(Object.keys(json.details), ["metadata", "objects"]);
  });
});

describe("SolveSuccessResponse with the image measurement", () => {
  const galaxy = new CatalogObject("PGC 166076", "G", 55.8725, 68.041, null, "local", "PGC", "PGC166076", null, 0.4);
  const metadata = { ra: 1, dec: 2 };

  it("sends the measurement summary as details.measurement", () => {
    const measurement = new MeasurementSummary("measured", 412, 46, 16);
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse(metadata, [], [], measurement)));
    assert.deepEqual(json.details.measurement, {
      status: "measured",
      durationMs: 412,
      measured: 46,
      confirmed: 16,
    });
    assert.deepEqual(Object.keys(json), ["code", "message", "details"]);
    assert.deepEqual(Object.keys(json.details), ["metadata", "objects", "measurement"]);
  });

  it("sends zero counts for a measurement that did not complete", () => {
    for (const status of ["skipped", "failed", "timeout", "disabled"]) {
      const json = JSON.parse(
        JSON.stringify(new SolveSuccessResponse(metadata, [], [], new MeasurementSummary(status, 5000))),
      );
      assert.deepEqual(json.details.measurement, { status, durationMs: 5000, measured: 0, confirmed: 0 });
    }
  });

  it("leaves details.measurement out when there is no measurement", () => {
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse(metadata, [])));
    assert.equal(Object.prototype.hasOwnProperty.call(json.details, "measurement"), false);
  });

  it("puts warnings before the measurement and keeps both", () => {
    const json = JSON.parse(
      JSON.stringify(
        new SolveSuccessResponse(metadata, [], ["SIMBAD unavailable"], new MeasurementSummary("measured", 1)),
      ),
    );
    assert.deepEqual(Object.keys(json.details), ["metadata", "objects", "warnings", "measurement"]);
  });

  it("sends the position and the verdict of a measured object", () => {
    const measured = galaxy.withImageData({ x: 0.612345, y: 0.401234 }, { snr: 13.79, confirmed: true });
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse(metadata, [measured]))).details.objects[0];
    assert.deepEqual(json.position, { x: 0.612345, y: 0.401234 });
    assert.deepEqual(json.visibility, { snr: 13.79, confirmed: true });
  });

  it("sends visibility null for an object that was not measured", () => {
    const placed = galaxy.withImageData({ x: 0.5, y: 0.5 }, null);
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse(metadata, [placed]))).details.objects[0];
    assert.deepEqual(json.position, { x: 0.5, y: 0.5 });
    assert.equal(json.visibility, null);
    assert.ok(Object.prototype.hasOwnProperty.call(json, "visibility"));
  });

  it("sends snr null for a measured object that gave no measurement", () => {
    const masked = galaxy.withImageData({ x: 0.5, y: 0.5 }, { snr: null, confirmed: false });
    const json = JSON.parse(JSON.stringify(new SolveSuccessResponse(metadata, [masked]))).details.objects[0];
    assert.deepEqual(json.visibility, { snr: null, confirmed: false });
  });
});

describe("SolveErrorResponse", () => {
  it("serialises to the API contract with empty details", () => {
    const resp = new SolveErrorResponse("VALIDATION_ERROR", "Image too small");
    const json = JSON.parse(JSON.stringify(resp));
    assert.deepEqual(json, {
      code: "VALIDATION_ERROR",
      message: "Image too small",
      details: {},
    });
  });

  it("preserves arbitrary code values (SERVER_BUSY, SOLVE_FAILED, ...)", () => {
    const codes = ["SERVER_BUSY", "SOLVE_FAILED", "UNAUTHORIZED"];
    for (const code of codes) {
      const json = JSON.parse(JSON.stringify(new SolveErrorResponse(code, "msg")));
      assert.equal(json.code, code);
      assert.deepEqual(json.details, {});
    }
  });
});
