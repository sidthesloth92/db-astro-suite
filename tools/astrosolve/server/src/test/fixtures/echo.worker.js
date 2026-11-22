/**
 * Test worker that reports its `workerData` back, unchanged.
 */

import { parentPort, workerData } from "node:worker_threads";

parentPort.postMessage({ echoed: workerData });
