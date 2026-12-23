import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LY_PER_PARSEC,
  parsecsToLy,
  kiloparsecsToLy,
  megaparsecsToLy,
  measurementToLy,
  parallaxToLy,
  distanceModulusToLy,
  redshiftVelocityToLy,
  redshiftToLightTravelLy,
  luminosityDistanceMpcToLightTravelLy,
  distanceModulusToLightTravelLy,
  HUBBLE_CONSTANT_KM_S_MPC,
  OMEGA_MATTER,
  SPEED_OF_LIGHT_KM_S,
} from "./distance.util.js";

const approx = (actual, expected, tol = 0.5) =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `expected ~${expected}, got ${actual}`,
  );

describe("parsecsToLy", () => {
  it("converts parsecs to light-years", () => {
    approx(parsecsToLy(1), LY_PER_PARSEC, 1e-6);
    approx(parsecsToLy(10), 32.6156, 1e-3);
  });
  it("returns null for missing or non-positive input", () => {
    assert.equal(parsecsToLy(null), null);
    assert.equal(parsecsToLy(0), null);
    assert.equal(parsecsToLy(-5), null);
    assert.equal(parsecsToLy(Number.NaN), null);
  });
});

describe("kiloparsecsToLy", () => {
  it("converts kiloparsecs to light-years (M 13 ≈ 7.4 kpc ⇒ ~24,135 ly)", () => {
    approx(kiloparsecsToLy(7.4), 24135.5, 1);
  });
  it("returns null for missing or non-positive input", () => {
    assert.equal(kiloparsecsToLy(null), null);
    assert.equal(kiloparsecsToLy(0), null);
  });
});

describe("megaparsecsToLy + measurementToLy (SIMBAD mesDistance units)", () => {
  it("converts Mpc to light-years (M 81 ≈ 3.6 Mpc ⇒ ~11.7 Mly)", () => {
    approx(megaparsecsToLy(3.6), 11_741_616, 1000);
  });
  it("dispatches by unit string (case-insensitive)", () => {
    approx(measurementToLy(433, "pc"), 1412.3, 1); // Orion via parallax
    approx(measurementToLy(8, "kpc"), 26092.5, 5); // M 13
    approx(measurementToLy(3.6, "Mpc"), 11_741_616, 1000);
    assert.equal(measurementToLy(5, "ly"), null); // unknown unit
    assert.equal(measurementToLy(0, "pc"), null);
  });
});

describe("parallaxToLy", () => {
  it("converts a positive parallax (mas) to light-years", () => {
    // 7.5 mas ⇒ 133.3 pc ⇒ ~434.9 ly
    approx(parallaxToLy(7.5), 434.9, 0.5);
    // 1 mas ⇒ 1000 pc ⇒ 3261.56 ly
    approx(parallaxToLy(1), 3261.56, 0.1);
  });
  it("returns null for zero/negative/invalid parallax", () => {
    assert.equal(parallaxToLy(0), null);
    assert.equal(parallaxToLy(-2), null);
    assert.equal(parallaxToLy(null), null);
    assert.equal(parallaxToLy(Number.NaN), null);
  });
});

describe("distanceModulusToLy", () => {
  it("converts a distance modulus to light-years", () => {
    // μ = 0 ⇒ 10 pc ⇒ 32.6156 ly
    approx(distanceModulusToLy(0), 32.6156, 1e-3);
    // μ = 30 ⇒ 10^7 pc = 10 Mpc ⇒ ~32.6 Mly
    approx(distanceModulusToLy(30), 32_615_600, 100);
  });
  it("returns null for a missing/invalid modulus", () => {
    assert.equal(distanceModulusToLy(null), null);
    assert.equal(distanceModulusToLy(Number.NaN), null);
  });
});

