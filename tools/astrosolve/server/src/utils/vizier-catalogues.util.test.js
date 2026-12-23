import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatSnrDesignation,
  snrCommonName,
  snrRows,
  vdbRows,
  hicksonRows,
  arpSingleDesignation,
  arpRows,
  planetaryNebulaRows,
  vizierCatalogueRows,
} from "./vizier-catalogues.util.js";
import { kiloparsecsToLy, redshiftToLightTravelLy } from "./distance.util.js";
import { VIZIER_CATALOGUES } from "../constants/catalog-build.constants.js";

/** The optional columns of a catalogue row, all empty. */
const NO_EXTRAS = Object.freeze({
  commonName: null,
  magnitude: null,
  sizeArcmin: null,
  distanceLy: null,
  altName: null,
  magBand: null,
  distanceMethod: null,
  redshift: null,
  morphType: null,
  axisRatio: null,
  positionAngle: null,
  flags: null,
});

/**
 * One tab-separated line of a VizieR table.
 *
 * @param {...string} fields
 * @returns {string}
 */
function tsv(...fields) {
  return fields.join("\t");
}

/** Header and unit lines of Green's table, which every VizieR table starts with. */
const SNR_HEADER = Object.freeze([
  tsv("_RAJ2000", "_DEJ2000", "SNR", "MajDiam", "Names"),
  tsv("deg", "deg", "", "arcmin", ""),
]);

/** Header and unit lines of van den Bergh's table. */
const VDB_HEADER = Object.freeze([
  tsv("_RAJ2000", "_DEJ2000", "VdB", "BRadMax", "RRadMax"),
  tsv("deg", "deg", "", "arcmin", "arcmin"),
]);

/** Header and unit lines of Hickson's two tables. */
const HICKSON_GROUPS_HEADER = Object.freeze([
  tsv("_RAJ2000", "_DEJ2000", "HCG", "AngSize", "Totmag", "z"),
  tsv("deg", "deg", "", "arcmin", "mag", ""),
]);
const HICKSON_DYNAMICS_HEADER = Object.freeze([tsv("HCG", "z"), tsv("", "")]);

/** Header and unit lines of Arp's two tables. */
const ARP_VIEWS_HEADER = Object.freeze([tsv("_RAJ2000", "_DEJ2000", "Arp", "Name"), tsv("deg", "deg", "", "")]);
const ARP_GALAXIES_HEADER = Object.freeze([tsv("Arp", "VT", "dim1"), tsv("", "mag", "arcmin")]);

/** Header and unit lines of the three planetary nebula tables. */
const PN_MAIN_HEADER = Object.freeze([tsv("_RAJ2000", "_DEJ2000", "PNG", "Name"), tsv("deg", "deg", "", "")]);
const PN_DIAMETERS_HEADER = Object.freeze([tsv("PNG", "oDiam"), tsv("", "arcsec")]);
const PN_DISTANCES_HEADER = Object.freeze([tsv("PNG", "Dist"), tsv("", "kpc")]);

describe("formatSnrDesignation", () => {
  it("writes Green's designation without its zero padding", () => {
    assert.equal(formatSnrDesignation("G189.1+03.0"), "SNR G189.1+3.0");
    assert.equal(formatSnrDesignation("G004.5+06.8"), "SNR G4.5+6.8");
    assert.equal(formatSnrDesignation("G315.4-02.3"), "SNR G315.4-2.3");
    assert.equal(formatSnrDesignation("G010.0-00.3"), "SNR G10.0-0.3");
  });

  it("keeps the zero before a decimal point", () => {
    assert.equal(formatSnrDesignation("G000.0+00.0"), "SNR G0.0+0.0");
    assert.equal(formatSnrDesignation("G359.1-00.5"), "SNR G359.1-0.5");
  });

  it("ignores blanks around the designation", () => {
    assert.equal(formatSnrDesignation(" G074.0-08.5 "), "SNR G74.0-8.5");
  });

  it("returns null for a text that is not a remnant designation", () => {
    for (const text of ["SNR", "G189.1", "189.1+03.0", "Crab Nebula", "", null, undefined]) {
      assert.equal(formatSnrDesignation(text), null, String(text));
    }
  });
});

