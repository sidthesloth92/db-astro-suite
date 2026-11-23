import type { AnnotationDataLine } from './annotation-data-line.model';
import type { AnnotationGlyphPath } from './annotation-glyph.model';
import type { AnnotationLabelStyle } from './annotation-label-style.types';
import type { AnnotationLabelTier } from './annotation-label-tier.types';

/** Small type icon drawn inside a Signal card or a Tag pill. */
export interface AnnotationLabelIcon {
  /** SVG `viewBox` of the icon, centred on the symbol. */
  readonly viewBox: string;
  /** The symbol's paths. */
  readonly paths: readonly AnnotationGlyphPath[];
}

/** How the lines of a label line up: under or over the marker, or beside it. */
export type AnnotationLabelAlign = 'start' | 'center' | 'end';

/**
 * Render-ready content of one annotation label, read by the label component.
 * Where the label sits and its size, colour and opacity are set on the label
 * element by the map (see `AnnotationMarkerView.labelStyle`).
 */
export interface AnnotationLabelView {
  /** The label style it is drawn in. */
  readonly style: AnnotationLabelStyle;
  /** Its importance, which picks the size and, for a target, the layout. */
  readonly tier: AnnotationLabelTier;
  /** The name, as drawn on the map. */
  readonly name: string;
  /** Kind of object in words ("Spiral galaxy"), drawn only for a target in Atlas and Signal. */
  readonly subtitle: string | null;
  /** Distance and magnitude under the name, or null when neither is drawn. */
  readonly dataLine: AnnotationDataLine | null;
  /** Type icon for Signal and Tag, or null (other styles, custom circles, unknown types). */
  readonly icon: AnnotationLabelIcon | null;
  /** The marker colour, as plain hex: Signal icon and separator, Tag block, Callout shelf. */
  readonly accent: string;
  /** The Callout shelf colour: the marker colour at 85% opacity, as `#rrggbbaa`. */
  readonly shelfColor: string;
  /** True when the Tag block is too dark for dark ink, so its text is drawn light. */
  readonly isAccentDark: boolean;
  /** How the label's lines line up. */
  readonly align: AnnotationLabelAlign;
}
