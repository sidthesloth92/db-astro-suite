import type { AnnotationKind, StarClass } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import { classifyAnnotationKind } from './annotation-kind.util';
import { ANONYMOUS_STAR_RADIUS_SCALE } from './annotation-star.constants';

/**
 * Which Stars toggle governs a star: Henry Draper catalogued (`'hd'`),
 * properly named (`'named'`), or an anonymous survey star such as Gaia
 * (`'field'`). The single definition behind both the Named Stars / HD Stars /
 * Field Stars toggles and the small-mark rendering of field stars.
 *
 * Only meaningful for an annotation whose kind is `'star'`.
 */
export function classifyStar(annotation: ImageAnnotation): StarClass {
  const catalog = (annotation.catalog ?? '').toUpperCase();
  const name = (annotation.name ?? '').toUpperCase();
  const label = (annotation.label ?? '').toUpperCase();
  if (catalog === 'HD' || name.startsWith('HD ') || label.startsWith('HD ')) {
    return 'hd';
  }
  return annotation.commonName ? 'named' : 'field';
}

/**
 * Whether an annotation is an anonymous field star: a star that is neither
 * named nor HD catalogued. These render as small marks, unlabelled unless
 * field star labels are switched on.
 *
 * @param annotation The annotation to test.
 * @param kind Its kind, when the caller has already classified it.
 */
export function isAnonymousStar(
  annotation: ImageAnnotation,
  kind: AnnotationKind = classifyAnnotationKind(annotation),
): boolean {
  return kind === 'star' && classifyStar(annotation) === 'field';
}

/**
 * Ring radius of an annotation in image pixels: its own size override, else
 * its catalogue radius, drawn smaller for an anonymous field star.
 *
 * @param annotation The annotation to size.
 * @param kind Its kind, when the caller has already classified it.
 */
export function resolveAnnotationRadius(
  annotation: ImageAnnotation,
  kind: AnnotationKind = classifyAnnotationKind(annotation),
): number {
  const override = annotation.style?.radiusOverride;
  if (override !== undefined) {
    return override;
  }
  return isAnonymousStar(annotation, kind)
    ? annotation.radiusDb * ANONYMOUS_STAR_RADIUS_SCALE
    : annotation.radiusDb;
}