describe("snrCommonName", () => {
  it("is the first name of the list", () => {
    assert.equal(snrCommonName("Crab Nebula, 3C144, SN1054"), "Crab Nebula");
    assert.equal(snrCommonName("Kepler, SN1604, 3C358"), "Kepler");
    assert.equal(snrCommonName("Cygnus Loop"), "Cygnus Loop");
    assert.equal(snrCommonName("  Monoceros Nebula "), "Monoceros Nebula");
  });

  it("writes a first name that is a designation as one", () => {
    assert.equal(snrCommonName("IC443, 3C157"), "IC 443");
    assert.equal(snrCommonName("IC 443"), "IC 443");
  });

  it("drops a remark in brackets after the name", () => {
    assert.equal(snrCommonName("Vela (XYZ)"), "Vela");
    assert.equal(snrCommonName("Vela (XYZ), other"), "Vela");
  });

  it("returns null when the first name is wholly in brackets, which is only an association", () => {
    assert.equal(snrCommonName("(W51)"), null);
    assert.equal(snrCommonName("(Lupus Loop), SN1006"), null);
  });

  it("returns null for a bare radio position", () => {
    assert.equal(snrCommonName("1814-24"), null);
    assert.equal(snrCommonName("1814-24, other"), null);
    assert.equal(snrCommonName("0540+69"), null);
  });

  it("returns null for an empty or missing list", () => {
    assert.equal(snrCommonName(""), null);
    assert.equal(snrCommonName("   "), null);
    assert.equal(snrCommonName(undefined), null);
    assert.equal(snrCommonName(null), null);
  });
});

describe("snrRows", () => {
  it("shows a remnant under its first common name, with the SNR designation second", () => {
    const rows = snrRows({ main: [...SNR_HEADER, tsv("094.2500", "+22.5667", "G189.1+03.0", "45", "IC443, 3C157")] });
    assert.deepEqual(rows, [
      {
        ...NO_EXTRAS,
        catalog: "SNR",
        entryId: "SNR G189.1+3.0",
        name: "IC 443",
        altName: "SNR G189.1+3.0",
        type: "SNR",
        ra: 94.25,
        dec: 22.5667,
        sizeArcmin: 45,
      },
    ]);
  });

  it("shows a remnant without a usable name under its designation alone", () => {
    const rows = snrRows({
      main: [
        ...SNR_HEADER,
        tsv("274.3542", "-24.0667", "G007.7-03.7", "22", "1814-24"),
        tsv("290.9583", "+14.1000", "G049.2-00.7", "30", "(W51)"),
        tsv("266.4333", "-29.0000", "G000.0+00.0", "3.5", ""),
      ],
    });
    assert.deepEqual(
      rows.map(({ entryId, name, altName }) => ({ entryId, name, altName })),
      [
        { entryId: "SNR G7.7-3.7", name: "SNR G7.7-3.7", altName: null },
        { entryId: "SNR G49.2-0.7", name: "SNR G49.2-0.7", altName: null },
        { entryId: "SNR G0.0+0.0", name: "SNR G0.0+0.0", altName: null },
      ],
    );
    assert.equal(rows[0].dec, -24.0667);
  });

  it("leaves the size empty when the diameter is missing or not a number", () => {
    const rows = snrRows({
      main: [
        tsv("083.6292", "+22.0167", "G184.6-05.8", "", "Crab Nebula, 3C144, SN1054"),
        tsv("128.5000", "-45.8333", "G263.9-03.3", "?", "Vela (XYZ)"),
        tsv("312.7500", "+30.6667", "G074.0-08.5", "230", "Cygnus Loop"),
      ],
    });
    assert.deepEqual(rows.map((row) => row.sizeArcmin), [null, null, 230]);
    assert.deepEqual(rows.map((row) => row.name), ["Crab Nebula", "Vela", "Cygnus Loop"]);
  });

  it("reads a line that has no names column", () => {
    const rows = snrRows({ main: [tsv("274.3542", "-24.0667", "G007.7-03.7", "22")] });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "SNR G7.7-3.7");
    assert.equal(rows[0].sizeArcmin, 22);
  });

  it("skips the header and unit lines", () => {
    assert.deepEqual(snrRows({ main: [...SNR_HEADER] }), []);
  });

  it("skips a line without a position or without a remnant designation", () => {
    const rows = snrRows({
      main: [
        tsv("", "", "G189.1+03.0", "45", "IC443"),
        tsv("094.2500", "", "G189.1+03.0", "45", "IC443"),
        tsv("abc", "+22.5667", "G189.1+03.0", "45", "IC443"),
        tsv("094.2500", "+22.5667", "", "45", "IC443"),
        tsv("094.2500", "+22.5667", "IC443", "45", "IC443"),
        tsv("094.2500", "+22.5667"),
        "",
      ],
    });
    assert.deepEqual(rows, []);
  });

  it("keeps a remnant at right ascension or declination zero", () => {
    const rows = snrRows({ main: [tsv("0", "0.0", "G096.0+02.0", "26", "")] });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].ra, 0);
    assert.equal(rows[0].dec, 0);
  });

  it("returns nothing for an empty or missing table", () => {
    assert.deepEqual(snrRows({ main: [] }), []);
    assert.deepEqual(snrRows({}), []);
  });
});

