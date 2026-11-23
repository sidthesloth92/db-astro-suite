import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters, BooleanAnnotationFilterKey } from '../models/card-data.model';
import {
  GALAXY_CLUSTER_TYPES,
  GALAXY_TYPES,
  GLOBULAR_CLUSTER_TYPES,
  NEBULA_TYPES,
  OPEN_CLUSTER_TYPES,
  PLANETARY_NEBULA_TYPES,
  QUASAR_TYPES,
  STAR_TYPES,
} from './annotation-kind.constants';
import { classifyAnnotationKind } from './annotation-kind.util';
import { isNamedAnnotation } from './annotation-named.util';
import { classifyStar } from './annotation-star.util';
import {
  KIND_FILTER_KEYS,
  MAX_STAR_MAGNITUDE_LIMIT,
  STAR_CLASS_FILTER_KEYS,
  STAR_MAGNITUDE_LIMIT_STEP,
} from './annotation-visibility.constants';

/**
 * Whether an annotation passes the filter panel and is drawn on the map.
 * Custom circles follow their own visibility flag. Every catalogue object
 * first passes the "In my image only" gate, which drops the ones the server
 * looked for in the picture and did not find. Stars are then governed solely
 * by the Stars section (the three star toggles plus the magnitude limit).
 * Deep-sky objects pass through the "Named objects only" gate and then the
 * catalogue and type toggles. The type-code sets are shared with the per-kind
 * colours (see `annotation-kind.constants.ts`).
 *
 * @param ann The annotation to test.
 * @param f The filter panel state.
 */
export function isAnnotationShown(ann: ImageAnnotation, f: AnnotationFilters): boolean {
  if (ann.source === 'custom') {
    return ann.visible;
  }

  // "In my image only" gate: drop an object the server measured and did not
  // find. An object it did not measure (`isDetected` undefined) always
  // passes. Only an explicit `false` switches the gate off, so a filter state
  // that lacks the key behaves as on.
  if (f.onlyDetected !== false && ann.isDetected === false) {
    return false;
  }

  const type = (ann.type ?? '').toUpperCase();
  const mag = ann.magnitude ?? Infinity;

  if (STAR_TYPES.has(type)) {
    // One toggle per star class: named, HD, or anonymous survey star
    // (e.g. Gaia). The same classification decides which stars are drawn
    // as small unlabelled marks.
    const starClass = classifyStar(ann);
    const isClassShown =
      starClass === 'named'
        ? f.showNamedStars
        : starClass === 'hd'
          ? f.showHDStars
          : f.showFieldStars;
    return isClassShown && mag <= f.maxStarMagnitude;
  }

  // Declutter gate for deep-sky objects (additive): when "Named objects
  // only" is on, drop any that lacks a human-recognisable designation. The
  // remaining catalogue/type filters below still apply on top. Stars never
  // reach this gate.
  if (f.onlyNamed && !isNamedAnnotation(ann)) {
    return false;
  }

  const catalog = (ann.catalog ?? '').toUpperCase();
  const name = (ann.name ?? '').toUpperCase();
  const label = (ann.label ?? '').toUpperCase();

  let show = false;

  if (catalog === 'M' || type === 'M') show ||= f.showMessier;
  if (catalog === 'C' || type === 'C') show ||= f.showCaldwell;
  if (catalog === 'SH2') show ||= f.showSharpless;
  if (catalog === 'ACO') show ||= f.showAbellClusters;
  if (name.startsWith('NGC') || (catalog === 'NGC/IC' && name.startsWith('NGC')))
    show ||= f.showNGC;
  if (name.startsWith('IC') || (catalog === 'NGC/IC' && name.startsWith('IC')))
    show ||= f.showIC;
  if (!name.startsWith('NGC') && label.startsWith('NGC')) show ||= f.showNGC;
  if (!name.startsWith('IC') && label.startsWith('IC')) show ||= f.showIC;

  if (GALAXY_TYPES.has(type)) show ||= f.showGalaxies;
  if (OPEN_CLUSTER_TYPES.has(type)) show ||= f.showOpenClusters;
  if (GLOBULAR_CLUSTER_TYPES.has(type)) show ||= f.showGlobularClusters;
  if (PLANETARY_NEBULA_TYPES.has(type)) show ||= f.showPlanetaryNebulae;
  if (NEBULA_TYPES.has(type)) show ||= f.showNebulae;
  if (GALAXY_CLUSTER_TYPES.has(type)) show ||= f.showAbellClusters;
  if (QUASAR_TYPES.has(type)) show ||= f.showQuasars;

  if (!show) {
    if (catalog === 'NGC/IC' || name.startsWith('NGC') || label.startsWith('NGC'))
      show = f.showNGC;
    else if (name.startsWith('IC') || label.startsWith('IC')) show = f.showIC;
    else if (catalog === 'M' || name.startsWith('M ') || label.startsWith('M '))
      show = f.showMessier;
    else if (catalog === 'C' || name.startsWith('C ') || label.startsWith('C '))
      show = f.showCaldwell;
    else if (catalog === 'SH2') show = f.showSharpless;
    else if (catalog === 'ACO') show = f.showAbellClusters;
    else if (catalog === 'HD' || name.startsWith('HD '))
      show = f.showHDStars && mag <= f.maxStarMagnitude;
  }

  return show;
}

