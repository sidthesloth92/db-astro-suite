/**
 * How the server's faint-object check ended for one picture. Only `'measured'`
 * means the check ran and its verdicts can be trusted.
 */
export type MeasurementStatus = 'measured' | 'skipped' | 'failed' | 'timeout' | 'disabled';

/**
 * Outcome of the server measuring the uploaded picture to see which small
 * galaxies and quasars really show in it.
 */
export interface MeasurementSummary {
  /** How the check ended. */
  status: MeasurementStatus;
  /** Time the check took, in milliseconds. */
  durationMs: number;
  /** Number of objects the check measured. */
  measured: number;
  /** Number of measured objects found to show in the picture. */
  confirmed: number;
}
