import type { MeasurementSummary } from '../../models/measurement-summary.model';

/**
 * Metadata produced by the Astrometry.net plate-solve step.
 */
export interface SolveMetadata {
  ra: number;
  dec: number;
  scale: number;
  wcs: string;
  radius_searched: number;
}

/**
 * One designation contributing to a merged object — how a single sky position
 * is identified across catalogs (e.g. "Navi" / "HD 5394" / "Gaia DR3 ...").
 */
export interface ObjectAlias {
  name: string;
  type: string;
  magnitude: number | null;
  source: 'local' | 'simbad';
  catalog?: string;
}

/**
 * Where an object sits on the solved image, as fractions of its width and
 * height: 0 to 1, origin at the top-left corner, y pointing down.
 */
export interface ImagePosition {
  x: number;
  y: number;
}

/**
 * The server's verdict on whether an object really shows in the uploaded
 * picture, from measuring the image at the object's position.
 */
export interface ObjectVisibility {
  /** Signal-to-noise ratio measured at the object, or null when it could not be computed. */
  snr: number | null;
  /** True when light from the object is really there. */
  confirmed: boolean;
}

/**
 * A single celestial object returned by the plate-solve catalog query.
 */
export interface CatalogObject {
  name: string;
  type: string;
  ra: number;
  dec: number;
  /** Apparent magnitude in the band given by `magnitudeBand`, or null when unknown. */
  magnitude: number | null;
  source: 'local' | 'simbad';
  catalog?: string;
  entryId?: string;
  commonName?: string;
  sizeArcmin?: number | null;
  /** Distance to the object in light-years, when known. */
  distanceLy?: number | null;
  /** All coincident designations for this position, best-name-first. */
  aliases?: ObjectAlias[];
  /** Distinct human-readable category labels (e.g. "Galaxy", "Star"). */
  categories?: string[];
  /**
   * Photometric band of `magnitude` (for example `B`, `V`, `G`, `R`, `I`, `K`,
   * `W1`, `m10`). Absent from older servers.
   */
  magnitudeBand?: string | null;
  /**
   * How `distanceLy` is known: `parallax`, `redshift`, `standard-candle`,
   * `photometric-redshift`, `literature` or `estimated`. Any other value is
   * treated as a plain measured distance. Absent from older servers.
   */
  distanceMethod?: string | null;
  /** Redshift z, when known. Absent from older servers. */
  redshift?: number | null;
  /** Galaxy morphology (for example `SABc`, `E`, `S0-a`). Absent from older servers. */
  morphType?: string | null;
  /** Where the object sits on the image. Absent from older servers. */
  position?: ImagePosition | null;
  /**
   * Whether the object shows in the picture. Null when the server did not
   * measure it: large objects, nebulae, clusters and stars are never measured.
   * Absent from older servers.
   */
  visibility?: ObjectVisibility | null;
}

/**
 * Domain model returned by `AstrosolveService.solveImage()`.
 * This is the unwrapped `details` payload — components work directly with this shape.
 */
export interface AstroSolveResponse {
  metadata: SolveMetadata;
  objects: CatalogObject[];
  warnings?: string[];
  /** Outcome of the faint-object check on the picture. Absent from older servers. */
  measurement?: MeasurementSummary;
}

/**
 * Raw response body returned by POST /api/v1/solve on success (API contract shape).
 */
export interface AstroSolveApiResponse {
  code: string;
  message: string;
  details: AstroSolveResponse;
}
