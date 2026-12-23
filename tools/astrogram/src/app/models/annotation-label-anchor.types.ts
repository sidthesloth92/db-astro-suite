/**
 * Where a label sits relative to its marker. The stacked styles (Minimal,
 * Atlas, Signal, Tag) use all eight: centred below or above, beside the
 * marker, or below and above slid half a label to one side. Callout uses the
 * four diagonals, the direction its leader leaves the ring in.
 */
export type AnnotationLabelAnchor =
  | 'below'
  | 'above'
  | 'right'
  | 'left'
  | 'below-right'
  | 'below-left'
  | 'above-right'
  | 'above-left';
