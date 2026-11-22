import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Worker } from "node:worker_threads";
import { runWorkerOnce } from "./worker-runner.util.js";
import { settleWithin } from "./deadline.util.js";
import { MeasurementError } from "../models/errors.model.js";

/**
 * Location of a test worker script.
 *
 * @param {string} name - File name inside `src/test/fixtures`
 * @returns {URL}
 */
const fixture = (name) => new URL(`../test/fixtures/${name}`, import.meta.url);

/**
 * Starts a real worker thread and records when it has stopped.
 *
 * @param {string} name - Fixture file name
 * @param {unknown} [workerData]
 * @returns {{ create: () => Worker, exited: () => Promise<{ timedOut: boolean, value?: unknown[] }> }}
 */
function trackedWorker(name, workerData) {
  let exit;
  return {
    create: () => {
      const worker = new Worker(fixture(name), { workerData });
      // Not events.once(): that one rejects when the worker emits "error".
      exit = new Promise((resolve) => worker.on("exit", (code) => resolve([code])));
      return worker;
    },
    // Resolves once the thread is really gone; a leaked thread would time out here.
    exited: () => settleWithin(exit, 5000),
  };
}

/**
 * A stand-in for a worker that the test drives by hand.
 *
 * @returns {EventEmitter & { terminate: () => Promise<number>, terminateCalls: number }}
 */
function fakeWorker() {
  const worker = new EventEmitter();
  worker.terminateCalls = 0;
  worker.terminate = async () => {
    worker.terminateCalls += 1;
    return 1;
  };
  return worker;
}

describe("runWorkerOnce with real worker threads", () => {
  it("returns the result of the worker and stops the thread", async () => {
    const tracked = trackedWorker("echo.worker.js", { answer: 42 });
    const outcome = await runWorkerOnce(tracked.create, 5000);
    assert.deepEqual(outcome, { status: "done", result: { echoed: { answer: 42 } } });
    assert.equal((await tracked.exited()).timedOut, false, "the worker thread is still alive");
  });

  it("gives up on a worker that hangs and terminates its thread", async () => {
    const tracked = trackedWorker("hanging.worker.js");
    const startedAt = performance.now();
    const outcome = await runWorkerOnce(tracked.create, 300);
    const waited = performance.now() - startedAt;
    assert.deepEqual(outcome, { status: "timeout" });
    assert.ok(waited >= 290 && waited < 1500, `returned after ${waited} ms`);

    // The spinning thread must really be gone, not just abandoned.
    const exit = await tracked.exited();
    assert.equal(exit.timedOut, false, "the hung worker thread was not terminated");
  });

  it("reports an error thrown inside the worker", async () => {
    const tracked = trackedWorker("throwing.worker.js");
    const outcome = await runWorkerOnce(tracked.create, 5000);
    assert.equal(outcome.status, "error");
    assert.match(outcome.error.message, /synthetic failure inside the worker/);
    assert.equal((await tracked.exited()).timedOut, false);
  });

  it("reports a worker that exits without a result", async () => {
    const tracked = trackedWorker("silent-exit.worker.js");
    const outcome = await runWorkerOnce(tracked.create, 5000);
    assert.equal(outcome.status, "error");
    assert.ok(outcome.error instanceof MeasurementError);
    assert.match(outcome.error.message, /exited with code 3 before reporting/);
  });
});

describe("runWorkerOnce bookkeeping", () => {
  it("reports a worker that cannot be started", async () => {
    const outcome = await runWorkerOnce(() => {
      throw new MeasurementError("cannot clone the job");
    }, 1000);
    assert.equal(outcome.status, "error");
    assert.equal(outcome.error.message, "cannot clone the job");
  });

  it("settles once and terminates once, whatever the worker does afterwards", async () => {
    const worker = fakeWorker();
    const pending = runWorkerOnce(() => worker, 1000);
    worker.emit("message", "first");
    worker.emit("message", "second");
    worker.emit("error", new MeasurementError("too late"));
    worker.emit("exit", 1);
    assert.deepEqual(await pending, { status: "done", result: "first" });
    assert.equal(worker.terminateCalls, 1);
  });

  it("terminates the worker after an error too", async () => {
    const worker = fakeWorker();
    const pending = runWorkerOnce(() => worker, 1000);
    worker.emit("error", new MeasurementError("boom"));
    const outcome = await pending;
    assert.equal(outcome.status, "error");
    assert.equal(worker.terminateCalls, 1);
  });

  it("logs a termination that fails instead of throwing", async () => {
    const worker = fakeWorker();
    worker.terminate = async () => {
      throw new MeasurementError("terminate failed");
    };
    const warnings = [];
    const pending = runWorkerOnce(() => worker, 1000, {
      warn: (context, message) => warnings.push({ context, message }),
    });
    worker.emit("message", "ok");
    assert.deepEqual(await pending, { status: "done", result: "ok" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].context.err.message, "terminate failed");
  });
});
