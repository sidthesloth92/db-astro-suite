import type { AnnotationColorField, AnnotationKind } from '../models/annotation-kind.model';
import type { AnnotationStyle } from '../models/annotation-settings.models';
import type { StellarMapData } from '../models/card-data.model';

/**
 * Resolves the ring or label colour of an annotation. The one place the
 * colour precedence lives:
 *
 * 1. the object's own override (`style.color` / `style.labelColor`),
 * 2. the colour of its kind (galaxy, nebula, star and so on),
 * 3. the global annotation colour.
 *
 * Kind `'other'` (custom circles and unclassified objects) has no kind colour
 * and goes straight from the override to the global colour.
 *
 * @param field Which colour to resolve: the ring (`color`) or the text (`labelColor`).
 * @param style The annotation's own style overrides, if it has any.
 * @param kind The annotation's kind, from `classifyAnnotationKind`.
 * @param source The map document slice holding the kind and global colours.
 */
export function resolveAnnotationColor(
  field: AnnotationColorField,
  style: AnnotationStyle | undefined,
  kind: AnnotationKind,
  source: Pick<StellarMapData, 'kindStyles' | 'globalAnnotationSettings'>,
): string {
  const own = style?.[field];
  if (own !== undefined) {
    return own;
  }
  if (kind !== 'other') {
    return source.kindStyles[kind][field];
  }
  return source.globalAnnotationSettings[field];
}
