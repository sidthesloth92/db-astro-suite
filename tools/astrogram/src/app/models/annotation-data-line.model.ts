/**
 * The data drawn under an annotation's name: its distance and magnitude, each
 * null when it is switched off or unknown. Built once per change, so the
 * templates only read strings.
 */
export interface AnnotationDataLine {
  /** Distance as drawn ("~2.1 Bly"), or null. */
  readonly distance: string | null;
  /** Magnitude as drawn ("mag 14.2"), or null. */
  readonly magnitude: string | null;
  /** Magnitude value alone ("14.2"), for a stat that names it already; null with `magnitude`. */
  readonly magnitudeValue: string | null;
  /** The whole line: distance first, then magnitude, joined by " · ". */
  readonly text: string;
}
