import type { AnnotationFactId } from '../models/annotation-fact.model';
import type { AnnotationKind } from '../models/annotation-kind.model';

/** Row heading of each fact in the detail pane. */
export const ANNOTATION_FACT_LABELS: Readonly<Record<AnnotationFactId, string>> = {
  magnitude: 'Magnitude',
  distance: 'Distance',
  size: 'Size',
  morphology: 'Morphology',
  redshift: 'Redshift',
  detection: 'In your picture',
};

/** Shown in place of a magnitude the catalogues do not give. */
export const MAGNITUDE_MISSING_VALUE = 'Not available';

/** Shown in place of a distance nobody has measured. */
export const DISTANCE_MISSING_VALUE = 'Not measured';

/** Shown for an object the server found in the uploaded picture. */
export const DETECTED_VALUE = 'Detected';

/** Shown for an object the server looked for in the uploaded picture and did not find. */
export const NOT_DETECTED_VALUE = 'Not detected';

/**
 * Bands that are not a filter band and so do not read as "(X band)". `m10` is
 * the Abell catalogue's magnitude of the tenth brightest galaxy of a cluster.
 */
export const MAGNITUDE_BAND_NOTES: ReadonlyMap<string, string> = new Map([
  ['m10', 'tenth brightest galaxy'],
]);

/** Why a nebula has no magnitude. */
const NEBULA_MAGNITUDE_MISSING_REASON =
  'Nebulae are spread out, so catalogues give no single brightness.';

/** Why a nebula has no distance. */
const NEBULA_DISTANCE_MISSING_REASON = 'No distance has been measured for this nebula.';

/** Why a magnitude is missing, for the kinds that have a reason of their own. */
export const MAGNITUDE_MISSING_REASONS: Readonly<Partial<Record<AnnotationKind, string>>> = {
  nebula: NEBULA_MAGNITUDE_MISSING_REASON,
  // A supernova remnant is an expanding nebula: the same reason holds.
  'supernova-remnant': NEBULA_MAGNITUDE_MISSING_REASON,
  'open-cluster': 'The cluster catalogue lists no total brightness.',
};

/** Why a magnitude is missing, for every other kind. */
export const MAGNITUDE_MISSING_REASON_DEFAULT = 'No brightness is listed for this object.';

/** Why a distance is missing, for the kinds that have a reason of their own. */
export const DISTANCE_MISSING_REASONS: Readonly<Partial<Record<AnnotationKind, string>>> = {
  star: 'Gaia could not measure a parallax for this star.',
  nebula: NEBULA_DISTANCE_MISSING_REASON,
  'supernova-remnant': NEBULA_DISTANCE_MISSING_REASON,
  galaxy: 'No redshift has been measured for this galaxy.',
  quasar: 'No redshift has been measured for this quasar.',
};

/** Why a distance is missing, for every other kind. */
export const DISTANCE_MISSING_REASON_DEFAULT = 'No distance is listed for this object.';

/**
 * Why a distance is missing when the object does have a redshift: catalogues
 * such as HyperLEDA give nearby galaxies a velocity, but one too small (or
 * negative) to turn into a distance. Takes precedence over the reasons by kind,
 * which would otherwise contradict the Redshift row.
 */
export const DISTANCE_MISSING_REASON_SMALL_REDSHIFT =
  'Its redshift is too small to give a reliable distance.';
