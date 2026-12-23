import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { harrisLineToCluster } from "./harris.util.js";

describe("harrisLineToCluster", () => {
  it("maps 47 Tucanae with its integrated V magnitude and standard-candle distance", () => {
    const cluster = harrisLineToCluster("006.021667\t-72.080833\tNGC 104  \t47 Tuc     \t  4.3\t 3.95");
    assert.equal(cluster.id, "NGC 104");
    assert.equal(cluster.otherName, "47 Tuc");
    assert.equal(cluster.ra, 6.021667);
    assert.equal(cluster.dec, -72.080833);
    assert.equal(cluster.magnitude, 3.95);
    assert.equal(cluster.magBand, "V");
    assert.equal(cluster.distanceMethod, "standard-candle");
    // 4.3 kpc.
    assert.ok(Math.abs(cluster.distanceLy - 14_025) < 5, `distance ${cluster.distanceLy}`);
  });

  it("reads a cluster without another name", () => {
    const cluster = harrisLineToCluster("053.345833\t+79.580556\tPal 1    \t           \t  9.7\t13.52");
    assert.equal(cluster.id, "Pal 1");
    assert.equal(cluster.otherName, null);
  });

  it("keeps a cluster that lacks a magnitude or a distance, without band or method", () => {
    const noMagnitude = harrisLineToCluster("244.0\t-55.3\tLynga 7  \t           \t  7.0\t     ");
    assert.equal(noMagnitude.magnitude, null);
    assert.equal(noMagnitude.magBand, null);
    assert.ok(noMagnitude.distanceLy > 0);
    const noDistance = harrisLineToCluster("273.0\t-22.7\tTerzan 12\t           \t     \t15.63");
    assert.equal(noDistance.distanceLy, null);
    assert.equal(noDistance.distanceMethod, null);
    assert.equal(noDistance.magnitude, 15.63);
  });

  it("drops the header, unit and malformed lines", () => {
    assert.equal(harrisLineToCluster("_RAJ2000\t_DEJ2000\tID\tName\tRsun\tVt"), null);
    assert.equal(harrisLineToCluster("deg\tdeg\t \t \tkpc\tmag"), null);
    assert.equal(harrisLineToCluster("006.0\t-72.0\t   \t47 Tuc\t4.3\t3.95"), null);
    assert.equal(harrisLineToCluster(""), null);
  });
});
