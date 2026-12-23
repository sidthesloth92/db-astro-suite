import { COMMON_NAME_SOURCE } from "../constants/catalog-build.constants.js";
import { isBareNgcIcId, normalizeName } from "./designation-key.util.js";
import { classifyType } from "./object-classifier.util.js";

/**
 * Pure helpers of the popular-name step: reading the Stellarium name list and
 * deciding which catalogue rows take which name from it.
 */

/**
 * @typedef {Object} NamedDesignation
 * @property {string} designation - Designation in the local catalogue's form ("IC 1805", "Sh2 199")
 * @property {string[]} names - Its popular names, the most cited one first
 */

/**
 * @typedef {Object} SkyExtent
 * @property {number} ra - Right ascension of the centre, degrees
 * @property {number} dec - Declination of the centre, degrees
 * @property {number | null} sizeArcmin - Catalogued diameter, arcminutes
 */

/**
 * @typedef {SkyExtent & { name: string }} NamedExtent
 */

// One data line: a 5 character catalogue prefix, the id within that catalogue,
// then the translatable name `_("…")` and an optional `# sources` comment.
// The name stops at the first `")`, so a comment that quotes something in the
// same way is not read as part of it.
const NAME_LINE = /^(.{5})(.*?)\s*_\("(.+?)"\)\s*(?:#(.*))?$/;

/**
 * Number of sources a line cites for its name (the comma-separated keys of
 * its `# …` comment).
 *
 * @param {string | undefined} comment
 * @returns {number}
 */
function citationCount(comment) {
  return (comment ?? "").split(",").filter((key) => key.trim() !== "").length;
}

/**
 * Reads the Stellarium name list into one entry per designation, in the order
 * of the file. An object's names are ordered by the number of sources the
 * list cites for each, the order of the file breaking ties, so the name most
 * observers use leads ("Orion Nebula" before "Great Orion Nebula"). Comment
 * lines, lines of a catalogue the local catalogue does not hold and names
 * containing a comma (the separator of the stored name list) are skipped.
 *
 * @param {string} text - The file's content
 * @returns {NamedDesignation[]}
 */
export function parseCommonNames(text) {
  const byDesignation = new Map();
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (line.startsWith("#")) continue;
    const match = NAME_LINE.exec(line);
    if (match === null) continue;
    const start = COMMON_NAME_SOURCE.designationPrefixes[match[1].trim()];
    const id = match[2].trim();
    const name = match[3].trim();
    if (start === undefined || id === "" || name === "" || name.includes(",")) continue;
    const designation = `${start}${id}`;
    const entry = byDesignation.get(designation) ?? { designation, cited: [] };
    const repeated = entry.cited.find((other) => other.name.toLowerCase() === name.toLowerCase());
    // The list sometimes gives one name on two lines with different sources.
    if (repeated) repeated.citations += citationCount(match[4]);
    else entry.cited.push({ name, citations: citationCount(match[4]) });
    byDesignation.set(designation, entry);
  }
  return [...byDesignation.values()].map(({ designation, cited }) => ({
    designation,
    // Array.prototype.sort is stable, so equally cited names keep the file's order.
    names: [...cited].sort((a, b) => b.citations - a.citations).map((entry) => entry.name),
  }));
}

/**
 * Key under which a designation of the name list and a designation of the
 * local catalogue are matched: spacing, case and zero-padding do not count
 * ("IC1805" and "IC 1805" are the same object).
 *
 * @param {string | null | undefined} designation
 * @returns {string}
 */
export function commonNameKey(designation) {
  return normalizeName(designation ?? "");
}

/**
 * The names of the list a catalogue row may carry. A single galaxy is refused
 * the name of the group it belongs to, one that says group, chain, quartet
 * and so on ("Markarian's Chain" is not the name of Messier 86). Every other
 * row (a nebula, a cluster, a pair or group of galaxies) takes all of them.
 *
 * @param {readonly string[]} names - The list's names for the row's designation
 * @param {string | null | undefined} type - The row's type code
 * @returns {string[]}
 */
