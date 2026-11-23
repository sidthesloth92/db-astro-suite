import type { AnnotationKindStyle, AnnotationKindStyles } from './annotation-kind.model';

/**
 * Where a label style's starting colours come from: two theme tokens for the
 * global ring and text colour, and whether each object type then takes its
 * own palette colour (Signal, Tag) or the same colour as everything else
 * (Minimal, Atlas, Callout).
 */
export interface AnnotationStyleColorScheme {
  /** Token of the global ring colour (custom circles, and every type when not by type). */
  readonly ringToken: string;
  /** Token of the global label colour. */
  readonly textToken: string;
  /** True when each object type takes its own palette colour. */
  readonly isByType: boolean;
}

/** The colours a label style starts with: written into the colour settings when it is picked. */
export interface AnnotationStyleColors {
  /** Global ring and label colour, as plain `#rrggbb`. */
  readonly global: AnnotationKindStyle;
  /** Ring and label colour of every object type, as plain `#rrggbb`. */
  readonly kindStyles: AnnotationKindStyles;
}
