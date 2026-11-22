import type { AnnotationKind } from '../models/annotation-kind.model';
import type { GlobalAnnotationSettings } from '../models/annotation-settings.models';
import type { ImageAnnotation } from '../models/annotation.models';
import { isAnonymousStar } from './annotation-star.util';
import { shortenCoordinateDesignation } from './survey-designation.util';

/**
 * Resolves whether an annotation's text label is drawn. The one place the
 * show-label precedence lives:
 *
 * 1. the object's own override (`style.showLabel`),
 * 2. an anonymous field star is a bare mark unless field star labels are
 *    switched on: it is labelled only while it is the selected annotation,
 *    and only if labels are on globally,
 * 3. the global show-labels setting.
 *
 * Called without `isSelected` it answers "does this annotation show its label
 * when it is not selected", which is what the "Show label" switch reports.
 *
 * @param annotation The annotation to test.
 * @param kind The annotation's kind, from `classifyAnnotationKind`.
 * @param settings The global annotation settings holding the show-labels
 *   toggle and the field star labels toggle.
 * @param isSelected Tells whether the annotation is the selected one. Only
 *   called for a bare anonymous star that follows the global setting, so a
 *   caller inside a `computed()` tracks the selection only when the answer
 *   depends on it.
 */
export function resolveAnnotationShowLabel(
  annotation: ImageAnnotation,
  kind: AnnotationKind,
  settings: Pick<GlobalAnnotationSettings, 'showLabels' | 'showFieldStarLabels'>,
  isSelected: () => boolean = () => false,
): boolean {
  const override = annotation.style?.showLabel;
  if (override !== undefined) {
    return override;
  }
  const isGlobalOn = settings.showLabels ?? true;
  if (!settings.showFieldStarLabels && isAnonymousStar(annotation, kind)) {
    return isGlobalOn && isSelected();
  }
  return isGlobalOn;
}

/**
 * Text drawn as an annotation's label on the map (and so in the exported
 * image). A label the user chose is drawn in full. The catalogue label is
 * drawn as it is, except that a coordinate-style survey name is shortened
 * (`2MASX J14030580+5414503` becomes `2MASX J1403+5414`), since the full name
 * is too long for the map. The detail pane and the name chips keep the full
 * name.
 *
 * @param annotation The annotation to label.
 */
export function resolveAnnotationMapLabel(annotation: ImageAnnotation): string {
  return annotation.style?.customLabel || shortenCoordinateDesignation(annotation.label);
}
