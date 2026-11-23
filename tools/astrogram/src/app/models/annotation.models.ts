import { AnnotationStyle } from './annotation-settings.models';

/**
 * How the distance to an object is known. An object whose distance has no
 * method recorded is treated as a plain measured distance.
 */
export type DistanceMethod =
  | 'parallax'
  | 'redshift'
  | 'standard-candle'
  | 'photometric-redshift'
  | 'literature'
  | 'estimated';

export interface ImageAnnotation {
  id: string; // Target name or UUID
  xPercent: number; // Relative to *original* uncropped image width (0-100)
  yPercent: number; // Relative to *original* uncropped image height (0-100)
  radiusDb: number; // Size derived from local DB or SIMBAD (arcmin -> pixels based on WCS scale)
  label: string; // E.g., "M 42" or "Orion Nebula"
  /**
   * Shorter text drawn on the map in place of `label`: set by the solve
   * mapping when the label is a coordinate-style survey name (for example
   * `2MASX J1403+5414` for `2MASX J14030580+5414503`) and no other object of
   * the same solve would be drawn with the same text. Absent otherwise.
   */
  mapLabel?: string;
  visible: boolean; // Governed by UI filters
  source?: 'local' | 'simbad' | 'custom';
  catalog?: string; // 'M', 'C', 'NGC/IC', 'Sh2', 'ACO', 'HD', 'Star', etc.
  type?: string; // OpenNGC type code: 'G', 'PN', 'HII', 'GClus', 'Star', etc.
  name?: string;
  commonName?: string;
  magnitude?: number;
  /** Photometric band of `magnitude` (for example "B", "V", "G"), when known. */
  magnitudeBand?: string;
  /** Distance to the object in light-years, when known. */
  distanceLy?: number;
  /** How `distanceLy` is known, when the catalogue says. */
  distanceMethod?: DistanceMethod;
  /** Redshift z, when known. */
  redshift?: number;
  /** Galaxy morphology (for example "SABc"), when known. */
  morphType?: string;
  /** Angular size in arcminutes, when known. */
  sizeArcmin?: number;
  /**
   * Whether the object shows in the uploaded picture: true or false when the
   * server measured it, undefined when it did not (stars, nebulae, clusters
   * and large objects are never measured).
   */
  isDetected?: boolean;
  /** All coincident designations for this position, best-name-first. */
  aliases?: AnnotationAlias[];
  /** Distinct human-readable category labels (e.g. "Galaxy", "Star"). */
  categories?: string[];
  /** Per-annotation visual overrides. Absent = inherit GlobalAnnotationSettings. */
  style?: AnnotationStyle;
}

/** One alternative designation for an annotation, shown in the detail pane. */
export interface AnnotationAlias {
  name: string;
  catalog?: string;
  type?: string;
  magnitude?: number | null;
}

export interface LocalAstroObject {
  id: string; // Common name equivalent to Astrometry output (e.g., M 42)
  name?: string; // Friendly name (e.g., Orion Nebula)
  type: string; // 'G', 'PN', 'EN', 'Star', etc.
  mag: number; // Visual magnitude
  sizeArcmin: number; // Size in arcminutes (for default radius scaling)
}
