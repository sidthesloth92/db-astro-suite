/**
 * A coordinate-style survey designation: a survey prefix (such as `2MASX`,
 * `2MASS`, `WISEA`, `SDSS` or `GALEXASC`), then `J` and the object's sky
 * position written as one long run of digits, for example
 * `2MASX J14030580+5414503` or `WISEA J140305.80+541450.3`.
 *
 * The right ascension must run to at least six digits, so a name that is
 * already short (`PSR J0437-4715`) and catalogue-number names (`PGC 50063`,
 * `UGC 2826`) do not match.
 *
 * Capture groups: 1 the prefix, 2 the first four right-ascension digits,
 * 3 the declination sign, 4 the first four declination digits.
 */
export const COORDINATE_DESIGNATION_PATTERN =
  /^([A-Za-z0-9]+?)\s*J(\d{4})\d{2,}(?:\.\d+)?([+-])(\d{4})\d*(?:\.\d+)?$/;
