import type { AnnotationFilters } from '../models/card-data.model';
import { DEEP_SKY_MAGNITUDE_ALL } from './annotation-magnitude.constants';

/**
 * Filters of a fresh Stellar map: the state when the app starts and after
 * "Clear image & data". One source for both, so the two can never drift.
 */
export const DEFAULT_ANNOTATION_FILTERS: Readonly<AnnotationFilters> = {
  // Off by default: most galaxies in a frame only have a survey number
  // (PGC), and hiding them left users unable to find them.
  onlyNamed: false,
  // On by default: a catalogued galaxy or quasar that left no light in
  // the picture is clutter. It never hides an object the server did not
  // measure.
  onlyDetected: true,
  showMessier: true,
  showNGC: true,
  showIC: true,
  showCaldwell: true,
  showSharpless: true,
  showAbellClusters: true,
  showGalaxies: true,
  showOpenClusters: true,
  showGlobularClusters: true,
  showPlanetaryNebulae: true,
  showNebulae: true,
  showSupernovaRemnants: true,
  // Off by default: the numbered patches of the Lynds catalogues (LDN, LBN)
  // made up most of the labels on a nebula field and buried the targets.
  showLyndsNebulae: false,
  // Quasars and anonymous field stars are opt-in: on a wide field they
  // outnumber everything else and bury the deep-sky targets.
  showQuasars: false,
  showNamedStars: true,
  showHDStars: true,
  showFieldStars: false,
  maxStarMagnitude: 7,
  // All: the first view keeps every deep-sky object. Drag left to thin out
  // faint galaxies and quasars.
  maxDeepSkyMagnitude: DEEP_SKY_MAGNITUDE_ALL,
};
