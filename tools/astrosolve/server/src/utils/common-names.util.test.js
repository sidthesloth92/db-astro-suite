import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseCommonNames,
  commonNameKey,
  namesForRow,
  mergeCommonNames,
  primaryCommonName,
  isNebulaNameDonor,
  inheritedRegionName,
} from "./common-names.util.js";
import { COMMON_NAME_SOURCE } from "../constants/catalog-build.constants.js";

/** A few lines of the Stellarium name list, as the file writes them. */
const LIST = [
  "# Popular names of deep-sky objects",
  'NGC  1976            _("Great Orion Nebula") # WK, SIMBAD, DSW',
  'NGC  1976            _("Orion Nebula") # WK, SIMBAD, DSW, TSS, BCH',
  'IC   1805            _("Heart Nebula") # CSOG-MSC, B500',
  'SH2  199             _("Soul Nebula") # WP',
  'RCW   77             _("Etched Hourglass Nebula") # SIMBAD',
  "# a comment line",
].join("\n");

/**
 * One data line of the name list: the catalogue prefix in 5 characters, the
 * id in 16, the translatable name and the sources cited for it.
 *
 * @param {string} prefix - Catalogue prefix of the list ("NGC", "SH2")
 * @param {string} id - Id within that catalogue
 * @param {string} name - Popular name
 * @param {string} [sources] - Comma-separated source keys; no comment when left out
 * @returns {string}
 */
function nameLine(prefix, id, name, sources) {
  const comment = sources === undefined ? "" : ` # ${sources}`;
  return `${prefix.padEnd(5)}${id.padEnd(16)}_("${name}")${comment}`;
}

/**
 * The names the list gives one object.
 *
 * @param {string[]} lines - Data lines of that object
 * @returns {string[]}
 */
function namesOf(lines) {
  const entries = parseCommonNames(lines.join("\n"));
  assert.equal(entries.length, 1, "one object");
  return entries[0].names;
}

