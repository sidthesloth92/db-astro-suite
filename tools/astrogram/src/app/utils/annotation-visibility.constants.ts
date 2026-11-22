import type { AnnotationKind, StarClass } from '../models/annotation-kind.model';
import type { BooleanAnnotationFilterKey } from '../models/card-data.model';

/**
 * The object-type toggle of the filter panel that governs each deep-sky kind.
 * Stars have one toggle per class instead (see `STAR_CLASS_FILTER_KEYS`), and
 * `'other'` has no toggle of its own.
 */
export const KIND_FILTER_KEYS: Readonly<
  Partial<Record<AnnotationKind, BooleanAnnotationFilterKey>>
> = {
  galaxy: 'showGalaxies',
  'open-cluster': 'showOpenClusters',
  'globular-cluster': 'showGlobularClusters',
  'planetary-nebula': 'showPlanetaryNebulae',
  nebula: 'showNebulae',
  quasar: 'showQuasars',
  'galaxy-cluster': 'showAbellClusters',
};

/** The Stars toggle of the filter panel that governs each class of star. */
export const STAR_CLASS_FILTER_KEYS: Readonly<Record<StarClass, BooleanAnnotationFilterKey>> = {
  named: 'showNamedStars',
  hd: 'showHDStars',
  field: 'showFieldStars',
};

/** Faintest star magnitude the "Max magnitude" slider can be set to. */
export const MAX_STAR_MAGNITUDE_LIMIT = 15;

/** Step of the "Max magnitude" slider. */
export const STAR_MAGNITUDE_LIMIT_STEP = 0.5;
