/**
 * Annotation kinds: the astronomical type of a catalogue object, shared by
 * the filter panel, the colour legend and the map renderer.
 */

/** Astronomical kind of an annotation. `'other'` covers custom circles and unclassified objects. */
export type AnnotationKind =
  | 'galaxy'
  | 'open-cluster'
  | 'globular-cluster'
  | 'planetary-nebula'
  | 'nebula'
  | 'supernova-remnant'
  | 'quasar'
  | 'star'
  | 'galaxy-cluster'
  | 'other';

/** Kinds that carry their own colour. `'other'` has none and uses the global colour. */
export type ColoredAnnotationKind = Exclude<AnnotationKind, 'other'>;

/** The two colour fields of an annotation: the ring (`color`) and the text (`labelColor`). */
export type AnnotationColorField = 'color' | 'labelColor';

/** Ring and label colour shared by every annotation of one kind, as plain `#rrggbb`. */
export interface AnnotationKindStyle {
  /** Ring colour. */
  color: string;
  /** Label text colour. */
  labelColor: string;
}

/** Colour of every coloured kind. Always complete: one entry per kind. */
export type AnnotationKindStyles = Record<ColoredAnnotationKind, AnnotationKindStyle>;

/** Display names of a kind, for legends and actions. */
export interface AnnotationKindLabel {
  /** Capitalised singular, e.g. "Galaxy". */
  singular: string;
  /** Lower-case plural for use mid-sentence, e.g. "galaxies". */
  plural: string;
}

/** How a star is identified, matching the three toggles of the Stars section. */
export type StarClass = 'named' | 'hd' | 'field';