describe("vdbRows", () => {
  it("names a nebula by its number and sizes it by twice the larger radius", () => {
    const rows = vdbRows({ main: [...VDB_HEADER, tsv("002.6750", "+58.7667", "1", "3.4", "2.1")] });
    assert.deepEqual(rows, [
      {
        ...NO_EXTRAS,
        catalog: "vdB",
        entryId: "vdB 1",
        name: "vdB 1",
        type: "RfN",
        ra: 2.675,
        dec: 58.7667,
        sizeArcmin: 6.8,
      },
    ]);
  });

  it("uses the red radius when it is the larger one", () => {
    const [row] = vdbRows({ main: [tsv("3", "4", "2", "1.0", "4.5")] });
    assert.equal(row.sizeArcmin, 9);
  });

  it("uses the one radius that is given, and no size when neither is", () => {
    const rows = vdbRows({
      main: [
        tsv("5", "6", "3", "2.5", ""),
        tsv("5", "6", "4", "", "1.5"),
        tsv("5", "6", "5", "", ""),
        tsv("5", "6", "6", "0", "0"),
        tsv("5", "6", "7"),
      ],
    });
    assert.deepEqual(rows.map((row) => row.sizeArcmin), [5, 3, null, null, null]);
    assert.deepEqual(rows.map((row) => row.name), ["vdB 3", "vdB 4", "vdB 5", "vdB 6", "vdB 7"]);
  });

  it("skips the header and unit lines, and a line without a position or a number", () => {
    const rows = vdbRows({
      main: [
        ...VDB_HEADER,
        tsv("", "+58.7667", "1", "3.4", "2.1"),
        tsv("002.6750", "", "1", "3.4", "2.1"),
        tsv("002.6750", "+58.7667", "", "3.4", "2.1"),
        tsv("002.6750", "+58.7667", "x", "3.4", "2.1"),
        tsv("002.6750", "+58.7667"),
      ],
    });
    assert.deepEqual(rows, []);
  });
});

