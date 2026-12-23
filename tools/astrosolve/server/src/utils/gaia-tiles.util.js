import { GAIA_ARCHIVE } from "../constants/catalog-build.constants.js";
import { parallaxToLy } from "./distance.util.js";

/**
 * Pure helpers of the Gaia loader and the Gaia verification: the tiles the
 * sky is swept in, the archive queries, and the parsing of its answers.
 */

/**
 * A box on the sky. Both axes are half-open, `[lo, hi)`, so neighbouring
 * boxes never share a star.
 *
 * @typedef {Object} SkyBox
 * @property {number} raLo
 * @property {number} raHi
 * @property {number} decLo
 * @property {number} decHi
 */

/**
 * One star as the archive returns it.
 *
 * @typedef {Object} GaiaStar
 * @property {string} sourceId - Gaia DR3 source id (kept as text: it exceeds 2^53)
 * @property {number} ra - Right ascension, degrees
 * @property {number} dec - Declination, degrees
 * @property {number | null} magnitude - G magnitude
 * @property {number | null} parallax - Parallax in milliarcseconds
 */

/** Columns of every data query, in this order. */
const DATA_COLUMNS = "source_id, ra, dec, phot_g_mean_mag, parallax";

/**
 * Enumerates the tiles covering the whole sky, south to north and by rising
 * right ascension inside a declination band.
 *
 * @returns {SkyBox[]}
 */
export function gaiaTiles() {
  const tiles = [];
  for (let decLo = -90; decLo < 90; decLo += GAIA_ARCHIVE.tileDeg) {
    const decHi = Math.min(90, decLo + GAIA_ARCHIVE.tileDeg);
    for (let raLo = 0; raLo < 360; raLo += GAIA_ARCHIVE.tileDeg) {
      tiles.push({ raLo, raHi: Math.min(360, raLo + GAIA_ARCHIVE.tileDeg), decLo, decHi });
    }
  }
  return tiles;
}

/**
 * Stable progress key of a tile.
 *
 * @param {SkyBox} tile
 * @returns {string}
 */
export function gaiaTileKey({ raLo, raHi, decLo, decHi }) {
  return `${raLo}_${raHi}_${decLo}_${decHi}`;
}

/**
 * Key of the tile a position falls in. The pole itself counts to the last
 * declination band.
 *
 * @param {number} ra - Right ascension, degrees
 * @param {number} dec - Declination, degrees
 * @returns {string}
 */
export function gaiaTileKeyOf(ra, dec) {
  const size = GAIA_ARCHIVE.tileDeg;
  const raLo = Math.min(360 - size, Math.floor(ra / size) * size);
  const decLo = Math.min(90 - size, Math.floor((dec + 90) / size) * size - 90);
  return gaiaTileKey({ raLo, raHi: raLo + size, decLo, decHi: decLo + size });
}

/**
 * ADQL restriction of a box, magnitude limit included.
 *
 * @param {SkyBox} box
 * @returns {string}
 */
function boxCondition({ raLo, raHi, decLo, decHi }) {
  return (
    `phot_g_mean_mag <= ${GAIA_ARCHIVE.magnitudeLimit} ` +
    `AND ra >= ${raLo} AND ra < ${raHi} AND dec >= ${decLo} AND dec < ${decHi}`
  );
}

/**
 * ADQL query returning the stars of a box.
 *
 * @param {SkyBox} box
 * @returns {string}
 */
export function gaiaDataQuery(box) {
  return `SELECT ${DATA_COLUMNS} FROM ${GAIA_ARCHIVE.table} WHERE ${boxCondition(box)}`;
}

/**
 * ADQL query returning the number of stars in a box.
 *
 * @param {SkyBox} box
 * @returns {string}
 */
export function gaiaCountQuery(box) {
  return `SELECT COUNT(*) AS n FROM ${GAIA_ARCHIVE.table} WHERE ${boxCondition(box)}`;
}

/**
 * ADQL query returning the star count of every tile in one answer: one row
 * per tile with its right ascension bin, its declination bin and the count.
 *
 * @returns {string}
 */
export function gaiaGroupedCountQuery() {
  const size = GAIA_ARCHIVE.tileDeg;
  return (
    `SELECT FLOOR(ra/${size}) AS ra_bin, FLOOR((dec+90)/${size}) AS dec_bin, COUNT(*) AS n ` +
    `FROM ${GAIA_ARCHIVE.table} WHERE phot_g_mean_mag <= ${GAIA_ARCHIVE.magnitudeLimit} ` +
    `GROUP BY ra_bin, dec_bin`
  );
}

