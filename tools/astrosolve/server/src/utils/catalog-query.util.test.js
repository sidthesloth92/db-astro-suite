import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  starMagnitudeCutoff,
  decBounds,
  raDelta,
  raRanges,
  raSeparationDeg,
  compareBySizeDesc,
  compareByMagnitudeAsc,
  compareBySizeThenMagnitude,
  compareByBEquivalentThenSize,
  rankAndCap,
} from "./catalog-query.util.js";

describe("starMagnitudeCutoff", () => {
  it("returns the faint cutoff for a narrow field", () => {
    assert.equal(starMagnitudeCutoff(0.3), 15);
  });
  it("keeps faint stars for a medium field (deep-field case)", () => {
    assert.equal(starMagnitudeCutoff(2), 15);
  });
  it("trims to moderately faint stars for a wide field", () => {
    assert.equal(starMagnitudeCutoff(10), 12);
  });
  it("uses the wide catch-all for a non-finite radius", () => {
    assert.equal(starMagnitudeCutoff(Number.POSITIVE_INFINITY), 12);
  });
});

describe("decBounds", () => {
  it("returns dec ± radius", () => {
    assert.deepEqual(decBounds(40, 2), { minDec: 38, maxDec: 42 });
  });
  it("clamps to the poles", () => {
    const { minDec, maxDec } = decBounds(89, 5);
    assert.equal(maxDec, 90);
    assert.equal(minDec, 84);
  });
});

describe("raDelta", () => {
  it("equals the radius at the equator", () => {
    assert.ok(Math.abs(raDelta(0, 2) - 2) < 1e-9);
  });
  it("widens toward the poles", () => {
    assert.ok(raDelta(60, 2) > 2);
  });
});

describe("raRanges", () => {
  it("returns a single range away from the seam", () => {
    const ranges = raRanges(180, 0, 2);
    assert.equal(ranges.length, 1);
    assert.ok(Math.abs(ranges[0].minRA - 178) < 1e-9);
    assert.ok(Math.abs(ranges[0].maxRA - 182) < 1e-9);
  });

  it("splits into two ranges when wrapping below 0", () => {
    const ranges = raRanges(1, 0, 3);
    assert.equal(ranges.length, 2);
    // [0, 4] and [358, 360]
    assert.ok(ranges.some((r) => r.minRA === 0 && Math.abs(r.maxRA - 4) < 1e-9));
    assert.ok(ranges.some((r) => Math.abs(r.minRA - 358) < 1e-9 && r.maxRA === 360));
  });

  it("splits into two ranges when wrapping above 360", () => {
    const ranges = raRanges(359, 0, 3);
    assert.equal(ranges.length, 2);
    assert.ok(ranges.some((r) => Math.abs(r.minRA - 356) < 1e-9 && r.maxRA === 360));
    assert.ok(ranges.some((r) => r.minRA === 0 && Math.abs(r.maxRA - 2) < 1e-9));
  });

  it("returns the whole RA circle for a very wide / polar field", () => {
    const ranges = raRanges(100, 89, 10);
    assert.deepEqual(ranges, [{ minRA: 0, maxRA: 360 }]);
  });
});

describe("raSeparationDeg", () => {
  it("is symmetric and zero for equal RAs", () => {
    assert.equal(raSeparationDeg(100, 100), 0);
  });
  it("measures across the seam", () => {
    assert.equal(raSeparationDeg(359, 1), 2);
    assert.equal(raSeparationDeg(1, 359), 2);
  });
  it("never exceeds 180", () => {
    assert.equal(raSeparationDeg(0, 270), 90);
  });
});

