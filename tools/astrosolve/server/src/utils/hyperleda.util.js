import { CatalogBuildError } from "../models/errors.model.js";
import {
  CATALOG_SOURCE_KEYS,
  HYPERLEDA_GALAXY_TYPE,
  HYPERLEDA_QUERY,
  HYPERLEDA_SKIPPED_OBJNAMES,
} from "../constants/catalog-build.constants.js";
import {
  CATALOG_FLAG,
  DISTANCE_METHOD,
  HYPERLEDA_CATALOG,
  MAGNITUDE_BAND,
} from "../constants/catalog.constants.js";
import { redshiftRejection } from "./galaxy-sanity.util.js";
import {
  SPEED_OF_LIGHT_KM_S,
  distanceModulusToLightTravelLy,
} from "./distance.util.js";

/** @typedef {import("../models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Pure helpers of the HyperLEDA galaxy loader: the declination bands the sky
 * is queried in, parsing of the CSV the service returns, naming, and the
 * mapping of one record to a catalogue row.
 */

/**
 * @typedef {Object} HyperLedaBand
 * @property {number} lo - Lower declination bound, degrees (inclusive)
 * @property {number} hi - Upper declination bound, degrees (exclusive, inclusive in the last band)
 * @property {boolean} last - True for the band that ends at the north pole
 */

/**
 * One download of the HyperLEDA table: a declination band of galaxies, or the
 * rows of uncertain nature. Each part is one query and one cache file.
 *
 * @typedef {Object} HyperLedaPart
 * @property {string} file - Cache file name
 * @property {string} filter - SQL restriction of the query
 * @property {string} objectType - The `objtype` whose rows are loaded from this part
 * @property {number} flags - Flag bits every row of this part carries
 * @property {string} label - What the part is, for log lines
 */

/**
 * @typedef {Object} HyperLedaTable
 * @property {string[]} header - Column names, in file order
 * @property {string[][]} records - One array of raw field strings per data row
 * @property {number | null} declaredRows - Row count the service states in its trailer, or null when the trailer is missing
 */

/**
 * @typedef {Object} HyperLedaName
 * @property {string} name - Designation shown for the galaxy
 * @property {string | null} altName - Its second designation, when it has one
 */

/** Hours of right ascension to degrees. */
const DEGREES_PER_HOUR = 15;

/**
 * Classical galaxy designations and how each is written for people. A
 * designation only counts when the whole name matches: `NGC5846:[MTT2005]008`
 * or `NGC2784DW01` name a neighbour of an NGC galaxy, not the galaxy.
 */
const CLASSICAL_DESIGNATIONS = Object.freeze([
  [/^NGC0*(\d+)([A-Z])?$/i, (m) => `NGC ${m[1]}${m[2] ?? ""}`],
  [/^IC0*(\d+)([A-Z])?$/i, (m) => `IC ${m[1]}${m[2] ?? ""}`],
  [/^UGCA0*(\d+)([A-Z])?$/i, (m) => `UGCA ${m[1]}${m[2] ?? ""}`],
  [/^UGC0*(\d+)([A-Z])?$/i, (m) => `UGC ${m[1]}${m[2] ?? ""}`],
  [/^MCG([+-]\d{2}-\d{2}-\d{2,3})([A-Z])?$/i, (m) => `MCG ${m[1]}${m[2] ?? ""}`],
  [/^ESO0*(\d+)-0*(\d+)([A-Z])?$/i, (m) => `ESO ${m[1]}-${m[2]}${m[3] ?? ""}`],
  [/^CGCG(\d+-\d+)([A-Z])?$/i, (m) => `CGCG ${m[1]}${m[2] ?? ""}`],
  [/^MRK0*(\d+)([A-Z])?$/i, (m) => `Mrk ${m[1]}${m[2] ?? ""}`],
  [/^ARP0*(\d+)([A-Z])?$/i, (m) => `Arp ${m[1]}${m[2] ?? ""}`],
  [/^DDO0*(\d+)([A-Z])?$/i, (m) => `DDO ${m[1]}${m[2] ?? ""}`],
  [/^KUG(\d{4}[+-]\d{3})([A-Z])?$/i, (m) => `KUG ${m[1]}${m[2] ?? ""}`],
  [/^(VI{0,3}|IV|I{1,3})ZW0*(\d+)([A-Z])?$/i, (m) => `${m[1].toUpperCase()} Zw ${m[2]}${m[3] ?? ""}`],
  [/^HOLM0*(\d+)([A-Z])?$/i, (m) => `Holm ${m[1]}${m[2] ?? ""}`],
]);

