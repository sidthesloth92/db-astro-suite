/**
 * AstroGram Data Models
 */
import type { AnnotationKindStyles } from './annotation-kind.model';
import {
  DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
  GlobalAnnotationSettings,
} from './annotation-settings.models';
import { ImageAnnotation } from './annotation.models';
import type { CardThemeId } from './card-theme.model';

export { DEFAULT_GLOBAL_ANNOTATION_SETTINGS };

export interface FilterExposure {
  name: string;
  color: string;
  frames: number;
  seconds: number;
  enabled: boolean;
}

export interface EquipmentItem {
  icon: string;
  label: string;
  value: string;
}

export interface SoftwareItem {
  icon: string;
  label: string;
  name: string;
}

export interface ObjectAnnotation {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
}

/**
 * Aspect ratio applied to a preview surface. `'auto'` defers to the source
 * image's natural dimensions; the named ratios produce a fixed crop matched
 * to a social-media post format (see `preview-sizes.constants.ts`).
 */
export type AspectRatio = '1:1' | '4:5' | '1.91:1' | '9:16' | '3:4' | 'auto';

export interface CardData {
  // Header
  title: string;
  description?: string;
  caption?: string;
  date: string;
  location: string;
  author: string;

  // Integration
  filters: FilterExposure[];

  // Equipment
  equipment: EquipmentItem[];

  // Software
  software: SoftwareItem[];

  // Settings
  bortleScale: number;
  pixelSize: number;
  focalLength: number | null;

  // Appearance
  accentColor: string;
  accentColorRgb?: string; // e.g. "255, 45, 149"
  /** Secondary accent (e.g. cyan OIII ring, "cyan" integration pills). */
  secondaryAccentColor: string;
  cardOpacity: number; // 0 to 1
  backgroundImage: string | null;
  aspectRatio: AspectRatio;
  /** Selected card theme (visual design of the exported card). */
  cardTheme: CardThemeId;

  // Social
  hashtags?: string;

  // Annotations
  annotations?: ImageAnnotation[];
}

export interface StellarMapData {
  backgroundImage: string | null;
  rawFile: File | null;
  aspectRatio: AspectRatio;
  isSolving?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  annotations: ImageAnnotation[];
  filters: AnnotationFilters;
  /** Global visual theme applied to all annotations unless overridden per-annotation. */
  globalAnnotationSettings: GlobalAnnotationSettings;
  /**
   * Ring and label colour of each object kind (galaxy, nebula, star and so
   * on), seeded from the theme palette. Sits between an annotation's own
   * colour override and the global colour: see `resolveAnnotationColor`.
   */
  kindStyles: AnnotationKindStyles;
  /**
   * The type colours as they were when "Use one color" was switched on, put
   * back when it is switched off. Present (not null) only while it is on.
   */
  kindStylesBeforeOneColor?: AnnotationKindStyles | null;
}

export interface AnnotationFilters {
  /**
   * Declutter view for deep-sky objects: when true, only deep-sky objects with
   * a real catalogue designation (Messier, NGC, IC, Caldwell, Sharpless, Abell,
   * UGC, Arp, HCG, vdB, and anything with a common name) are shown; ones that
   * only have a survey number (ESO, MCG or PGC galaxies, the coordinate-style
   * names of GLADE galaxies, bracketed IDs) are hidden. Applied additively on
   * top of the catalogue and type filters. Stars are not affected: they are
   * governed solely by the star toggles and the magnitude limit below.
   */
  onlyNamed: boolean;
  /**
   * "In my image only": when true, objects the server looked for in the
   * uploaded picture and did not find (`isDetected === false`) are hidden.
   * Objects the server did not measure (`isDetected` undefined: stars,
   * nebulae, clusters, large objects, and everything from an older server)
   * are never hidden by it. Applied before the catalogue and type filters,
   * like `onlyNamed`. On by default, and a state that lacks the key counts
   * as on.
   */
  onlyDetected: boolean;
  // Catalogs
  showMessier: boolean;
  showNGC: boolean;
  showIC: boolean;
  showCaldwell: boolean;
  showSharpless: boolean;
  showAbellClusters: boolean;
  // Object types
  showGalaxies: boolean;
  showOpenClusters: boolean;
  showGlobularClusters: boolean;
  showPlanetaryNebulae: boolean;
  showNebulae: boolean;
  /**
   * Supernova remnants. A state that lacks the key (one saved before
   * remnants had their own toggle) counts as on.
   */
  showSupernovaRemnants: boolean;
  showQuasars: boolean;
  /**
   * The Lynds catalogues of bright (LBN) and dark (LDN) nebulae. When not
   * true, an object known only by its Lynds number is hidden, whatever the
   * Nebulae toggle says: a nebula field holds dozens of these numbered
   * patches. One with a popular name, or with an NGC, IC or Sharpless number,
   * is not affected. Off by default, and a state that lacks the key counts as
   * off.
   */
  showLyndsNebulae: boolean;
  // Stars (OR logic: star shows if a matching checkbox is on AND mag <= slider)
  showNamedStars: boolean;
  showHDStars: boolean;
  /** Anonymous survey stars (e.g. Gaia) that are neither named nor HD-catalogued. */
  showFieldStars: boolean;
  maxStarMagnitude: number;
  /**
   * Deep-sky objects fainter than this magnitude are hidden. At its top stop
   * (`DEEP_SKY_MAGNITUDE_ALL`) nothing is hidden. An object with no known
   * magnitude (most nebulae) is never hidden by it. Stars use
   * `maxStarMagnitude` instead.
   */
  maxDeepSkyMagnitude: number;
}