describe("hicksonRows", () => {
  it("reads a group with its size, its red magnitude and a redshift distance", () => {
    const rows = hicksonRows({
      groups: [...HICKSON_GROUPS_HEADER, tsv("339.0000", "+33.9600", "92", "3.2", "11.96", "0.0215")],
      dynamics: [...HICKSON_DYNAMICS_HEADER],
    });
    assert.deepEqual(rows, [
      {
        ...NO_EXTRAS,
        catalog: "HCG",
        entryId: "HCG 92",
        name: "HCG 92",
        type: "GGroup",
        ra: 339,
        dec: 33.96,
        magnitude: 11.96,
        magBand: "R",
        sizeArcmin: 3.2,
        redshift: 0.0215,
        distanceLy: redshiftToLightTravelLy(0.0215),
        distanceMethod: "redshift",
      },
    ]);
    // Close to 300 million light years.
    assert.ok(rows[0].distanceLy > 280e6 && rows[0].distanceLy < 310e6, `distance ${rows[0].distanceLy}`);
  });

  it("prefers the median redshift of the dynamics table over the brightest member's", () => {
    const [row] = hicksonRows({
      groups: [tsv("339.0000", "+33.9600", "92", "3.2", "11.96", "0.0215")],
      dynamics: [...HICKSON_DYNAMICS_HEADER, tsv("44", "0.0046"), tsv("92", "0.0211")],
    });
    assert.equal(row.redshift, 0.0211);
    assert.equal(row.distanceLy, redshiftToLightTravelLy(0.0211));
  });

  it("falls back on the group's own redshift when the dynamics table has none for it", () => {
    const groups = [tsv("154.5000", "+21.8000", "44", "16.4", "10.01", "0.0046")];
    for (const dynamics of [undefined, [], [tsv("44", "")], [tsv("44", "0")], [tsv("44", "-0.001")], [tsv("44", "n/a")]]) {
      const [row] = hicksonRows({ groups, dynamics });
      assert.equal(row.redshift, 0.0046, JSON.stringify(dynamics));
      assert.equal(row.distanceMethod, "redshift");
    }
  });

  it("gives no redshift, distance or method to a group without a positive redshift", () => {
    const rows = hicksonRows({
      groups: [
        tsv("10", "20", "1", "5", "13", ""),
        tsv("10", "20", "2", "5", "13", "0"),
        tsv("10", "20", "3", "5", "13", "-0.0003"),
      ],
      dynamics: [tsv("2", "0")],
    });
    for (const row of rows) {
      assert.equal(row.redshift, null, row.name);
      assert.equal(row.distanceLy, null, row.name);
      assert.equal(row.distanceMethod, null, row.name);
      assert.equal(row.magnitude, 13, row.name);
    }
    assert.equal(rows.length, 3);
  });

  it("gives no band to a group without a magnitude", () => {
    const [row] = hicksonRows({ groups: [tsv("10", "20", "1", "", "", "")] });
    assert.deepEqual(row, { ...NO_EXTRAS, catalog: "HCG", entryId: "HCG 1", name: "HCG 1", type: "GGroup", ra: 10, dec: 20 });
  });

  it("skips the header and unit lines, and a line without a position or a number", () => {
    const rows = hicksonRows({
      groups: [
        ...HICKSON_GROUPS_HEADER,
        tsv("", "", "92", "3.2", "11.96", "0.0215"),
        tsv("339.0000", "+33.9600", "", "3.2", "11.96", "0.0215"),
        tsv("339.0000", "+33.9600"),
      ],
      dynamics: [...HICKSON_DYNAMICS_HEADER],
    });
    assert.deepEqual(rows, []);
  });
});

describe("arpSingleDesignation", () => {
  it("writes the name of one galaxy as its designation", () => {
    assert.equal(arpSingleDesignation("NGC 2857"), "NGC 2857");
    assert.equal(arpSingleDesignation("UGC 10310"), "UGC 10310");
    assert.equal(arpSingleDesignation("IC 0982"), "IC 982");
    assert.equal(arpSingleDesignation("MESSIER 66"), "M 66");
    assert.equal(arpSingleDesignation("MCG-01-57-016"), "MCG -01-57-016");
    assert.equal(arpSingleDesignation("MCG +08-27-001"), "MCG +08-27-001");
  });

  it("drops zero padding, repeated blanks and letter case", () => {
    assert.equal(arpSingleDesignation("NGC 0520"), "NGC 520");
    assert.equal(arpSingleDesignation("MESSIER 066"), "M 66");
    assert.equal(arpSingleDesignation("  NGC   2857 "), "NGC 2857");
    assert.equal(arpSingleDesignation("ngc2857"), "NGC 2857");
  });

  it("keeps the letter of a galaxy that has one", () => {
    assert.equal(arpSingleDesignation("NGC 4038A"), "NGC 4038A");
    assert.equal(arpSingleDesignation("ngc 4038a"), "NGC 4038A");
  });

  it("returns null for a pair, a group or free text", () => {
    for (const name of ["NGC 5216 + NGC 5218", "NGC 2535 + 36", "NGC 4038/9", "NGC 3239 + comp", "anon", "", null, undefined]) {
      assert.equal(arpSingleDesignation(name), null, String(name));
    }
  });
});