describe("parseCommonNames", () => {
  it("reads one entry per designation, in the order of the file", () => {
    assert.deepEqual(parseCommonNames(LIST), [
      { designation: "NGC 1976", names: ["Orion Nebula", "Great Orion Nebula"] },
      { designation: "IC 1805", names: ["Heart Nebula"] },
      { designation: "Sh2 199", names: ["Soul Nebula"] },
    ]);
  });

  it("writes each catalogue prefix the way the local catalogue writes the designation", () => {
    const cases = [
      ["NGC", "1976", "NGC 1976"],
      ["IC", "1805", "IC 1805"],
      ["M", "42", "M 42"],
      ["B", "33", "B 33"],
      ["SH2", "199", "Sh2 199"],
      ["VDB", "152", "vdB 152"],
      ["LDN", "1622", "LDN 1622"],
      ["LBN", "437", "LBN 437"],
      ["CR", "69", "Collinder 69"],
      ["MEL", "20", "Melotte 20"],
      ["TR", "14", "Trumpler 14"],
      ["ST", "2", "Stock 2"],
      ["PGC", "3589", "PGC 3589"],
      ["UGC", "5470", "UGC 5470"],
      ["ESO", "350-40", "ESO 350-40"],
      ["ACO", "426", "Abell 426"],
      ["ARP", "244", "Arp 244"],
      ["HCG", "92", "HCG 92"],
      ["PNG", "010.8+18.0", "PN G010.8+18.0"],
    ];
    for (const [prefix, id, designation] of cases) {
      assert.deepEqual(
        parseCommonNames(nameLine(prefix, id, "Some Name", "WK")),
        [{ designation, names: ["Some Name"] }],
        prefix,
      );
    }
  });

  it("does not count the padding around the id", () => {
    const entries = parseCommonNames('NGC   224            _("Andromeda Galaxy") # WK, SIMBAD');
    assert.equal(entries[0].designation, "NGC 224");
  });

  it("ends the name at its closing quote, even when the sources comment quotes something too", () => {
    assert.deepEqual(parseCommonNames('NGC  1976            _("Orion Nebula") # see ("x")'), [
      { designation: "NGC 1976", names: ["Orion Nebula"] },
    ]);
  });

  it("skips a line of a catalogue the local catalogue does not hold", () => {
    const text = [
      nameLine("RCW", " 77", "Etched Hourglass Nebula", "SIMBAD"),
      nameLine("CED", "214", "Cosmic Question Mark", "WK"),
      nameLine("PK", "64+5.1", "Campbell's Hydrogen Star", "WK"),
      nameLine("", "1976", "Name Without A Catalogue", "WK"),
    ].join("\n");
    assert.deepEqual(parseCommonNames(text), []);
  });

  it("skips comment lines, blank lines and lines that are not a name", () => {
    const text = [
      "# NGC  1976            _(\"Commented Out Nebula\") # WK",
      "",
      "   ",
      "NGC  1976",
      'NGC  1976            _("")',
      'NGC  1976            _("   ") # WK',
      'NGC                  _("Name Without An Id") # WK',
      nameLine("NGC", "7000", "North America Nebula", "WK"),
    ].join("\n");
    assert.deepEqual(parseCommonNames(text), [
      { designation: "NGC 7000", names: ["North America Nebula"] },
    ]);
  });

  it("skips a name that contains a comma, the separator of the stored names", () => {
    const names = namesOf([
      nameLine("NGC", "2264", "Cone Nebula, Christmas Tree Cluster", "WK, SIMBAD, DSW"),
      nameLine("NGC", "2264", "Christmas Tree Cluster", "WK"),
    ]);
    assert.deepEqual(names, ["Christmas Tree Cluster"]);
  });

  it("leaves out an object whose only name contains a comma", () => {
    assert.deepEqual(parseCommonNames(nameLine("NGC", "2264", "Cone Nebula, Christmas Tree Cluster", "WK")), []);
  });

  it("puts the name cited by the most sources first", () => {
    const names = namesOf([
      nameLine("NGC", "7293", "Eye of God", "WK"),
      nameLine("NGC", "7293", "Sunflower Nebula", "WK, DSW"),
      nameLine("NGC", "7293", "Helix Nebula", "WK, SIMBAD, DSW, TSS"),
    ]);
    assert.deepEqual(names, ["Helix Nebula", "Sunflower Nebula", "Eye of God"]);
  });

  it("keeps the order of the file for names cited equally often", () => {
    const names = namesOf([
      nameLine("NGC", "6543", "Snail Nebula", "WK, DSW"),
      nameLine("NGC", "6543", "Cat's Eye Nebula", "WK, SIMBAD, DSW"),
      nameLine("NGC", "6543", "Sunflower Nebula", "SIMBAD, TSS"),
    ]);
    assert.deepEqual(names, ["Cat's Eye Nebula", "Snail Nebula", "Sunflower Nebula"]);
  });

  it("counts a line without a sources comment as cited by nobody", () => {
    const names = namesOf([
      nameLine("NGC", "7000", "North America Nebula"),
      nameLine("NGC", "7000", "Caldwell 20", "WK"),
    ]);
    assert.deepEqual(names, ["Caldwell 20", "North America Nebula"]);
  });

  it("counts an empty sources comment as cited by nobody", () => {
    const names = namesOf([
      'NGC  7000            _("North America Nebula") #',
      'NGC  7000            _("Caldwell 20") # , ,',
      nameLine("NGC", "7000", "Gulf of Mexico Nebula", "WK"),
    ]);
    assert.deepEqual(names, ["Gulf of Mexico Nebula", "North America Nebula", "Caldwell 20"]);
  });

  it("holds a name given on two lines once, with the citations of both lines added up", () => {
    const names = namesOf([
      nameLine("NGC", "6618", "Swan Nebula", "WK, SIMBAD, DSW"),
      nameLine("NGC", "6618", "Omega Nebula", "WK, SIMBAD"),
      nameLine("NGC", "6618", "Omega Nebula", "TSS, BCH"),
    ]);
    assert.deepEqual(names, ["Omega Nebula", "Swan Nebula"]);
  });

  it("treats two spellings that differ in letter case as one name, in the first spelling", () => {
    const names = namesOf([
      nameLine("NGC", "6618", "Swan Nebula", "WK, SIMBAD, DSW"),
      nameLine("NGC", "6618", "Omega Nebula", "WK, SIMBAD"),
      nameLine("NGC", "6618", "omega nebula", "TSS, BCH"),
    ]);
    assert.deepEqual(names, ["Omega Nebula", "Swan Nebula"]);
  });

  it("keeps the same name apart for two different objects", () => {
    const entries = parseCommonNames(
      [
        nameLine("NGC", "6543", "Sunflower Nebula", "WK"),
        nameLine("NGC", "7293", "Sunflower Nebula", "WK, DSW"),
      ].join("\n"),
    );
    assert.deepEqual(entries, [
      { designation: "NGC 6543", names: ["Sunflower Nebula"] },
      { designation: "NGC 7293", names: ["Sunflower Nebula"] },
    ]);
  });

  it("gathers the lines of one object that are not next to each other", () => {
    const entries = parseCommonNames(
      [
        nameLine("NGC", "1976", "Great Orion Nebula", "WK"),
        nameLine("IC", "1805", "Heart Nebula", "WK"),
        nameLine("NGC", "1976", "Orion Nebula", "WK, SIMBAD"),
      ].join("\n"),
    );
    assert.deepEqual(entries, [
      { designation: "NGC 1976", names: ["Orion Nebula", "Great Orion Nebula"] },
      { designation: "IC 1805", names: ["Heart Nebula"] },
    ]);
  });

  it("reads a file with Windows line endings", () => {
    assert.deepEqual(parseCommonNames(LIST.replaceAll("\n", "\r\n")), parseCommonNames(LIST));
  });

  it("returns nothing for an empty or missing file", () => {
    assert.deepEqual(parseCommonNames(""), []);
    assert.deepEqual(parseCommonNames(null), []);
    assert.deepEqual(parseCommonNames(undefined), []);
  });
});

