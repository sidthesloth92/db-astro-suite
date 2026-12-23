import {
  DISTANCE_METHOD,
  MAGNITUDE_BAND,
} from "../constants/catalog.constants.js";
import { formatDesignation } from "./designation-key.util.js";
import { kiloparsecsToLy, redshiftToLightTravelLy } from "./distance.util.js";

/** @typedef {import("../models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Pure mappers of the small object catalogues read from VizieR: supernova
 * remnants, reflection nebulae, compact groups, peculiar galaxies and
 * planetary nebulae. Each takes the data lines of its tables (tab-separated,
 * header and unit lines included) and returns catalogue rows.
 */

/** A supernova remnant designation as Green writes it: `G189.1+03.0`. */
const SNR_DESIGNATION = /^G0*(\d+\.\d+)([+-])0*(\d+\.\d+)$/;

/** A remnant name that is only an old radio position (`1814-24`), which reads as nothing on a picture. */
const SNR_POSITION_NAME = /^\d+[+-]\d+$/;

/** A remark in brackets after a remnant name: `Vela (XYZ)`. */
const SNR_NAME_REMARK = /\s*\([^)]*\)$/;

/**
 * Names of an Arp view that are one galaxy's own designation, with how each
 * is written for people. Anything else (pairs, "+ companion") names no single
 * galaxy.
 */
const ARP_SINGLE_DESIGNATIONS = Object.freeze([
  [/^MESSIER\s*0*(\d+)$/i, (m) => `M ${m[1]}`],
  [/^(NGC|IC|UGC)\s*0*(\d+)([A-Z])?$/i, (m) => `${m[1].toUpperCase()} ${m[2]}${(m[3] ?? "").toUpperCase()}`],
  [/^MCG\s*([+-]\d{2}-\d{2}-\d{2,3})$/i, (m) => `MCG ${m[1]}`],
]);

/**
 * Splits a VizieR line into trimmed fields.
 *
 * @param {string} line
 * @returns {string[]}
 */
function fieldsOf(line) {
  return String(line ?? "").split("\t").map((field) => field.trim());
}

/**
 * Parses an optional numeric field.
 *
 * @param {string | undefined} field
 * @returns {number | null}
 */
function optionalNumber(field) {
  if (field === undefined || field === "") return null;
  const value = Number(field);
  return Number.isFinite(value) ? value : null;
}

/**
 * Builds a catalogue row with every optional column empty unless given.
 *
 * @param {Partial<CatalogRow> & { catalog: string, name: string, type: string, ra: number, dec: number }} values
 * @returns {CatalogRow}
 */
function catalogRow(values) {
  return {
    entryId: values.name,
    commonName: null,
    magnitude: null,
    sizeArcmin: null,
    distanceLy: null,
    altName: null,
    magBand: null,
    distanceMethod: null,
    redshift: null,
    morphType: null,
    axisRatio: null,
    positionAngle: null,
    flags: null,
    ...values,
  };
}

/**
 * Reads the lines of a table that start with a J2000 position.
 *
 * @param {readonly string[]} lines
 * @returns {Array<{ ra: number, dec: number, rest: string[] }>} One entry per data line
 */
function positionedLines(lines) {
  const out = [];
  for (const line of lines ?? []) {
    const [ra, dec, ...rest] = fieldsOf(line);
    const raDeg = optionalNumber(ra);
    const decDeg = optionalNumber(dec);
    if (raDeg !== null && decDeg !== null) out.push({ ra: raDeg, dec: decDeg, rest });
  }
  return out;
}

/**
 * Writes a supernova remnant designation for people: `G189.1+03.0` gives
 * `SNR G189.1+3.0`.
 *
 * @param {string} designation
 * @returns {string | null} Null when the text is not a remnant designation
 */
export function formatSnrDesignation(designation) {
  const match = SNR_DESIGNATION.exec(String(designation ?? "").trim());
  return match ? `SNR G${match[1]}${match[2]}${match[3]}` : null;
}

/**
 * Picks the name a supernova remnant is shown under from the names Green
 * lists (`Crab Nebula, 3C144, SN1054`): the first one, written as a
 * designation where it is one (`IC443` gives `IC 443`) and without a remark
 * in brackets (`Vela (XYZ)` gives `Vela`). A first name wholly in brackets
 * is only an association and a bare radio position (`1814-24`) is no name.
 *
 * @param {string | undefined} names - The catalogue's list of names
 * @returns {string | null} The name, or null when the list has no usable first name
 */
export function snrCommonName(names) {
  const first = String(names ?? "").split(",")[0].trim();
  if (first === "" || first.startsWith("(")) return null;
  const name = first.replace(SNR_NAME_REMARK, "").trim();
  if (name === "" || SNR_POSITION_NAME.test(name)) return null;
  return formatDesignation(name);
}

