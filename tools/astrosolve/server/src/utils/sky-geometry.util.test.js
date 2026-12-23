import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SkyPointIndex,
  angularSeparationDeg,
  galacticLatitudeDeg,
  parseSexagesimalDec,
  parseSexagesimalRa,
  precessB1950ToJ2000,
} from "./sky-geometry.util.js";

const approx = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ~${expected}, got ${actual}`);
const ARCSEC = 1 / 3600;

describe("angularSeparationDeg", () => {
  it("is zero for the same position and symmetric", () => {
    assert.equal(angularSeparationDeg(10, 20, 10, 20), 0);
    approx(angularSeparationDeg(10, 20, 11, 21), angularSeparationDeg(11, 21, 10, 20), 1e-12);
  });

  it("measures declination offsets directly", () => {
    approx(angularSeparationDeg(100, 10, 100, 10 + 5 * ARCSEC), 5 * ARCSEC, 1e-10);
  });

  it("shrinks right ascension offsets by the cosine of the declination", () => {
    approx(angularSeparationDeg(100, 60, 100 + 10 * ARCSEC, 60), 5 * ARCSEC, 1e-8);
  });

  it("measures across the 0/360 seam", () => {
    approx(angularSeparationDeg(359.999, 0, 0.001, 0), 0.002, 1e-10);
  });

  it("gives 90 degrees from the pole to the equator and 180 between the poles", () => {
    approx(angularSeparationDeg(0, 90, 123, 0), 90, 1e-9);
    approx(angularSeparationDeg(0, 90, 0, -90), 180, 1e-9);
  });
});

describe("galacticLatitudeDeg", () => {
  it("is 90 at the north galactic pole and about 0 at the galactic centre", () => {
    approx(galacticLatitudeDeg(192.85948, 27.12825), 90, 1e-6);
    approx(galacticLatitudeDeg(266.40499, -28.93617), 0, 0.01);
  });

  it("places known objects", () => {
    approx(galacticLatitudeDeg(210.80225, 54.34894), 59.77, 0.02); // M 101
    approx(galacticLatitudeDeg(10.68479, 41.26906), -21.57, 0.02); // M 31
    approx(galacticLatitudeDeg(83.82208, -5.39111), -19.38, 0.02); // M 42
    approx(galacticLatitudeDeg(80.89417, -69.75611), -32.89, 0.02); // Large Magellanic Cloud
  });
});

describe("precessB1950ToJ2000", () => {
  it("moves a B1950 position to its J2000 place", () => {
    // M 31: B1950 00h40m00.1s +40d59m43s is J2000 00h42m44.3s +41d16m09s.
    const m31 = precessB1950ToJ2000(10.000417, 40.995278);
    approx(m31.ra, 10.684583, 2 * ARCSEC);
    approx(m31.dec, 41.269167, 2 * ARCSEC);
    // Sagittarius A*: B1950 17h42m29.3s -28d59m18s is J2000 17h45m40.04s -29d00m28.1s.
    const centre = precessB1950ToJ2000(265.622083, -28.988333);
    approx(centre.ra, 266.416833, 2 * ARCSEC);
    approx(centre.dec, -29.007806, 2 * ARCSEC);
    // 3C 273: B1950 12h26m33.2s +02d19m43s is J2000 12h29m06.7s +02d03m09s.
    const quasar = precessB1950ToJ2000(186.638333, 2.328611);
    approx(quasar.ra, 187.277917, 2 * ARCSEC);
    approx(quasar.dec, 2.0525, 2 * ARCSEC);
  });

  it("keeps the right ascension inside 0 to 360 across the seam", () => {
    const { ra } = precessB1950ToJ2000(359.9, 10);
    assert.ok(ra >= 0 && ra < 360);
    approx(ra, 0.54, 0.02);
  });
});

describe("parseSexagesimalRa and parseSexagesimalDec", () => {
  it("reads hours, minutes and seconds", () => {
    approx(parseSexagesimalRa("05 40 53.3"), 85.222083, 1e-6);
    approx(parseSexagesimalRa("05:40:53.3"), 85.222083, 1e-6);
    approx(parseSexagesimalRa("18 36.9"), 279.225, 1e-9);
  });

  it("reads degrees, arcminutes and arcseconds with the sign on the whole value", () => {
    approx(parseSexagesimalDec("-01 29 58"), -1.499444, 1e-6);
    approx(parseSexagesimalDec("+58 05"), 58.083333, 1e-6);
    approx(parseSexagesimalDec("-00 30"), -0.5, 1e-12);
    approx(parseSexagesimalDec("24:07:00"), 24.116667, 1e-6);
  });

  it("returns null for something that is not a coordinate", () => {
    assert.equal(parseSexagesimalRa(""), null);
    assert.equal(parseSexagesimalRa(null), null);
    assert.equal(parseSexagesimalDec("n/a"), null);
    assert.equal(parseSexagesimalDec("1 2 3 4"), null);
  });
});

describe("SkyPointIndex", () => {
  /** A handful of positions, some close together, some at awkward places. */
  const POINTS = [
    [210.8024, 54.349], // 0: M 101
    [210.8024, 54.3495], // 1: 1.8 arcsec north of it
    [210.9, 54.4], // 2: a few arcminutes away
    [359.9998, 0.0], // 3: just west of the seam
    [0.0002, 0.0], // 4: just east of the seam
    [45.0, 89.9995], // 5: beside the north pole
    [225.0, 89.9995], // 6: on the other side of the pole, 3.6 arcsec away
    [120.0, -89.9999], // 7: beside the south pole
  ];
  const index = new SkyPointIndex(
    POINTS.map((p) => p[0]),
    POINTS.map((p) => p[1]),
    0.05,
  );

  it("finds the nearest point within the radius", () => {
    assert.equal(index.nearestWithin(210.8024, 54.34901, 3 * ARCSEC), 0);
    assert.equal(index.nearestWithin(210.8024, 54.34949, 3 * ARCSEC), 1);
  });

  it("returns -1 when nothing is within the radius", () => {
    assert.equal(index.nearestWithin(100, 10, 3 * ARCSEC), -1);
    assert.equal(index.nearestWithin(210.8024, 54.3520, 3 * ARCSEC), -1);
  });

  it("lists every point within the radius with its separation", () => {
    const found = [];
    index.forEachWithin(210.8024, 54.34925, 3 * ARCSEC, (i, separation) => found.push([i, separation]));
    assert.deepEqual(found.map((f) => f[0]).sort(), [0, 1]);
    for (const [, separation] of found) approx(separation, 0.9 * ARCSEC, 0.01 * ARCSEC);
  });

  it("searches across the 0/360 seam", () => {
    assert.equal(index.nearestWithin(0.0001, 0, 3 * ARCSEC), 4);
    assert.equal(index.nearestWithin(359.9999, 0, 3 * ARCSEC), 3);
    const found = [];
    index.forEachWithin(0, 0, 3 * ARCSEC, (i) => found.push(i));
    assert.deepEqual(found.sort(), [3, 4]);
  });

  it("searches around the poles, where right ascension loses its meaning", () => {
    const found = [];
    index.forEachWithin(45, 89.9995, 5 * ARCSEC, (i) => found.push(i));
    assert.deepEqual(found.sort(), [5, 6]);
    assert.equal(index.nearestWithin(300, -89.9999, 2 * ARCSEC), 7);
  });

  it("agrees with a brute-force search over random points", () => {
    let seed = 42;
    const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const ra = [];
    const dec = [];
    for (let i = 0; i < 4000; i++) {
      ra.push(200 + random() * 0.5);
      dec.push(-0.25 + random() * 0.5);
    }
    const dense = new SkyPointIndex(ra, dec, 0.01);
    const radius = 30 * ARCSEC;
    for (let trial = 0; trial < 200; trial++) {
      const r = 200 + random() * 0.5;
      const d = -0.25 + random() * 0.5;
      let expected = -1;
      let best = Infinity;
      for (let i = 0; i < ra.length; i++) {
        const separation = angularSeparationDeg(r, d, ra[i], dec[i]);
        if (separation <= radius && separation < best) {
          best = separation;
          expected = i;
        }
      }
      assert.equal(dense.nearestWithin(r, d, radius), expected);
    }
  });

  it("reports its size", () => {
    assert.equal(index.size, POINTS.length);
  });
});
