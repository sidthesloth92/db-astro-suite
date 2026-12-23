/**
 * Test worker that fails with an uncaught error instead of reporting.
 */

import { MeasurementError } from "../../models/errors.model.js";

throw new MeasurementError("synthetic failure inside the worker");
