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

/**
 * Finds the error VizieR reports inside a response body. The service answers
 * HTTP 200 even when its database is unreachable or the table does not exist,
 * and says so in `#INFO Error=...` lines with `QUERY_STATUS=ERROR`; such a body
 * must be treated as a failed request, not as an empty table. A struggling
 * mirror can also answer with a resource that names no catalogue and holds no
 * table (`#RESOURCE=` with nothing after it), which is a failure too.
 *
 * @param {string} body - Response body, or its beginning
 * @returns {string | null} The first error message, or null when the body reports none
 */
export function vizierQueryError(body) {
  const text = String(body ?? "");
  const error = /^#INFO\tError=([^\t\n]*\S[^\t\n]*)/m.exec(text);
  if (error) return error[1].trim();
  if (/^#INFO\tQUERY_STATUS=ERROR/m.test(text)) return "VizieR reported QUERY_STATUS=ERROR";
  return /^#RESOURCE=[ \t]*$/m.test(text) ? "VizieR returned a resource without a catalogue or a table" : null;
}
