import type { AnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import {
  BARRED_SPIRAL_GALAXY,
  DWARF_GALAXY,
  ELLIPTICAL_GALAXY,
  GALAXY,
  IRREGULAR_GALAXY,
  LENTICULAR_GALAXY,
  LENTICULAR_MORPHOLOGY,
  SPIRAL_GALAXY,
  SUBTITLE_BY_TYPE,
} from './annotation-subtitle.constants';

/**
 * A galaxy's kind in words, from the start of its morphology: `S0` is
 * lenticular (barred or not: `SB0`, `SA0`, `SAB0`, `S0-a`), `SB` barred
 * spiral, any other `S` spiral, `E` elliptical, `I`
 * irregular, a lower-case `d` (dE, dSph and so on) dwarf. Anything else, or
 * no morphology, is just "Galaxy".
 */
function describeGalaxy(morphType: string | undefined): string {
  const morph = morphType?.trim() ?? '';
  if (LENTICULAR_MORPHOLOGY.test(morph)) return LENTICULAR_GALAXY;
  if (morph.startsWith('SB')) return BARRED_SPIRAL_GALAXY;
  if (morph.startsWith('S')) return SPIRAL_GALAXY;
  if (morph.startsWith('E')) return ELLIPTICAL_GALAXY;
  if (morph.startsWith('I')) return IRREGULAR_GALAXY;
  if (morph.startsWith('d')) return DWARF_GALAXY;
  return GALAXY;
}

/**
 * The kind of a target in words ("Spiral galaxy", "Emission nebula"), drawn
 * under its name in Atlas and in Signal's large card. Galaxies are told
 * apart by their morphology; a pair, triplet or group of galaxies and every
 * other object by its type code. Null when the type is not one of those
 * (stars, custom circles, unknown codes).
 *
 * @param annotation The target.
 * @param kind Its kind, from `classifyAnnotationKind`.
 */
export function resolveAnnotationSubtitle(
  annotation: ImageAnnotation,
  kind: AnnotationKind,
): string | null {
  const code = (annotation.type ?? '').toUpperCase();
  if (Object.hasOwn(SUBTITLE_BY_TYPE, code)) {
    return SUBTITLE_BY_TYPE[code];
  }
  return kind === 'galaxy' ? describeGalaxy(annotation.morphType) : null;
}