describe("commonNameKey", () => {
  it("is the same whatever the spacing, the letter case and the zero padding", () => {
    assert.equal(commonNameKey("IC1805"), commonNameKey("IC 1805"));
    assert.equal(commonNameKey("ic 01805"), commonNameKey("IC 1805"));
    assert.equal(commonNameKey("NGC0224"), commonNameKey("NGC 224"));
    assert.equal(commonNameKey("sh2  199"), commonNameKey("Sh2 199"));
  });

  it("matches a designation of the list with the row of the local catalogue", () => {
    const [entry] = parseCommonNames(nameLine("IC", "1805", "Heart Nebula", "WK"));
    assert.equal(commonNameKey(entry.designation), commonNameKey("IC1805"));
  });

  it("keeps different objects apart", () => {
    assert.notEqual(commonNameKey("IC 1805"), commonNameKey("NGC 1805"));
    assert.notEqual(commonNameKey("IC 1805"), commonNameKey("IC 1850"));
    assert.notEqual(commonNameKey("Sh2 199"), commonNameKey("Sh2 190"));
  });

  it("is empty for a missing designation", () => {
    assert.equal(commonNameKey(null), "");
    assert.equal(commonNameKey(undefined), "");
  });
});

describe("namesForRow", () => {
  /** One name per group word, each with the name of a single galaxy next to it. */
  const GROUP_NAMES = [
    "M81 Group",
    "Virgo Cluster",
    "Markarian's Chain",
    "Draco Trio",
    "Leo Triplet",
    "Robert's Quartet",
    "Stephan's Quintet",
    "Seyfert's Sextet",
    "Copeland's Septet",
    "Larry Moe and Curly Nonet",
  ];

  it("refuses a single galaxy every name that says group, chain, quartet and so on", () => {
    for (const groupName of GROUP_NAMES) {
      assert.deepEqual(namesForRow([groupName, "Hamburger Galaxy"], "G"), ["Hamburger Galaxy"], groupName);
    }
  });

  it("keeps the other names of a single galaxy in their order", () => {
    assert.deepEqual(
      namesForRow(["Hamburger Galaxy", "Leo Triplet", "Sarah's Galaxy"], "G"),
      ["Hamburger Galaxy", "Sarah's Galaxy"],
    );
  });

  it("leaves a single galaxy without a name when the list only has its group's", () => {
    assert.deepEqual(namesForRow(["Markarian's Chain"], "G"), []);
  });

  it("reads the type code and the group word in any letter case", () => {
    for (const type of ["G", "g", "EmG", "Sy1", "Sy2", "sy*", "LINER", "liner"]) {
      assert.deepEqual(namesForRow(["LEO TRIPLET", "markarian's chain", "Hamburger Galaxy"], type), ["Hamburger Galaxy"], type);
    }
  });

  it("gives a nebula, a cluster, a pair or a group of galaxies every name", () => {
    const names = ["Leo Triplet", "Christmas Tree Cluster", "Hamburger Galaxy"];
    for (const type of ["HII", "Neb", "PN", "OCl", "GCl", "Cl+N", "GPair", "GTrpl", "GGroup", "GClus", "Other"]) {
      assert.deepEqual(namesForRow(names, type), names, type);
    }
  });

  it("gives a row without a type every name", () => {
    assert.deepEqual(namesForRow(["Leo Triplet"], null), ["Leo Triplet"]);
    assert.deepEqual(namesForRow(["Leo Triplet"], undefined), ["Leo Triplet"]);
  });

  it("leaves the list's own names untouched", () => {
    const names = Object.freeze(["Leo Triplet", "Hamburger Galaxy"]);
    assert.deepEqual(namesForRow(names, "G"), ["Hamburger Galaxy"]);
    assert.deepEqual(namesForRow(names, "HII"), ["Leo Triplet", "Hamburger Galaxy"]);
    assert.notEqual(namesForRow(names, "HII"), names);
  });
});

