/**
 * Pure spherical geometry for the catalogue builder: separations, galactic
 * latitude, the B1950 to J2000 precession and an in-memory index of sky
 * positions for nearest-neighbour searches over millions of points.
 */

const DEG = Math.PI / 180;

/** Arcseconds per degree. */
export const ARCSEC_PER_DEG = 3600;

/** North galactic pole, J2000 (degrees), and the sine and cosine of its declination. */
const NGP_RA_DEG = 192.85948;
const NGP_DEC_DEG = 27.12825;
const SIN_NGP_DEC = Math.sin(NGP_DEC_DEG * DEG);
const COS_NGP_DEC = Math.cos(NGP_DEC_DEG * DEG);

/**
 * Rotation matrix from mean equinox B1950 (FK4, without the elliptic terms)
 * to J2000 (FK5), from the Standards Of Fundamental Astronomy. Good to a
 * fraction of an arcsecond for objects without a measured proper motion,
 * which is far below the position accuracy of the old nebula catalogues.
 */
const B1950_TO_J2000 = Object.freeze([
  [0.9999256794956877, -0.0111814832204662, -0.0048590038153592],
  [0.0111814832391717, 0.9999374848933135, -0.0000271625947142],
  [0.0048590037723143, -0.0000271702937440, 0.9999881946023742],
]);

/**
 * Great-circle separation of two positions (haversine form, exact at any
 * separation and stable for the arcsecond scale the builder works at).
 *
 * @param {number} ra1 - Right ascension of the first position, degrees
 * @param {number} dec1 - Declination of the first position, degrees
 * @param {number} ra2 - Right ascension of the second position, degrees
 * @param {number} dec2 - Declination of the second position, degrees
 * @returns {number} Separation in degrees
 */
export function angularSeparationDeg(ra1, dec1, ra2, dec2) {
  const sinHalfDec = Math.sin(((dec2 - dec1) * DEG) / 2);
  const sinHalfRa = Math.sin(((ra2 - ra1) * DEG) / 2);
  const a =
    sinHalfDec * sinHalfDec +
    Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * sinHalfRa * sinHalfRa;
  return (2 * Math.asin(Math.min(1, Math.sqrt(a)))) / DEG;
}

/**
 * Galactic latitude of a J2000 position: its angular distance from the plane
 * of the Milky Way, positive towards the north galactic pole.
 *
 * @param {number} ra - Right ascension, degrees
 * @param {number} dec - Declination, degrees
 * @returns {number} Galactic latitude b in degrees (-90 to 90)
 */
export function galacticLatitudeDeg(ra, dec) {
  const sinB =
    Math.sin(dec * DEG) * SIN_NGP_DEC +
    Math.cos(dec * DEG) * COS_NGP_DEC * Math.cos((ra - NGP_RA_DEG) * DEG);
  return Math.asin(Math.max(-1, Math.min(1, sinB))) / DEG;
}

/**
 * Precesses a B1950 position to J2000.
 *
 * @param {number} ra - Right ascension B1950, degrees
 * @param {number} dec - Declination B1950, degrees
 * @returns {{ ra: number, dec: number }} The J2000 position, degrees (ra in 0 to 360)
 */
export function precessB1950ToJ2000(ra, dec) {
  const cosDec = Math.cos(dec * DEG);
  const v = [cosDec * Math.cos(ra * DEG), cosDec * Math.sin(ra * DEG), Math.sin(dec * DEG)];
  const [x, y, z] = B1950_TO_J2000.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
  const raJ2000 = Math.atan2(y, x) / DEG;
  return {
    ra: raJ2000 < 0 ? raJ2000 + 360 : raJ2000,
    dec: Math.asin(Math.max(-1, Math.min(1, z))) / DEG,
  };
}

/**
 * Parses a sexagesimal right ascension ("05 40 53.3", "05:40:53.3" or
 * "05 40.9", hours) into degrees.
 *
 * @param {string | null | undefined} text
 * @returns {number | null} Degrees, or null when the text is not a right ascension
 */
export function parseSexagesimalRa(text) {
  const hours = parseSexagesimal(text);
  return hours === null ? null : hours * 15;
}

/**
 * Parses a sexagesimal declination ("-01 29 58", "+58 05", "-01:29:58",
 * degrees) into degrees. The sign applies to the whole value, so "-00 30"
 * is half a degree south.
 *
 * @param {string | null | undefined} text
 * @returns {number | null} Degrees, or null when the text is not a declination
 */
export function parseSexagesimalDec(text) {
  return parseSexagesimal(text);
}

/**
 * Parses "a b c" or "a:b:c" (one to three parts, the last may be fractional)
 * as a + b/60 + c/3600 with the sign of the leading part.
 *
 * @param {string | null | undefined} text
 * @returns {number | null}
 */
