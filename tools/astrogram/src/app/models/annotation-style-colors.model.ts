import type { AnnotationKindStyle, AnnotationKindStyles } from './annotation-kind.model';

/**
 * Where a label style's global colours come from: two theme tokens for the
 * global ring and text colour. Object types take their own palette colours.
 */
export interface AnnotationStyleColorScheme {
  /** Token of the global ring colour (custom circles, and every type after "Use one color"). */
  readonly ringToken: string;
  /** Token of the global label colour. */
  readonly textToken: string;
}

/** The colours a label style starts with: written into the colour settings when it is picked. */
export interface AnnotationStyleColors {
  /** Global ring and label colour, as plain `#rrggbb`. */
  readonly global: AnnotationKindStyle;
  /** Ring and label colour of every object type, as plain `#rrggbb`. */
  readonly kindStyles: AnnotationKindStyles;
}
