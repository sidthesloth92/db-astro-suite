/**
 * Pure conversions from the various distance measures each source catalogue
 * provides into a single display unit: light-years. Used by the catalog ingest
 * to populate the `objects.distanceLy` column from parallax (Gaia/Hipparcos),
 * distance modulus (HyperLEDA), distance in parsecs (MWSC), distance in
 * kiloparsecs (Harris globulars), and redshift or luminosity distance
 * (HyperLEDA, Milliquas, GLADE+).
 *
 * `distanceLy` is always a light-travel distance: how long the light we see
 * has been on its way. For anything inside the Milky Way and its neighbours
 * that equals the ordinary distance; for a galaxy or quasar deep in the Hubble
 * flow it is the lookback time, which the cosmological helpers below compute.
 *
 * Every function returns `null` for a missing/invalid input so callers can
 * insert SQL NULL without branching.
 */

/** Light-years per parsec (IAU 2015 parsec / Julian light-year). */
export const LY_PER_PARSEC = 3.26156;

/** Hubble constant (km/s/Mpc) used for redshift → distance. */
export const HUBBLE_CONSTANT_KM_S_MPC = 70;

/** Matter density of the flat LCDM model used for cosmological distances. */
export const OMEGA_MATTER = 0.3;

/** Speed of light in km/s. */
export const SPEED_OF_LIGHT_KM_S = 299_792.458;

/** Hubble distance c / H0 in megaparsecs. */
const HUBBLE_DISTANCE_MPC = SPEED_OF_LIGHT_KM_S / HUBBLE_CONSTANT_KM_S_MPC;

/** Hubble distance c / H0 in light-years (the light-travel distance of one Hubble time). */
const HUBBLE_DISTANCE_LY = HUBBLE_DISTANCE_MPC * 1_000_000 * LY_PER_PARSEC;

/** Largest redshift the cosmology table covers; anything beyond is clamped to it. */
const COSMOLOGY_MAX_REDSHIFT = 1000;

/** Number of equal steps in ln(1 + z) between redshift 0 and the table's maximum. */
const COSMOLOGY_TABLE_STEPS = 8192;

/**
 * @param {number | null | undefined} pc - Distance in parsecs
 * @returns {number | null} Light-years, or null when the input is non-finite/≤0
 */
export function parsecsToLy(pc) {
  if (pc == null || !Number.isFinite(pc) || pc <= 0) return null;
  return pc * LY_PER_PARSEC;
}

/**
 * @param {number | null | undefined} kpc - Distance in kiloparsecs
 * @returns {number | null} Light-years, or null when the input is non-finite/≤0
 */
export function kiloparsecsToLy(kpc) {
  if (kpc == null || !Number.isFinite(kpc) || kpc <= 0) return null;
  return kpc * 1000 * LY_PER_PARSEC;
}

/**
 * @param {number | null | undefined} mpc - Distance in megaparsecs
 * @returns {number | null} Light-years, or null when the input is non-finite/≤0
 */
export function megaparsecsToLy(mpc) {
  if (mpc == null || !Number.isFinite(mpc) || mpc <= 0) return null;
  return mpc * 1_000_000 * LY_PER_PARSEC;
}

/**
 * Converts a SIMBAD `mesDistance` measurement (a value plus a unit string of
 * `pc` / `kpc` / `Mpc`) into light-years. Unknown units return null.
 *
 * @param {number | null | undefined} value - Distance value
 * @param {string | null | undefined} unit - Unit string (case-insensitive)
 * @returns {number | null} Light-years, or null when unparseable
 */
export function measurementToLy(value, unit) {
  switch ((unit ?? '').trim().toLowerCase()) {
    case 'pc':
      return parsecsToLy(value);
    case 'kpc':
      return kiloparsecsToLy(value);
    case 'mpc':
      return megaparsecsToLy(value);
    default:
      return null;
  }
}

/**
 * Trigonometric parallax → distance. Only positive parallaxes yield a distance
 * (Gaia lists zero/negative parallaxes for distant or poorly-measured sources).
 *
 * @param {number | null | undefined} plxMas - Parallax in milliarcseconds
 * @returns {number | null} Light-years, or null when parallax is non-finite/≤0
 */
export function parallaxToLy(plxMas) {
  if (plxMas == null || !Number.isFinite(plxMas) || plxMas <= 0) return null;
  // distance_pc = 1000 / plx_mas; ×LY_PER_PARSEC → light-years.
  return parsecsToLy(1000 / plxMas);
}

/**
 * Distance modulus μ = m − M → distance. `d_pc = 10^((μ + 5) / 5)`.
 *
 * @param {number | null | undefined} mu - Distance modulus (magnitudes)
 * @returns {number | null} Light-years, or null when μ is non-finite
 */
export function distanceModulusToLy(mu) {
  if (mu == null || !Number.isFinite(mu)) return null;
  return parsecsToLy(Math.pow(10, (mu + 5) / 5));
}

/**
 * Recession velocity (cz) → Hubble distance in light-years (`d = cz / H0`). Only
 * meaningful well inside the Hubble flow — peculiar motion dominates (and can be
 * negative) nearby — so callers must gate on a minimum velocity before using it.
 *
 * @param {number | null | undefined} czKmS - Heliocentric recession velocity (km/s)
 * @param {number} [h0] - Hubble constant (km/s/Mpc)
 * @returns {number | null} Light-years, or null when cz is non-finite/≤0
 */
export function redshiftVelocityToLy(czKmS, h0 = HUBBLE_CONSTANT_KM_S_MPC) {
  if (czKmS == null || !Number.isFinite(czKmS) || czKmS <= 0) return null;
  const distMpc = czKmS / h0;
  return distMpc * 1_000_000 * LY_PER_PARSEC; // Mpc → pc → ly
}

