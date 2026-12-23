import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { medianInPlace, percentile } from "./order-statistics.util.js";
import { createSeededRandom } from "./seeded-random.util.js";

/**
 * Median by a full sort, the reference the selection is checked against.
 *
 * @param {number[]} values
 * @returns {number}
 */
function sortedMedian(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

describe("medianInPlace", () => {
  it("returns the middle value of an odd count", () => {
    assert.equal(medianInPlace(Float32Array.from([5, 1, 4, 2, 3])), 3);
  });

  it("returns the mean of the two middle values of an even count", () => {
    assert.equal(medianInPlace(Float32Array.from([4, 1, 3, 2])), 2.5);
  });

  it("uses only the leading values when a length is given", () => {
    assert.equal(medianInPlace(Float32Array.from([9, 7, 8, 100, 200, 300]), 3), 8);
  });

  it("returns null when there is no value", () => {
    assert.equal(medianInPlace(new Float32Array(0)), null);
    assert.equal(medianInPlace(Float32Array.from([1, 2, 3]), 0), null);
  });

  it("handles a single value and all-equal values", () => {
    assert.equal(medianInPlace(Float32Array.from([7])), 7);
    assert.equal(medianInPlace(new Float32Array(1001).fill(12)), 12);
    assert.equal(medianInPlace(new Float32Array(1000).fill(12)), 12);
  });

  it("matches a full sort on random data of many sizes, including heavy ties", () => {
    const random = createSeededRandom(7);
    for (const length of [1, 2, 3, 4, 5, 10, 11, 100, 101, 999, 1000, 4057]) {
      // Continuous values, then values quantised like 8-bit pixels (many ties).
      for (const levels of [0, 5, 255]) {
        const values = Array.from({ length }, () => {
          const value = random() * 255;
          return Math.fround(levels ? Math.round((value / 255) * levels) : value);
        });
        const got = medianInPlace(Float32Array.from(values));
        assert.equal(got, sortedMedian(values), `length ${length}, levels ${levels}`);
      }
    }
  });
});

describe("percentile", () => {
  it("interpolates linearly between the nearest ranks", () => {
    assert.equal(percentile([1, 2, 3, 4, 5], 50), 3);
    assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
    // numpy.percentile([10, 20, 30, 40], 99) is 39.7
    assert.ok(Math.abs(percentile([40, 10, 30, 20], 99) - 39.7) < 1e-9);
    assert.equal(percentile([10, 20, 30, 40], 0), 10);
    assert.equal(percentile([10, 20, 30, 40], 100), 40);
  });

  it("leaves its input untouched", () => {
    const values = Float64Array.from([3, 1, 2]);
    percentile(values, 99);
    assert.deepEqual([...values], [3, 1, 2]);
  });

  it("returns the only value of a single-value input and null for none", () => {
    assert.equal(percentile([4.2], 99), 4.2);
    assert.equal(percentile([], 99), null);
  });
});