/** Filter keys that are simple booleans (i.e. checkbox-driven). */
export type BooleanAnnotationFilterKey = Exclude<
  keyof AnnotationFilters,
  'maxStarMagnitude' | 'maxDeepSkyMagnitude'
>;

// Default filter configurations
export const DEFAULT_FILTERS: FilterExposure[] = [
  { name: 'L', color: '#ffffff', frames: 54, seconds: 180, enabled: false },
  { name: 'Ha', color: '#E5446D', frames: 72, seconds: 300, enabled: true },
  { name: 'OIII', color: '#5DD8FF', frames: 32, seconds: 300, enabled: true },
  { name: 'SII', color: '#E8A451', frames: 20, seconds: 300, enabled: true },
  { name: 'R', color: '#ff0000', frames: 14, seconds: 120, enabled: false },
  { name: 'G', color: '#00ff00', frames: 15, seconds: 120, enabled: false },
  { name: 'B', color: '#0066ff', frames: 15, seconds: 120, enabled: false },
];

// Dimensions for export
export const ASPECT_RATIOS = {
  '3:4': { width: 1080, height: 1440 },
  '4:5': { width: 1080, height: 1350 },
};

// Helper functions
export function calculateTotalSeconds(filter: FilterExposure): number {
  return filter.frames * filter.seconds;
}

export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m`;
  }

  if (totalSeconds > 0) {
    // Round to 3 decimal places and remove trailing zeros
    const formatted = parseFloat(totalSeconds.toFixed(3));
    return `${formatted}s`;
  }

  return '0s';
}

export function calculateTotalIntegration(filters: FilterExposure[]): number {
  return filters.filter((f) => f.enabled).reduce((total, f) => total + calculateTotalSeconds(f), 0);
}

export function generateInstagramCaption(data: CardData): string {
  const integrationSeconds = calculateTotalIntegration(data.filters);
  const totalTime = formatDuration(integrationSeconds);

  const getFilterEmoji = (name: string) => {
    const n = name.toUpperCase();
    if (n.includes('HA')) return '🔴';
    if (n.includes('OIII')) return '🔵';
    if (n.includes('SII')) return '🟠';
    if (n.includes('L')) return '⚪';
    if (n.includes('R')) return '🟥';
    if (n.includes('G')) return '🟩';
    if (n.includes('B')) return '🟦';
    return '🎞️';
  };

  const enabledFilters = data.filters.filter((f) => f.enabled && f.frames > 0);
  const exposureList = enabledFilters
    .map(
      (f) =>
        `${getFilterEmoji(f.name)} ${f.name} - ${f.frames} * ${f.seconds}s - ${formatDuration(calculateTotalSeconds(f))}`,
    )
    .join('\n');

  const gearList = data.equipment.map((e) => `${e.icon} ${e.label}: ${e.value}`).join('\n');

  const swList = data.software.map((s) => `${s.icon} ${s.label}: ${s.name}`).join('\n');

  const hashtags = data.hashtags ? data.hashtags : '';

  return `${data.caption || ''}

🔭 EXPOSURE DETAILS
${gearList}
🌌 Bortle Scale: ${data.bortleScale}

⏱️ INTEGRATION TIME
${exposureList}
Total Integration: ${totalTime}

💻 SOFTWARE
${swList}

${hashtags}`;
}