/**
 * Dimensionless Hubble parameter E(z) = H(z) / H0 of the flat LCDM model, as a
 * function of u = ln(1 + z).
 *
 * @param {number} u - ln(1 + z)
 * @returns {number}
 */
function hubbleParameter(u) {
  return Math.sqrt(OMEGA_MATTER * Math.exp(3 * u) + (1 - OMEGA_MATTER));
}

/**
 * Tabulates the flat LCDM model on an even grid in u = ln(1 + z), integrating
 * each step with Simpson's rule. All three columns are in units of the Hubble
 * distance (or Hubble time) and rise monotonically with the redshift:
 *
 * - `lookback[i]`: lookback time, the integral of du / E;
 * - `luminosity[i]`: luminosity distance, (1 + z) times the integral of e^u du / E;
 * - `ratio[i]`: lookback / luminosity, which tends to exactly 1 at z = 0.
 *
 * The conversions run tens of millions of times during a catalogue build, so
 * they interpolate in this table instead of integrating per call.
 *
 * @returns {{ step: number, lookback: Float64Array, luminosity: Float64Array, ratio: Float64Array }}
 */
function buildCosmologyTable() {
  const step = Math.log1p(COSMOLOGY_MAX_REDSHIFT) / COSMOLOGY_TABLE_STEPS;
  const lookback = new Float64Array(COSMOLOGY_TABLE_STEPS + 1);
  const luminosity = new Float64Array(COSMOLOGY_TABLE_STEPS + 1);
  const ratio = new Float64Array(COSMOLOGY_TABLE_STEPS + 1);
  const timeIntegrand = (u) => 1 / hubbleParameter(u);
  const comovingIntegrand = (u) => Math.exp(u) / hubbleParameter(u);
  const simpson = (f, a) => (step / 6) * (f(a) + 4 * f(a + step / 2) + f(a + step));

  let comoving = 0;
  ratio[0] = 1;
  for (let i = 1; i <= COSMOLOGY_TABLE_STEPS; i++) {
    const a = (i - 1) * step;
    lookback[i] = lookback[i - 1] + simpson(timeIntegrand, a);
    comoving += simpson(comovingIntegrand, a);
    luminosity[i] = Math.exp(i * step) * comoving;
    ratio[i] = lookback[i] / luminosity[i];
  }
  return { step, lookback, luminosity, ratio };
}

const COSMOLOGY_TABLE = buildCosmologyTable();

/**
 * Redshift → light-travel distance (lookback time times the speed of light)
 * in a flat LCDM universe with H0 = 70 km/s/Mpc and a matter density of 0.3.
 * z = 0.1 gives 1.30, z = 1 gives 7.72 and z = 2 gives 10.2 billion
 * light-years. Redshifts beyond the table's maximum are clamped to it.
 *
 * @param {number | null | undefined} z - Redshift
 * @returns {number | null} Light-years, or null when z is non-finite/≤0
 */
export function redshiftToLightTravelLy(z) {
  if (z == null || !Number.isFinite(z) || z <= 0) return null;
  const { step, lookback } = COSMOLOGY_TABLE;
  const position = Math.log1p(z) / step;
  if (position >= COSMOLOGY_TABLE_STEPS) {
    return lookback[COSMOLOGY_TABLE_STEPS] * HUBBLE_DISTANCE_LY;
  }
  const index = Math.floor(position);
  const fraction = position - index;
  return (
    (lookback[index] + fraction * (lookback[index + 1] - lookback[index])) *
    HUBBLE_DISTANCE_LY
  );
}

/**
 * Luminosity distance → light-travel distance in the same flat LCDM model.
 * Inverts d_L(z) by a binary search in the monotone table and interpolates the
 * lookback / luminosity ratio, which is exactly 1 at zero distance: a nearby
 * object therefore gets its luminosity distance back unchanged, and the
 * correction grows smoothly with distance (0.35% at 10 Mpc, 13% at 460 Mpc).
 *
 * @param {number | null | undefined} dLMpc - Luminosity distance in megaparsecs
 * @returns {number | null} Light-years, or null when the input is non-finite/≤0
 */
export function luminosityDistanceMpcToLightTravelLy(dLMpc) {
  if (dLMpc == null || !Number.isFinite(dLMpc) || dLMpc <= 0) return null;
  const { lookback, luminosity, ratio } = COSMOLOGY_TABLE;
  const target = dLMpc / HUBBLE_DISTANCE_MPC;
  if (target >= luminosity[COSMOLOGY_TABLE_STEPS]) {
    return lookback[COSMOLOGY_TABLE_STEPS] * HUBBLE_DISTANCE_LY;
  }
  // Largest index whose luminosity distance does not exceed the target.
  let low = 0;
  let high = COSMOLOGY_TABLE_STEPS;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (luminosity[middle] <= target) low = middle;
    else high = middle;
  }
  const fraction = (target - luminosity[low]) / (luminosity[high] - luminosity[low]);
  const lightTravelRatio = ratio[low] + fraction * (ratio[high] - ratio[low]);
  return megaparsecsToLy(dLMpc) * lightTravelRatio;
}

/**
 * Distance modulus → light-travel distance. A distance modulus defines a
 * luminosity distance (`d_L = 10^((μ − 25) / 5)` Mpc), which is then turned
 * into a light-travel distance like any other.
 *
 * @param {number | null | undefined} mu - Distance modulus (magnitudes)
 * @returns {number | null} Light-years, or null when μ is non-finite
 */
export function distanceModulusToLightTravelLy(mu) {
  if (mu == null || !Number.isFinite(mu)) return null;
  return luminosityDistanceMpcToLightTravelLy(Math.pow(10, (mu - 25) / 5));
}