/**
 * Green's Galactic supernova remnants (`_RAJ2000`, `_DEJ2000`, `SNR`,
 * `MajDiam`, `Names`). A remnant is shown under the first common name the
 * catalogue lists (see {@link snrCommonName}), with its `SNR G...`
 * designation second. The size is the major diameter in arcminutes.
 *
 * @param {{ main: readonly string[] }} tables
 * @returns {CatalogRow[]}
 */
export function snrRows({ main }) {
  const rows = [];
  for (const { ra, dec, rest } of positionedLines(main)) {
    const designation = formatSnrDesignation(rest[0]);
    if (designation === null) continue;
    const commonName = snrCommonName(rest[2]);
    rows.push(
      catalogRow({
        catalog: "SNR",
        entryId: designation,
        name: commonName ?? designation,
        altName: commonName === null ? null : designation,
        type: "SNR",
        ra,
        dec,
        sizeArcmin: optionalNumber(rest[1]),
      }),
    );
  }
  return rows;
}

/**
 * Van den Bergh's reflection nebulae (`_RAJ2000`, `_DEJ2000`, `VdB`,
 * `BRadMax`, `RRadMax`). The size is twice the larger of the two radii, which
 * the catalogue gives in arcminutes. The distance is added by the loader from
 * the star that lights the nebula.
 *
 * @param {{ main: readonly string[] }} tables
 * @returns {CatalogRow[]}
 */
export function vdbRows({ main }) {
  const rows = [];
  for (const { ra, dec, rest } of positionedLines(main)) {
    const number = Number.parseInt(rest[0] ?? "", 10);
    if (!Number.isFinite(number)) continue;
    const radius = Math.max(optionalNumber(rest[1]) ?? 0, optionalNumber(rest[2]) ?? 0);
    rows.push(
      catalogRow({
        catalog: "vdB",
        name: `vdB ${number}`,
        type: "RfN",
        ra,
        dec,
        sizeArcmin: radius > 0 ? 2 * radius : null,
      }),
    );
  }
  return rows;
}

/**
 * Hickson's compact groups (`_RAJ2000`, `_DEJ2000`, `HCG`, `AngSize`,
 * `Totmag`, `z` from the groups table; `HCG`, `z` from the dynamics table).
 * The magnitude is the total red magnitude of the member galaxies. The
 * redshift is the group's median from the dynamics table where it has one,
 * else the one of the brightest member; it gives a redshift distance.
 *
 * @param {{ groups: readonly string[], dynamics?: readonly string[] }} tables
 * @returns {CatalogRow[]}
 */
export function hicksonRows({ groups, dynamics }) {
  const groupRedshift = new Map();
  for (const line of dynamics ?? []) {
    const [number, z] = fieldsOf(line);
    const redshift = optionalNumber(z);
    if (Number.isFinite(Number.parseInt(number, 10)) && redshift !== null && redshift > 0) {
      groupRedshift.set(Number.parseInt(number, 10), redshift);
    }
  }
  const rows = [];
  for (const { ra, dec, rest } of positionedLines(groups)) {
    const number = Number.parseInt(rest[0] ?? "", 10);
    if (!Number.isFinite(number)) continue;
    const magnitude = optionalNumber(rest[2]);
    const ownRedshift = optionalNumber(rest[3]);
    const redshift = groupRedshift.get(number) ?? (ownRedshift !== null && ownRedshift > 0 ? ownRedshift : null);
    const distanceLy = redshiftToLightTravelLy(redshift);
    rows.push(
      catalogRow({
        catalog: "HCG",
        name: `HCG ${number}`,
        type: "GGroup",
        ra,
        dec,
        magnitude,
        magBand: magnitude === null ? null : MAGNITUDE_BAND.R,
        sizeArcmin: optionalNumber(rest[1]),
        redshift,
        distanceLy,
        distanceMethod: distanceLy === null ? null : DISTANCE_METHOD.REDSHIFT,
      }),
    );
  }
  return rows;
}

/**
 * Writes the name of an Arp view as a galaxy designation when it names one
 * galaxy: `NGC 2857`, `UGC 10310`, `MCG-01-57-016`, `MESSIER 66`.
 *
 * @param {string} name
 * @returns {string | null} The designation, or null when the name is a pair, a group or free text
 */
export function arpSingleDesignation(name) {
  const text = String(name ?? "").trim().replace(/\s+/g, " ");
  for (const [pattern, format] of ARP_SINGLE_DESIGNATIONS) {
    const match = pattern.exec(text);
    if (match) return formatDesignation(format(match));
  }
  return null;
}

/**
 * Arp's peculiar galaxies (`_RAJ2000`, `_DEJ2000`, `Arp`, `Name` from the
 * list of views; `Arp`, `VT`, `dim1` from the list of member galaxies). When
 * the view is one catalogued galaxy, that galaxy's designation is the row's
 * second designation, so the Arp number joins the galaxy's other names. The
 * magnitude is the brightest member's total V magnitude and the size the
 * largest member's long dimension in arcminutes.
 *
 * @param {{ views: readonly string[], galaxies?: readonly string[] }} tables
 * @returns {CatalogRow[]}
 */
