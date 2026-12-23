import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hyperLedaBands,
  hyperLedaBandFilter,
  hyperLedaBandFileName,
  hyperLedaBandPart,
  hyperLedaUncertainPart,
  parseHyperLedaCsv,
  parseHyperLedaCount,
  assertCompleteHyperLedaTable,
  formatHyperLedaName,
  hyperLedaRowMapper,
} from "./hyperleda.util.js";
import { CatalogBuildError } from "../models/errors.model.js";

const HEADER =
  "pgc,objname,objtype,al2000,de2000,type,t,logd25,logr25,pa,bt,vt,it,kt,v,modbest,mod0,modz";

/** A band answer as the service writes it, with the three sample rows of the spec. */
const SAMPLE_BODY = [
  "# Query Description",
  "# Type of request:                 Extract data from a table",
  "# Restrict with the SQL clause:    objtype in ('G','M2','M3','MG','MC') and de2000>=54 and de2000<56",
  "# pgc: ----------------- <NA>",
  "#---,-------,-------,------,------,----,-,------,------,--,--,--,--,--,-,-------,----,----",
  HEADER,
  "#---,-------,-------,------,------,----,-,------,------,--,--,--,--,--,-,-------,----,----",
  "50063,NGC5457,G ,14.0534912,54.349023,SABc,5.9,2.38,0.017,,8.361,7.902,,5.63,236.9,29.26,29.26,29.52",
  "3484680,SDSSJ140305.80+541450.3,G ,14.0516124,54.2473154,,,0.233,0.155,130.34,19.358,,17.105,14.473,57119.4,39.795,,39.795",
  "5066966,[MK2011]NGC5457,MG,14.0517778,54.32,,,,,,,,,,,,,",
  "#-- end of data table ----------------------------------------------------------",
  "# 3 lines were successfully retrieved",
  "#-------------------------------------------------------------------------------",
  "# Pleinpot version: 8.18.10",
  "",
].join("\n");

