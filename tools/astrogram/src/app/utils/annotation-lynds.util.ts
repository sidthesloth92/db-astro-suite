import type { ImageAnnotation } from '../models/annotation.models';
import { LYNDS_DESIGNATION_PATTERN } from './annotation-lynds.constants';

/**
 * Whether an annotation is known only as an entry of the Lynds catalogues of
 * bright (LBN) and dark (LDN) nebulae: its catalogue name is a Lynds number
 * and it has no popular name. These are numbered patches of nebula, mostly
 * without a distance or a size, and a nebula field holds dozens of them.
 *
 * One that has a popular name (LDN 1235, the Dark Shark Nebula) does not
 * count, nor does a nebula that also has an NGC, IC or Sharpless number,
 * which the server names by that number instead. The test reads the
 * catalogue name, never the label, so picking another name for the label
 * cannot hide the object.
 *
 * @param annotation The annotation to test.
 */
export function isUnnamedLyndsAnnotation(annotation: ImageAnnotation): boolean {
  if (annotation.commonName) {
    return false;
  }
  return LYNDS_DESIGNATION_PATTERN.test((annotation.name ?? '').trim().toUpperCase());
}
