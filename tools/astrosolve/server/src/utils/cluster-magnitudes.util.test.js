import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clusterMagnitudeOfLine } from "./cluster-magnitudes.util.js";

/**
 * One line of the table: the tab-separated columns `Name`, `DM(V)`, `I(M.V)`.
 *
 * @param {...string} fields
 * @returns {string}
 */
function line(...fields) {
  return fields.join("\t");
}

describe("clusterMagnitudeOfLine", () => {
  it("adds the distance modulus to the absolute magnitude", () => {
    // Berkeley 58: -4.669 + 14.555 = 9.886.
    assert.deepEqual(clusterMagnitudeOfLine(line("Berkeley 58", "14.555", "-4.669")), {
      name: "Berkeley 58",
      magnitude: 9.886,
      magBand: "V",
    });
  });

  it("reads a cluster brighter than magnitude zero", () => {
    const cluster = clusterMagnitudeOfLine(line("Melotte 25", "3.42", "-3.9"));
    assert.equal(cluster.magnitude, -0.48);
  });

  it("reads numbers with a sign and no decimals", () => {
    const cluster = clusterMagnitudeOfLine(line("NGC 7801", "+11", "-3"));
    assert.equal(cluster.magnitude, 8);
  });

  it("rounds the magnitude to three decimals", () => {
    assert.equal(clusterMagnitudeOfLine(line("NGC 7801", "10.1234", "-2.00006")).magnitude, 8.123);
    assert.equal(clusterMagnitudeOfLine(line("NGC 7801", "10.1238", "-2.00006")).magnitude, 8.124);
  });

  it("writes the underscores of a name as spaces", () => {
    assert.equal(clusterMagnitudeOfLine(line("Berkeley_58", "14.555", "-4.669")).name, "Berkeley 58");
    assert.equal(clusterMagnitudeOfLine(line("ASCC_1", "12.1", "-3.2")).name, "ASCC 1");
  });

  it("collapses repeated blanks in a name and ignores the padding of every field", () => {
    assert.deepEqual(clusterMagnitudeOfLine(line("  NGC  7801 ", " 11.900 ", "  -2.300")), {
      name: "NGC 7801",
      magnitude: 9.6,
      magBand: "V",
    });
  });

  it("ignores columns after the third", () => {
    assert.deepEqual(clusterMagnitudeOfLine(line("Berkeley 58", "14.555", "-4.669", "extra")), {
      name: "Berkeley 58",
      magnitude: 9.886,
      magBand: "V",
    });
  });

  it("returns null for the header line and the unit line", () => {
    assert.equal(clusterMagnitudeOfLine(line("Name", "DM(V)", "I(M.V)")), null);
    assert.equal(clusterMagnitudeOfLine(line("", "mag", "mag")), null);
    assert.equal(clusterMagnitudeOfLine(line(" ", "mag", "mag")), null);
  });

  it("returns null for a line without a name", () => {
    assert.equal(clusterMagnitudeOfLine(line("", "14.555", "-4.669")), null);
    assert.equal(clusterMagnitudeOfLine(line("   ", "14.555", "-4.669")), null);
  });

  it("returns null when one of the two numbers is missing", () => {
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "", "-4.669")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "14.555", "")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "  ", "-4.669")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "14.555")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58")), null);
  });

  it("returns null when one of the two fields is not a number", () => {
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "abc", "-4.669")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "14.555", "-4.669:")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "NaN", "-4.669")), null);
    assert.equal(clusterMagnitudeOfLine(line("Berkeley 58", "14.555", "Infinity")), null);
  });

  it("returns null for an empty or missing line", () => {
    assert.equal(clusterMagnitudeOfLine(""), null);
    assert.equal(clusterMagnitudeOfLine(null), null);
    assert.equal(clusterMagnitudeOfLine(undefined), null);
  });

  it("keeps the clusters of a table and drops its header and unit lines", () => {
    const table = [
      line("Name", "DM(V)", "I(M.V)"),
      line("", "mag", "mag"),
      line("Berkeley_58", "14.555", "-4.669"),
      line("NGC_7801", "11.900", "-2.300"),
      line("Stock_18", "", ""),
    ];
    const clusters = table.map(clusterMagnitudeOfLine).filter((cluster) => cluster !== null);
    assert.deepEqual(clusters, [
      { name: "Berkeley 58", magnitude: 9.886, magBand: "V" },
      { name: "NGC 7801", magnitude: 9.6, magBand: "V" },
    ]);
  });
});
