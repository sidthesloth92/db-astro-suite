/** Which fact of a catalogue object a row of the detail pane shows. */
export type AnnotationFactId =
  | 'magnitude'
  | 'distance'
  | 'size'
  | 'morphology'
  | 'redshift'
  | 'detection';

/**
 * One read-only row of the facts list in the detail pane: what is known about
 * the selected catalogue object, or why it is not known.
 */
export interface AnnotationFact {
  /** Which fact this is. Unique within one object's list. */
  id: AnnotationFactId;
  /** Row heading, for example "Magnitude". */
  label: string;
  /** The value, or the wording used when it is missing ("Not available"). */
  value: string;
  /** Short qualifier shown in brackets after the value: how a distance is known. */
  note?: string;
  /** Why the value is missing, in one sentence. Set only when it is missing. */
  reason?: string;
}