/** An objname that is only the PGC number again (`PGC0037848`). */
const PGC_SELF_NAME = /^PGC\d+$/i;

/** Survey prefix glued to a J2000 coordinate name (`SDSSJ140305.80+541450.3`). */
const COORDINATE_NAME = /^(\d*[A-Za-z]+?)(J\d{4,}[\d.]*[+-]\d[\d.]*[A-Za-z]?)$/;

/** Letter prefix glued to a running number (`GAMA123456`). */
const NUMBERED_NAME = /^([A-Za-z]{2,})(\d+)$/;

/** Trailer line stating how many rows the service returned. */
const DECLARED_ROWS = /^#\s*(\d+)\s+lines?\s+(?:were|was)\s+successfully\s+retrieved/;

/**
 * Lists the declination bands the HyperLEDA table is downloaded in, south to
 * north: -90, -88, ... 88. Every band is half-open so no galaxy is fetched
 * twice, except the last, which includes the pole.
 *
 * @returns {HyperLedaBand[]}
 */
export function hyperLedaBands() {
  const bands = [];
  for (let lo = -90; lo < 90; lo += HYPERLEDA_QUERY.bandDeg) {
    const hi = lo + HYPERLEDA_QUERY.bandDeg;
    bands.push({ lo, hi, last: hi >= 90 });
  }
  return bands;
}

/**
 * Builds the SQL restriction of one band's query.
 *
 * @param {HyperLedaBand} band
 * @returns {string}
 */
export function hyperLedaBandFilter({ lo, hi, last }) {
  return `${HYPERLEDA_QUERY.objectTypeFilter} and de2000>=${lo} and de2000${last ? "<=" : "<"}${hi}`;
}

/**
 * Cache file name of one band (`dec_-90.csv` ... `dec_88.csv`).
 *
 * @param {HyperLedaBand} band
 * @returns {string}
 */
export function hyperLedaBandFileName({ lo }) {
  return `dec_${lo}.csv`;
}

/**
 * The download of one declination band of galaxies.
 *
 * @param {HyperLedaBand} band
 * @returns {HyperLedaPart}
 */
export function hyperLedaBandPart(band) {
  return {
    file: hyperLedaBandFileName(band),
    filter: hyperLedaBandFilter(band),
    objectType: HYPERLEDA_GALAXY_TYPE,
    flags: 0,
    label: `band ${band.lo}..${band.hi}`,
  };
}

/**
 * The download of the rows of uncertain nature (object type `?`) that have a
 * magnitude or a size. HyperLEDA is not sure they are galaxies, but many are
 * real dwarf galaxies that show on a photograph, so they are loaded as
 * galaxies and flagged.
 *
 * @returns {HyperLedaPart}
 */
export function hyperLedaUncertainPart() {
  return {
    file: HYPERLEDA_QUERY.uncertain.file,
    filter: HYPERLEDA_QUERY.uncertain.filter,
    objectType: HYPERLEDA_QUERY.uncertain.objectType,
    flags: CATALOG_FLAG.NATURE_UNCERTAIN,
    label: "uncertain nature",
  };
}

/**
 * Parses the CSV body HyperLEDA returns. Lines starting with `#` and blank
 * lines are noise; the first line left is the header and every other one is a
 * data row. The service ends its answer with a `# N lines were successfully
 * retrieved` comment, returned as `declaredRows` so a caller can tell a
 * complete file from a truncated one.
 *
 * @param {string} body - Raw response body or cache file content
 * @returns {HyperLedaTable}
 */
export function parseHyperLedaCsv(body) {
  let header = null;
  let declaredRows = null;
  const records = [];
  for (const rawLine of String(body ?? "").split("\n")) {
    const line = rawLine.trim();
    if (line === "") continue;
    if (line.startsWith("#")) {
      const declared = DECLARED_ROWS.exec(line);
      if (declared) declaredRows = Number(declared[1]);
      continue;
    }
    if (header === null) header = line.split(",").map((field) => field.trim());
    else records.push(line.split(","));
  }
  return { header: header ?? [], records, declaredRows };
}

