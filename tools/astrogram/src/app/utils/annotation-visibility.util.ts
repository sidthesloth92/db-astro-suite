import { DEEP_SKY_MAGNITUDE_ALL } from '../constants/annotation-magnitude.constants';
import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters } from '../models/card-data.model';
import {
  GALAXY_CLUSTER_TYPES,
  GALAXY_TYPES,
  GLOBULAR_CLUSTER_TYPES,
  NEBULA_TYPES,
  OPEN_CLUSTER_TYPES,
  PLANETARY_NEBULA_TYPES,
  QUASAR_TYPES,
  STAR_TYPES,
  SUPERNOVA_REMNANT_TYPES,
} from './annotation-kind.constants';
import { classifyAnnotationKind } from './annotation-kind.util';
import { isNamedAnnotation } from './annotation-named.util';
import { isUnnamedLyndsAnnotation } from './annotation-lynds.util';
import { classifyStar } from './annotation-star.util';

/**
 * Whether an annotation passes the filter panel and is drawn on the map.
 * Custom circles follow their own visibility flag. Every catalogue object
 * first passes the "In my image only" gate, which drops the ones the server
 * looked for in the picture and did not find. Stars are then governed solely
 * by the Stars section (the three star toggles plus the magnitude limit).
 * Deep-sky objects pass the deep-sky magnitude limit, the Lynds gate (LDN
 * and LBN numbers are hidden unless their tile is on), the "Named objects
 * only" gate and then the catalogue and type toggles. A Henry Draper row
 * whose type code the app does not know is a star too: the deep-sky
 * magnitude limit never hides it, and it follows the HD Stars toggle and the
 * star magnitude limit. The type-code sets are shared with the per-kind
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

  const catalog = (ann.catalog ?? '').toUpperCase();
  const name = (ann.name ?? '').toUpperCase();
  const label = (ann.label ?? '').toUpperCase();

  // A Henry Draper row is a star even when its type code is not one of the
  // star codes above (SIMBAD has many, "PM*" for one) and is no deep-sky type
  // either. It is shown by the HD rule at the end (the HD Stars toggle and
  // the star magnitude limit), so the deep-sky limit must not hide it first.
  const isHdStarRow =
    (catalog === 'HD' || name.startsWith('HD ')) && classifyAnnotationKind(ann) === 'other';

  // Deep-sky magnitude gate: hide objects fainter than the slider, unless it
  // sits at its "All" stop. An object with no known magnitude (most nebulae)
  // cannot be judged, so it always passes.
  if (
    !isHdStarRow &&
    f.maxDeepSkyMagnitude < DEEP_SKY_MAGNITUDE_ALL &&
    ann.magnitude != null &&
    ann.magnitude > f.maxDeepSkyMagnitude
  ) {
    return false;
  }

  // Lynds gate: an object known only by its LDN or LBN number shows only
  // while the "LDN / LBN" tile is on. Only an explicit `true` opens the gate,
  // so a filter state that lacks the key behaves as off.
  if (f.showLyndsNebulae !== true && isUnnamedLyndsAnnotation(ann)) {
    return false;
  }

  // Declutter gate for deep-sky objects (additive): when "Named objects
  // only" is on, drop any that lacks a human-recognisable designation. The
  // remaining catalogue/type filters below still apply on top. Stars never
  // reach this gate.
  if (f.onlyNamed && !isNamedAnnotation(ann)) {
    return false;
  }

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
  // Only an explicit `false` hides remnants, so a filter state saved before
  // they had their own toggle keeps showing them.
  if (SUPERNOVA_REMNANT_TYPES.has(type)) show ||= f.showSupernovaRemnants !== false;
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
