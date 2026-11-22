import { formatNumber } from '@angular/common';
import type { DistanceMethod } from '../models/annotation.models';
import { isEstimatedDistance } from './distance-method.util';
import { formatLightYears } from './format-distance.util';

/**
 * Magnitude as drawn under a map label: one decimal place, followed by its
 * photometric band when the catalogue gives one ("14.2 B").
 *
 * @param magnitude The apparent magnitude.
 * @param band The band it was measured in, when known.
 */
export function formatMagnitudeSubline(magnitude: number, band?: string): string {
  const value = formatNumber(magnitude, 'en-US', '1.1-1');
  return band ? `${value} ${band}` : value;
}

/**
 * Distance as drawn under a map label: the compact light-year form, marked
 * with a leading `~` when it is an estimate rather than a measurement
 * ("~2.1 Bly"). Empty when the distance is unknown.
 *
 * @param distanceLy Distance in light-years.
 * @param method How the distance is known, when the catalogue says.
 */
export function formatDistanceSubline(
  distanceLy: number | null | undefined,
  method?: DistanceMethod,
): string {
  const text = formatLightYears(distanceLy);
  return text && isEstimatedDistance(method) ? `~${text}` : text;
}
