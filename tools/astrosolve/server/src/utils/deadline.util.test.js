import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { settleWithin } from "./deadline.util.js";
import { MeasurementError } from "../models/errors.model.js";

describe("settleWithin", () => {
  it("returns the value of a promise that settles in time", async () => {
    assert.deepEqual(await settleWithin(Promise.resolve(42), 1000), { timedOut: false, value: 42 });
    assert.deepEqual(await settleWithin(delay(20, "late but fine"), 1000), {
      timedOut: false,
      value: "late but fine",
    });
  });

  it("reports a timeout when the promise takes longer than the limit", async () => {
    const startedAt = performance.now();
    const outcome = await settleWithin(delay(2000, "too late", { ref: false }), 50);
    assert.deepEqual(outcome, { timedOut: true });
    assert.ok(performance.now() - startedAt < 1000);
  });

  it("times out at once for a limit that has already passed", async () => {
    assert.deepEqual(await settleWithin(new Promise(() => {}), -5), { timedOut: true });
  });

  it("rejects when the promise rejects in time", async () => {
    await assert.rejects(
      settleWithin(Promise.reject(new MeasurementError("broken")), 1000),
      { name: "MeasurementError", message: "broken" },
    );
  });

  it("ignores a rejection that arrives after the timeout", async () => {
    let rejectLate;
    const late = new Promise((_, reject) => {
      rejectLate = reject;
    });
    assert.deepEqual(await settleWithin(late, 10), { timedOut: true });
    rejectLate(new MeasurementError("nobody is waiting any more"));
    // An unhandled rejection would fail the test run; give it time to surface.
    await delay(20);
  });
});
