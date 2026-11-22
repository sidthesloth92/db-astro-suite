import type { DistanceMethod } from '../models/annotation.models';

/**
 * How each distance method is worded after a distance, as in
 * "23.1 million light-years from its redshift". Its keys are also the list of
 * methods the app knows.
 */
export const DISTANCE_METHOD_NOTES: Readonly<Record<DistanceMethod, string>> = {
  parallax: 'from its parallax',
  redshift: 'from its redshift',
  'standard-candle': 'measured directly',
  literature: 'from published measurements',
  'photometric-redshift': 'estimated from its colours',
  estimated: 'estimated',
};

/** Methods that give an estimate rather than a measurement. */
export const ESTIMATED_DISTANCE_METHODS: ReadonlySet<DistanceMethod> = new Set<DistanceMethod>([
  'photometric-redshift',
  'estimated',
]);
