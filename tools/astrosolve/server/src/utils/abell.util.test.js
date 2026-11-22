import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  abellLineToCluster,
  fitRedshiftMagnitudeRelation,
  estimateRedshiftFromM10,
  abellCatalogRow,
} from "./abell.util.js";

const approx = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ~${expected}, got ${actual}`);

describe("abellLineToCluster", () => {
  it("reads a cluster with a measured redshift", () => {
    assert.deepEqual(abellLineToCluster("001.8930\t+16.5116\t   1\t17.1\t 0.1249\t1\t5"), {
      number: 1, ra: 1.893, dec: 16.5116, m10: 17.1, redshift: 0.1249,
    });
  });

  it("reads a cluster without a redshift", () => {
    const cluster = abellLineToCluster("002.1126\t-19.6384\t   2\t17.3\t       \t1\t6");
    assert.equal(cluster.number, 2);
    assert.equal(cluster.redshift, null);
    assert.equal(cluster.m10, 17.3);
  });

  it("drops the header, unit and malformed lines", () => {
    assert.equal(abellLineToCluster("_RAJ2000\t_DEJ2000\tACO\tm10\tz"), null);
    assert.equal(abellLineToCluster("deg\tdeg\t \tmag\t "), null);
    assert.equal(abellLineToCluster("001.8\t+16.5\t    \t17.1\t0.12"), null);
  });
});

describe("fitRedshiftMagnitudeRelation and estimateRedshiftFromM10", () => {
  // Clusters lying exactly on log10(z) = -4.3 + 0.2 * m10.
  const onLine = [15, 16, 17, 18].map((m10, i) => ({
    number: i + 1, ra: 0, dec: 0, m10, redshift: Math.pow(10, -4.3 + 0.2 * m10),
  }));

  it("recovers the relation from clusters that lie on it", () => {
    const fit = fitRedshiftMagnitudeRelation(onLine);
    approx(fit.slope, 0.2, 1e-9);
    approx(fit.intercept, -4.3, 1e-9);
    assert.equal(fit.clusters, 4);
  });

  it("ignores clusters that lack the redshift or the magnitude", () => {
    const fit = fitRedshiftMagnitudeRelation([
      ...onLine,
      { number: 9, ra: 0, dec: 0, m10: 17.5, redshift: null },
      { number: 10, ra: 0, dec: 0, m10: null, redshift: 0.3 },
    ]);
    assert.equal(fit.clusters, 4);
    approx(fit.slope, 0.2, 1e-9);
  });

  it("estimates a redshift from the magnitude", () => {
    const fit = fitRedshiftMagnitudeRelation(onLine);
    approx(estimateRedshiftFromM10(fit, 17.1), Math.pow(10, -4.3 + 0.2 * 17.1), 1e-12);
    approx(estimateRedshiftFromM10(fit, 17.1), 0.1318, 0.0001);
  });

  it("returns null when there is nothing to fit or to estimate from", () => {
    assert.equal(fitRedshiftMagnitudeRelation([]), null);
    assert.equal(fitRedshiftMagnitudeRelation([onLine[0]]), null);
    assert.equal(fitRedshiftMagnitudeRelation([onLine[0], { ...onLine[0], number: 2 }]), null);
    assert.equal(estimateRedshiftFromM10(null, 17), null);
    assert.equal(estimateRedshiftFromM10(fitRedshiftMagnitudeRelation(onLine), null), null);
  });
});

describe("abellCatalogRow", () => {
  const fit = { intercept: -4.3, slope: 0.2, clusters: 568 };

  it("gives a cluster with a measured redshift a redshift distance", () => {
    const row = abellCatalogRow({ number: 1656, ra: 194.95, dec: 27.98, m10: 13.5, redshift: 0.0231 }, fit);
    assert.equal(row.catalog, "ACO");
    assert.equal(row.name, "Abell 1656");
    assert.equal(row.type, "GClus");
    assert.equal(row.magnitude, 13.5);
    assert.equal(row.magBand, "m10");
    assert.equal(row.redshift, 0.0231);
    assert.equal(row.distanceMethod, "redshift");
    approx(row.distanceLy, 318e6, 4e6); // the Coma cluster
  });

  it("gives a cluster without a redshift an estimated distance and stores no redshift", () => {
    const row = abellCatalogRow({ number: 2, ra: 2.1, dec: -19.6, m10: 17.3, redshift: null }, fit);
    assert.equal(row.redshift, null);
    assert.equal(row.distanceMethod, "estimated");
    // z about 0.145.
    approx(row.distanceLy, 1.82e9, 0.05e9);
  });

  it("has no distance when there is neither a redshift nor a way to estimate one", () => {
    const row = abellCatalogRow({ number: 3, ra: 2.3, dec: 4.0, m10: 17.0, redshift: null }, null);
    assert.equal(row.distanceLy, null);
    assert.equal(row.distanceMethod, null);
  });
});
