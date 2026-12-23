import {
  DISTANCE_METHOD,
  MAGNITUDE_BAND,
  QUASAR_SURVEY_CATALOG,
} from "../constants/catalog.constants.js";
import { redshiftToLightTravelLy } from "./distance.util.js";

/** @typedef {import("../models/catalog-row.model.js").CatalogRow} CatalogRow */

/**
 * Pure mapping of the Milliquas quasar table to catalogue rows.
 */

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
 * Maps one data line of the Milliquas table (tab-separated `_RAJ2000`,
 * `_DEJ2000`, `Name`, `Rmag`, `z`) to a catalogue row. Returns null for a line
 * without a position or a name, which also drops the column name and unit
 * lines VizieR sends ahead of the data.
 *
 * The magnitude is the red optical one (band `R`). A positive redshift gives
 * the light-travel distance with the `redshift` method; a quasar without one
 * keeps a null distance.
 *
 * @param {string} line - One tab-separated line
 * @returns {CatalogRow | null}
 */
export function milliquasLineToRow(line) {
  const fields = String(line ?? "").split("\t");
  const ra = optionalNumber(fields[0]);
  const dec = optionalNumber(fields[1]);
  const name = (fields[2] ?? "").trim();
  if (ra === null || dec === null || name === "") return null;

  const magnitude = optionalNumber(fields[3]);
  const redshift = optionalNumber(fields[4]);
  const distanceLy = redshiftToLightTravelLy(redshift);

  return {
    catalog: QUASAR_SURVEY_CATALOG,
    entryId: name,
    name,
    commonName: null,
    type: "QSO",
    ra,
    dec,
    magnitude,
    sizeArcmin: null,
    distanceLy,
    altName: null,
    magBand: magnitude === null ? null : MAGNITUDE_BAND.R,
    distanceMethod: distanceLy === null ? null : DISTANCE_METHOD.REDSHIFT,
    redshift,
    morphType: null,
    axisRatio: null,
    positionAngle: null,
    flags: null,
  };
}
