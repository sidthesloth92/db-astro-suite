import type { ImageAnnotation } from '../models/annotation.models';
import { resolveAnnotationMapLabel } from './annotation-label.util';

/**
 * The popular name an annotation is drawn with, or `null` when it is drawn
 * with a designation or with a label the user chose.
 */
function drawnCommonName(annotation: ImageAnnotation): string | null {
  const name = annotation.commonName;
  if (!name || annotation.style?.customLabel) {
    return null;
  }
  return resolveAnnotationMapLabel(annotation) === name ? name : null;
}

/**
 * The best designation of an annotation: its first alias that has a catalogue
 * (the server's aliases arrive best-first, and a chip made from a second
 * popular name has no catalogue), else its catalogue name.
 */
function bestDesignation(annotation: ImageAnnotation): string {
  return (
    annotation.aliases?.find((alias) => alias.catalog !== undefined)?.name ??
    annotation.name ??
    annotation.label
  );
}

/**
 * Draws each popular name once on the map. Catalogues list one sky object
 * several times (the Heart Nebula is the cluster IC 1805 and the nebula
 * Sh2 190; the Antennae are NGC 4038 and NGC 4039), and each entry carries
 * the name. Among the annotations given, the largest of those drawn with a
 * name keeps it (of two equally large, or of unknown size, the first); the
 * others are drawn with their best designation instead. Letter case is
 * ignored when names are compared.
 *
 * Give it the annotations whose label is drawn on the map, not every
 * annotation of the document: the rule then follows what is visible, so
 * hiding or removing the object that kept a name, or switching its label
 * off, hands the name to the next largest one.
 *
 * An annotation drawn with a designation, or with a label the user chose, is
 * never touched, and a name carried by one annotation only stays where it is.
 *
 * @param annotations The annotations whose label is drawn on the map, in their order.
 * @returns The designation to draw in place of the popular name, by
 *   annotation id, for every annotation that does not keep its name. An
 *   annotation that is not listed is drawn as `resolveAnnotationMapLabel` says.
 */
export function resolveSharedNameLabels(
  annotations: readonly ImageAnnotation[],
): ReadonlyMap<string, string> {
  const holders = new Map<string, ImageAnnotation>();
  let named = 0;
  for (const annotation of annotations) {
    const name = drawnCommonName(annotation);
    if (name === null) {
      continue;
    }
    named++;
    const key = name.toLowerCase();
    const holder = holders.get(key);
    if (!holder || (annotation.sizeArcmin ?? 0) > (holder.sizeArcmin ?? 0)) {
      holders.set(key, annotation);
    }
  }
  const labels = new Map<string, string>();
  if (holders.size === named) {
    // No name is carried twice: nothing to rename.
    return labels;
  }
  for (const annotation of annotations) {
    const name = drawnCommonName(annotation);
    if (name !== null && holders.get(name.toLowerCase()) !== annotation) {
      labels.set(annotation.id, bestDesignation(annotation));
    }
  }
  return labels;
}
