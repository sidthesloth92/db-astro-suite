/**
 * Runs one job on a worker thread with a hard time limit.
 */

import { MeasurementError } from "../models/errors.model.js";

/** @typedef {import("node:worker_threads").Worker} Worker */

/**
 * How a worker run ended. Exactly one of the three shapes.
 *
 * @template T
 * @typedef {{ status: "done", result: T } | { status: "timeout" } | { status: "error", error: Error }} WorkerRunOutcome
 */

/**
 * Starts a worker, waits for its first message and stops it. The thread is
 * terminated on every path (result, error, early exit, time limit), so a job
 * that hangs can neither outlive its time limit nor leak a thread. Never
 * rejects: a failure is reported in the outcome.
 *
 * @template T
 * @param {() => Worker} createWorker - Starts the worker for this job
 * @param {number} timeoutMs - Time limit in milliseconds
 * @param {{ warn: Function }} [log] - Logger for a failed termination
 * @returns {Promise<WorkerRunOutcome<T>>}
 */
export function runWorkerOnce(createWorker, timeoutMs, log) {
  return new Promise((resolve) => {
    let worker;
    try {
      worker = createWorker();
    } catch (error) {
      resolve({ status: "error", error });
      return;
    }

    let settled = false;
    let timer = null;
    const settle = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // terminate() interrupts running JavaScript, including a tight loop.
      // It is not awaited: the caller must not wait on a thread it gave up on.
      worker.terminate().catch((error) => {
        log?.warn({ err: error }, "Failed to terminate a worker thread");
      });
      resolve(outcome);
    };

    timer = setTimeout(() => settle({ status: "timeout" }), Math.max(0, timeoutMs));
    worker.once("message", (result) => settle({ status: "done", result }));
    worker.once("error", (error) => settle({ status: "error", error }));
    worker.once("messageerror", (error) => settle({ status: "error", error }));
    worker.once("exit", (code) =>
      settle({
        status: "error",
        error: new MeasurementError(`Worker exited with code ${code} before reporting a result.`),
      }),
    );
  });
}
