import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isInFrame, placeObjectsInFrame } from "./frame-placement.util.js";
import { parseWcsHeader, skyToImageFraction } from "./wcs-projection.util.js";
import { CatalogObject } from "../models/solve.model.js";
import { IC342_WCS_HEADER } from "../test/fixtures/ic342-wcs.fixture.js";

/** The IC 342 solve: 1440 x 1802 px at 2.76 arcsec per pixel. */
const wcs = parseWcsHeader(IC342_WCS_HEADER);

/**
 * A catalogue object at a sky position.
 *
 * @param {string} name
 * @param {number} ra
 * @param {number} dec
 * @param {number | null} [sizeArcmin]
 * @param {string} [type]
 * @returns {CatalogObject}
 */
function objectAt(name, ra, dec, sizeArcmin = null, type = "G") {
  return new CatalogObject(name, type, ra, dec, null, "local", "PGC", name, null, sizeArcmin);
}

describe("isInFrame", () => {
  it("keeps a centre inside the picture", () => {
    assert.equal(isInFrame({ x: 0.5, y: 0.5 }, null, wcs), true);
    assert.equal(isInFrame({ x: 0, y: 1 }, null, wcs), true);
  });

  it("keeps a centre up to 2% of the image side outside the picture", () => {
    assert.equal(isInFrame({ x: -0.02, y: 0.5 }, null, wcs), true);
    assert.equal(isInFrame({ x: 1.02, y: 0.5 }, null, wcs), true);
    assert.equal(isInFrame({ x: 0.5, y: -0.02 }, null, wcs), true);
    assert.equal(isInFrame({ x: 0.5, y: 1.02 }, null, wcs), true);
  });

  it("drops a centre more than 2% outside when the object has no size", () => {
    assert.equal(isInFrame({ x: -0.021, y: 0.5 }, null, wcs), false);
    assert.equal(isInFrame({ x: 1.021, y: 0.5 }, null, wcs), false);
    assert.equal(isInFrame({ x: 0.5, y: -0.021 }, null, wcs), false);
    assert.equal(isInFrame({ x: 0.5, y: 1.021 }, null, wcs), false);
    assert.equal(isInFrame({ x: 0.5, y: 1.021 }, 0, wcs), false);
  });

  it("grows the margin to the radius of a large object", () => {
    // 20 arcmin across at 2.758 arcsec per pixel: radius 217.5 px, which is
    // 15.1% of the width (1440 px) and 12.1% of the height (1802 px).
    assert.equal(isInFrame({ x: -0.15, y: 0.5 }, 20, wcs), true);
    assert.equal(isInFrame({ x: -0.152, y: 0.5 }, 20, wcs), false);
    assert.equal(isInFrame({ x: 0.5, y: 1.12 }, 20, wcs), true);
    assert.equal(isInFrame({ x: 0.5, y: 1.122 }, 20, wcs), false);
  });

  it("keeps the 2% margin for an object smaller than it", () => {
    // 0.5 arcmin across: radius 5.4 px, far less than 2% of either side.
    assert.equal(isInFrame({ x: -0.019, y: 0.5 }, 0.5, wcs), true);
    assert.equal(isInFrame({ x: -0.021, y: 0.5 }, 0.5, wcs), false);
  });
});