describe("redshiftVelocityToLy", () => {
  it("converts recession velocity to a Hubble distance (cz=7000 ⇒ 100 Mpc ⇒ ~326 Mly)", () => {
    approx(redshiftVelocityToLy(7000), 326_156_000, 1000);
  });
  it("returns null for zero/negative velocity (nearby galaxies)", () => {
    assert.equal(redshiftVelocityToLy(0), null);
    assert.equal(redshiftVelocityToLy(-300), null); // e.g. M 31 blueshift
    assert.equal(redshiftVelocityToLy(null), null);
  });
});

/** Billions of light-years, for readable expectations. */
const GLY = 1e9;

/**
 * Independent reference for the flat LCDM model: integrates in plain redshift
 * with a fine midpoint rule, sharing nothing with the table under test.
 *
 * @param {number} z
 * @returns {{ lightTravelLy: number, luminosityMpc: number }}
 */
function referenceCosmology(z) {
  const steps = 200_000;
  const dz = z / steps;
  const hubbleMpc = SPEED_OF_LIGHT_KM_S / HUBBLE_CONSTANT_KM_S_MPC;
  let lookback = 0;
  let comoving = 0;
  for (let i = 0; i < steps; i++) {
    const zi = (i + 0.5) * dz;
    const e = Math.sqrt(OMEGA_MATTER * (1 + zi) ** 3 + (1 - OMEGA_MATTER));
    lookback += dz / ((1 + zi) * e);
    comoving += dz / e;
  }
  return {
    lightTravelLy: lookback * hubbleMpc * 1e6 * LY_PER_PARSEC,
    luminosityMpc: (1 + z) * comoving * hubbleMpc,
  };
}

const within = (actual, expected, fraction) =>
  assert.ok(
    Math.abs(actual - expected) <= Math.abs(expected) * fraction,
    `expected ${expected} within ${fraction * 100}%, got ${actual}`,
  );

describe("redshiftToLightTravelLy (flat LCDM, H0 = 70, matter 0.3)", () => {
  it("matches the published lookback times within 1%", () => {
    within(redshiftToLightTravelLy(0.1), 1.3 * GLY, 0.01);
    within(redshiftToLightTravelLy(1), 7.73 * GLY, 0.01);
    within(redshiftToLightTravelLy(2), 10.3 * GLY, 0.01);
  });

  it("agrees with an independent integration from nearby to the first quasars", () => {
    for (const z of [0.0005, 0.003, 0.02, 0.1, 0.5, 1, 2, 3, 6, 7.5]) {
      within(redshiftToLightTravelLy(z), referenceCosmology(z).lightTravelLy, 1e-3);
    }
  });

  it("follows the Hubble law at tiny redshift", () => {
    // cz = 300 km/s: 4.29 Mpc, 13.98 million light-years.
    within(redshiftToLightTravelLy(300 / SPEED_OF_LIGHT_KM_S), redshiftVelocityToLy(300), 2e-3);
  });

  it("grows with the redshift and never exceeds the age of the universe", () => {
    let previous = 0;
    for (const z of [0.001, 0.01, 0.1, 1, 5, 10, 100, 1000, 5000]) {
      const ly = redshiftToLightTravelLy(z);
      assert.ok(ly >= previous, `z=${z} went backwards`);
      previous = ly;
    }
    // 13.47 billion years for this model.
    assert.ok(previous < 13.5 * GLY);
    assert.equal(redshiftToLightTravelLy(5000), redshiftToLightTravelLy(1000));
  });

  it("returns null for a missing, zero or negative redshift", () => {
    assert.equal(redshiftToLightTravelLy(null), null);
    assert.equal(redshiftToLightTravelLy(undefined), null);
    assert.equal(redshiftToLightTravelLy(0), null);
    assert.equal(redshiftToLightTravelLy(-0.001), null);
    assert.equal(redshiftToLightTravelLy(Number.NaN), null);
  });
});

