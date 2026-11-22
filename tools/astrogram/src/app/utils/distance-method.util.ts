import type { DistanceMethod } from '../models/annotation.models';
import { DISTANCE_METHOD_NOTES, ESTIMATED_DISTANCE_METHODS } from './distance-method.constants';
import { formatLightYearsLong } from './format-distance.util';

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

/**
 * A distance in full words, as it reads in a sentence: "23.1 million
 * light-years" for a measurement, "about 2.1 billion light-years" for an
 * estimate. Empty when the distance is unknown.
 *
 * @param distanceLy Distance in light-years.
 * @param method How the distance is known, when the catalogue says.
 */
export function describeDistance(
  distanceLy: number | null | undefined,
  method?: DistanceMethod,
): string {
  const text = formatLightYearsLong(distanceLy);
  return text && isEstimatedDistance(method) ? `about ${text}` : text;
}

/**
 * How a distance is known, worded to follow it ("from its redshift"). Empty
 * when no method is recorded: the distance then stands on its own.
 *
 * @param method How the distance is known, when the catalogue says.
 */
export function describeDistanceMethod(method: DistanceMethod | undefined): string {
  return method === undefined ? '' : DISTANCE_METHOD_NOTES[method];
}
