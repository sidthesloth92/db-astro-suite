import type { AnnotationDataLine } from '../models/annotation-data-line.model';
import type { DistanceMethod } from '../models/annotation.models';
import { DATA_LINE_SEPARATOR } from './annotation-label.constants';
import {
  formatDistanceSubline,
  formatMagnitudeSubline,
  formatMagnitudeValue,
} from './annotation-subline.util';

/**
 * The data line drawn under an annotation's name: distance first, then
 * magnitude ("~2.1 Bly · mag 14.2"). A field that is switched off or has no
 * value is left out with no stray separator; null when neither is drawn, so
 * the label is the name only. Every style draws this same line (Signal and
 * Tag split it into its two fields).
 *
 * @param fields The object's distance and magnitude, when known.
 * @param isDistanceShown Whether its distance is switched on.
 * @param isMagnitudeShown Whether its magnitude is switched on.
 */
export function buildAnnotationDataLine(
  fields: {
    readonly distanceLy?: number;
    readonly distanceMethod?: DistanceMethod;
    readonly magnitude?: number;
  },
  isDistanceShown: boolean,
  isMagnitudeShown: boolean,
): AnnotationDataLine | null {
  const distance = isDistanceShown
    ? formatDistanceSubline(fields.distanceLy, fields.distanceMethod) || null
    : null;
  const shownMagnitude = isMagnitudeShown ? fields.magnitude : undefined;
  const hasMagnitude = shownMagnitude !== undefined && Number.isFinite(shownMagnitude);
  const magnitude = hasMagnitude ? formatMagnitudeSubline(shownMagnitude) : null;
  if (!distance && !magnitude) {
    return null;
  }
  const magnitudeValue = hasMagnitude ? formatMagnitudeValue(shownMagnitude) : null;
  const text = [distance, magnitude].filter((part) => part !== null).join(DATA_LINE_SEPARATOR);
  return { distance, magnitude, magnitudeValue, text };
}
