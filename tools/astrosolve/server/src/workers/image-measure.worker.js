/**
 * Worker thread entry of the image measurement. It receives one job as
 * `workerData`, runs the numeric core and posts the result back; an error
 * surfaces on the parent's `error` event. One worker serves one solve, so the
 * heavy pixel work never blocks the event loop of the server and a runaway
 * job can be stopped by terminating the thread.
 */

import { parentPort, workerData } from "node:worker_threads";
import { runMeasureJob } from "../utils/image-measure.util.js";

parentPort.postMessage(runMeasureJob(workerData));
