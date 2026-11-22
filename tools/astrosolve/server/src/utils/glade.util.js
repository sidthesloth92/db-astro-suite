import { GLADE_SOURCE } from "../constants/catalog-build.constants.js";
import {
  CATALOG_FLAG,
  DISTANCE_METHOD,
  GLADE_CATALOG,
  MAGNITUDE_BAND,
} from "../constants/catalog.constants.js";
import {
  SPEED_OF_LIGHT_KM_S,
  luminosityDistanceMpcToLightTravelLy,
} from "./distance.util.js";
import { distanceModulusOfMpc, redshiftRejection } from "./galaxy-sanity.util.js";

/** @typedef {import("../models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Pure helpers of the GLADE+ loader: parsing of the fixed-width lines and the
 * rules that decide what a line becomes.
 */

/**
 * One line of `gladep.dat`, reduced to the fields the loader uses.
 *
 * @typedef {Object} GladeRow
 * @property {number | null} pgc - PGC number: the PGC column, or a HyperLEDA name that is a bare number
 * @property {string | null} hyperLedaName - HyperLEDA designation when it is not a bare number
 * @property {string | null} twoMass - 2MASS XSC designation, without its prefix
 * @property {string | null} wise - WISExSuperCOSMOS designation (starts with J)
 * @property {string} type - Object type flag, `G` or `Q`
 * @property {number} ra - Right ascension J2000, degrees
 * @property {number} dec - Declination J2000, degrees
 * @property {number | null} bMag - Apparent B magnitude
 * @property {number | null} bjMag - Apparent B_J magnitude
 * @property {number | null} kMag - Apparent K magnitude
 * @property {number | null} w1Mag - Apparent W1 magnitude
 * @property {number | null} redshift - Heliocentric redshift
 * @property {number | null} dLMpc - Luminosity distance, megaparsecs
 * @property {number} dLFlag - 0 none, 1 photometric redshift, 2 measured distance, 3 spectroscopic redshift
 */

/**
 * What a GLADE+ row says about brightness and distance, checked for sanity.
 *
 * @typedef {Object} GladeMeasurements
 * @property {number | null} magnitude
 * @property {string | null} magBand
 * @property {number | null} distanceLy
 * @property {string | null} distanceMethod
 * @property {number | null} redshift
 * @property {boolean} redshiftRejected - True when the row's redshift distance was not believed
 */

/** Distance method of each value of the distance flag. */
const METHOD_OF_FLAG = Object.freeze({
  1: DISTANCE_METHOD.PHOTOMETRIC_REDSHIFT,
  2: DISTANCE_METHOD.STANDARD_CANDLE,
  3: DISTANCE_METHOD.REDSHIFT,
});

/** Magnitude fields in order of preference, with the band each one is reported as. */
const MAGNITUDE_FIELDS = Object.freeze([
  ["bMag", MAGNITUDE_BAND.B],
  ["bjMag", MAGNITUDE_BAND.B],
  ["kMag", MAGNITUDE_BAND.K],
  ["w1Mag", MAGNITUDE_BAND.W1],
]);

/** A HyperLEDA name that is only the LEDA (PGC) number. */
const BARE_NUMBER = /^\d+$/;

/**
 * Cuts one field out of a line. A dash or blanks mean "no value".
 *
 * @param {string} line
 * @param {readonly [number, number]} bytes - First and last byte, 1-based inclusive
 * @returns {string | null}
 */
function field(line, [first, last]) {
  const text = line.slice(first - 1, last).trim();
  return text === "" || text === "-" ? null : text;
}

/**
 * Cuts a numeric field out of a line.
 *
 * @param {string} line
 * @param {readonly [number, number]} bytes
 * @returns {number | null}
 */
