import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planMagnitudeAndDistanceFill } from "./row-fill.util.js";

const EMPTY = Object.freeze({ magnitude: null, magBand: null, distanceLy: null, distanceMethod: null, flags: null });
const HARRIS_M13 = Object.freeze({ magnitude: 5.78, magBand: "V", distanceLy: 25_114, distanceMethod: "standard-candle" });

describe("planMagnitudeAndDistanceFill", () => {
  it("fills a missing magnitude with its band and a missing distance with its method and the fill flag", () => {
    assert.deepEqual(planMagnitudeAndDistanceFill(EMPTY, HARRIS_M13), {
      magnitude: 5.78,
      magBand: "V",
      distanceLy: 25_114,
      distanceMethod: "standard-candle",
      flags: 2,
    });
  });

  it("never replaces a magnitude or a distance the row has", () => {
    const target = { ...EMPTY, magnitude: 5.8, distanceLy: 23_000 };
    assert.equal(planMagnitudeAndDistanceFill(target, HARRIS_M13), null);
    assert.deepEqual(planMagnitudeAndDistanceFill({ ...EMPTY, magnitude: 5.8 }, HARRIS_M13), {
      distanceLy: 25_114,
      distanceMethod: "standard-candle",
      flags: 2,
    });
    assert.deepEqual(planMagnitudeAndDistanceFill({ ...EMPTY, distanceLy: 23_000 }, HARRIS_M13), {
      magnitude: 5.78,
      magBand: "V",
    });
  });

  it("keeps the flags the row already has", () => {
    assert.equal(planMagnitudeAndDistanceFill({ ...EMPTY, flags: 1 }, HARRIS_M13).flags, 3);
  });

  it("fills nothing the source does not have", () => {
    assert.equal(planMagnitudeAndDistanceFill(EMPTY, { magnitude: null, distanceLy: null }), null);
    assert.deepEqual(planMagnitudeAndDistanceFill(EMPTY, { magnitude: 9.1 }), { magnitude: 9.1, magBand: null });
  });
});
