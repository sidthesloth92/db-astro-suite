/**
 * A small seeded pseudo-random generator, for sampling that has to give the
 * same result every time (`Math.random` cannot be seeded).
 */

/**
 * Creates a generator of uniform numbers in [0, 1) from a 32-bit seed
 * (the mulberry32 algorithm). Two generators with the same seed produce the
 * same sequence.
 *
 * @param {number} seed - Any integer; only its low 32 bits are used
 * @returns {() => number} Returns the next number of the sequence on each call
 */
export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