describe("placeObjectsInFrame", () => {
  it("gives every kept object its position as fractions of the picture", () => {
    const nucleus = objectAt("IC 342", 56.70214, 68.09611, 19.77);
    const { objects, positions, outsideCount } = placeObjectsInFrame([nucleus], wcs);
    assert.deepEqual(objects, [nucleus]);
    assert.equal(outsideCount, 0);
    // Pixel (680.4, 880.4) of 1440 x 1802, counted from the first pixel centre at 0.
    assert.ok(Math.abs(positions[0].x * 1440 - 0.5 - 680.4) < 0.1, String(positions[0].x));
    assert.ok(Math.abs(positions[0].y * 1802 - 0.5 - 880.4) < 0.1, String(positions[0].y));
  });

  it("drops objects of the search circle that are outside the picture", () => {
    const inside = objectAt("PGC 13693", 55.940833, 68.301389, 1.2);
    const outsideLeft = objectAt("PGC 2702588", 54.6059, 67.591, 0.31);
    const outsideCorner = objectAt("far star", 58.5, 68.9, null, "Star");
    const { objects, positions, outsideCount } = placeObjectsInFrame(
      [outsideLeft, inside, outsideCorner],
      wcs,
    );
    assert.deepEqual(objects.map((o) => o.name), ["PGC 13693"]);
    assert.equal(positions.length, 1);
    assert.equal(outsideCount, 2);
  });

  it("keeps a large object whose centre is off the picture but whose disc overlaps it", () => {
    // (54.9, 67.4) projects 302 px left of the picture (21% of its width).
    const centre = skyToImageFraction(wcs, 54.9, 67.4);
    assert.ok(centre.x < -0.2 && centre.y > 0 && centre.y < 1, JSON.stringify(centre));

    const large = objectAt("large nebula", 54.9, 67.4, 30, "HII"); // radius 326 px
    const small = objectAt("small galaxy", 54.9, 67.4, 2); // radius 22 px
    const unsized = objectAt("no size", 54.9, 67.4, null);
    const { objects, positions } = placeObjectsInFrame([large, small, unsized], wcs);
    assert.deepEqual(objects.map((o) => o.name), ["large nebula"]);
    assert.ok(positions[0].x < 0, "the position of a kept off-picture object is outside 0 to 1");
  });

  it("keeps objects that sit on the edge of the picture", () => {
    // In this picture decreasing RA moves a point toward the bottom edge.
    // Walk from the field centre until the projection is just below it.
    const dec = 68.127537;
    let ra = 56.669365;
    let position = skyToImageFraction(wcs, ra, dec);
    while (position.y < 1.015) {
      ra -= 0.002;
      position = skyToImageFraction(wcs, ra, dec);
    }
    assert.ok(position.y > 1.015 && position.y < 1.02, JSON.stringify(position));
    assert.equal(placeObjectsInFrame([objectAt("just below", ra, dec)], wcs).objects.length, 1);

    // A little further and it is out of the picture.
    while (position.y < 1.025) {
      ra -= 0.002;
      position = skyToImageFraction(wcs, ra, dec);
    }
    assert.equal(placeObjectsInFrame([objectAt("further below", ra, dec)], wcs).objects.length, 0);
  });

  it("leaves out an object that cannot be projected", () => {
    const behind = objectAt("antipode", 57.5975950415 + 180, -68.1247277422);
    const { objects, outsideCount } = placeObjectsInFrame([behind], wcs);
    assert.equal(objects.length, 0);
    assert.equal(outsideCount, 1);
  });

  it("rounds positions to six decimals and keeps the input order", () => {
    const a = objectAt("a", 56.70214, 68.09611);
    const b = objectAt("b", 55.940833, 68.301389);
    const c = objectAt("c", 56.0, 68.0);
    const { objects, positions } = placeObjectsInFrame([a, b, c], wcs);
    assert.deepEqual(objects.map((o) => o.name), ["a", "b", "c"]);
    for (const position of positions) {
      assert.equal(position.x, Number(position.x.toFixed(6)));
      assert.equal(position.y, Number(position.y.toFixed(6)));
    }
  });

  it("does not change the objects or the list it is given", () => {
    const input = Object.freeze([
      Object.freeze(objectAt("in", 56.70214, 68.09611)),
      Object.freeze(objectAt("out", 54.6059, 67.591)),
    ]);
    const { objects } = placeObjectsInFrame(input, wcs);
    assert.equal(objects[0], input[0]);
    assert.equal(input.length, 2);
    assert.equal(Object.prototype.hasOwnProperty.call(input[0], "position"), false);
  });

  it("returns nothing for an empty list", () => {
    assert.deepEqual(placeObjectsInFrame([], wcs), { objects: [], positions: [], outsideCount: 0 });
  });
});