describe("luminosityDistanceMpcToLightTravelLy", () => {
  it("inverts the luminosity distance of known redshifts", () => {
    // d_L of z = 0.1, 1 and 2 in this model: 460.3, 6607.7 and 15539.6 Mpc.
    within(luminosityDistanceMpcToLightTravelLy(460.3), 1.3 * GLY, 0.01);
    within(luminosityDistanceMpcToLightTravelLy(6607.7), 7.73 * GLY, 0.01);
    within(luminosityDistanceMpcToLightTravelLy(15539.6), 10.3 * GLY, 0.01);
  });

  it("round-trips through the independent integration", () => {
    for (const z of [0.0005, 0.003, 0.02, 0.1, 0.5, 1, 2, 3, 6]) {
      const reference = referenceCosmology(z);
      within(
        luminosityDistanceMpcToLightTravelLy(reference.luminosityMpc),
        reference.lightTravelLy,
        1e-3,
      );
    }
  });

  it("returns the luminosity distance itself for tiny distances", () => {
    // Large Magellanic Cloud (0.05 Mpc) and Andromeda (0.78 Mpc).
    within(luminosityDistanceMpcToLightTravelLy(0.05), megaparsecsToLy(0.05), 1e-4);
    within(luminosityDistanceMpcToLightTravelLy(0.78), megaparsecsToLy(0.78), 5e-4);
    // A globular cluster distance stays a plain distance to the light-year.
    within(luminosityDistanceMpcToLightTravelLy(0.0074), kiloparsecsToLy(7.4), 1e-5);
  });

  it("is always a little shorter than the luminosity distance, more so far away", () => {
    const near = luminosityDistanceMpcToLightTravelLy(10) / megaparsecsToLy(10);
    const far = luminosityDistanceMpcToLightTravelLy(1000) / megaparsecsToLy(1000);
    assert.ok(near < 1 && near > 0.99);
    assert.ok(far < near);
  });

  it("clamps a distance beyond the table to the oldest light", () => {
    const edge = redshiftToLightTravelLy(1000);
    assert.equal(luminosityDistanceMpcToLightTravelLy(1e12), edge);
  });

  it("returns null for a missing or non-positive distance", () => {
    assert.equal(luminosityDistanceMpcToLightTravelLy(null), null);
    assert.equal(luminosityDistanceMpcToLightTravelLy(0), null);
    assert.equal(luminosityDistanceMpcToLightTravelLy(-3), null);
    assert.equal(luminosityDistanceMpcToLightTravelLy(Number.NaN), null);
  });
});

describe("distanceModulusToLightTravelLy", () => {
  it("puts M 101 (modulus 29.26) about 23 million light-years away", () => {
    within(distanceModulusToLightTravelLy(29.26), 23.1e6, 0.01);
  });

  it("matches the plain modulus conversion for a Milky Way satellite", () => {
    // Sagittarius dwarf, modulus 17.1: 26 kpc, no measurable expansion.
    within(distanceModulusToLightTravelLy(17.1), distanceModulusToLy(17.1), 1e-4);
  });

  it("applies the lookback correction to a redshift modulus", () => {
    // Modulus 39.795 is d_L = 910 Mpc: 2.97 billion light-years as a plain
    // distance, 2.29 billion as light-travel time.
    const ly = distanceModulusToLightTravelLy(39.795);
    assert.ok(ly < distanceModulusToLy(39.795));
    within(ly, referenceLightTravelForModulus(39.795), 2e-3);
  });

  it("returns null for a missing modulus", () => {
    assert.equal(distanceModulusToLightTravelLy(null), null);
    assert.equal(distanceModulusToLightTravelLy(Number.NaN), null);
  });
});

/**
 * Light-travel distance of a distance modulus by bisection on the independent
 * reference model.
 *
 * @param {number} mu
 * @returns {number}
 */
function referenceLightTravelForModulus(mu) {
  const target = Math.pow(10, (mu - 25) / 5);
  let low = 0;
  let high = 20;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (referenceCosmology(middle).luminosityMpc < target) low = middle;
    else high = middle;
  }
  return referenceCosmology((low + high) / 2).lightTravelLy;
}