/**
 * Checks that a parsed HyperLEDA answer is complete: it has the expected
 * columns and exactly as many rows as its trailer declares.
 *
 * @param {HyperLedaTable} table
 * @param {string} origin - What was parsed (a file path or URL), for the error
 * @returns {void}
 * @throws {CatalogBuildError} When the answer is truncated or not a HyperLEDA table
 */
export function assertCompleteHyperLedaTable(table, origin) {
  const missing = HYPERLEDA_QUERY.fields.filter((field) => !table.header.includes(field));
  if (missing.length > 0) {
    throw new CatalogBuildError(
      CATALOG_SOURCE_KEYS.hyperLeda,
      `${origin} is not a HyperLEDA table: missing column(s) ${missing.join(", ")}.`,
    );
  }
  if (table.declaredRows !== table.records.length) {
    throw new CatalogBuildError(
      CATALOG_SOURCE_KEYS.hyperLeda,
      `${origin} is incomplete: ${table.records.length} rows, but the service declared ${table.declaredRows ?? "no count"}.`,
    );
  }
}

/**
 * Reads the single number of a `count(*)` answer.
 *
 * @param {string} body - Raw response body
 * @returns {number | null} The count, or null when the answer has none
 */
export function parseHyperLedaCount(body) {
  const { records } = parseHyperLedaCsv(body);
  const count = Number.parseInt(records[0]?.[0] ?? "", 10);
  return Number.isFinite(count) ? count : null;
}

/**
 * Writes a survey designation with a space between the survey and the
 * identifier: `SDSSJ140305.80+541450.3` gives `SDSS J140305.80+541450.3`,
 * `GAMA123456` gives `GAMA 123456`. Names of any other shape are returned
 * with underscores turned into spaces and nothing else changed.
 *
 * @param {string} objname
 * @returns {string}
 */
function formatSurveyName(objname) {
  const name = objname.replace(/_/g, " ").trim();
  const coordinate = COORDINATE_NAME.exec(name);
  if (coordinate) return `${coordinate[1]} ${coordinate[2]}`;
  const numbered = NUMBERED_NAME.exec(name);
  if (numbered) return `${numbered[1]} ${numbered[2]}`;
  return name;
}

/**
 * Chooses the name a HyperLEDA galaxy is shown under. A classical designation
 * (NGC, IC, UGC, UGCA, MCG, ESO, CGCG, Mrk, Arp, DDO, KUG, Zwicky, Holmberg)
 * becomes the name, written for people (`NGC5457` gives `NGC 5457`,
 * `UGC02826` gives `UGC 2826`, `ESO123-045` gives `ESO 123-45`,
 * `MCG+09-23-028` gives `MCG +09-23-028`), and the PGC number becomes the
 * second designation. Any other objname (a survey or coordinate name) leaves
 * the PGC number as the name and becomes the second designation itself, or
 * nothing when it is only the PGC number again.
 *
 * @param {string | null | undefined} objname - HyperLEDA principal designation
 * @param {number} pgc - PGC number
 * @returns {HyperLedaName}
 */
export function formatHyperLedaName(objname, pgc) {
  const pgcName = `PGC ${pgc}`;
  const raw = (objname ?? "").trim();
  if (raw === "" || PGC_SELF_NAME.test(raw)) return { name: pgcName, altName: null };
  for (const [pattern, format] of CLASSICAL_DESIGNATIONS) {
    const match = pattern.exec(raw);
    if (!match) continue;
    const upper = match.map((group) => group?.toUpperCase());
    return { name: format(upper), altName: pgcName };
  }
  return { name: pgcName, altName: formatSurveyName(raw) };
}

/**
 * Parses an optional numeric field.
 *
 * @param {string | undefined} field
 * @returns {number | null} The number, or null when the field is empty or not a number
 */
