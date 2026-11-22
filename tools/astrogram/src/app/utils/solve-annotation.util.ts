import type { ImageAnnotation } from '../models/annotation.models';
import type { SolveProjection } from '../models/solve-projection.model';
import type { CatalogObject } from '../services/models/astrosolve.response';
import {
  MAX_ANNOTATION_RADIUS_IMAGE_FRACTION,
  MIN_ANNOTATION_RADIUS_PX,
} from './solve-annotation.constants';

/**
 * Ring radius of a solved object in image pixels: half its angular size at the
 * plate scale, kept between the minimum radius and a fraction of the shorter
 * image side. An object of unknown size, or an unknown plate scale, gives the
 * minimum radius.
 */
function resolveRadius(object: CatalogObject, projection: SolveProjection): number {
  const { arcsecPerPixel, imageWidth, imageHeight } = projection;
  if (!object.sizeArcmin || object.sizeArcmin <= 0 || arcsecPerPixel <= 0) {
    return MIN_ANNOTATION_RADIUS_PX;
  }
  const radiusPx = (object.sizeArcmin * 60) / (2 * arcsecPerPixel);
  const maxRadiusPx = Math.min(imageWidth, imageHeight) * MAX_ANNOTATION_RADIUS_IMAGE_FRACTION;
  return Math.max(MIN_ANNOTATION_RADIUS_PX, Math.min(radiusPx, maxRadiusPx));
}

/** Maps one solved object to an annotation, or `null` when it cannot be placed on the image. */
function mapSolveObject(object: CatalogObject, projection: SolveProjection): ImageAnnotation | null {
  const pix = projection.skyToPix(object.ra, object.dec);
  if (!pix) {
    return null;
  }
  return {
    id: object.entryId || object.name,
    // Prefer a friendly common name, else the best designation (aliases
    // arrive best-first from the backend), falling back to the raw name.
    label: object.commonName?.trim() || object.aliases?.[0]?.name || object.name,
    name: object.name,
    commonName: object.commonName,
    xPercent: (pix.x / projection.imageWidth) * 100,
    yPercent: (pix.y / projection.imageHeight) * 100,
    radiusDb: resolveRadius(object, projection),
    visible: true,
    source: object.source,
    catalog: object.catalog,
    type: object.type,
    magnitude: object.magnitude ?? undefined,
    distanceLy: object.distanceLy ?? undefined,
    aliases: object.aliases?.map((alias) => ({
      name: alias.name,
      catalog: alias.catalog,
      type: alias.type,
      magnitude: alias.magnitude,
    })),
    categories: object.categories,
  };
}

/**
 * Maps the objects of a plate-solve response to map annotations: where each
 * one sits on the image (as a percentage of its width and height), how large
 * its ring is, and the catalogue data shown for it. Objects that cannot be
 * projected, or that fall outside the image, are left out.
 *
 * @param objects The catalogue objects returned by the solve.
 * @param projection The plate solution of the solved image.
 */
export function mapSolveObjectsToAnnotations(
  objects: readonly CatalogObject[],
  projection: SolveProjection,
): ImageAnnotation[] {
  const annotations: ImageAnnotation[] = [];
  for (const object of objects) {
    const annotation = mapSolveObject(object, projection);
    if (
      annotation &&
      annotation.xPercent >= 0 &&
      annotation.xPercent <= 100 &&
      annotation.yPercent >= 0 &&
      annotation.yPercent <= 100
    ) {
      annotations.push(annotation);
    }
  }
  return annotations;
}
