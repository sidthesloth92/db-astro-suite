import type { ColoredAnnotationKind } from './annotation-kind.model';
import type { BooleanAnnotationFilterKey } from './card-data.model';

/** One checkbox tile of the Filters panel. */
export interface AnnotationFilterTile {
  /** The filter the checkbox toggles. */
  readonly filter: BooleanAnnotationFilterKey;
  /** Tile text, e.g. "Galaxies". */
  readonly label: string;
  /** Tooltip of the checkbox. */
  readonly tooltip: string;
}

/** A tile of the "Object types" section: a type's checkbox and its colour swatch. */
export interface AnnotationTypeFilterTile extends AnnotationFilterTile {
  /** The kind whose colour the swatch shows and edits. */
  readonly kind: ColoredAnnotationKind;
  /** Accessible name of the swatch, e.g. "Color for galaxies". */
  readonly swatchLabel: string;
  /** Tooltip of the swatch. */
  readonly swatchTooltip: string;
}