function optionalNumber(field) {
  const text = (field ?? "").trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * Builds a record reader for a parsed table: looks fields up by column name,
 * so the mapping does not depend on the column order of the file.
 *
 * @param {string[]} header
 * @returns {(record: string[], field: string) => string} Trimmed field value ("" when absent)
 */
function fieldReader(header) {
  const position = new Map(header.map((name, index) => [name, index]));
  return (record, field) => (record[position.get(field)] ?? "").trim();
}

/** Magnitude fields in order of preference, with the band each one is in. */
const MAGNITUDE_FIELDS = Object.freeze([
  ["bt", MAGNITUDE_BAND.B],
  ["vt", MAGNITUDE_BAND.V],
  ["it", MAGNITUDE_BAND.I],
  ["kt", MAGNITUDE_BAND.K],
]);

/**
 * Builds the mapper from one HyperLEDA record to a catalogue row for a table
 * with the given header. The mapper returns null for anything that is not of
 * the wanted object type (by default a single galaxy; the multiple-system rows
 * are abstract group ids) or has no position. Every row it returns is stored
 * as a galaxy:
 *
 * - position: `al2000` is in hours, so `ra = al2000 * 15`;
 * - size: `logd25` is log10 of the diameter in units of 0.1 arcmin;
 * - axis ratio: `logr25` is log10 of major / minor axis;
 * - magnitude: total B, else V, else I, else K, with its band;
 * - distance: the redshift-independent modulus `mod0` (standard candle) when
 *   there is one, else the redshift modulus `modz`, as a light-travel distance;
 * - redshift: `v / c` from the heliocentric velocity.
 *
 * A redshift distance that the galaxy's own magnitude contradicts (see
 * `redshiftRejection`) is not stored: the row then has neither a redshift nor
 * a distance and carries the "redshift rejected" flag. A standard-candle
 * distance is always kept. The Milky Way's own entry (`GALAXY`) is skipped.
 *
 * @param {string[]} header - Column names of the table
 * @param {Object} [options]
 * @param {string} [options.objectType] - The `objtype` to keep (defaults to a single galaxy)
 * @param {number} [options.flags=0] - Flag bits every returned row carries
 * @returns {(record: string[]) => (CatalogRow | null)}
 */
export function hyperLedaRowMapper(header, { objectType = HYPERLEDA_GALAXY_TYPE, flags: partFlags = 0 } = {}) {
  const read = fieldReader(header);
  return function toCatalogRow(record) {
    if (read(record, "objtype") !== objectType) return null;
    const pgc = Number.parseInt(read(record, "pgc"), 10);
    const raHours = optionalNumber(read(record, "al2000"));
    const dec = optionalNumber(read(record, "de2000"));
    if (!Number.isFinite(pgc) || raHours === null || dec === null) return null;
    const objname = read(record, "objname");
    if (HYPERLEDA_SKIPPED_OBJNAMES.includes(objname.toUpperCase())) return null;

    const { name, altName } = formatHyperLedaName(objname, pgc);

    let magnitude = null;
    let magBand = null;
    for (const [field, band] of MAGNITUDE_FIELDS) {
      magnitude = optionalNumber(read(record, field));
      if (magnitude !== null) {
        magBand = band;
        break;
      }
    }

    const mod0 = optionalNumber(read(record, "mod0"));
    const modz = optionalNumber(read(record, "modz"));
    const velocity = optionalNumber(read(record, "v"));
    let redshift = velocity === null ? null : velocity / SPEED_OF_LIGHT_KM_S;
    let distanceLy = distanceModulusToLightTravelLy(mod0 ?? modz);
    let distanceMethod = null;
    let flags = partFlags;
    if (distanceLy !== null) {
      distanceMethod = mod0 !== null ? DISTANCE_METHOD.STANDARD_CANDLE : DISTANCE_METHOD.REDSHIFT;
    }
    if (
      distanceMethod === DISTANCE_METHOD.REDSHIFT &&
      redshiftRejection({ magnitude, magBand, distanceModulus: modz, redshift }) !== null
    ) {
      redshift = null;
      distanceLy = null;
      distanceMethod = null;
      flags |= CATALOG_FLAG.REDSHIFT_REJECTED;
    }

    const logD25 = optionalNumber(read(record, "logd25"));
    const logR25 = optionalNumber(read(record, "logr25"));

    return {
      catalog: HYPERLEDA_CATALOG,
      entryId: `PGC ${pgc}`,
      name,
      commonName: null,
      type: "G",
      ra: raHours * DEGREES_PER_HOUR,
      dec,
      magnitude,
      sizeArcmin: logD25 === null ? null : 0.1 * Math.pow(10, logD25),
      distanceLy,
      altName,
      magBand,
      distanceMethod,
      redshift,
      morphType: read(record, "type") || null,
      axisRatio: logR25 === null ? null : Math.min(1, Math.pow(10, -logR25)),
      positionAngle: optionalNumber(read(record, "pa")),
      flags: flags === 0 ? null : flags,
    };
  };
}