describe("mergeCommonNames", () => {
  it("gives a row without a name the list's names in their order", () => {
    assert.equal(mergeCommonNames(["Heart Nebula", "Valentine Nebula"], null), "Heart Nebula,Valentine Nebula");
    assert.equal(mergeCommonNames(["Heart Nebula", "Valentine Nebula"], undefined), "Heart Nebula,Valentine Nebula");
    assert.equal(mergeCommonNames(["Heart Nebula", "Valentine Nebula"], ""), "Heart Nebula,Valentine Nebula");
    assert.equal(mergeCommonNames(["Heart Nebula"], "   "), "Heart Nebula");
  });

  it("leads with the name both sources give, in the list's spelling", () => {
    assert.equal(
      mergeCommonNames(["Omega Nebula"], "Checkmark Nebula,Lobster Nebula,Swan Nebula,omega Nebula"),
      "Omega Nebula,Checkmark Nebula,Lobster Nebula",
    );
  });

  it("leads with the most cited of the agreed names, not with the list's first name", () => {
    assert.equal(
      mergeCommonNames(
        ["Horseshoe Nebula", "Swan Nebula", "Omega Nebula"],
        "Checkmark Nebula,Lobster Nebula,Swan Nebula,omega Nebula",
      ),
      "Swan Nebula,Checkmark Nebula,Lobster Nebula",
    );
  });

  it("corrects the spelling of a row that only differs in letter case", () => {
    assert.equal(mergeCommonNames(["Omega Nebula"], "omega Nebula"), "Omega Nebula");
  });

  it("keeps the row's first name in the lead when nothing is agreed and it reads as a full name", () => {
    assert.equal(
      mergeCommonNames(["Eta Carinae Nebula", "Keyhole Nebula"], "Carina Nebula,eta Car Nebula"),
      "Carina Nebula,eta Car Nebula,Eta Carinae Nebula",
    );
  });

  it("reads a name that ends in Nebula, Galaxy, Cluster or Cloud as a full name", () => {
    const cases = [
      ["Carina Nebula", "Carina Nebula,Grand Nebula"],
      ["Whirlpool Galaxy", "Whirlpool Galaxy,Grand Nebula"],
      ["Beehive Cluster", "Beehive Cluster,Grand Nebula"],
      ["Small Magellanic Cloud", "Small Magellanic Cloud,Grand Nebula"],
      ["great carina nebula", "great carina nebula,Grand Nebula"],
    ];
    for (const [rowName, expected] of cases) {
      assert.equal(mergeCommonNames(["Grand Nebula"], rowName), expected, rowName);
    }
  });

  it("leads with the list's name when the row's own is not a full name", () => {
    assert.equal(mergeCommonNames(["Jellyfish Nebula"], "Gem A"), "Jellyfish Nebula,Gem A");
    assert.equal(
      mergeCommonNames(["Fornax Dwarf", "Fornax Dwarf Galaxy"], "Sculptor Filament"),
      "Fornax Dwarf,Sculptor Filament,Fornax Dwarf Galaxy",
    );
  });

  it("puts the row's other names before the list's other names", () => {
    assert.equal(
      mergeCommonNames(["Lagoon Nebula", "Hourglass Nebula"], "Lagoon Nebula,Dragon Nebula"),
      "Lagoon Nebula,Dragon Nebula,Hourglass Nebula",
    );
  });

  it("holds at most the allowed number of names", () => {
    const listNames = ["First Nebula", "Second Nebula", "Third Nebula", "Fourth Nebula", "Fifth Nebula", "Sixth Nebula"];
    const merged = mergeCommonNames(listNames, null);
    assert.equal(merged, listNames.slice(0, COMMON_NAME_SOURCE.maxNamesPerObject).join(","));
    assert.equal(mergeCommonNames(listNames, "Gem A").split(",").length, COMMON_NAME_SOURCE.maxNamesPerObject);
  });

  it("holds no name twice, whatever the letter case", () => {
    assert.equal(
      mergeCommonNames(["Orion Nebula", "Great Orion Nebula", "orion nebula"], "great orion nebula,ORION NEBULA"),
      "Orion Nebula,great orion nebula",
    );
    assert.equal(mergeCommonNames(["Heart Nebula", "heart nebula", "Valentine Nebula"], null), "Heart Nebula,Valentine Nebula");
  });

  it("returns null when the list has no name for the row", () => {
    assert.equal(mergeCommonNames([], null), null);
    assert.equal(mergeCommonNames([], "Carina Nebula,eta Car Nebula"), null);
  });

  it("returns null for a row that only holds a bare NGC/IC id", () => {
    assert.equal(mergeCommonNames(["Pinwheel Galaxy"], "NGC5457"), null);
    assert.equal(mergeCommonNames(["Pinwheel Galaxy"], "NGC 5457"), null);
    assert.equal(mergeCommonNames(["Butterfly Cluster"], " IC4725 "), null);
  });

  it("returns null when nothing would change", () => {
    assert.equal(mergeCommonNames(["Orion Nebula"], "Orion Nebula"), null);
    assert.equal(mergeCommonNames(["Orion Nebula", "Great Orion Nebula"], "Orion Nebula,Great Orion Nebula"), null);
    assert.equal(mergeCommonNames(["Orion Nebula"], "  Orion Nebula  "), null);
  });

  it("returns null when the row is full and already leads with its own full name", () => {
    assert.equal(mergeCommonNames(["Grand Nebula"], "Carina Nebula,eta Car Nebula,Keyhole Nebula"), null);
  });
});

