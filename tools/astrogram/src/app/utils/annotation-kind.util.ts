import type {
  AnnotationKind,
  AnnotationKindStyle,
  AnnotationKindStyles,
  ColoredAnnotationKind,
} from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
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

/**
 * The astronomical kind of an annotation, from its object-type code. Custom
 * circles and anything without a recognised type code are `'other'`.
 *
 * Constant time (a handful of set lookups), so it is safe to call for every
 * object of a wide field.
 */
export function classifyAnnotationKind(annotation: ImageAnnotation): AnnotationKind {
  if (annotation.source === 'custom') {
    return 'other';
  }
  const type = (annotation.type ?? '').toUpperCase();
  if (STAR_TYPES.has(type)) return 'star';
  if (GALAXY_TYPES.has(type)) return 'galaxy';
  if (OPEN_CLUSTER_TYPES.has(type)) return 'open-cluster';
  if (GLOBULAR_CLUSTER_TYPES.has(type)) return 'globular-cluster';
  if (PLANETARY_NEBULA_TYPES.has(type)) return 'planetary-nebula';
  if (NEBULA_TYPES.has(type)) return 'nebula';
  if (SUPERNOVA_REMNANT_TYPES.has(type)) return 'supernova-remnant';
  if (QUASAR_TYPES.has(type)) return 'quasar';
  if (GALAXY_CLUSTER_TYPES.has(type)) return 'galaxy-cluster';
  return 'other';
}

/**
 * Builds the per-kind colour record by asking `styleOf` for each coloured
 * kind (see `buildKindRecord`).
 */
export function buildKindStyles(
  styleOf: (kind: ColoredAnnotationKind) => AnnotationKindStyle,
): AnnotationKindStyles {
  return buildKindRecord(styleOf);
}

/**
 * Builds a record with one value per coloured kind by asking `valueOf` for
 * each. Spelling the keys out keeps the record complete (the compiler rejects
 * a missing kind) without any cast.
 */
export function buildKindRecord<T>(
  valueOf: (kind: ColoredAnnotationKind) => T,
): Record<ColoredAnnotationKind, T> {
  return {
    galaxy: valueOf('galaxy'),
    'open-cluster': valueOf('open-cluster'),
    'globular-cluster': valueOf('globular-cluster'),
    'planetary-nebula': valueOf('planetary-nebula'),
    nebula: valueOf('nebula'),
    'supernova-remnant': valueOf('supernova-remnant'),
    quasar: valueOf('quasar'),
    star: valueOf('star'),
    'galaxy-cluster': valueOf('galaxy-cluster'),
  };
}
