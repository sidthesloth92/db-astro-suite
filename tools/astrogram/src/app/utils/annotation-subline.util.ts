import { formatNumber } from '@angular/common';
import type { DistanceMethod } from '../models/annotation.models';
import { isEstimatedDistance } from './distance-method.util';
import { MAGNITUDE_PREFIX } from './annotation-label.constants';
import { formatLightYears } from './format-distance.util';

/**
 * A magnitude alone, with one decimal place ("14.2"), for a place that names
 * it already (the Magnitude stat of a Signal card).
 *
 * @param magnitude The apparent magnitude.
 */
export function formatMagnitudeValue(magnitude: number): string {
  return formatNumber(magnitude, 'en-US', '1.1-1');
}

/**
 * Magnitude as drawn under a map label: one decimal place after a `mag `
 * prefix, so it never reads as a second distance ("mag 14.2"). The band is
 * left to the detail pane.
 *
 * @param magnitude The apparent magnitude.
 */
export function formatMagnitudeSubline(magnitude: number): string {
  return `${MAGNITUDE_PREFIX}${formatMagnitudeValue(magnitude)}`;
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