export function namesForRow(names, type) {
  if (!COMMON_NAME_SOURCE.singleGalaxyTypes.includes((type ?? "").toLowerCase())) return [...names];
  return names.filter((name) => !COMMON_NAME_SOURCE.groupNameWords.test(name));
}

/**
 * The stored name list of a row, the name drawn as the label first. For a
 * row that had no name it is the list's most cited one. For a row that had
 * names it is, in this order: the most cited name both sources give ("Omega
 * Nebula", where OpenNGC's alphabetical list led with "Checkmark Nebula");
 * else the name the row led with, when it reads as a full name ("Carina
 * Nebula", which the list does not have); else the list's name ("Jellyfish
 * Nebula" for "Gem A"). The row's other names follow, then the list's, cut to
 * `maxNamesPerObject`.
 *
 * Returns null when the row must be left as it is: nothing to add, or a name
 * column that only holds the NGC/IC id linking a Messier row to its object.
 *
 * @param {readonly string[]} listNames - Names from the list, most cited first
 * @param {string | null | undefined} current - The row's current name column
 * @returns {string | null} The new value, or null when the row does not change
 */
export function mergeCommonNames(listNames, current) {
  const stored = (current ?? "").trim();
  if (listNames.length === 0 || isBareNgcIcId(stored)) return null;
  const existing = stored.split(",").map((name) => name.trim()).filter((name) => name !== "");
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  const agreed = listNames.find((name) => existing.some((other) => sameName(name, other)));
  const keepsOwn = existing.length > 0 && COMMON_NAME_SOURCE.fullNameEnding.test(existing[0]);
  const primary = agreed ?? (keepsOwn ? existing[0] : listNames[0]);
  const merged = [];
  for (const name of [primary, ...existing, ...listNames]) {
    if (!merged.some((kept) => sameName(kept, name))) merged.push(name);
  }
  const value = merged.slice(0, COMMON_NAME_SOURCE.maxNamesPerObject).join(",");
  return value === stored ? null : value;
}

/**
 * The name drawn as the label: the first of a stored name list, or null when
 * the column is empty or only holds an NGC/IC id.
 *
 * @param {string | null | undefined} commonName
 * @returns {string | null}
 */
export function primaryCommonName(commonName) {
  const first = (commonName ?? "").split(",")[0].trim();
  return first === "" || isBareNgcIcId(first) ? null : first;
}

/**
 * Whether a row may give its name to the region it sits in: a nebula, or a
 * cluster with nebulosity (the NGC/IC entry of the Heart, Eagle and Cocoon
 * nebulae).
 *
 * @param {string | null | undefined} type - The row's type code
 * @returns {boolean}
 */
export function isNebulaNameDonor(type) {
  return (
    classifyType(type) === "nebulae" ||
    (type ?? "").toLowerCase() === COMMON_NAME_SOURCE.inheritance.clusterWithNebulaType
  );
}

/**
 * The name an unnamed region inherits: that of the named nebulae it is
 * centred on, when they all carry the same name. A named object counts when
 * its centre lies well inside the region and it is not a small knot of it.
 * Two different names (the Flame and the Horsehead inside Sh2 277) leave the
 * region unnamed.
 *
 * @param {SkyExtent} region - The unnamed region
 * @param {readonly NamedExtent[]} donors - Named nebulae near it
 * @returns {string | null}
 */
export function inheritedRegionName(region, donors) {
  const size = region.sizeArcmin ?? 0;
  if (size <= 0) return null;
  const { centreFraction, minSizeRatio } = COMMON_NAME_SOURCE.inheritance;
  const cosDec = Math.cos((region.dec * Math.PI) / 180);
  const names = new Set();
  for (const donor of donors) {
    // The shorter way round in right ascension: 359.9 and 0.1 degrees are 0.2 apart.
    const raDifference = ((donor.ra - region.ra + 540) % 360) - 180;
    const separationArcmin = Math.hypot(raDifference * cosDec, donor.dec - region.dec) * 60;
    if (separationArcmin > (centreFraction * size) / 2) continue;
    if ((donor.sizeArcmin ?? 0) < minSizeRatio * size) continue;
    names.add(donor.name);
  }
  return names.size === 1 ? [...names][0] : null;
}
