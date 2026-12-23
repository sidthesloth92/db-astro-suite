/**
 * Places catalogue objects in the solved picture: projects each one with the
 * plate solution and leaves out those that are not in the picture.
 */

import {
  FRAME_MARGIN_FRACTION,
  POSITION_DECIMALS,
} from "../constants/frame-placement.constants.js";
import { skyToImageFraction } from "./wcs-projection.util.js";

/** @typedef {import("../models/solve.model.js").CatalogObject} CatalogObject */
/** @typedef {import("../models/wcs-solution.model.js").ImagePosition} ImagePosition */
/** @typedef {import("../models/wcs-solution.model.js").WcsSolution} WcsSolution */

/**
 * The objects of a solve that are in the picture, with their positions.
 *
 * @typedef {Object} FramePlacement
 * @property {CatalogObject[]} objects - Objects in the picture, in input order
 * @property {ImagePosition[]} positions - Position of each kept object, same order
 * @property {number} outsideCount - Objects left out because they are not in the picture
 */

/**
 * Rounds a number to a fixed count of decimals.
 *
 * @param {number} value
 * @param {number} decimals
 * @returns {number}
 */
function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Tells whether an object belongs to the picture: its centre lies inside the
 * image rectangle grown, on every side, by the larger of the object's own
 * radius and a small fraction of the image side.
 *
 * @param {ImagePosition} position - Centre of the object, as fractions of the image
 * @param {number | null | undefined} sizeArcmin - Angular size, when known
 * @param {WcsSolution} wcs
 * @returns {boolean}
 */
export function isInFrame(position, sizeArcmin, wcs) {
  const radiusPx =
    Number.isFinite(sizeArcmin) && sizeArcmin > 0
      ? (sizeArcmin * 60) / 2 / wcs.arcsecPerPixel
      : 0;
  const marginX = Math.max(radiusPx / wcs.imageWidth, FRAME_MARGIN_FRACTION);
  const marginY = Math.max(radiusPx / wcs.imageHeight, FRAME_MARGIN_FRACTION);
  return (
    position.x >= -marginX &&
    position.x <= 1 + marginX &&
    position.y >= -marginY &&
    position.y <= 1 + marginY
  );
}

/**
 * Projects every object onto the solved picture and keeps those that are in
 * it (see {@link isInFrame}). A large object whose centre is off the picture
 * but whose disc overlaps it is kept; an object that cannot be projected is
 * left out.
 *
 * @param {ReadonlyArray<CatalogObject>} objects - Objects found in the search circle
 * @param {WcsSolution} wcs - Plate solution of the picture
 * @returns {FramePlacement}
 */
export function placeObjectsInFrame(objects, wcs) {
  const kept = [];
  const positions = [];
  for (const object of objects) {
    const exact = skyToImageFraction(wcs, object.ra, object.dec);
    if (!exact || !isInFrame(exact, object.sizeArcmin, wcs)) continue;
    kept.push(object);
    positions.push({
      x: roundTo(exact.x, POSITION_DECIMALS),
      y: roundTo(exact.y, POSITION_DECIMALS),
    });
  }
  return {
    objects: kept,
    positions,
    outsideCount: objects.length - kept.length,
  };
}
