import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CatalogObject } from "./solve.model.js";

/** A galaxy as the merge hands it to the solve service. */
const galaxy = new CatalogObject(
  "UGC 2826",
  "G",
  55.9398,
  68.3013,
  14.934,
  "local",
  "PGC",
  "PGC13693",
  null,
  1.2,
  [{ name: "UGC 2826", type: "G", magnitude: 14.934, source: "local", catalog: "PGC" }],
  ["Galaxy"],
  null,
  { magnitudeBand: "B", altName: "PGC 13693", axisRatio: 0.5, positionAngle: 30, flags: 1 },
);

describe("CatalogObject.withImageData", () => {
  const position = { x: 0.632873, y: 0.707182 };
  const visibility = { snr: 194.31, confirmed: true };

  it("returns a copy that carries the position and the verdict", () => {
    const copy = galaxy.withImageData(position, visibility);
    assert.ok(copy instanceof CatalogObject);
    assert.notEqual(copy, galaxy);
    assert.deepEqual(copy.position, position);
    assert.deepEqual(copy.visibility, visibility);
  });

  it("keeps every other field of the object", () => {
    const copy = galaxy.withImageData(position, visibility);
    for (const [field, value] of Object.entries(galaxy)) {
      assert.deepEqual(copy[field], value, field);
    }
  });

  it("leaves the original object without the two fields", () => {
    galaxy.withImageData(position, visibility);
    assert.equal(Object.prototype.hasOwnProperty.call(galaxy, "position"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(galaxy, "visibility"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(JSON.parse(JSON.stringify(galaxy)), "position"), false);
  });

  it("serialises the two fields after the existing ones and still hides the server-side ones", () => {
    const json = JSON.parse(JSON.stringify(galaxy.withImageData(position, null)));
    const keys = Object.keys(json);
    assert.deepEqual(keys.slice(-2), ["position", "visibility"]);
    assert.deepEqual(json.position, position);
    assert.equal(json.visibility, null);
    for (const field of ["altName", "axisRatio", "positionAngle", "flags"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(json, field), false, field);
    }
    assert.deepEqual(keys.slice(0, -2), Object.keys(JSON.parse(JSON.stringify(galaxy))));
  });

  it("keeps the server-side fields on the copy for later steps", () => {
    const copy = galaxy.withImageData(position, visibility);
    assert.equal(copy.altName, "PGC 13693");
    assert.equal(copy.axisRatio, 0.5);
    assert.equal(copy.flags, 1);
  });

  it("can be applied again to replace the image data", () => {
    const first = galaxy.withImageData(position, null);
    const second = first.withImageData(position, visibility);
    assert.equal(first.visibility, null);
    assert.deepEqual(second.visibility, visibility);
  });

  it("accepts null for both when the plate solution could not be read", () => {
    const copy = galaxy.withImageData(null, null);
    assert.equal(copy.position, null);
    assert.equal(copy.visibility, null);
  });
});