export function arpRows({ views, galaxies }) {
  const members = new Map();
  for (const line of galaxies ?? []) {
    const [number, vt, dim] = fieldsOf(line);
    const arp = Number.parseInt(number, 10);
    if (!Number.isFinite(arp)) continue;
    const entry = members.get(arp) ?? { magnitude: null, sizeArcmin: null };
    const magnitude = optionalNumber(vt);
    const size = optionalNumber(dim);
    if (magnitude !== null && (entry.magnitude === null || magnitude < entry.magnitude)) entry.magnitude = magnitude;
    if (size !== null && (entry.sizeArcmin === null || size > entry.sizeArcmin)) entry.sizeArcmin = size;
    members.set(arp, entry);
  }
  const rows = [];
  const seen = new Set();
  for (const { ra, dec, rest } of positionedLines(views)) {
    const number = Number.parseInt(rest[0] ?? "", 10);
    if (!Number.isFinite(number) || seen.has(number)) continue;
    seen.add(number);
    const member = members.get(number) ?? { magnitude: null, sizeArcmin: null };
    rows.push(
      catalogRow({
        catalog: "Arp",
        name: `Arp ${number}`,
        altName: arpSingleDesignation(rest[1]),
        type: "G",
        ra,
        dec,
        magnitude: member.magnitude,
        magBand: member.magnitude === null ? null : MAGNITUDE_BAND.V,
        sizeArcmin: member.sizeArcmin,
      }),
    );
  }
  return rows;
}

/**
 * Median of a list of numbers.
 *
 * @param {number[]} values
 * @returns {number | null}
 */
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The Strasbourg-ESO planetary nebulae (`_RAJ2000`, `_DEJ2000`, `PNG`, `Name`
 * from the main table; `PNG`, `oDiam` from the diameters; `PNG`, `Dist` from
 * the distance estimates). A nebula is shown under its usual name (`A 21`,
 * `M 2-9`, `NGC 7293`) with the `PN G` designation second; the catalogue pads
 * the numbers of a name (`M 1- 1`), which is written here as `M 1-1`. The
 * size is the optical diameter (arcseconds in the table, stored in arcminutes
 * to three decimals). The distance is the median of the published estimates
 * (kiloparsecs in the table), a literature value.
 *
 * @param {{ main: readonly string[], diameters?: readonly string[], distances?: readonly string[] }} tables
 * @returns {CatalogRow[]}
 */
export function planetaryNebulaRows({ main, diameters, distances }) {
  const diameterOf = new Map();
  for (const line of diameters ?? []) {
    const [png, diameter] = fieldsOf(line);
    const arcsec = optionalNumber(diameter);
    if (png && arcsec !== null && arcsec > 0) diameterOf.set(png, Math.round((arcsec / 60) * 1000) / 1000);
  }
  const estimates = new Map();
  for (const line of distances ?? []) {
    const [png, distance] = fieldsOf(line);
    const kpc = optionalNumber(distance);
    if (!png || kpc === null || kpc <= 0) continue;
    estimates.set(png, [...(estimates.get(png) ?? []), kpc]);
  }
  const rows = [];
  for (const { ra, dec, rest } of positionedLines(main)) {
    const png = rest[0];
    if (!png || !/^\d{3}\.\d[+-]\d{2}\.\d/.test(png)) continue;
    const designation = `PN G${png}`;
    const usualName = (rest[1] ?? "").replace(/\s+/g, " ").replace(/-\s+/g, "-").trim();
    const distanceLy = kiloparsecsToLy(median(estimates.get(png) ?? []));
    rows.push(
      catalogRow({
        catalog: "PN",
        entryId: designation,
        name: usualName === "" ? designation : usualName,
        altName: usualName === "" ? null : designation,
        type: "PN",
        ra,
        dec,
        sizeArcmin: diameterOf.get(png) ?? null,
        distanceLy,
        distanceMethod: distanceLy === null ? null : DISTANCE_METHOD.LITERATURE,
      }),
    );
  }
  return rows;
}

/**
 * Maps the tables of one of the small VizieR catalogues to catalogue rows.
 *
 * @param {string} catalogue - Key of the catalogue in `VIZIER_CATALOGUES`
 * @param {Object<string, readonly string[]>} tables - Data lines by table name
 * @returns {CatalogRow[]}
 */
export function vizierCatalogueRows(catalogue, tables) {
  switch (catalogue) {
    case "snr":
      return snrRows(tables);
    case "vdb":
      return vdbRows(tables);
    case "hickson":
      return hicksonRows(tables);
    case "arp":
      return arpRows(tables);
    case "planetaryNebulae":
      return planetaryNebulaRows(tables);
    default:
      return [];
  }
}