describe("arpRows", () => {
  it("joins the Arp number with the galaxy it shows, its magnitude and its size", () => {
    const rows = arpRows({
      views: [...ARP_VIEWS_HEADER, tsv("141.0800", "+49.3600", "1", "NGC 2857")],
      galaxies: [...ARP_GALAXIES_HEADER, tsv("1", "12.27", "2.2")],
    });
    assert.deepEqual(rows, [
      {
        ...NO_EXTRAS,
        catalog: "Arp",
        entryId: "Arp 1",
        name: "Arp 1",
        altName: "NGC 2857",
        type: "G",
        ra: 141.08,
        dec: 49.36,
        magnitude: 12.27,
        magBand: "V",
        sizeArcmin: 2.2,
      },
    ]);
  });

  it("gives a view of several galaxies no second designation", () => {
    const [row] = arpRows({ views: [tsv("180.4700", "-18.8800", "244", "NGC 4038 + NGC 4039")] });
    assert.equal(row.name, "Arp 244");
    assert.equal(row.altName, null);
  });

  it("takes the magnitude of the brightest member and the size of the largest", () => {
    const [row] = arpRows({
      views: [tsv("180.4700", "-18.8800", "244", "NGC 4038 + NGC 4039")],
      galaxies: [
        tsv("244", "10.74", "5.2"),
        tsv("244", "10.37", "3.1"),
        tsv("244", "", ""),
        tsv("245", "9.00", "20"),
      ],
    });
    assert.equal(row.magnitude, 10.37);
    assert.equal(row.magBand, "V");
    assert.equal(row.sizeArcmin, 5.2);
  });

  it("takes each value from the members that have it", () => {
    const [row] = arpRows({
      views: [tsv("170.0600", "+12.9900", "16", "MESSIER 66")],
      galaxies: [tsv("16", "8.92", ""), tsv("16", "", "9.1")],
    });
    assert.equal(row.altName, "M 66");
    assert.equal(row.magnitude, 8.92);
    assert.equal(row.sizeArcmin, 9.1);
  });

  it("leaves the magnitude, its band and the size empty without member galaxies", () => {
    const views = [tsv("141.0800", "+49.3600", "1", "NGC 2857")];
    for (const galaxies of [undefined, [], [...ARP_GALAXIES_HEADER], [tsv("1", "", "")], [tsv("2", "12.27", "2.2")]]) {
      const [row] = arpRows({ views, galaxies });
      assert.equal(row.magnitude, null);
      assert.equal(row.magBand, null);
      assert.equal(row.sizeArcmin, null);
    }
  });

  it("keeps the first view of an Arp number listed twice", () => {
    const rows = arpRows({
      views: [
        tsv("180.4700", "-18.8800", "244", "NGC 4038"),
        tsv("180.4800", "-18.8900", "244", "NGC 4039"),
        tsv("141.0800", "+49.3600", "1", "NGC 2857"),
      ],
    });
    assert.deepEqual(
      rows.map(({ name, altName, ra }) => ({ name, altName, ra })),
      [
        { name: "Arp 244", altName: "NGC 4038", ra: 180.47 },
        { name: "Arp 1", altName: "NGC 2857", ra: 141.08 },
      ],
    );
  });

  it("skips the header and unit lines, and a line without a position or a number", () => {
    const rows = arpRows({
      views: [
        ...ARP_VIEWS_HEADER,
        tsv("", "", "1", "NGC 2857"),
        tsv("141.0800", "+49.3600", "", "NGC 2857"),
        tsv("141.0800", "+49.3600"),
      ],
      galaxies: [...ARP_GALAXIES_HEADER],
    });
    assert.deepEqual(rows, []);
  });
});