describe("primaryCommonName", () => {
  it("is the first name of the stored list", () => {
    assert.equal(primaryCommonName("Orion Nebula,Great Orion Nebula"), "Orion Nebula");
    assert.equal(primaryCommonName("Heart Nebula"), "Heart Nebula");
    assert.equal(primaryCommonName("  Orion Nebula , Great Orion Nebula"), "Orion Nebula");
  });

  it("is null for an empty column", () => {
    assert.equal(primaryCommonName(null), null);
    assert.equal(primaryCommonName(undefined), null);
    assert.equal(primaryCommonName(""), null);
    assert.equal(primaryCommonName("   "), null);
  });

  it("is null for a column that only holds an NGC/IC id", () => {
    assert.equal(primaryCommonName("NGC5457"), null);
    assert.equal(primaryCommonName("NGC 5457"), null);
    assert.equal(primaryCommonName("IC4725"), null);
  });

  it("is the label mergeCommonNames puts first", () => {
    const merged = mergeCommonNames(["Jellyfish Nebula"], "Gem A");
    assert.equal(primaryCommonName(merged), "Jellyfish Nebula");
  });
});

describe("isNebulaNameDonor", () => {
  it("accepts nebulae of every kind", () => {
    for (const type of ["HII", "Neb", "EmN", "RfN", "RNe", "DNe", "PN", "SNR", "hii", "neb"]) {
      assert.equal(isNebulaNameDonor(type), true, type);
    }
  });

  it("accepts a cluster with nebulosity, in any letter case", () => {
    for (const type of ["Cl+N", "cl+n", "CL+N"]) assert.equal(isNebulaNameDonor(type), true, type);
  });

  it("rejects clusters, galaxies, stars and rows without a type", () => {
    for (const type of ["OCl", "GCl", "*Ass", "G", "GPair", "GGroup", "QSO", "Star", "Other", "", null, undefined]) {
      assert.equal(isNebulaNameDonor(type), false, String(type));
    }
  });
});