function numberField(line, bytes) {
  const text = field(line, bytes);
  if (text === null) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * Parses one fixed-width line of `gladep.dat`.
 *
 * @param {string} line
 * @returns {GladeRow | null} The row, or null when the line has no usable position
 */
export function parseGladeLine(line) {
  const fields = GLADE_SOURCE.fields;
  const ra = numberField(line, fields.ra);
  const dec = numberField(line, fields.dec);
  if (ra === null || dec === null || ra < 0 || ra > 360 || dec < -90 || dec > 90) return null;
  const hyperLeda = field(line, fields.hyperLeda);
  const hyperLedaIsNumber = hyperLeda !== null && BARE_NUMBER.test(hyperLeda);
  return {
    pgc: numberField(line, fields.pgc) ?? (hyperLedaIsNumber ? Number(hyperLeda) : null),
    hyperLedaName: hyperLedaIsNumber ? null : hyperLeda,
    twoMass: field(line, fields.twoMass),
    wise: field(line, fields.wise),
    type: field(line, fields.type) ?? "",
    ra,
    dec,
    bMag: numberField(line, fields.bMag),
    bjMag: numberField(line, fields.bjMag),
    kMag: numberField(line, fields.kMag),
    w1Mag: numberField(line, fields.w1Mag),
    redshift: numberField(line, fields.redshift),
    dLMpc: numberField(line, fields.dLMpc),
    dLFlag: numberField(line, fields.dLFlag) ?? 0,
  };
}

/**
 * True when the row is a quasar. Quasars are loaded from Milliquas.
 *
 * @param {GladeRow} row
 * @returns {boolean}
 */
export function isGladeQuasar(row) {
  return row.type === GLADE_SOURCE.quasarType;
}

/**
 * True when HyperLEDA lists the row's galaxy: it has a PGC number or a
 * HyperLEDA designation. Such a galaxy is already in the catalogue under its
 * HyperLEDA row and is never inserted a second time.
 *
 * @param {GladeRow} row
 * @returns {boolean}
 */
export function isListedInHyperLeda(row) {
  return row.pgc !== null || row.hyperLedaName !== null;
}

/**
 * Names of a GLADE+ galaxy: `2MASX J...` when it has a 2MASS designation, else
 * `WISEA J...`. A galaxy that has both carries the WISE one as its second
 * designation.
 *
 * @param {GladeRow} row
 * @returns {{ name: string, altName: string | null } | null} Null when the row has neither designation
 */
export function gladeNames(row) {
  const wiseName = row.wise === null ? null : `WISEA J${row.wise.replace(/^J/i, "")}`;
  if (row.twoMass !== null) return { name: `2MASX J${row.twoMass}`, altName: wiseName };
  return wiseName === null ? null : { name: wiseName, altName: null };
}

/**
 * Reads brightness and distance off a row and checks the distance: B (measured
 * or converted from B_J), else K, else W1 for the magnitude; the luminosity
 * distance as a light-travel distance with the method its flag gives. A
 * redshift distance that would make the galaxy impossibly luminous is not
 * believed; a measured distance always is.
 *
 * @param {GladeRow} row
 * @returns {GladeMeasurements}
 */
export function gladeMeasurements(row) {
  let magnitude = null;
  let magBand = null;
  for (const [key, band] of MAGNITUDE_FIELDS) {
    if (row[key] !== null) {
      magnitude = row[key];
      magBand = band;
      break;
    }
  }
  const distanceMethod = METHOD_OF_FLAG[row.dLFlag] ?? null;
  const distanceLy =
    distanceMethod === null ? null : luminosityDistanceMpcToLightTravelLy(row.dLMpc);
  if (distanceLy === null) {
    return { magnitude, magBand, distanceLy: null, distanceMethod: null, redshift: row.redshift, redshiftRejected: false };
  }
  const fromRedshift = distanceMethod !== DISTANCE_METHOD.STANDARD_CANDLE;
  const rejected =
    fromRedshift &&
    redshiftRejection({
      magnitude,
      magBand,
      distanceModulus: distanceModulusOfMpc(row.dLMpc),
      redshift: row.redshift,
    }) !== null;
  if (rejected) {
    return { magnitude, magBand, distanceLy: null, distanceMethod: null, redshift: null, redshiftRejected: true };
  }
  return { magnitude, magBand, distanceLy, distanceMethod, redshift: row.redshift, redshiftRejected: false };
}

/**
 * Latitude rule: a row known only from WISExSuperCOSMOS (no 2MASS name) close
 * to the plane of the Milky Way is not trusted; those are mostly stars.
 *
 * @param {GladeRow} row
 * @param {number} galacticLatitudeDeg
 * @returns {boolean} True when the row must be skipped
 */
export function failsLatitudeRule(row, galacticLatitudeDeg) {
  return row.twoMass === null && Math.abs(galacticLatitudeDeg) < GLADE_SOURCE.latitudeVetoDeg;
}

/**
 * Radius within which a large HyperLEDA galaxy swallows GLADE+ rows: 0.4 of
 * its diameter. Smaller galaxies do not guard anything.
 *
 * @param {number | null | undefined} hostSizeArcmin - D25 of the HyperLEDA galaxy, arcminutes
 * @returns {number} Radius in degrees, 0 when the galaxy is too small to act as a host
 */
export function hostGuardRadiusDeg(hostSizeArcmin) {
  if (hostSizeArcmin == null || hostSizeArcmin < GLADE_SOURCE.hostMinSizeArcmin) return 0;
  return (hostSizeArcmin * GLADE_SOURCE.hostRadiusFraction) / 60;
}

/**
 * Host guard: a row inside the disc of a large HyperLEDA galaxy is one of its
 * knots or a blend, not a galaxy, unless a spectroscopic redshift puts it more
 * than 600 km/s away from the host (a background galaxy seen through the disc).
 *
 * @param {GladeRow} row
 * @param {number | null | undefined} hostRedshift - Redshift of the host, when known
 * @returns {boolean} True when the row must be skipped
 */
export function failsHostGuard(row, hostRedshift) {
  const isBackground =
    row.dLFlag === GLADE_SOURCE.spectroscopicFlag &&
    row.redshift !== null &&
    hostRedshift != null &&
    Math.abs(row.redshift - hostRedshift) * SPEED_OF_LIGHT_KM_S > GLADE_SOURCE.hostVelocityGapKmS;
  return !isBackground;
}

/**
 * Builds the catalogue row of a GLADE+ galaxy that HyperLEDA does not list.
 * The row is flagged unverified when it has no 2MASS name and lies within 30
 * degrees of the galactic plane, and carries the "redshift rejected" flag when
 * its redshift distance was not believed.
 *
 * @param {GladeRow} row
 * @param {number} galacticLatitudeDeg
 * @returns {CatalogRow | null} Null when the row has neither a 2MASS nor a WISE designation
 */
export function gladeCatalogRow(row, galacticLatitudeDeg) {
  const names = gladeNames(row);
  if (names === null) return null;
  const measured = gladeMeasurements(row);
  const unverified =
    row.twoMass === null && Math.abs(galacticLatitudeDeg) < GLADE_SOURCE.unverifiedLatitudeDeg;
  const flags =
    (unverified ? CATALOG_FLAG.UNVERIFIED : 0) |
    (measured.redshiftRejected ? CATALOG_FLAG.REDSHIFT_REJECTED : 0);
  return {
    catalog: GLADE_CATALOG,
    entryId: names.name,
    name: names.name,
    commonName: null,
    type: "G",
    ra: row.ra,
    dec: row.dec,
    magnitude: measured.magnitude,
    sizeArcmin: null,
    distanceLy: measured.distanceLy,
    altName: names.altName,
    magBand: measured.magBand,
    distanceMethod: measured.distanceMethod,
    redshift: measured.redshift,
    morphType: null,
    axisRatio: null,
    positionAngle: null,
    flags: flags === 0 ? null : flags,
  };
}

/**
 * Plans what a HyperLEDA row takes from the GLADE+ row of the same galaxy:
 * the magnitude when it has none, and the distance when it has none. A row
 * whose own redshift was rejected only takes a measured distance, because
 * GLADE+ inherits its redshifts from HyperLEDA.
 *
 * @param {Object} target - State of the HyperLEDA row
 * @param {boolean} target.needsMagnitude
 * @param {boolean} target.needsDistance
 * @param {boolean} target.redshiftRejected
 * @param {GladeRow} row
 * @returns {{ magnitude?: number, magBand?: string, distanceLy?: number, distanceMethod?: string, redshift?: number | null } | null}
 */
export function planHyperLedaFill(target, row) {
  if (!target.needsMagnitude && !target.needsDistance) return null;
  const measured = gladeMeasurements(row);
  const changes = {};
  if (target.needsMagnitude && measured.magnitude !== null) {
    changes.magnitude = measured.magnitude;
    changes.magBand = measured.magBand;
  }
  const usable =
    measured.distanceLy !== null &&
    (!target.redshiftRejected || measured.distanceMethod === DISTANCE_METHOD.STANDARD_CANDLE);
  if (target.needsDistance && usable) {
    changes.distanceLy = measured.distanceLy;
    changes.distanceMethod = measured.distanceMethod;
    changes.redshift = measured.distanceMethod === DISTANCE_METHOD.STANDARD_CANDLE ? null : measured.redshift;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
