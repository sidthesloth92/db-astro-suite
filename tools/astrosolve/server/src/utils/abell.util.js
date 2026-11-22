import {
  DISTANCE_METHOD,
  MAGNITUDE_BAND,
} from "../constants/catalog.constants.js";
import { redshiftToLightTravelLy } from "./distance.util.js";

/** @typedef {import("../models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Pure helpers of the Abell cluster step: parsing of the catalogue table and
 * the magnitude-redshift relation that stands in for a missing redshift.
 */

/**
 * One cluster of the Abell catalogue.
 *
 * @typedef {Object} AbellCluster
 * @property {number} number - Abell number
 * @property {number} ra - Right ascension J2000, degrees
 * @property {number} dec - Declination J2000, degrees
 * @property {number | null} m10 - Magnitude of the tenth brightest member
 * @property {number | null} redshift - Measured redshift, when the table has one
 */

/**
 * A fitted relation `log10(z) = intercept + slope * m10`.
 *
 * @typedef {Object} RedshiftMagnitudeFit
 * @property {number} intercept
 * @property {number} slope
 * @property {number} clusters - Number of clusters the fit rests on
 */

/**
 * Parses an optional numeric field.
 *
 * @param {string | undefined} field
 * @returns {number | null}
 */
function optionalNumber(field) {
  const text = (field ?? "").trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * Maps one data line of the Abell table (tab-separated `_RAJ2000`,
 * `_DEJ2000`, `ACO`, `m10`, `z`) to a cluster. Returns null for a line without
 * a position or a number (the header and unit lines).
 *
 * @param {string} line
 * @returns {AbellCluster | null}
 */
export function abellLineToCluster(line) {
  const fields = String(line ?? "").split("\t");
  const ra = optionalNumber(fields[0]);
  const dec = optionalNumber(fields[1]);
  const number = Number.parseInt((fields[2] ?? "").trim(), 10);
  if (ra === null || dec === null || !Number.isFinite(number) || number <= 0) return null;
  const redshift = optionalNumber(fields[4]);
  return {
    number,
    ra,
    dec,
    m10: optionalNumber(fields[3]),
    redshift: redshift !== null && redshift > 0 ? redshift : null,
  };
}

/**
 * Fits `log10(z) = intercept + slope * m10` by least squares on the clusters
 * that have both a redshift and a magnitude. The tenth brightest member of a
 * rich cluster is close to a standard candle, so the relation is tight enough
 * to place a cluster without a redshift to within about a third.
 *
 * @param {readonly AbellCluster[]} clusters
 * @returns {RedshiftMagnitudeFit | null} The fit, or null when fewer than two usable clusters exist
 */
export function fitRedshiftMagnitudeRelation(clusters) {
  const points = clusters.filter((c) => c.redshift !== null && c.m10 !== null);
  const n = points.length;
  if (n < 2) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (const { m10, redshift } of points) {
    const y = Math.log10(redshift);
    sumX += m10;
    sumY += y;
    sumXX += m10 * m10;
    sumXY += m10 * y;
  }
  const denominator = n * sumXX - sumX * sumX;
  if (denominator === 0) return null;
  const slope = (n * sumXY - sumX * sumY) / denominator;
  return { slope, intercept: (sumY - slope * sumX) / n, clusters: n };
}

/**
 * Estimates the redshift of a cluster from its tenth-ranked magnitude.
 *
 * @param {RedshiftMagnitudeFit | null} fit
 * @param {number | null} m10
 * @returns {number | null} The estimated redshift, or null without a fit or a magnitude
 */
export function estimateRedshiftFromM10(fit, m10) {
  if (fit === null || m10 === null) return null;
  return Math.pow(10, fit.intercept + fit.slope * m10);
}

/**
 * Builds the catalogue row of an Abell cluster. A measured redshift gives a
 * `redshift` distance and is stored; without one the redshift is estimated
 * from the magnitude, the distance is labelled `estimated` and no redshift is
 * stored. The magnitude is the tenth-ranked one, band `m10`.
 *
 * @param {AbellCluster} cluster
 * @param {RedshiftMagnitudeFit | null} fit
 * @returns {CatalogRow}
 */
export function abellCatalogRow(cluster, fit) {
  const measured = cluster.redshift !== null;
  const redshift = measured ? cluster.redshift : estimateRedshiftFromM10(fit, cluster.m10);
  const distanceLy = redshiftToLightTravelLy(redshift);
  const name = `Abell ${cluster.number}`;
  let distanceMethod = null;
  if (distanceLy !== null) distanceMethod = measured ? DISTANCE_METHOD.REDSHIFT : DISTANCE_METHOD.ESTIMATED;
  return {
    catalog: "ACO",
    entryId: name,
    name,
    commonName: null,
    type: "GClus",
    ra: cluster.ra,
    dec: cluster.dec,
    magnitude: cluster.m10,
    sizeArcmin: null,
    distanceLy,
    altName: null,
    magBand: cluster.m10 === null ? null : MAGNITUDE_BAND.M10,
    distanceMethod,
    redshift: measured ? cluster.redshift : null,
    morphType: null,
    axisRatio: null,
    positionAngle: null,
    flags: null,
  };
}
