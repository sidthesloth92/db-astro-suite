/**
 * How important an annotation is in the picture, which picks the size of its
 * label: the main `target` (largest), a `notable` object (normal size), or a
 * `faint` one (smallest and slightly dimmer).
 */
export type AnnotationLabelTier = 'target' | 'notable' | 'faint';
