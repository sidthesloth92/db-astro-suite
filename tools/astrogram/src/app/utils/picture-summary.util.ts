import type { ColoredAnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters, StellarMapData } from '../models/card-data.model';
import type { FarthestObject, PictureSummary } from '../models/picture-summary.model';
import { classifyAnnotationKind } from './annotation-kind.util';
import { isAnonymousStar } from './annotation-star.util';
import { canRevealAnnotation, isAnnotationShown } from './annotation-visibility.util';
import { describeDistance } from './distance-method.util';
import {
  CHECK_DID_NOT_RUN_TEXT,
  FARTHEST_TEXT,
  HIDDEN_MANY_TEXT,
  HIDDEN_ONE_TEXT,
  KIND_PHRASES,
  SHOWN_MANY_TEXT,
  SHOWN_ONE_TEXT,
} from './picture-summary.constants';

/** Fills the `{name}` placeholders of a copy template. A value is never scanned for placeholders. */
function fill(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? values[name] : placeholder,
  );
}

/** A count sentence, with its own wording for exactly one. */
function countText(count: number, one: string, many: string): string {
  return count === 1 ? one : fill(many, { count: count.toLocaleString('en-US') });
}

/**
 * The kind of an object that can be named as the farthest one, or `null` when
 * it cannot: it must be a catalogue object of a recognised kind with a known
 * distance, and it must not be one the server looked for in the picture and
 * did not find. A quasar counts only when the server did find it, since most
 * catalogued quasars are far too faint to show. An anonymous field star never
 * counts: it is a bare, unlabelled mark that is hidden by default, so it makes
 * no headline. Named stars and HD stars do count.
 */
function farthestCandidateKind(annotation: ImageAnnotation): ColoredAnnotationKind | null {
  const distance = annotation.distanceLy;
  if (distance === undefined || !Number.isFinite(distance) || distance <= 0) {
    return null;
  }
  const kind = classifyAnnotationKind(annotation);
  if (kind === 'other' || annotation.isDetected === false) {
    return null;
  }
  if (kind === 'quasar' && annotation.isDetected !== true) {
    return null;
  }
  if (isAnonymousStar(annotation, kind)) {
    return null;
  }
  return kind;
}

/**
 * The farthest object that can be named, or `null` when no eligible object has
 * a distance. Beyond `farthestCandidateKind`, an object must be one "Find" can
 * bring onto the map with the current filters (see `canRevealAnnotation`): so
 * never one "Named objects only" hides, and never a star of unknown magnitude
 * or one fainter than the magnitude slider reaches. That check runs only for an
 * object farther than the best so far, so a wide field stays cheap.
 */
function findFarthest(
  annotations: readonly ImageAnnotation[],
  filters: AnnotationFilters,
): FarthestObject | null {
  let farthest: ImageAnnotation | null = null;
  let farthestKind: ColoredAnnotationKind | null = null;
  for (const annotation of annotations) {
    const kind = farthestCandidateKind(annotation);
    if (
      kind &&
      (!farthest || (annotation.distanceLy ?? 0) > (farthest.distanceLy ?? 0)) &&
      canRevealAnnotation(annotation, filters)
    ) {
      farthest = annotation;
      farthestKind = kind;
    }
  }
  if (!farthest || !farthestKind) {
    return null;
  }
  return {
    id: farthest.id,
    text: fill(FARTHEST_TEXT, {
      label: farthest.style?.customLabel || farthest.label,
      kind: KIND_PHRASES[farthestKind],
      distance: describeDistance(farthest.distanceLy, farthest.distanceMethod),
    }),
  };
}

/**
 * Summarises a solved picture for the panel above the filters:
 *
 * - how many objects are drawn now, by the same rule as the map,
 * - how many more "In my image only" alone keeps off the map (the number that
 *   switching it off would add),
 * - the farthest object that shows in the picture and that "Find" can bring
 *   onto the map,
 * - a notice when the server's faint-object check did not run, in which case
 *   nothing was hidden for being too faint.
 *
 * Returns `null` while the map holds no catalogue object: before a solve, and
 * when only custom circles are left.
 *
 * @param data The map document slice: its annotations, filters and the
 *   measurement summary of the last solve.
 */
export function buildPictureSummary(
  data: Pick<StellarMapData, 'annotations' | 'filters' | 'measurement'>,
): PictureSummary | null {
  const { annotations, filters } = data;
  if (!annotations.some((annotation) => annotation.source !== 'custom')) {
    return null;
  }

  let shownCount = 0;
  let hiddenCount = 0;
  const withoutDetectionGate = { ...filters, onlyDetected: false };
  for (const annotation of annotations) {
    if (isAnnotationShown(annotation, filters)) {
      shownCount += 1;
    } else if (annotation.isDetected === false && isAnnotationShown(annotation, withoutDetectionGate)) {
      hiddenCount += 1;
    }
  }

  return {
    shownCount,
    shownText: countText(shownCount, SHOWN_ONE_TEXT, SHOWN_MANY_TEXT),
    hiddenCount,
    hiddenText: hiddenCount > 0 ? countText(hiddenCount, HIDDEN_ONE_TEXT, HIDDEN_MANY_TEXT) : null,
    farthest: findFarthest(annotations, filters),
    checkNotice: data.measurement?.status === 'measured' ? null : CHECK_DID_NOT_RUN_TEXT,
  };
}
