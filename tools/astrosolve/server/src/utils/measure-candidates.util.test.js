import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { selectMeasureCandidates } from "./measure-candidates.util.js";
import { CatalogObject } from "../models/solve.model.js";

/**
 * A catalogue object of a given type.
 *
 * @param {string} type
 * @param {{ magnitude?: number | null, sizeArcmin?: number | null }} [fields]
 * @returns {CatalogObject}
 */
function objectOf(type, { magnitude = null, sizeArcmin = null } = {}) {
  return new CatalogObject("x", type, 10, 20, magnitude, "local", "c", "x", null, sizeArcmin);
}

describe("selectMeasureCandidates", () => {
  it("masks stars that have a magnitude", () => {
    const objects = [
      objectOf("Star", { magnitude: 12.5 }),
      objectOf("*", { magnitude: 9 }),
      objectOf("Star", { magnitude: null }),
    ];
    const positions = [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }, { x: 0.5, y: 0.6 }];
    const { stars, targets, targetIndexes } = selectMeasureCandidates(objects, positions);
    assert.deepEqual([...stars], [0.1, 0.2, 12.5, 0.3, 0.4, 9]);
    assert.equal(targets.length, 0);
    assert.deepEqual(targetIndexes, []);
  });

  it("measures galaxies and quasars and remembers which object each one is", () => {
    const objects = [
      objectOf("Star", { magnitude: 12.5 }),
      objectOf("G", { sizeArcmin: 0.6 }),
      objectOf("HII", { sizeArcmin: 3 }),
      objectOf("QSO"),
      objectOf("GPair", { sizeArcmin: 1.1 }),
    ];
    const positions = objects.map((_, index) => ({ x: index / 10, y: 0.5 }));
    const { targets, targetIndexes } = selectMeasureCandidates(objects, positions);
    assert.deepEqual(targetIndexes, [1, 3, 4]);
    // Four numbers per target: x, y, size and the trait bits (1 = quasar).
    assert.deepEqual([...targets.slice(0, 4)], [0.1, 0.5, 0.6, 0]);
    assert.deepEqual([...targets.slice(4, 6)], [0.3, 0.5]);
    assert.ok(Number.isNaN(targets[6]), "a quasar has no size");
    assert.equal(targets[7], 1);
    assert.deepEqual([...targets.slice(8, 12)], [0.4, 0.5, 1.1, 0]);
  });

  it("leaves nebulae, clusters and unknown types alone", () => {
    const objects = ["HII", "PN", "SNR", "OpC", "GlC", "DNe", "Dup", "Other", null].map((type) =>
      objectOf(type, { magnitude: 8, sizeArcmin: 0.5 }),
    );
    const positions = objects.map(() => ({ x: 0.5, y: 0.5 }));
    const { stars, targets, targetIndexes } = selectMeasureCandidates(objects, positions);
    assert.equal(stars.length, 0);
    assert.equal(targets.length, 0);
    assert.deepEqual(targetIndexes, []);
  });

  it("treats a missing or zero size as unknown", () => {
    const objects = [objectOf("G", { sizeArcmin: 0 }), objectOf("G", { sizeArcmin: undefined })];
    const { targets } = selectMeasureCandidates(objects, [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }]);
    assert.ok(Number.isNaN(targets[2]));
    assert.ok(Number.isNaN(targets[6]));
  });

  it("skips an object without a position", () => {
    const objects = [objectOf("G"), objectOf("Star", { magnitude: 10 }), objectOf("G")];
    const { stars, targetIndexes } = selectMeasureCandidates(objects, [null, null, { x: 0.2, y: 0.3 }]);
    assert.equal(stars.length, 0);
    assert.deepEqual(targetIndexes, [2]);
  });
});
