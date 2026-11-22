/**
 * Decides what the image measurement does with each object of a solve: stars
 * with a magnitude are masked, galaxies and quasars are measured, and
 * everything else is left alone.
 */

import {
  MASKED_KIND,
  MEASURED_KINDS,
} from "../constants/image-measure.constants.js";
import { classifyType } from "./object-classifier.util.js";

/** @typedef {import("../models/solve.model.js").CatalogObject} CatalogObject */
/** @typedef {import("../models/wcs-solution.model.js").ImagePosition} ImagePosition */

/**
 * The stars to mask and the objects to measure, in the compact form the
 * measurement job carries (three numbers per entry).
 *
 * @typedef {Object} MeasureCandidates
 * @property {Float64Array} stars - x fraction, y fraction, magnitude per star
 * @property {Float64Array} targets - x fraction, y fraction, size in arcminutes
 *   (NaN when unknown) per object to measure
 * @property {number[]} targetIndexes - For each target, the index of its
 *   object in the list that was handed in
 */

/**
 * Sorts the objects of a solve into stars to mask and objects to measure.
 * An object without a position takes part in neither.
 *
 * @param {ReadonlyArray<CatalogObject>} objects
 * @param {ReadonlyArray<ImagePosition | null>} positions - Position of each
 *   object in the picture, same order as `objects`
 * @returns {MeasureCandidates}
 */
export function selectMeasureCandidates(objects, positions) {
  const stars = [];
  const targets = [];
  const targetIndexes = [];
  objects.forEach((object, index) => {
    const position = positions[index];
    if (!position) return;
    const kind = classifyType(object.type);
    if (kind === MASKED_KIND) {
      if (Number.isFinite(object.magnitude)) {
        stars.push(position.x, position.y, object.magnitude);
      }
      return;
    }
    if (MEASURED_KINDS.includes(kind)) {
      const hasSize = Number.isFinite(object.sizeArcmin) && object.sizeArcmin > 0;
      targets.push(position.x, position.y, hasSize ? object.sizeArcmin : NaN);
      targetIndexes.push(index);
    }
  });
  return {
    stars: Float64Array.from(stars),
    targets: Float64Array.from(targets),
    targetIndexes,
  };
}
