/**
 * Test helper: writes lines in the fixed-width layout of the GLADE+ file.
 */

/**
 * Builds a 598 character line of `gladep.dat` with the given fields placed at
 * their byte positions; everything else is a dash, as in the file.
 *
 * @param {Object} fields
 * @returns {string}
 */
export function gladeLine(fields) {
  const layout = {
    glade: [1, 8], pgc: [10, 16], gwgc: [18, 45], hyperLeda: [47, 75], twoMass: [77, 92], wise: [94, 112],
    sdss: [114, 131], type: [133, 133], ra: [135, 155], dec: [157, 179], bMag: [181, 198], kMag: [310, 327],
    w1Mag: [348, 365], bjMag: [400, 417], redshift: [425, 447], dLMpc: [521, 543], dLFlag: [566, 566],
  };
  const chars = Array(598).fill(" ");
  for (const [name, [first, last]] of Object.entries(layout)) {
    const value = String(fields[name] ?? "-");
    const width = last - first + 1;
    const text = /^(glade|pgc|ra|dec|bMag|kMag|w1Mag|bjMag|redshift|dLMpc)$/.test(name)
      ? value.padStart(width)
      : value.padEnd(width);
    for (let i = 0; i < width; i++) chars[first - 1 + i] = text[i];
  }
  return chars.join("");
}