describe("planetaryNebulaRows", () => {
  it("shows a nebula under its usual name, with its size in arcminutes and a literature distance", () => {
    const rows = planetaryNebulaRows({
      main: [...PN_MAIN_HEADER, tsv("337.4100", "-20.8400", "036.1-57.1", "NGC 7293")],
      diameters: [...PN_DIAMETERS_HEADER, tsv("036.1-57.1", "980")],
      distances: [...PN_DISTANCES_HEADER, tsv("036.1-57.1", "0.28")],
    });
    assert.deepEqual(rows, [
      {
        ...NO_EXTRAS,
        catalog: "PN",
        entryId: "PN G036.1-57.1",
        name: "NGC 7293",
        altName: "PN G036.1-57.1",
        type: "PN",
        ra: 337.41,
        dec: -20.84,
        sizeArcmin: 16.333,
        distanceLy: kiloparsecsToLy(0.28),
        distanceMethod: "literature",
      },
    ]);
    // 0.28 kiloparsecs is about 913 light years.
    assert.equal(Math.round(rows[0].distanceLy), 913);
  });

  it("writes the padded numbers of a name without the padding", () => {
    const rows = planetaryNebulaRows({
      main: [
        tsv("256.3400", "-10.1400", "010.8+18.0", "M 2- 9"),
        tsv("021.5000", "+50.5000", "130.3-11.7", "M 1- 1"),
        tsv("112.3000", "+13.2000", "205.1+14.2", "A 21"),
        tsv("003.2500", "+72.5200", "120.0+09.8", "NGC   40"),
      ],
    });
    assert.deepEqual(rows.map((row) => row.name), ["M 2-9", "M 1-1", "A 21", "NGC 40"]);
    assert.deepEqual(rows.map((row) => row.altName), [
      "PN G010.8+18.0",
      "PN G130.3-11.7",
      "PN G205.1+14.2",
      "PN G120.0+09.8",
    ]);
  });

  it("shows a nebula without a usual name under its PN G designation alone", () => {
    for (const usualName of ["", "   "]) {
      const [row] = planetaryNebulaRows({ main: [tsv("1", "2", "001.0+01.0", usualName)] });
      assert.equal(row.name, "PN G001.0+01.0");
      assert.equal(row.entryId, "PN G001.0+01.0");
      assert.equal(row.altName, null);
    }
    const [row] = planetaryNebulaRows({ main: [tsv("1", "2", "001.0+01.0")] });
    assert.equal(row.name, "PN G001.0+01.0");
  });

  it("stores the optical diameter in arcminutes to three decimals", () => {
    const main = [tsv("256.3400", "-10.1400", "010.8+18.0", "M 2- 9")];
    const sizeFor = (diameter) => planetaryNebulaRows({ main, diameters: [tsv("010.8+18.0", diameter)] })[0].sizeArcmin;
    assert.equal(sizeFor("25.3"), 0.422);
    assert.equal(sizeFor("60"), 1);
    assert.equal(sizeFor("980"), 16.333);
  });

  it("leaves the size empty without a positive diameter of that nebula", () => {
    const main = [tsv("256.3400", "-10.1400", "010.8+18.0", "M 2- 9")];
    for (const diameters of [undefined, [], [...PN_DIAMETERS_HEADER], [tsv("010.8+18.0", "")], [tsv("010.8+18.0", "0")], [tsv("010.8+18.0", "-4")], [tsv("036.1-57.1", "980")]]) {
      assert.equal(planetaryNebulaRows({ main, diameters })[0].sizeArcmin, null, JSON.stringify(diameters));
    }
  });

  it("takes the median of the published distances", () => {
    const main = [tsv("337.4100", "-20.8400", "036.1-57.1", "NGC 7293")];
    const distanceFor = (...estimates) =>
      planetaryNebulaRows({ main, distances: estimates.map((estimate) => tsv("036.1-57.1", estimate)) })[0].distanceLy;
    assert.equal(distanceFor("0.16", "0.42", "0.28"), kiloparsecsToLy(0.28));
    assert.equal(distanceFor("1.0", "3.0"), kiloparsecsToLy(2));
    assert.equal(distanceFor("3.0", "0.5", "1.5", "1.0"), kiloparsecsToLy(1.25));
    assert.equal(distanceFor("0.9"), kiloparsecsToLy(0.9));
  });

  it("leaves estimates that are not positive numbers, and those of other nebulae, out of the median", () => {
    const [row] = planetaryNebulaRows({
      main: [tsv("337.4100", "-20.8400", "036.1-57.1", "NGC 7293")],
      distances: [
        ...PN_DISTANCES_HEADER,
        tsv("036.1-57.1", "0"),
        tsv("036.1-57.1", "-1"),
        tsv("036.1-57.1", ""),
        tsv("036.1-57.1", "far"),
        tsv("036.1-57.1", "0.2"),
        tsv("010.8+18.0", "9"),
        tsv("", "9"),
      ],
    });
    assert.equal(row.distanceLy, kiloparsecsToLy(0.2));
    assert.equal(row.distanceMethod, "literature");
  });

  it("gives no distance and no method to a nebula without an estimate", () => {
    const main = [tsv("337.4100", "-20.8400", "036.1-57.1", "NGC 7293")];
    for (const distances of [undefined, [], [...PN_DISTANCES_HEADER], [tsv("036.1-57.1", "0")]]) {
      const [row] = planetaryNebulaRows({ main, distances });
      assert.equal(row.distanceLy, null);
      assert.equal(row.distanceMethod, null);
    }
  });

  it("skips the header and unit lines, and a line without a position or a PN G number", () => {
    const rows = planetaryNebulaRows({
      main: [
        ...PN_MAIN_HEADER,
        tsv("", "", "036.1-57.1", "NGC 7293"),
        tsv("337.4100", "-20.8400", "", "NGC 7293"),
        tsv("337.4100", "-20.8400", "NGC 7293", "NGC 7293"),
        tsv("337.4100", "-20.8400", "36.1-57.1", "NGC 7293"),
        tsv("337.4100", "-20.8400"),
      ],
    });
    assert.deepEqual(rows, []);
  });
});

