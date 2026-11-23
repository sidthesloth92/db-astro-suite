import type { ImageAnnotation } from '../models/annotation.models';
import type { SolveProjection } from '../models/solve-projection.model';
import type { CatalogObject } from '../services/models/astrosolve.response';
import { parseDistanceMethod } from './distance-method.util';
import { shortenCoordinateDesignation } from './survey-designation.util';
import {
  MAX_ANNOTATION_RADIUS_IMAGE_FRACTION,
  MIN_ANNOTATION_RADIUS_PX,
} from './solve-annotation.constants';

/**
 * Ring radius of a solved object in image pixels: half its angular size at the
 * plate scale, kept between the minimum radius and a fraction of the shorter
 * image side. An object of unknown size, or an unknown plate scale, gives the
 * minimum radius. The comparisons are written so that NaN (a bad scale, size or
 * image dimension) also lands on the minimum radius instead of "NaNpx".
 */
function resolveRadius(object: CatalogObject, projection: SolveProjection): number {
  const { arcsecPerPixel, imageWidth, imageHeight } = projection;
  if (!object.sizeArcmin || !(object.sizeArcmin > 0) || !(arcsecPerPixel > 0)) {
    return MIN_ANNOTATION_RADIUS_PX;
  }
  const radiusPx = (object.sizeArcmin * 60) / (2 * arcsecPerPixel);
  const maxRadiusPx = Math.min(imageWidth, imageHeight) * MAX_ANNOTATION_RADIUS_IMAGE_FRACTION;
  const radius = Math.max(MIN_ANNOTATION_RADIUS_PX, Math.min(radiusPx, maxRadiusPx));
  return Number.isFinite(radius) ? radius : MIN_ANNOTATION_RADIUS_PX;
}

/**
 * Where a solved object sits on the image, as a percentage of its width and
 * height. The server's own `position` wins when it sent one with two finite
 * numbers; an older server sends none, and a malformed one (for example
 * `{ x: NaN, y: 0.5 }`) is ignored. The object is then projected from its sky
 * coordinates. `null` when neither gives a position.
 */
function resolvePosition(
  object: CatalogObject,
  projection: SolveProjection,
): Pick<ImageAnnotation, 'xPercent' | 'yPercent'> | null {
  const position = object.position;
  if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
    return { xPercent: position.x * 100, yPercent: position.y * 100 };
  }
  const pix = projection.skyToPix(object.ra, object.dec);
  if (!pix) {
    return null;
  }
  return {
    xPercent: (pix.x / projection.imageWidth) * 100,
    yPercent: (pix.y / projection.imageHeight) * 100,
  };
}

/** Maps one solved object to an annotation, or `null` when it cannot be placed on the image. */
function mapSolveObject(object: CatalogObject, projection: SolveProjection): ImageAnnotation | null {
  const position = resolvePosition(object, projection);
  if (!position) {
    return null;
  }
  return {
    id: object.entryId || object.name,
    // Prefer a friendly common name, else the best designation (aliases
    // arrive best-first from the backend), falling back to the raw name.
    label: object.commonName?.trim() || object.aliases?.[0]?.name || object.name,
    name: object.name,
    commonName: object.commonName,
    ...position,
    radiusDb: resolveRadius(object, projection),
    visible: true,
    source: object.source,
    catalog: object.catalog,
    type: object.type,
    magnitude: object.magnitude ?? undefined,
    magnitudeBand: object.magnitudeBand?.trim() || undefined,
    distanceLy: object.distanceLy ?? undefined,
    distanceMethod: parseDistanceMethod(object.distanceMethod),
    redshift: object.redshift ?? undefined,
    morphType: object.morphType?.trim() || undefined,
    sizeArcmin: object.sizeArcmin && object.sizeArcmin > 0 ? object.sizeArcmin : undefined,
    // Null or absent visibility means the server did not measure the object.
    isDetected: object.visibility?.confirmed ?? undefined,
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
 * Gives each annotation whose label is a coordinate-style survey name its short
 * map label, unless another annotation of the same solve would be drawn with
 * the same text (its own short label, or a label that is already that short).
 * Two objects that would read the same on the map both keep their full name.
 */
function assignMapLabels(annotations: readonly ImageAnnotation[]): ImageAnnotation[] {
  const drawnLabels = annotations.map((annotation) => shortenCoordinateDesignation(annotation.label));
  const timesDrawn = new Map<string, number>();
  for (const drawn of drawnLabels) {
    timesDrawn.set(drawn, (timesDrawn.get(drawn) ?? 0) + 1);
  }
  return annotations.map((annotation, index) => {
    const drawn = drawnLabels[index];
    return drawn !== annotation.label && timesDrawn.get(drawn) === 1
      ? { ...annotation, mapLabel: drawn }
      : annotation;
  });
}

/**
 * Maps the objects of a plate-solve response to map annotations: where each
 * one sits on the image (as a percentage of its width and height), how large
 * its ring is, the catalogue data shown for it, and whether the server found
 * it in the picture. Objects that cannot be placed, or that fall outside the
 * image, are left out. Coordinate-style survey names get a short map label
 * when it is unique within the solve (see `assignMapLabels`); this is decided
 * here, once per solve, rather than on every render.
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
  return assignMapLabels(annotations);
}