function parseSexagesimal(text) {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return null;
  const negative = trimmed.startsWith("-");
  const parts = trimmed.replace(/^[+-]/, "").trim().split(/[\s:]+/).map(Number);
  if (parts.length === 0 || parts.length > 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  const value = parts.reduce((sum, part, index) => sum + part / 60 ** index, 0);
  return negative ? -value : value;
}

/**
 * An in-memory index of sky positions for "which point lies within r of
 * here" searches. The sky is cut into declination bands of one cell height;
 * inside a band the right ascension is cut into cells of about the same true
 * width, so a search only looks at the few cells around the target. Built
 * once from typed arrays, it holds millions of points in a few tens of
 * megabytes.
 */
export class SkyPointIndex {
  /** @type {Float64Array} */
  #ra;
  /** @type {Float64Array} */
  #dec;
  /** @type {number} */
  #cellDeg;
  /** @type {number} */
  #bands;
  /** Number of RA cells in each band. @type {Int32Array} */
  #cellsInBand;
  /** Offset of each band's first cell in `#cellStart`. @type {Int32Array} */
  #bandOffset;
  /** Start of each cell's run in `#order` (one extra entry at the end). @type {Int32Array} */
  #cellStart;
  /** Point indexes sorted by cell. @type {Int32Array} */
  #order;

  /**
   * @param {Float64Array | number[]} ra - Right ascensions, degrees
   * @param {Float64Array | number[]} dec - Declinations, degrees
   * @param {number} cellDeg - Cell size in degrees; searches may use any radius up to it
   */
  constructor(ra, dec, cellDeg) {
    this.#ra = Float64Array.from(ra);
    this.#dec = Float64Array.from(dec);
    this.#cellDeg = cellDeg;
    this.#bands = Math.max(1, Math.ceil(180 / cellDeg));
    this.#cellsInBand = new Int32Array(this.#bands);
    this.#bandOffset = new Int32Array(this.#bands + 1);
    for (let band = 0; band < this.#bands; band++) {
      // Narrowest part of the band decides how many cells fit around it.
      const edgeDec = Math.min(90, Math.max(Math.abs(-90 + band * cellDeg), Math.abs(-90 + (band + 1) * cellDeg)));
      const cells = Math.max(1, Math.floor((360 * Math.cos(edgeDec * DEG)) / cellDeg));
      this.#cellsInBand[band] = cells;
      this.#bandOffset[band + 1] = this.#bandOffset[band] + cells;
    }
    const totalCells = this.#bandOffset[this.#bands];
    const counts = new Int32Array(totalCells + 1);
    const cellOf = new Int32Array(this.#ra.length);
    for (let i = 0; i < this.#ra.length; i++) {
      const cell = this.#cellOf(this.#ra[i], this.#dec[i]);
      cellOf[i] = cell;
      counts[cell + 1]++;
    }
    for (let cell = 0; cell < totalCells; cell++) counts[cell + 1] += counts[cell];
    this.#cellStart = counts;
    this.#order = new Int32Array(this.#ra.length);
    const cursor = Int32Array.from(counts.subarray(0, totalCells));
    for (let i = 0; i < this.#ra.length; i++) this.#order[cursor[cellOf[i]]++] = i;
  }

  /** @returns {number} Number of points in the index */
  get size() {
    return this.#ra.length;
  }

  /**
   * @param {number} dec
   * @returns {number} Band of a declination
   */
  #bandOf(dec) {
    return Math.min(this.#bands - 1, Math.max(0, Math.floor((dec + 90) / this.#cellDeg)));
  }

  /**
   * @param {number} ra
   * @param {number} dec
   * @returns {number} Global cell number of a position
   */
  #cellOf(ra, dec) {
    const band = this.#bandOf(dec);
    const cells = this.#cellsInBand[band];
    const wrapped = ((ra % 360) + 360) % 360;
    return this.#bandOffset[band] + Math.min(cells - 1, Math.floor((wrapped / 360) * cells));
  }

  /**
   * Calls `visit(index, separationDeg)` for every point within the radius.
   *
   * @param {number} ra - Target right ascension, degrees
   * @param {number} dec - Target declination, degrees
   * @param {number} radiusDeg - Search radius, degrees (at most the cell size)
   * @param {(index: number, separationDeg: number) => void} visit
   * @returns {void}
   */
  forEachWithin(ra, dec, radiusDeg, visit) {
    const firstBand = this.#bandOf(dec - radiusDeg);
    const lastBand = this.#bandOf(dec + radiusDeg);
    for (let band = firstBand; band <= lastBand; band++) {
      const cells = this.#cellsInBand[band];
      const cellWidthDeg = 360 / cells;
      // Half-width of the search in RA at the declination where it is widest.
      const widestDec = Math.min(89.999, Math.max(Math.abs(dec - radiusDeg), Math.abs(dec + radiusDeg)));
      const raReach = Math.min(180, radiusDeg / Math.cos(widestDec * DEG));
      const span = Math.min(cells, Math.ceil(raReach / cellWidthDeg) * 2 + 1);
      const wrapped = ((ra % 360) + 360) % 360;
      const centre = Math.min(cells - 1, Math.floor((wrapped / 360) * cells));
      const first = centre - Math.floor(span / 2);
      for (let step = 0; step < span; step++) {
        const cell = this.#bandOffset[band] + ((((first + step) % cells) + cells) % cells);
        for (let k = this.#cellStart[cell]; k < this.#cellStart[cell + 1]; k++) {
          const index = this.#order[k];
          const separation = angularSeparationDeg(ra, dec, this.#ra[index], this.#dec[index]);
          if (separation <= radiusDeg) visit(index, separation);
        }
      }
    }
  }

  /**
   * Finds the point nearest to a position, within a radius.
   *
   * @param {number} ra - Target right ascension, degrees
   * @param {number} dec - Target declination, degrees
   * @param {number} radiusDeg - Search radius, degrees (at most the cell size)
   * @returns {number} Index of the nearest point, or -1 when none is within the radius
   */
  nearestWithin(ra, dec, radiusDeg) {
    let best = -1;
    let bestSeparation = Infinity;
    this.forEachWithin(ra, dec, radiusDeg, (index, separation) => {
      if (separation < bestSeparation) {
        best = index;
        bestSeparation = separation;
      }
    });
    return best;
  }
}