describe("inheritedRegionName", () => {
  /** A region 2 degrees across on the equator: a nebula counts within 30 arcmin of its centre and from 24 arcmin across. */
  const REGION = Object.freeze({ ra: 40, dec: 0, sizeArcmin: 120 });

  /**
   * A named nebula north of the centre of {@link REGION}.
   *
   * @param {string} name
   * @param {number} arcminNorth - Offset of its centre from the region's
   * @param {number | null} sizeArcmin
   * @returns {{ ra: number, dec: number, sizeArcmin: number | null, name: string }}
   */
  const nebula = (name, arcminNorth, sizeArcmin) => ({ ra: 40, dec: arcminNorth / 60, sizeArcmin, name });

  it("gives the region the name of the named nebula it is centred on", () => {
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 5, 60)]), "Heart Nebula");
  });

  it("measures the shorter way round across right ascension zero", () => {
    const region = { ra: 0.1, dec: 0, sizeArcmin: 120 };
    const acrossZero = { ra: 359.9, dec: 0, sizeArcmin: 60, name: "Heart Nebula" };
    assert.equal(inheritedRegionName(region, [acrossZero]), "Heart Nebula");
    assert.equal(
      inheritedRegionName({ ...region, ra: 359.9 }, [{ ...acrossZero, ra: 0.1 }]),
      "Heart Nebula",
    );
  });

  it("counts a nebula up to half the region's radius from its centre", () => {
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 28, 60)]), "Heart Nebula");
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", -28, 60)]), "Heart Nebula");
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 32, 60)]), null);
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", -32, 60)]), null);
  });

  it("measures the offset on the sky, where a degree of right ascension shrinks with the declination", () => {
    // At 60 degrees north one degree of right ascension is 30 arcmin on the sky.
    const region = { ra: 40, dec: 60, sizeArcmin: 120 };
    const east = (degrees) => ({ ra: 40 + degrees, dec: 60, sizeArcmin: 60, name: "Heart Nebula" });
    assert.equal(inheritedRegionName(region, [east(0.9)]), "Heart Nebula");
    assert.equal(inheritedRegionName(region, [east(-0.9)]), "Heart Nebula");
    assert.equal(inheritedRegionName(region, [east(1.1)]), null);
    assert.equal(inheritedRegionName({ ...region, dec: 0 }, [{ ...east(0.9), dec: 0 }]), null);
  });

  it("counts a nebula from a fifth of the region's size", () => {
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 5, 30)]), "Heart Nebula");
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 5, 20)]), null);
  });

  it("does not count a nebula without a size", () => {
    assert.equal(inheritedRegionName(REGION, [nebula("Heart Nebula", 5, null)]), null);
  });

  it("leaves the region unnamed when two nebulae with different names count", () => {
    const donors = [nebula("Flame Nebula", 5, 30), nebula("Horsehead Nebula", -10, 60)];
    assert.equal(inheritedRegionName(REGION, donors), null);
  });

  it("gives the name several nebulae share", () => {
    const donors = [nebula("Heart Nebula", 5, 60), nebula("Heart Nebula", -10, 40), nebula("Heart Nebula", 20, 30)];
    assert.equal(inheritedRegionName(REGION, donors), "Heart Nebula");
  });

  it("ignores a second name on a nebula that is too far out or too small", () => {
    const donors = [
      nebula("Heart Nebula", 5, 60),
      nebula("Fish Head Nebula", 45, 60),
      nebula("Melotte 15 Knot", 2, 6),
    ];
    assert.equal(inheritedRegionName(REGION, donors), "Heart Nebula");
  });

  it("gives null when no nebula is near", () => {
    assert.equal(inheritedRegionName(REGION, []), null);
  });

  it("gives null for a region without a size", () => {
    const donors = [nebula("Heart Nebula", 0, 60)];
    assert.equal(inheritedRegionName({ ...REGION, sizeArcmin: null }, donors), null);
    assert.equal(inheritedRegionName({ ...REGION, sizeArcmin: 0 }, donors), null);
  });
});
