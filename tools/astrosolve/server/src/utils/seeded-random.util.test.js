import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSeededRandom } from "./seeded-random.util.js";

/**
 * Draws the first `count` numbers of a generator.
 *
 * @param {() => number} random
 * @param {number} count
 * @returns {number[]}
 */
function draw(random, count) {
  return Array.from({ length: count }, () => random());
}

describe("createSeededRandom", () => {
  it("gives the same sequence for the same seed", () => {
    assert.deepEqual(draw(createSeededRandom(42), 50), draw(createSeededRandom(42), 50));
  });

  it("gives a different sequence for a different seed", () => {
    assert.notDeepEqual(draw(createSeededRandom(1), 10), draw(createSeededRandom(2), 10));
  });

  it("stays inside [0, 1) and spreads evenly", () => {
    const values = draw(createSeededRandom(2026), 20_000);
    assert.ok(values.every((value) => value >= 0 && value < 1));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    assert.ok(Math.abs(mean - 0.5) < 0.01, String(mean));
    // Ten equal bins of 2,000 expected values each.
    const bins = new Array(10).fill(0);
    for (const value of values) bins[Math.floor(value * 10)] += 1;
    assert.ok(bins.every((count) => count > 1800 && count < 2200), bins.join(","));
  });

  it("keeps two generators independent of each other", () => {
    const first = createSeededRandom(5);
    const second = createSeededRandom(5);
    first();
    first();
    assert.deepEqual(draw(second, 3), draw(createSeededRandom(5), 3));
  });
});