describe("ranking comparators", () => {
  const cases = [
    {
      name: "compareBySizeDesc puts the largest first and unsized rows last",
      compare: compareBySizeDesc,
      rows: [
        { name: "unsized" },
        { name: "small", sizeArcmin: 0.4 },
        { name: "null size", sizeArcmin: null },
        { name: "large", sizeArcmin: 30 },
      ],
      expected: ["large", "small", "unsized", "null size"],
    },
    {
      name: "compareByMagnitudeAsc puts the brightest first and unmeasured rows last",
      compare: compareByMagnitudeAsc,
      rows: [
        { name: "unmeasured" },
        { name: "faint", magnitude: 19 },
        { name: "negative", magnitude: -1.5 },
        { name: "null magnitude", magnitude: null },
        { name: "bright", magnitude: 3 },
      ],
      expected: ["negative", "bright", "faint", "unmeasured", "null magnitude"],
    },
    {
      name: "compareBySizeThenMagnitude breaks size ties by brightness",
      compare: compareBySizeThenMagnitude,
      rows: [
        { name: "no size, no mag" },
        { name: "no size, mag 2", magnitude: 2 },
        { name: "size 5, no mag", sizeArcmin: 5 },
        { name: "size 5, mag 10", sizeArcmin: 5, magnitude: 10 },
        { name: "size 5, mag 8", sizeArcmin: 5, magnitude: 8 },
        { name: "size 190, mag 9", sizeArcmin: 190, magnitude: 9 },
      ],
      expected: [
        "size 190, mag 9",
        "size 5, mag 8",
        "size 5, mag 10",
        "size 5, no mag",
        "no size, mag 2",
        "no size, no mag",
      ],
    },
    {
      name: "compareByBEquivalentThenSize compares bands on the B scale and breaks ties by size",
      compare: compareByBEquivalentThenSize,
      rows: [
        { name: "no mag, no size" },
        { name: "no mag, size 3", sizeArcmin: 3 },
        { name: "B 14.0", magnitude: 14.0, magBand: "B" },
        // K 10.0 is B 13.5 and V 13.0 is B 13.8: both beat B 14.0.
        { name: "K 10.0", magnitude: 10.0, magBand: "K" },
        { name: "V 13.0, size 1", magnitude: 13.0, magBand: "V", sizeArcmin: 1 },
        { name: "B 13.8, size 2", magnitude: 13.8, magBand: "B", sizeArcmin: 2 },
        // No band recorded: taken as it is.
        { name: "15.0, no band", magnitude: 15.0 },
      ],
      expected: [
        "K 10.0",
        "B 13.8, size 2",
        "V 13.0, size 1",
        "B 14.0",
        "15.0, no band",
        "no mag, size 3",
        "no mag, no size",
      ],
    },
  ];

  for (const { name, compare, rows, expected } of cases) {
    it(name, () => {
      assert.deepEqual([...rows].sort(compare).map((r) => r.name), expected);
    });
  }

  it("treats a zero size as a real value, not a missing one", () => {
    const rows = [{ name: "unsized" }, { name: "zero", sizeArcmin: 0 }];
    assert.deepEqual([...rows].sort(compareBySizeDesc).map((r) => r.name), [
      "zero",
      "unsized",
    ]);
  });
});

describe("rankAndCap", () => {
  it("re-ranks rows merged from several ranges and keeps the best ones", () => {
    // Two RA ranges, each already ranked on its own.
    const merged = [
      { name: "a", sizeArcmin: 9 },
      { name: "b", sizeArcmin: 4 },
      { name: "c", sizeArcmin: 7 },
      { name: "d", sizeArcmin: 1 },
    ];
    const kept = rankAndCap(merged, compareBySizeDesc, 3);
    assert.deepEqual(kept.map((r) => r.name), ["a", "c", "b"]);
  });

  it("returns everything, ranked, when under the cap", () => {
    const kept = rankAndCap(
      [{ magnitude: 12 }, { magnitude: 3 }],
      compareByMagnitudeAsc,
      10,
    );
    assert.deepEqual(kept.map((r) => r.magnitude), [3, 12]);
  });

  it("does not modify the rows it is given", () => {
    const rows = [{ magnitude: 12 }, { magnitude: 3 }];
    rankAndCap(rows, compareByMagnitudeAsc, 1);
    assert.deepEqual(rows.map((r) => r.magnitude), [12, 3]);
  });
});