/**
 * Splits the data lines of a CSV answer from its header.
 *
 * @param {string} body
 * @returns {{ header: string[], lines: string[] }}
 */
function csvLines(body) {
  const lines = String(body ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const [first, ...rest] = lines;
  return { header: (first ?? "").split(",").map((name) => name.trim()), lines: rest };
}

/**
 * Parses the answer of the grouped count query into a count per tile key.
 * Tiles the archive holds no star in are simply absent.
 *
 * @param {string} body - CSV answer (`ra_bin,dec_bin,n`)
 * @returns {Map<string, number> | null} Counts by tile key, or null when the answer is not that table
 */
export function parseGaiaGroupedCounts(body) {
  const { header, lines } = csvLines(body);
  if (header.join(",") !== "ra_bin,dec_bin,n") return null;
  const size = GAIA_ARCHIVE.tileDeg;
  const counts = new Map();
  for (const line of lines) {
    const [raBin, decBin, n] = line.split(",").map(Number);
    if (![raBin, decBin, n].every(Number.isFinite)) return null;
    // A star exactly on the pole lands in a bin of its own: it belongs to the last band.
    const raLo = Math.min(360 - size, raBin * size);
    const decLo = Math.min(90 - size, decBin * size - 90);
    const key = gaiaTileKey({ raLo, raHi: raLo + size, decLo, decHi: decLo + size });
    counts.set(key, (counts.get(key) ?? 0) + n);
  }
  return counts;
}

/**
 * Parses the answer of a count query.
 *
 * @param {string} body - CSV answer (`n` and one number)
 * @returns {number | null} The count, or null when the answer is not a count
 */
export function parseGaiaCount(body) {
  const { header, lines } = csvLines(body);
  const count = Number.parseInt(lines[0] ?? "", 10);
  return header.join(",") === "n" && Number.isFinite(count) ? count : null;
}

/**
 * Parses the answer of a data query into stars.
 *
 * @param {string} body - CSV answer with the data columns
 * @returns {GaiaStar[] | null} The stars, or null when the answer is not that table
 */
export function parseGaiaStars(body) {
  const { header, lines } = csvLines(body);
  if (header.join(", ") !== DATA_COLUMNS) return null;
  const optional = (text) => {
    const value = text === undefined || text === "" ? Number.NaN : Number(text);
    return Number.isFinite(value) ? value : null;
  };
  const stars = [];
  for (const line of lines) {
    const fields = line.split(",");
    const ra = optional(fields[1]);
    const dec = optional(fields[2]);
    if (!fields[0] || ra === null || dec === null) return null;
    stars.push({
      sourceId: fields[0],
      ra,
      dec,
      magnitude: optional(fields[3]),
      parallax: optional(fields[4]),
    });
  }
  return stars;
}

/**
 * Cuts a tile into right ascension strips small enough to be fetched in one
 * request each, given how many stars the archive says the tile holds.
 *
 * @param {SkyBox} tile
 * @param {number} starCount - The archive's count of the tile
 * @returns {SkyBox[]} One box per request, covering the tile exactly once
 */
export function gaiaTileStrips(tile, starCount) {
  const strips = Math.max(1, Math.ceil(starCount / GAIA_ARCHIVE.rowsPerRequest));
  const width = (tile.raHi - tile.raLo) / strips;
  return Array.from({ length: strips }, (_, index) => ({
    raLo: tile.raLo + index * width,
    // The last strip ends exactly on the tile edge, whatever the rounding.
    raHi: index === strips - 1 ? tile.raHi : tile.raLo + (index + 1) * width,
    decLo: tile.decLo,
    decHi: tile.decHi,
  }));
}

/**
 * Maps a Gaia star to the values of its catalogue row, in the column order
 * `catalog, entryId, name, commonName, type, ra, dec, magnitude, sizeArcmin,
 * distanceLy`. Only a positive parallax yields a distance.
 *
 * @param {GaiaStar} star
 * @returns {Array<string | number | null>}
 */
export function gaiaStarToRowValues(star) {
  const name = `Gaia DR3 ${star.sourceId}`;
  return [
    "Gaia",
    name,
    name,
    null,
    "Star",
    star.ra,
    star.dec,
    star.magnitude,
    null,
    parallaxToLy(star.parallax),
  ];
}
