/**
 * Decides what the image measurement does with each object of a solve: stars
 * with a magnitude are masked, galaxies and quasars are measured, globular
 * clusters are passed on (a galaxy candidate inside one is held to extended
 * light), and everything else is left alone.
 */

import {
  GLOBULAR_CLUSTER,
  MASKED_KIND,
  MEASURED_KINDS,
  TARGET_TRAIT,
} from "../constants/image-measure.constants.js";
import { CATALOG_FLAG } from "../constants/catalog.constants.js";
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
 *   (NaN when unknown) and TARGET_TRAIT bits per object to measure
 * @property {number[]} targetIndexes - For each target, the index of its
 *   object in the list that was handed in
 * @property {Float64Array} globulars - x fraction, y fraction, size in
 *   arcminutes per globular cluster with a known size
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
  const globulars = [];
  objects.forEach((object, index) => {
    const position = positions[index];
    if (!position) return;
    const hasSize = Number.isFinite(object.sizeArcmin) && object.sizeArcmin > 0;
    if (GLOBULAR_CLUSTER.TYPES.includes(object.type) && hasSize) {
      globulars.push(position.x, position.y, object.sizeArcmin);
    }
    const kind = classifyType(object.type);
    if (kind === MASKED_KIND) {
      if (Number.isFinite(object.magnitude)) {
        stars.push(position.x, position.y, object.magnitude);
      }
      return;
    }
    if (MEASURED_KINDS.includes(kind)) {
      let traits = 0;
      if (kind === "quasars") traits |= TARGET_TRAIT.QUASAR;
      if ((object.flags ?? 0) & CATALOG_FLAG.UNVERIFIED) traits |= TARGET_TRAIT.UNVERIFIED;
      targets.push(position.x, position.y, hasSize ? object.sizeArcmin : NaN, traits);
      targetIndexes.push(index);
    }
  });
  return {
    stars: Float64Array.from(stars),
    targets: Float64Array.from(targets),
    targetIndexes,
    globulars: Float64Array.from(globulars),
  };
}
