import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseGladeLine,
  isGladeQuasar,
  isListedInHyperLeda,
  gladeNames,
  gladeMeasurements,
  failsLatitudeRule,
  hostGuardRadiusDeg,
  failsHostGuard,
  gladeCatalogRow,
  planHyperLedaFill,
} from "./glade.util.js";
import { gladeLine } from "../test/glade-line.util.js";

/** NGC 4736 as GLADE+ lists it. */
const M94 = gladeLine({
  glade: 1, pgc: 43495, gwgc: "NGC4736", hyperLeda: "NGC4736", twoMass: "12505314+4107125",
  wise: "J125053.14+410712.7", type: "G", ra: "192.721451", dec: "41.120152", bMag: "8.8",
  kMag: "5.169", w1Mag: "5.611", redshift: "0.000990570495285", dLMpc: "4.392418", dLFlag: 3,
});

/** A galaxy only WISExSuperCOSMOS knows, with a photometric redshift. */
const WISE_ONLY = gladeLine({
  glade: 9000001, wise: "J101112.13-052233.4", type: "G", ra: "152.800542", dec: "-5.375944",
  w1Mag: "15.31", bjMag: "18.92", redshift: "0.1421", dLMpc: "672.4", dLFlag: 1,
});

const approx = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ~${expected}, got ${actual}`);

describe("parseGladeLine", () => {
  it("reads the fixed-width fields of a bright galaxy", () => {
    assert.deepEqual(parseGladeLine(M94), {
      pgc: 43495,
      hyperLedaName: "NGC4736",
      twoMass: "12505314+4107125",
      wise: "J125053.14+410712.7",
      type: "G",
      ra: 192.721451,
      dec: 41.120152,
      bMag: 8.8,
      bjMag: null,
      kMag: 5.169,
      w1Mag: 5.611,
      redshift: 0.000990570495285,
      dLMpc: 4.392418,
      dLFlag: 3,
    });
  });

  it("reads dashes and blanks as no value", () => {
    const row = parseGladeLine(WISE_ONLY);
    assert.equal(row.pgc, null);
    assert.equal(row.hyperLedaName, null);
    assert.equal(row.twoMass, null);
    assert.equal(row.bMag, null);
    assert.equal(row.bjMag, 18.92);
    assert.equal(row.dLFlag, 1);
  });

  it("takes a HyperLEDA name that is a bare number for the PGC number", () => {
    const row = parseGladeLine(gladeLine({ hyperLeda: "2671805", type: "G", ra: "160.763931", dec: "64.805305" }));
    assert.equal(row.pgc, 2671805);
    assert.equal(row.hyperLedaName, null);
  });

  it("keeps a HyperLEDA designation that is not a number", () => {
    const row = parseGladeLine(gladeLine({ hyperLeda: "AGC749241", type: "G", ra: "190.1", dec: "10.2" }));
    assert.equal(row.pgc, null);
    assert.equal(row.hyperLedaName, "AGC749241");
  });

  it("returns null for a line without a usable position", () => {
    assert.equal(parseGladeLine(gladeLine({ type: "G", dec: "10.2" })), null);
    assert.equal(parseGladeLine(gladeLine({ type: "G", ra: "400", dec: "10.2" })), null);
    assert.equal(parseGladeLine(""), null);
  });
});

describe("isGladeQuasar and isListedInHyperLeda", () => {
  it("recognises quasars by the type flag", () => {
    assert.equal(isGladeQuasar(parseGladeLine(gladeLine({ type: "Q", ra: "1", dec: "1" }))), true);
    assert.equal(isGladeQuasar(parseGladeLine(M94)), false);
  });

  it("recognises a galaxy HyperLEDA lists by PGC number or by designation", () => {
    assert.equal(isListedInHyperLeda(parseGladeLine(M94)), true);
    assert.equal(isListedInHyperLeda(parseGladeLine(gladeLine({ hyperLeda: "2671805", type: "G", ra: "1", dec: "1" }))), true);
    assert.equal(isListedInHyperLeda(parseGladeLine(gladeLine({ hyperLeda: "AGC749241", type: "G", ra: "1", dec: "1" }))), true);
    assert.equal(isListedInHyperLeda(parseGladeLine(WISE_ONLY)), false);
  });
});

describe("gladeNames", () => {
  it("names a 2MASS galaxy 2MASX J... and keeps the WISE designation second", () => {
    assert.deepEqual(gladeNames(parseGladeLine(M94)), {
      name: "2MASX J12505314+4107125",
      altName: "WISEA J125053.14+410712.7",
    });
  });

  it("names a WISE-only galaxy WISEA J..., dropping the J of the catalogue designation", () => {
    assert.deepEqual(gladeNames(parseGladeLine(WISE_ONLY)), { name: "WISEA J101112.13-052233.4", altName: null });
  });

  it("has no name for a row with neither designation", () => {
    assert.equal(gladeNames(parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1" }))), null);
  });
});

describe("gladeMeasurements", () => {
  it("prefers B, then B_J (reported as B), then K, then W1", () => {
    const row = (fields) => gladeMeasurements(parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", ...fields })));
    assert.deepEqual([row({ bMag: "14.1", bjMag: "14.4", kMag: "11", w1Mag: "11.2" }).magnitude, row({ bMag: "14.1" }).magBand], [14.1, "B"]);
    assert.deepEqual([row({ bjMag: "14.4", kMag: "11" }).magnitude, row({ bjMag: "14.4" }).magBand], [14.4, "B"]);
    assert.deepEqual([row({ kMag: "11", w1Mag: "11.2" }).magnitude, row({ kMag: "11" }).magBand], [11, "K"]);
    assert.deepEqual([row({ w1Mag: "11.2" }).magnitude, row({ w1Mag: "11.2" }).magBand], [11.2, "W1"]);
    assert.deepEqual([row({}).magnitude, row({}).magBand], [null, null]);
  });

  it("turns the luminosity distance into a light-travel distance with the method of its flag", () => {
    const spectroscopic = gladeMeasurements(parseGladeLine(M94));
    assert.equal(spectroscopic.distanceMethod, "redshift");
    approx(spectroscopic.distanceLy, 14.3e6, 0.1e6);
    assert.equal(spectroscopic.redshift, 0.000990570495285);

    const photometric = gladeMeasurements(parseGladeLine(WISE_ONLY));
    assert.equal(photometric.distanceMethod, "photometric-redshift");
    approx(photometric.distanceLy, 1.80e9, 0.03e9);

    const measured = gladeMeasurements(
      parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", bMag: "12", dLMpc: "16.5", dLFlag: 2 })),
    );
    assert.equal(measured.distanceMethod, "standard-candle");
  });

  it("has no distance when the flag says there is none", () => {
    const row = gladeMeasurements(parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", bMag: "12", dLMpc: "16.5", dLFlag: 0 })));
    assert.equal(row.distanceLy, null);
    assert.equal(row.distanceMethod, null);
    assert.equal(row.redshiftRejected, false);
  });

  it("rejects a redshift distance that would make the galaxy impossibly luminous", () => {
    // B 11 at 2,000 Mpc would be absolute magnitude -30.5.
    const row = gladeMeasurements(
      parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", bMag: "11", redshift: "0.38", dLMpc: "2000", dLFlag: 3 })),
    );
    assert.equal(row.distanceLy, null);
    assert.equal(row.redshift, null);
    assert.equal(row.redshiftRejected, true);
    assert.equal(row.magnitude, 11);
  });

  it("keeps a measured distance whatever the luminosity", () => {
    const row = gladeMeasurements(
      parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", bMag: "11", dLMpc: "2000", dLFlag: 2 })),
    );
    assert.equal(row.distanceMethod, "standard-candle");
    assert.equal(row.redshiftRejected, false);
  });
});

describe("failsLatitudeRule", () => {
  const wiseOnly = parseGladeLine(WISE_ONLY);
  const withTwoMass = parseGladeLine(M94);

  it("drops a WISE-only row within 20 degrees of the galactic plane", () => {
    assert.equal(failsLatitudeRule(wiseOnly, 19.9), true);
    assert.equal(failsLatitudeRule(wiseOnly, -5), true);
  });

  it("keeps a WISE-only row away from the plane and any row with a 2MASS name", () => {
    assert.equal(failsLatitudeRule(wiseOnly, 20), false);
    assert.equal(failsLatitudeRule(wiseOnly, -45), false);
    assert.equal(failsLatitudeRule(withTwoMass, 2), false);
  });
});

describe("host guard", () => {
  it("guards 0.4 of the diameter of a galaxy at least 1.5 arcmin across", () => {
    approx(hostGuardRadiusDeg(24), 0.16, 1e-12);
    approx(hostGuardRadiusDeg(1.5), 0.01, 1e-12);
    assert.equal(hostGuardRadiusDeg(1.49), 0);
    assert.equal(hostGuardRadiusDeg(null), 0);
  });

  it("drops a row in the disc that has no spectroscopic redshift", () => {
    assert.equal(failsHostGuard(parseGladeLine(WISE_ONLY), 0.0008), true);
  });

  it("drops a row whose spectroscopic redshift agrees with the host", () => {
    const row = parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", redshift: "0.0020", dLMpc: "9", dLFlag: 3 }));
    assert.equal(failsHostGuard(row, 0.0008), true); // 360 km/s apart
  });

  it("keeps a background galaxy more than 600 km/s from the host", () => {
    const row = parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", redshift: "0.0250", dLMpc: "110", dLFlag: 3 }));
    assert.equal(failsHostGuard(row, 0.0008), false);
  });

  it("cannot clear a row when the host has no redshift", () => {
    const row = parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", redshift: "0.0250", dLMpc: "110", dLFlag: 3 }));
    assert.equal(failsHostGuard(row, null), true);
  });
});

describe("gladeCatalogRow", () => {
  it("builds the row of a WISE-only galaxy", () => {
    const row = gladeCatalogRow(parseGladeLine(WISE_ONLY), 38.2);
    assert.equal(row.catalog, "GLADE");
    assert.equal(row.type, "G");
    assert.equal(row.name, "WISEA J101112.13-052233.4");
    assert.equal(row.entryId, "WISEA J101112.13-052233.4");
    assert.equal(row.altName, null);
    assert.equal(row.magnitude, 18.92);
    assert.equal(row.magBand, "B");
    assert.equal(row.redshift, 0.1421);
    assert.equal(row.distanceMethod, "photometric-redshift");
    assert.equal(row.sizeArcmin, null);
    assert.equal(row.flags, null);
  });

  it("flags a WISE-only galaxy within 30 degrees of the plane as unverified", () => {
    assert.equal(gladeCatalogRow(parseGladeLine(WISE_ONLY), 25).flags, 1);
    assert.equal(gladeCatalogRow(parseGladeLine(WISE_ONLY), -29.9).flags, 1);
    assert.equal(gladeCatalogRow(parseGladeLine(WISE_ONLY), 30).flags, null);
  });

  it("never flags a galaxy with a 2MASS name", () => {
    const row = gladeCatalogRow(parseGladeLine(M94), 5);
    assert.equal(row.name, "2MASX J12505314+4107125");
    assert.equal(row.altName, "WISEA J125053.14+410712.7");
    assert.equal(row.flags, null);
  });

  it("combines the unverified and the rejected redshift flags", () => {
    const line = gladeLine({ wise: "J101112.13-052233.4", type: "G", ra: "1", dec: "1", bjMag: "11", redshift: "0.38", dLMpc: "2000", dLFlag: 1 });
    const row = gladeCatalogRow(parseGladeLine(line), 25);
    assert.equal(row.flags, 5);
    assert.equal(row.distanceLy, null);
    assert.equal(row.redshift, null);
  });

  it("returns null for a row with no designation to show", () => {
    assert.equal(gladeCatalogRow(parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1" })), 60), null);
  });
});

describe("planHyperLedaFill", () => {
  const row = parseGladeLine(WISE_ONLY);
  const needsBoth = { needsMagnitude: true, needsDistance: true, redshiftRejected: false };

  it("fills the magnitude and the distance a HyperLEDA row lacks", () => {
    const changes = planHyperLedaFill(needsBoth, row);
    assert.equal(changes.magnitude, 18.92);
    assert.equal(changes.magBand, "B");
    assert.equal(changes.distanceMethod, "photometric-redshift");
    assert.equal(changes.redshift, 0.1421);
    approx(changes.distanceLy, 1.80e9, 0.03e9);
  });

  it("fills only what is missing", () => {
    assert.deepEqual(Object.keys(planHyperLedaFill({ ...needsBoth, needsDistance: false }, row)), ["magnitude", "magBand"]);
    assert.deepEqual(
      Object.keys(planHyperLedaFill({ ...needsBoth, needsMagnitude: false }, row)),
      ["distanceLy", "distanceMethod", "redshift"],
    );
    assert.equal(planHyperLedaFill({ needsMagnitude: false, needsDistance: false, redshiftRejected: false }, row), null);
  });

  it("does not bring a rejected redshift back through GLADE+", () => {
    const changes = planHyperLedaFill({ ...needsBoth, redshiftRejected: true }, row);
    assert.deepEqual(Object.keys(changes), ["magnitude", "magBand"]);
  });

  it("still gives a row with a rejected redshift a measured distance", () => {
    const measured = parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1", bMag: "12", dLMpc: "16.5", dLFlag: 2 }));
    const changes = planHyperLedaFill({ needsMagnitude: false, needsDistance: true, redshiftRejected: true }, measured);
    assert.equal(changes.distanceMethod, "standard-candle");
    assert.equal(changes.redshift, null);
  });

  it("returns null when GLADE+ has nothing the row lacks", () => {
    const empty = parseGladeLine(gladeLine({ type: "G", ra: "1", dec: "1" }));
    assert.equal(planHyperLedaFill(needsBoth, empty), null);
  });
});