describe("vizierCatalogueRows", () => {
  /** A table set with one object for every catalogue of `VIZIER_CATALOGUES`. */
  const TABLES = Object.freeze({
    snr: { main: [...SNR_HEADER, tsv("094.2500", "+22.5667", "G189.1+03.0", "45", "IC443, 3C157")] },
    vdb: { main: [...VDB_HEADER, tsv("002.6750", "+58.7667", "1", "3.4", "2.1")] },
    hickson: {
      groups: [...HICKSON_GROUPS_HEADER, tsv("339.0000", "+33.9600", "92", "3.2", "11.96", "0.0215")],
      dynamics: [...HICKSON_DYNAMICS_HEADER, tsv("92", "0.0211")],
    },
    arp: {
      views: [...ARP_VIEWS_HEADER, tsv("141.0800", "+49.3600", "1", "NGC 2857")],
      galaxies: [...ARP_GALAXIES_HEADER, tsv("1", "12.27", "2.2")],
    },
    planetaryNebulae: {
      main: [...PN_MAIN_HEADER, tsv("337.4100", "-20.8400", "036.1-57.1", "NGC 7293")],
      diameters: [...PN_DIAMETERS_HEADER, tsv("036.1-57.1", "980")],
      distances: [...PN_DISTANCES_HEADER, tsv("036.1-57.1", "0.28")],
    },
  });

  it("maps the tables of each catalogue with that catalogue's mapper", () => {
    assert.deepEqual(vizierCatalogueRows("snr", TABLES.snr), snrRows(TABLES.snr));
    assert.deepEqual(vizierCatalogueRows("vdb", TABLES.vdb), vdbRows(TABLES.vdb));
    assert.deepEqual(vizierCatalogueRows("hickson", TABLES.hickson), hicksonRows(TABLES.hickson));
    assert.deepEqual(vizierCatalogueRows("arp", TABLES.arp), arpRows(TABLES.arp));
    assert.deepEqual(
      vizierCatalogueRows("planetaryNebulae", TABLES.planetaryNebulae),
      planetaryNebulaRows(TABLES.planetaryNebulae),
    );
  });

  it("gives every catalogue of the build one row under that catalogue's name", () => {
    for (const [key, definition] of Object.entries(VIZIER_CATALOGUES)) {
      assert.deepEqual(Object.keys(TABLES[key] ?? {}), Object.keys(definition.tables), `tables of ${key}`);
      const rows = vizierCatalogueRows(key, TABLES[key]);
      assert.equal(rows.length, 1, key);
      assert.equal(rows[0].catalog, definition.catalog, key);
    }
  });

  it("returns nothing for a catalogue it does not know", () => {
    assert.deepEqual(vizierCatalogueRows("messier", { main: [tsv("1", "2", "3")] }), []);
    assert.deepEqual(vizierCatalogueRows(undefined, {}), []);
  });
});
