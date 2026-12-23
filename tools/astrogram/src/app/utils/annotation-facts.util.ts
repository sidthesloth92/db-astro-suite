import { formatNumber } from '@angular/common';
import type { AnnotationFact } from '../models/annotation-fact.model';
import type { AnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import {
  ANNOTATION_FACT_LABELS,
  DETECTED_VALUE,
  DISTANCE_MISSING_REASON_DEFAULT,
  DISTANCE_MISSING_REASON_SMALL_REDSHIFT,
  DISTANCE_MISSING_REASONS,
  DISTANCE_MISSING_VALUE,
  MAGNITUDE_BAND_NOTES,
  MAGNITUDE_MISSING_REASON_DEFAULT,
  MAGNITUDE_MISSING_REASONS,
  MAGNITUDE_MISSING_VALUE,
  NOT_DETECTED_VALUE,
} from './annotation-facts.constants';
import { describeDistance, describeDistanceMethod } from './distance-method.util';

/** A magnitude with its band, as in "14.2 (B band)". The band is left out when unknown. */
function formatMagnitude(magnitude: number, band: string | undefined): string {
  const value = formatNumber(magnitude, 'en-US', '1.1-1');
  if (!band) {
    return value;
  }
  return `${value} (${MAGNITUDE_BAND_NOTES.get(band) ?? `${band} band`})`;
}

/**
 * An angular size in arcminutes: one decimal place from ten arcminutes up,
 * two significant figures below, so a small galaxy does not read "0".
 */
function formatArcminutes(sizeArcmin: number): string {
  const value = Number(sizeArcmin >= 10 ? sizeArcmin.toFixed(1) : sizeArcmin.toPrecision(2));
  return `${value} ${value === 1 ? 'arcminute' : 'arcminutes'}`;
}

/**
 * A redshift, as in "z = 0.0123": four decimal places, or two significant
 * figures for a very small one, without trailing zeros.
 */
function formatRedshift(redshift: number): string {
  const size = Math.abs(redshift);
  const text = size === 0 || size >= 0.001 ? redshift.toFixed(4) : redshift.toPrecision(2);
  return `z = ${Number(text)}`;
}

/** The Magnitude row: the value with its band, or why there is none. */
function magnitudeFact(annotation: ImageAnnotation, kind: AnnotationKind): AnnotationFact {
  const label = ANNOTATION_FACT_LABELS.magnitude;
  if (annotation.magnitude === undefined) {
    return {
      id: 'magnitude',
      label,
      value: MAGNITUDE_MISSING_VALUE,
      reason: MAGNITUDE_MISSING_REASONS[kind] ?? MAGNITUDE_MISSING_REASON_DEFAULT,
    };
  }
  return {
    id: 'magnitude',
    label,
    value: formatMagnitude(annotation.magnitude, annotation.magnitudeBand),
  };
}

/**
 * Why the distance of an object is missing. An object with a redshift gets the
 * small-redshift reason, so the row never contradicts the Redshift row below
 * it; any other object gets the reason of its kind.
 */
function missingDistanceReason(annotation: ImageAnnotation, kind: AnnotationKind): string {
  if (annotation.redshift !== undefined) {
    return DISTANCE_MISSING_REASON_SMALL_REDSHIFT;
  }
  return DISTANCE_MISSING_REASONS[kind] ?? DISTANCE_MISSING_REASON_DEFAULT;
}

/** The Distance row: the distance and how it is known, or why there is none. */
function distanceFact(annotation: ImageAnnotation, kind: AnnotationKind): AnnotationFact {
  const label = ANNOTATION_FACT_LABELS.distance;
  const value = describeDistance(annotation.distanceLy, annotation.distanceMethod);
  if (!value) {
    return {
      id: 'distance',
      label,
      value: DISTANCE_MISSING_VALUE,
      reason: missingDistanceReason(annotation, kind),
    };
  }
  const note = describeDistanceMethod(annotation.distanceMethod);
  return note ? { id: 'distance', label, value, note } : { id: 'distance', label, value };
}

/**
 * The read-only facts shown for a catalogue object in the detail pane.
 * Magnitude and Distance are always there: with a value, or with the wording
 * for a missing one and a one-sentence reason (for a missing distance, the
 * small-redshift reason when the object has a redshift, else one picked by
 * the object's kind).
 * Size, Morphology and Redshift appear only when the catalogue gives them, and
 * "In your picture" only when the server measured the object.
 *
 * A custom circle is not a catalogue object and has no facts.
 *
 * @param annotation The selected annotation.
 * @param kind Its kind, from `classifyAnnotationKind`.
 */
export function buildAnnotationFacts(
  annotation: ImageAnnotation,
  kind: AnnotationKind,
): AnnotationFact[] {
  if (annotation.source === 'custom') {
    return [];
  }
  const facts: AnnotationFact[] = [magnitudeFact(annotation, kind), distanceFact(annotation, kind)];
  if (annotation.sizeArcmin !== undefined && annotation.sizeArcmin > 0) {
    facts.push({
      id: 'size',
      label: ANNOTATION_FACT_LABELS.size,
      value: formatArcminutes(annotation.sizeArcmin),
    });
  }
  if (annotation.morphType) {
    facts.push({
      id: 'morphology',
      label: ANNOTATION_FACT_LABELS.morphology,
      value: annotation.morphType,
    });
  }
  if (annotation.redshift !== undefined) {
    facts.push({
      id: 'redshift',
      label: ANNOTATION_FACT_LABELS.redshift,
      value: formatRedshift(annotation.redshift),
    });
  }
  if (annotation.isDetected !== undefined) {
    facts.push({
      id: 'detection',
      label: ANNOTATION_FACT_LABELS.detection,
      value: annotation.isDetected ? DETECTED_VALUE : NOT_DETECTED_VALUE,
    });
  }
  return facts;
}
