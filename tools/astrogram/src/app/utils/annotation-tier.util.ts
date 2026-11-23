import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';
import type { ImageAnnotation } from '../models/annotation.models';
import { classifyAnnotationKind } from './annotation-kind.util';
import { isNamedAnnotation } from './annotation-named.util';
import { classifyStar } from './annotation-star.util';
import {
  MAX_TARGETS,
  NOTABLE_BRIGHTEST_COUNT,
  TARGET_MIN_DIAMETER_FRACTION,
  TARGET_SIZE_RATIO,
  TIER_INPUT_FIELDS,
} from './annotation-tier.constants';

/**
 * How important each annotation on the map is, which sizes its label:
 *
 * - **Target**: the deep-sky object with the largest catalogued size, when
 *   its catalogued ring spans at least 8% of the image's short side, plus
 *   any other deep-sky object at least 0.7 times that size (M81 and M82 in
 *   one frame). At most three.
 * - **Notable**: the five most prominent deep-sky objects that are not
 *   targets, stars with a proper name, and every custom circle. Prominent
 *   means named objects (a catalogue designation or a common name) before
 *   survey numbers (PGC, 2MASX and so on), then brighter first, with objects
 *   that have no magnitude (most nebulae) after those that do, larger first.
 *   Without the named-first step a star field such as the Pleiades gave its
 *   background survey galaxies the larger labels and left Merope Nebula faint.
 * - **Faint**: everything else, HD and field stars included (and any row
 *   with an HD designation, star type code or not).
 *
 * Uses the catalogued size and ring (`sizeArcmin`, `radiusDb`), never the
 * user's resized ring, so the tiers do not jump while a ring is dragged
 * bigger or smaller. Linear apart from two sorts, so it is cheap for a few
 * thousand annotations.
 *
 * @param annotations The annotations currently drawn on the map.
 * @param imageShortSide The shorter side of the image, in image pixels.
 * @returns The tier of every annotation, by id.
 */
export function resolveAnnotationTiers(
  annotations: readonly ImageAnnotation[],
  imageShortSide: number,
): ReadonlyMap<string, AnnotationLabelTier> {
  const tiers = new Map<string, AnnotationLabelTier>();
  const deepSky: ImageAnnotation[] = [];
  for (const annotation of annotations) {
    if (annotation.source === 'custom') {
      tiers.set(annotation.id, 'notable');
      continue;
    }
    // A row with an HD designation is drawn like an HD star (faint) even when
    // it carries no star type code, as the Stars filter treats it.
    const starClass = classifyStar(annotation);
    if (classifyAnnotationKind(annotation) === 'star' || starClass === 'hd') {
      tiers.set(annotation.id, starClass === 'named' ? 'notable' : 'faint');
      continue;
    }
    deepSky.push(annotation);
  }

  const bySize = deepSky
    .filter((annotation) => (annotation.sizeArcmin ?? 0) > 0)
    .sort((a, b) => (b.sizeArcmin ?? 0) - (a.sizeArcmin ?? 0));
  const largest = bySize[0];
  const targets = new Set<string>();
  if (
    largest &&
    imageShortSide > 0 &&
    largest.radiusDb * 2 >= imageShortSide * TARGET_MIN_DIAMETER_FRACTION
  ) {
    const minSize = (largest.sizeArcmin ?? 0) * TARGET_SIZE_RATIO;
    for (const annotation of bySize) {
      if (targets.size >= MAX_TARGETS || (annotation.sizeArcmin ?? 0) < minSize) {
        break;
      }
      targets.add(annotation.id);
    }
  }

  const prominent = deepSky
    .filter((annotation) => !targets.has(annotation.id))
    .map((annotation) => ({
      id: annotation.id,
      isNamed: isNamedAnnotation(annotation),
      magnitude: Number.isFinite(annotation.magnitude) ? (annotation.magnitude ?? Infinity) : Infinity,
      size: annotation.sizeArcmin ?? 0,
    }))
    .sort(
      (a, b) =>
        Number(b.isNamed) - Number(a.isNamed) || a.magnitude - b.magnitude || b.size - a.size,
    )
    .slice(0, NOTABLE_BRIGHTEST_COUNT);
  const notable = new Set(prominent.map((candidate) => candidate.id));

  for (const annotation of deepSky) {
    tiers.set(
      annotation.id,
      targets.has(annotation.id) ? 'target' : notable.has(annotation.id) ? 'notable' : 'faint',
    );
  }
  return tiers;
}

/**
 * Whether two lists of drawn annotations give the same tiers: same objects in
 * the same order, with the same fields the tier rule reads. Moving an object
 * (dragging it) changes none of them, so the tiers are not ranked again on
 * every drag frame.
 *
 * @param a The previous list.
 * @param b The new list.
 */
export function haveSameTierInputs(
  a: readonly ImageAnnotation[],
  b: readonly ImageAnnotation[],
): boolean {
  return (
    a === b ||
    (a.length === b.length &&
      a.every((x, i) => x === b[i] || TIER_INPUT_FIELDS.every((field) => x[field] === b[i][field])))
  );
}
