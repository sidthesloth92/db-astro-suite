/**
 * Parsing of the VizieR `asu-tsv` response body shared by the catalogue
 * loaders.
 */

/**
 * Returns the lines of a VizieR `asu-tsv` body that can hold data: comment
 * lines (`#`), the dashed separator under the header and blank lines are
 * dropped. The column name and unit lines stay in; every loader skips them
 * because their coordinate fields are not numbers.
 *
 * @param {string} body - Raw response body
 * @returns {string[]} Tab-separated lines
 */
export function vizierDataLines(body) {
  return String(body ?? "")
    .split("\n")
    .filter(
      (line) => line && !line.startsWith("#") && !line.startsWith("-") && line.trim(),
    );
}
