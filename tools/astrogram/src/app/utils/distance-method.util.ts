import type { DistanceMethod } from '../models/annotation.models';
import { DISTANCE_METHOD_NOTES, ESTIMATED_DISTANCE_METHODS } from './distance-method.constants';

/** Whether a raw string is one of the distance methods the app knows. */
function isDistanceMethod(value: string): value is DistanceMethod {
  return Object.hasOwn(DISTANCE_METHOD_NOTES, value);
}

/**
 * Reads the distance method sent by the server. A missing value, or one the
 * app does not know, gives `undefined`: the distance is then shown as a plain
 * measured distance.
 *
 * @param raw The `distanceMethod` field of a solved object.
 */
export function parseDistanceMethod(raw: string | null | undefined): DistanceMethod | undefined {
  return raw != null && isDistanceMethod(raw) ? raw : undefined;
}

/**
 * Whether a distance is an estimate (from colours or a rough model) rather
 * than a measurement. Estimates are worded "about" and marked `~`.
 *
 * @param method How the distance is known, when the catalogue says.
 */
export function isEstimatedDistance(method: DistanceMethod | undefined): boolean {
  return method !== undefined && ESTIMATED_DISTANCE_METHODS.has(method);
}