/**
 * The annotations that pass the filter panel, in their original order.
 *
 * @param annotations Every annotation of the map document.
 * @param filters The filter panel state.
 */
export function filterShownAnnotations(
  annotations: readonly ImageAnnotation[],
  filters: AnnotationFilters,
): ImageAnnotation[] {
  return annotations.filter((annotation) => isAnnotationShown(annotation, filters));
}

/** The filters with one toggle switched on. The same object when it already is. */
function withToggleOn(
  filters: AnnotationFilters,
  key: BooleanAnnotationFilterKey,
): AnnotationFilters {
  return filters[key] ? filters : { ...filters, [key]: true };
}

/**
 * The filter panel state changed just enough for one annotation to be drawn,
 * used when the app points the user at an object ("Find"). Only what hides
 * the object is changed:
 *
 * 1. "In my image only" is switched off for an object not found in the picture,
 * 2. if the object is still hidden, its own type toggle is switched on (for a
 *    star, the toggle of its class),
 * 3. for a star fainter than the magnitude limit, the limit is raised to it.
 *
 * "Named objects only" is a choice the user made about clutter, so it is never
 * switched off: an object it hides cannot be revealed.
 *
 * Returns the same object when the annotation is already drawn, and when no
 * allowed change of the panel can draw it (an object "Named objects only"
 * hides, a custom circle the user hid, a star of unknown magnitude or fainter
 * than the slider reaches, an object of an unrecognised type).
 *
 * @param annotation The annotation to bring onto the map.
 * @param filters The current filter panel state.
 */
export function revealAnnotationFilters(
  annotation: ImageAnnotation,
  filters: AnnotationFilters,
): AnnotationFilters {
  if (annotation.source === 'custom' || isAnnotationShown(annotation, filters)) {
    return filters;
  }
  const kind = classifyAnnotationKind(annotation);
  const isStar = kind === 'star';
  let next = filters;

  if (annotation.isDetected === false && next.onlyDetected !== false) {
    next = { ...next, onlyDetected: false };
  }
  if (!isAnnotationShown(annotation, next)) {
    const typeToggle = isStar
      ? STAR_CLASS_FILTER_KEYS[classifyStar(annotation)]
      : KIND_FILTER_KEYS[kind];
    if (typeToggle) {
      next = withToggleOn(next, typeToggle);
    }
  }
  if (isStar && annotation.magnitude !== undefined && annotation.magnitude > next.maxStarMagnitude) {
    const steps = Math.ceil(annotation.magnitude / STAR_MAGNITUDE_LIMIT_STEP);
    next = {
      ...next,
      maxStarMagnitude: Math.min(MAX_STAR_MAGNITUDE_LIMIT, steps * STAR_MAGNITUDE_LIMIT_STEP),
    };
  }
  return isAnnotationShown(annotation, next) ? next : filters;
}

/**
 * Whether "Find" can bring an annotation onto the map: it is drawn already, or
 * the changes `revealAnnotationFilters` is allowed to make would draw it.
 *
 * @param annotation The annotation to bring onto the map.
 * @param filters The current filter panel state.
 */
export function canRevealAnnotation(
  annotation: ImageAnnotation,
  filters: AnnotationFilters,
): boolean {
  return isAnnotationShown(annotation, revealAnnotationFilters(annotation, filters));
}
