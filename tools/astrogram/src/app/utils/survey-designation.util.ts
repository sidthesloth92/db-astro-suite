import { COORDINATE_DESIGNATION_PATTERN } from './survey-designation.constants';

/**
 * Shortens a coordinate-style survey designation to the survey prefix, `J`,
 * the first four right-ascension digits, the sign and the first four
 * declination digits: `2MASX J14030580+5414503` becomes `2MASX J1403+5414`.
 * Any other name (a catalogue number, a common name, an already short
 * designation) is returned unchanged.
 *
 * Used for the default map label only, where the full name is too long. The
 * full name stays everywhere else.
 *
 * @param name The designation to shorten.
 */
export function shortenCoordinateDesignation(name: string): string {
  const match = COORDINATE_DESIGNATION_PATTERN.exec(name.trim());
  if (!match) {
    return name;
  }
  const [, prefix, rightAscension, sign, declination] = match;
  return `${prefix} J${rightAscension}${sign}${declination}`;
}
