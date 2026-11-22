import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { vizierDataLines } from "./vizier-tsv.util.js";

describe("vizierDataLines", () => {
  it("drops comments, the dashed separator and blank lines", () => {
    const body = [
      "#",
      "#   VizieR Astronomical Server vizier.cfa.harvard.edu",
      "#Column\tz\t(F6.3)\t? Redshift",
      "_RAJ2000\t_DEJ2000\tName\tRmag\tz",
      "deg\tdeg\t \tmag\t",
      "-------------\t-------------\t-----\t-----\t------",
      "000.000628600\t+35.517843900\tSDSS J000000.15+353104.2 \t17.93\t 0.845",
      "",
      "   ",
      "000.000657500\t-20.074344000\tUVQSJ000000.15-200427.7  \t17.90\t 0.291",
      "",
    ].join("\n");
    assert.deepEqual(vizierDataLines(body), [
      "_RAJ2000\t_DEJ2000\tName\tRmag\tz",
      "deg\tdeg\t \tmag\t",
      "000.000628600\t+35.517843900\tSDSS J000000.15+353104.2 \t17.93\t 0.845",
      "000.000657500\t-20.074344000\tUVQSJ000000.15-200427.7  \t17.90\t 0.291",
    ]);
  });

  it("returns nothing for an empty or missing body", () => {
    assert.deepEqual(vizierDataLines(""), []);
    assert.deepEqual(vizierDataLines(null), []);
  });
});