const approx = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ~${expected}, got ${actual}`);

describe("hyperLedaBands", () => {
  it("covers the sky in 90 bands of two degrees, south to north", () => {
    const bands = hyperLedaBands();
    assert.equal(bands.length, 90);
    assert.deepEqual(bands[0], { lo: -90, hi: -88, last: false });
    assert.deepEqual(bands[45], { lo: 0, hi: 2, last: false });
    assert.deepEqual(bands[89], { lo: 88, hi: 90, last: true });
  });

  it("leaves no gap and no overlap between neighbouring bands", () => {
    const bands = hyperLedaBands();
    for (let i = 1; i < bands.length; i++) assert.equal(bands[i].lo, bands[i - 1].hi);
    assert.equal(bands.filter((band) => band.last).length, 1);
  });
});

describe("hyperLedaBandFilter and hyperLedaBandFileName", () => {
  it("restricts a band to a half-open declination range", () => {
    assert.equal(
      hyperLedaBandFilter({ lo: 54, hi: 56, last: false }),
      "objtype in ('G','M2','M3','MG','MC') and de2000>=54 and de2000<56",
    );
    assert.equal(
      hyperLedaBandFilter({ lo: -90, hi: -88, last: false }),
      "objtype in ('G','M2','M3','MG','MC') and de2000>=-90 and de2000<-88",
    );
  });

  it("includes the pole in the last band", () => {
    assert.equal(
      hyperLedaBandFilter({ lo: 88, hi: 90, last: true }),
      "objtype in ('G','M2','M3','MG','MC') and de2000>=88 and de2000<=90",
    );
  });

  it("names the cache file after the lower bound", () => {
    assert.equal(hyperLedaBandFileName({ lo: 54, hi: 56, last: false }), "dec_54.csv");
    assert.equal(hyperLedaBandFileName({ lo: -90, hi: -88, last: false }), "dec_-90.csv");
  });
});

describe("hyperLedaBandPart and hyperLedaUncertainPart", () => {
  it("describes the download of a band of galaxies", () => {
    assert.deepEqual(hyperLedaBandPart({ lo: 54, hi: 56, last: false }), {
      file: "dec_54.csv",
      filter: "objtype in ('G','M2','M3','MG','MC') and de2000>=54 and de2000<56",
      objectType: "G",
      flags: 0,
      label: "band 54..56",
    });
  });

  it("describes the download of the rows of uncertain nature", () => {
    assert.deepEqual(hyperLedaUncertainPart(), {
      file: "uncertain.csv",
      filter: "objtype='?' and (bt is not null or logd25 is not null)",
      objectType: "?",
      flags: 8,
      label: "uncertain nature",
    });
  });
});

describe("parseHyperLedaCsv", () => {
  it("skips comments and blank lines, and reads the header and the rows", () => {
    const table = parseHyperLedaCsv(SAMPLE_BODY);
    assert.deepEqual(table.header, HEADER.split(","));
    assert.equal(table.records.length, 3);
    assert.equal(table.records[0][1], "NGC5457");
    assert.equal(table.records[2][2], "MG");
    assert.equal(table.declaredRows, 3);
  });

  it("copes with Windows line endings", () => {
    const table = parseHyperLedaCsv(SAMPLE_BODY.replace(/\n/g, "\r\n"));
    assert.equal(table.records.length, 3);
    assert.equal(table.header.at(-1), "modz");
    assert.equal(table.declaredRows, 3);
  });

  it("reports no declared count when the trailer is missing", () => {
    const cut = SAMPLE_BODY.split("\n").slice(0, 9).join("\n");
    const table = parseHyperLedaCsv(cut);
    assert.equal(table.records.length, 2);
    assert.equal(table.declaredRows, null);
  });

  it("returns an empty table for an empty body", () => {
    assert.deepEqual(parseHyperLedaCsv(""), { header: [], records: [], declaredRows: null });
  });
});

describe("assertCompleteHyperLedaTable", () => {
  it("accepts an answer whose row count matches its trailer", () => {
    assert.doesNotThrow(() =>
      assertCompleteHyperLedaTable(parseHyperLedaCsv(SAMPLE_BODY), "dec_54.csv"),
    );
  });

  it("rejects a truncated answer", () => {
    const cut = SAMPLE_BODY.split("\n").slice(0, 9).join("\n");
    assert.throws(
      () => assertCompleteHyperLedaTable(parseHyperLedaCsv(cut), "dec_54.csv"),
      (err) => err instanceof CatalogBuildError && /dec_54\.csv is incomplete: 2 rows/.test(err.message),
    );
  });

  it("rejects an answer with fewer rows than declared", () => {
    const short = SAMPLE_BODY.replace("# 3 lines", "# 42220 lines");
    assert.throws(
      () => assertCompleteHyperLedaTable(parseHyperLedaCsv(short), "dec_54.csv"),
      /3 rows, but the service declared 42220/,
    );
  });

  it("rejects a body that is not a HyperLEDA table", () => {
    assert.throws(
      () => assertCompleteHyperLedaTable(parseHyperLedaCsv("<html>503</html>"), "the download"),
      (err) => err instanceof CatalogBuildError && /not a HyperLEDA table/.test(err.message),
    );
  });
});

describe("parseHyperLedaCount", () => {
  it("reads the number of a count(*) answer", () => {
    const body = [
      "# Display the fields:              count(*)",
      "#--------",
      "count(*)",
      "#--------",
      "48",
      "#-- end of data table ---",
      "# 1 lines were successfully retrieved",
    ].join("\n");
    assert.equal(parseHyperLedaCount(body), 48);
  });

  it("returns null when the answer holds no number", () => {
    assert.equal(parseHyperLedaCount("# error\ncount(*)\n"), null);
    assert.equal(parseHyperLedaCount(""), null);
  });
});

describe("formatHyperLedaName", () => {
  const CLASSICAL = [
    ["NGC5457", "NGC 5457"],
    ["NGC0107", "NGC 107"],
    ["NGC4780A", "NGC 4780A"],
    ["IC0342", "IC 342"],
    ["IC1464a", "IC 1464A"],
    ["UGC02826", "UGC 2826"],
    ["UGCA166", "UGCA 166"],
    ["MCG+09-23-028", "MCG +09-23-028"],
    ["MCG-02-05-007A", "MCG -02-05-007A"],
    ["ESO123-045", "ESO 123-45"],
    ["ESO356-011A", "ESO 356-11A"],
    ["CGCG522-038", "CGCG 522-038"],
    ["MRK0421", "Mrk 421"],
    ["ARP220", "Arp 220"],
    ["DDO068", "DDO 68"],
    ["KUG1015+642C", "KUG 1015+642C"],
    ["IZW018", "I Zw 18"],
    ["VIIZW403", "VII Zw 403"],
    ["HOLM124A", "Holm 124A"],
  ];
  for (const [objname, name] of CLASSICAL) {
    it(`shows the classical designation ${objname} as "${name}" with the PGC number second`, () => {
      assert.deepEqual(formatHyperLedaName(objname, 50063), { name, altName: "PGC 50063" });
    });
  }

  const SURVEY = [
    ["SDSSJ140305.80+541450.3", "SDSS J140305.80+541450.3"],
    ["2MASXJ14020274+5415347", "2MASX J14020274+5415347"],
    ["6dFJ0227320-084812", "6dF J0227320-084812"],
    ["EDCSNJ1054525-1244189", "EDCSN J1054525-1244189"],
    ["GAMA123456", "GAMA 123456"],
    ["ESOLV0850141", "ESOLV 0850141"],
    ["SAGITTARIUS_DWARF_SPHEROIDAL", "SAGITTARIUS DWARF SPHEROIDAL"],
    ["3C246", "3C246"],
    ["ABELL0415:[SBM98]J0307-1151", "ABELL0415:[SBM98]J0307-1151"],
  ];
  for (const [objname, altName] of SURVEY) {
    it(`keeps the PGC number as the name of ${objname}`, () => {
      assert.deepEqual(formatHyperLedaName(objname, 3484680), { name: "PGC 3484680", altName });
    });
  }

  it("does not mistake a neighbour of an NGC galaxy for the galaxy", () => {
    for (const objname of ["NGC5846:[MTT2005]008", "NGC2784DW01", "NGC0331:", "ARP202TDG"]) {
      const { name, altName } = formatHyperLedaName(objname, 77);
      assert.equal(name, "PGC 77");
      assert.equal(altName, objname);
    }
  });

  it("has no second designation when the objname is the PGC number itself", () => {
    assert.deepEqual(formatHyperLedaName("PGC2456901", 2456901), { name: "PGC 2456901", altName: null });
    assert.deepEqual(formatHyperLedaName("PGC037848", 37848), { name: "PGC 37848", altName: null });
    assert.deepEqual(formatHyperLedaName("", 5), { name: "PGC 5", altName: null });
    assert.deepEqual(formatHyperLedaName(null, 5), { name: "PGC 5", altName: null });
  });
});

describe("hyperLedaRowMapper", () => {
  const table = parseHyperLedaCsv(SAMPLE_BODY);
  const toRow = hyperLedaRowMapper(table.header);

  it("maps M 101 with its B magnitude, morphology and standard-candle distance", () => {
    const row = toRow(table.records[0]);
    assert.equal(row.catalog, "PGC");
    assert.equal(row.entryId, "PGC 50063");
    assert.equal(row.name, "NGC 5457");
    assert.equal(row.altName, "PGC 50063");
    assert.equal(row.commonName, null);
    assert.equal(row.type, "G");
    approx(row.ra, 210.802368, 1e-6); // 14.0534912 hours
    assert.equal(row.dec, 54.349023);
    assert.equal(row.magnitude, 8.361);
    assert.equal(row.magBand, "B");
    assert.equal(row.morphType, "SABc");
    approx(row.sizeArcmin, 23.988, 0.001); // 0.1 * 10^2.38
    approx(row.axisRatio, 0.9616, 0.0001); // 10^-0.017
    assert.equal(row.positionAngle, null);
    assert.equal(row.distanceMethod, "standard-candle");
    approx(row.distanceLy, 23.14e6, 0.05e6); // modulus 29.26, not the redshift 29.52
    approx(row.redshift, 0.00079, 0.00001); // 236.9 km/s
    assert.equal(row.flags, null);
  });

  it("maps a survey galaxy under its PGC number with a redshift distance", () => {
    const row = toRow(table.records[1]);
    assert.equal(row.name, "PGC 3484680");
    assert.equal(row.altName, "SDSS J140305.80+541450.3");
    assert.equal(row.magnitude, 19.358);
    assert.equal(row.magBand, "B");
    assert.equal(row.morphType, null);
    approx(row.sizeArcmin, 0.171, 0.001);
    approx(row.axisRatio, 0.6998, 0.0001);
    assert.equal(row.positionAngle, 130.34);
    assert.equal(row.distanceMethod, "redshift");
    approx(row.distanceLy, 2.29e9, 0.01e9);
    approx(row.redshift, 0.19053, 0.00001);
  });

  it("drops the multiple-system rows", () => {
    assert.equal(toRow(table.records[2]), null);
  });

  it("falls back from B to V, then I, then K for the magnitude", () => {
    const record = (bt, vt, it, kt) =>
      `1,PGC000001,G ,1.0,2.0,,,,,,${bt},${vt},${it},${kt},,,,`.split(",");
    assert.deepEqual(
      [toRow(record("", "12.1", "11", "9")).magnitude, toRow(record("", "12.1", "11", "9")).magBand],
      [12.1, "V"],
    );
    assert.equal(toRow(record("", "", "11", "9")).magBand, "I");
    assert.equal(toRow(record("", "", "", "9")).magBand, "K");
    const none = toRow(record("", "", "", ""));
    assert.equal(none.magnitude, null);
    assert.equal(none.magBand, null);
  });

  it("leaves every unmeasured value null", () => {
    const row = toRow("7,PGC000007,G ,1.0,-2.0,,,,,,,,,,,,,".split(","));
    assert.equal(row.name, "PGC 7");
    assert.equal(row.altName, null);
    for (const field of [
      "magnitude", "magBand", "sizeArcmin", "distanceLy", "distanceMethod",
      "redshift", "morphType", "axisRatio", "positionAngle",
    ]) {
      assert.equal(row[field], null, field);
    }
  });

  it("keeps a negative redshift for an approaching galaxy and gives it no redshift distance", () => {
    const row = toRow("2557,NGC0224,G ,0.7123,41.269,Sb,3,3.25,0.5,35,4.3,3.4,,0.9,-300,24.45,24.45,".split(","));
    assert.ok(row.redshift < 0);
    assert.equal(row.distanceMethod, "standard-candle");
    approx(row.distanceLy, 2.53e6, 0.02e6);
  });

  it("skips the Milky Way's own entry", () => {
    assert.equal(toRow("5064336,GALAXY,G ,17.7611225,-29.007811,,,,,,,,,,,14.571,14.571,".split(",")), null);
  });

  it("drops a redshift that would make a bright galaxy impossibly luminous, and says so", () => {
    // B 8.3 at z = 0.135 is absolute magnitude -30.7: the redshift is wrong.
    const row = toRow("779349,PGC779349,G ,5.1,-20.5,,,0.9,0.1,,8.3,,,,40478.6,38.959,,38.959".split(","));
    assert.equal(row.name, "PGC 779349");
    assert.equal(row.magnitude, 8.3);
    assert.equal(row.redshift, null);
    assert.equal(row.distanceLy, null);
    assert.equal(row.distanceMethod, null);
    assert.equal(row.flags, 4);
    // The size is unaffected.
    approx(row.sizeArcmin, 0.794, 0.001);
  });

  it("drops a redshift above 1 that no magnitude can back up", () => {
    const row = toRow("4682647,6dFJ1011515-700444,G ,10.1976,-70.0789,,,,,,,,,,689523,45.9,,45.9".split(","));
    assert.equal(row.altName, "6dF J1011515-700444");
    assert.equal(row.redshift, null);
    assert.equal(row.distanceLy, null);
    assert.equal(row.flags, 4);
  });

  it("keeps a high redshift that the galaxy's faint magnitude supports", () => {
    const row = toRow("9000001,SDSSJ222449.48-003817.4,G ,22.4137,-0.638,,,,,,22.195,,,,530633,45.52,,45.52".split(","));
    approx(row.redshift, 1.77, 0.001);
    assert.equal(row.distanceMethod, "redshift");
    assert.ok(row.distanceLy > 9.5e9 && row.distanceLy < 10.2e9, `distance ${row.distanceLy}`);
    assert.equal(row.flags, null);
  });

  it("always keeps a standard-candle distance, whatever the velocity says", () => {
    const row = toRow("17223,ESO056-115,G ,5.3929,-69.7561,SBm,9.1,3.81,0.07,170,0.802,0.4,,,278,18.477,18.477,".split(","));
    assert.equal(row.name, "ESO 56-115");
    assert.equal(row.distanceMethod, "standard-candle");
    approx(row.distanceLy, 161_000, 2_000);
    assert.equal(row.flags, null);
  });

  it("drops a galaxy without a position or a PGC number", () => {
    assert.equal(toRow("9,PGC000009,G ,,54.0,,,,,,,,,,,,,".split(",")), null);
    assert.equal(toRow(",NONAME,G ,1.0,54.0,,,,,,,,,,,,,".split(",")), null);
  });

  it("reads fields by name, whatever the column order", () => {
    const reordered = hyperLedaRowMapper(["objtype", "de2000", "al2000", "objname", "pgc", "bt"]);
    const row = reordered(["G", "10", "2", "IC0342", "13826", "9.1"]);
    assert.equal(row.name, "IC 342");
    assert.equal(row.ra, 30);
    assert.equal(row.dec, 10);
    assert.equal(row.magnitude, 9.1);
  });
});

describe("hyperLedaRowMapper for rows of uncertain nature", () => {
  const HEADER_FIELDS = HEADER.split(",");
  const { objectType, flags } = hyperLedaUncertainPart();
  const toUncertainRow = hyperLedaRowMapper(HEADER_FIELDS, { objectType, flags });
  /** PGC 166077, a dwarf of the IC 342 group, as the uncertain file lists it. */
  const PGC_166077 = "166077,PGC166077,? ,3.7535931,67.8646599,I,10,1.398,0.167,,16.467,,,,-66,27.556,27.556,".split(",");

  it("loads PGC 166077 as a galaxy with its magnitude, size and standard-candle distance", () => {
    const row = toUncertainRow(PGC_166077);
    assert.equal(row.catalog, "PGC");
    assert.equal(row.type, "G");
    assert.equal(row.name, "PGC 166077");
    assert.equal(row.entryId, "PGC 166077");
    assert.equal(row.magnitude, 16.467);
    assert.equal(row.magBand, "B");
    approx(row.sizeArcmin, 2.5, 0.01);
    assert.equal(row.distanceMethod, "standard-candle");
    approx(row.distanceLy, 10.6e6, 0.1e6);
    assert.equal(row.morphType, "I");
    approx(row.ra, 56.3039, 0.0001);
  });

  it("flags the row as being of uncertain nature", () => {
    assert.equal(toUncertainRow(PGC_166077).flags, 8);
  });

  it("applies the redshift sanity rule and keeps both flags", () => {
    const row = toUncertainRow("9100001,PGC9100001,? ,5.1,-20.5,,,0.9,0.1,,8.3,,,,40478.6,38.959,,38.959".split(","));
    assert.equal(row.distanceLy, null);
    assert.equal(row.redshift, null);
    assert.equal(row.flags, 12);
  });

  it("ignores galaxy rows, and the galaxy mapper ignores uncertain rows", () => {
    const galaxy = "50063,NGC5457,G ,14.0534912,54.349023,SABc,5.9,2.38,0.017,,8.361,7.902,,5.63,236.9,29.26,29.26,29.52".split(",");
    assert.equal(toUncertainRow(galaxy), null);
    assert.equal(hyperLedaRowMapper(HEADER_FIELDS)(PGC_166077), null);
  });
});
