/**
 * Order statistics on typed arrays: the median (by selection, without a full
 * sort) and a percentile with linear interpolation. Both follow the numpy
 * conventions the image measurement was prototyped with.
 */

/**
 * Rearranges the first `length` values so that the one at index `k` is the
 * value a full sort would put there, with nothing larger before it and
 * nothing smaller after it (Hoare's selection). Runs in linear time on
 * average and copes with long runs of equal values.
 *
 * @param {Float32Array | Float64Array} values - Reordered in place
 * @param {number} length - Number of leading values to consider
 * @param {number} k - Index to settle, 0 to `length - 1`
 * @returns {number} The value at index `k` after the rearrangement
 */
function selectInPlace(values, length, k) {
  let left = 0;
  let right = length - 1;
  while (left < right) {
    const pivot = values[k];
    let i = left;
    let j = right;
    do {
      while (values[i] < pivot) i += 1;
      while (pivot < values[j]) j -= 1;
      if (i <= j) {
        const swap = values[i];
        values[i] = values[j];
        values[j] = swap;
        i += 1;
        j -= 1;
      }
    } while (i <= j);
    if (j < k) left = i;
    if (k < i) right = j;
  }
  return values[k];
}

/**
 * Median of the first `length` values. For an even count it is the mean of
 * the two middle values. The values are reordered in place, which is why the
 * caller hands in a scratch buffer.
 *
 * @param {Float32Array | Float64Array} values - Scratch buffer, reordered in place
 * @param {number} [length=values.length] - Number of leading values to use
 * @returns {number | null} The median, or null when there is no value
 */
export function medianInPlace(values, length = values.length) {
  if (length <= 0) return null;
  const middle = length >> 1;
  const upper = selectInPlace(values, length, middle);
  if (length % 2 === 1) return upper;
  // After the selection every value before `middle` is at most `upper`, so
  // the lower middle value is the largest of them.
  let lower = values[0];
  for (let i = 1; i < middle; i += 1) {
    if (values[i] > lower) lower = values[i];
  }
  return (lower + upper) / 2;
}

/**
 * Percentile with linear interpolation between the two nearest ranks.
 * The input is left untouched.
 *
 * @param {ArrayLike<number>} values
 * @param {number} percent - 0 to 100
 * @returns {number | null} The percentile, or null when there is no value
 */
export function percentile(values, percent) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const rank = (Math.min(100, Math.max(0, percent)) / 100) * (sorted.length - 1);
  const below = Math.floor(rank);
  const above = Math.min(sorted.length - 1, below + 1);
  return sorted[below] + (rank - below) * (sorted[above] - sorted[below]);
}
