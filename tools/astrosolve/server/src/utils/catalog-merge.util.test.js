import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mergeObjects } from "./catalog-merge.util.js";
import { CatalogObject } from "../models/solve.model.js";

/**
 * Builds a local star CatalogObject at a position.
 * @param {string} catalog
 * @param {string} name
 * @param {number} ra
 * @param {number} dec
 * @param {number} mag
 */
function star(catalog, name, ra, dec, mag) {
  return new CatalogObject(
    name,
    "Star",
    ra,
    dec,
    mag,
    "local",
    catalog,
    name,
    null,
    null,
  );
}

describe("mergeObjects — coincident star dedup", () => {
  it("drops the Gaia twin when an HD (HIP) star is at the same position", () => {
    // Gamma Cas: HD 5394 and its Gaia twin <1 arcsec apart.
    const local = [
      star("HIP", "HD 5394", 14.1772155, 60.7167404, 2.15),
      star("Gaia", "Gaia DR3 426558460884582016", 14.177451, 60.7167228, 2.06),
    ];
    const merged = mergeObjects(local, []);
    assert.equal(
      merged.length,
      1,
      "the coincident pair should collapse to one",
    );
    assert.equal(
      merged[0].name,
      "HD 5394",
      "higher-priority HIP entry wins over Gaia",
    );
  });

  it("prefers a Named entry over both HD and Gaia at the same position", () => {
    const local = [
      star("Gaia", "Gaia DR3 1", 10.0, 20.0, 2.1),
      star("HIP", "HD 100", 10.00005, 20.00005, 2.0),
      star("Named", "Schedar", 10.0001, 20.0001, 1.9),
    ];
    const merged = mergeObjects(local, []);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].name, "Schedar");
  });

  it("keeps two genuinely separate stars that are close but beyond 5 arcsec", () => {
    // ~13 arcsec apart — distinct stars, must both survive.
    const local = [
      star("HIP", "HD 5394", 14.1772, 60.7167, 2.15),
      star("Gaia", "Gaia DR3 faintneighbor", 14.18163, 60.71957, 13.46),
    ];
    const merged = mergeObjects(local, []);
    assert.equal(merged.length, 2);
  });

  it("keeps a lone Gaia field star with no HD/named counterpart", () => {
    const local = [star("Gaia", "Gaia DR3 lonely", 50.0, 10.0, 12.3)];
    const merged = mergeObjects(local, []);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].catalog, "Gaia");
  });
});

describe("mergeObjects — alias + category enrichment", () => {
  it("collects all coincident designations as aliases on the survivor", () => {
    const local = [
      star("HIP", "HD 5394", 14.1772155, 60.7167404, 2.15),
      star("Gaia", "Gaia DR3 426558460884582016", 14.177451, 60.7167228, 2.06),
    ];
    const merged = mergeObjects(local, []);
    assert.equal(merged.length, 1);
    const names = merged[0].aliases.map((a) => a.name).sort();
    assert.deepEqual(names, ["Gaia DR3 426558460884582016", "HD 5394"]);
  });

  it("orders aliases by catalog label priority (Named first)", () => {
    const local = [
      star("Gaia", "Gaia DR3 1", 10.0, 20.0, 2.1),
      star("Named", "Schedar", 10.00005, 20.00005, 1.9),
    ];
    const merged = mergeObjects(local, []);
    assert.equal(merged[0].aliases[0].name, "Schedar");
  });

  it("exposes a human-readable category for the object", () => {
    const galaxy = new CatalogObject(
      "NGC 224",
      "G",
      10.68,
      41.27,
      3.4,
      "local",
      "NGC/IC",
      "NGC0224",
      "Andromeda",
      190,
      null,
      null,
    );
    const merged = mergeObjects([galaxy], []);
    assert.ok(merged[0].categories.includes("Galaxy"));
  });

  it("a lone object still gets a single-entry aliases array", () => {
    const local = [star("Gaia", "Gaia DR3 lonely", 50.0, 10.0, 12.3)];
    const merged = mergeObjects(local, []);
    assert.equal(merged[0].aliases.length, 1);
    assert.equal(merged[0].aliases[0].name, "Gaia DR3 lonely");
  });
});

describe("mergeObjects — groups only the same object", () => {
  const at = (name, type, catalog, ra = 148.888, dec = 69.065) =>
    new CatalogObject(
      name,
      type,
      ra,
      dec,
      8,
      "local",
      catalog,
      name,
      null,
      null,
    );

  it("merges cross-catalogue designations of one galaxy into a single marker", () => {
    // M 81's NGC / PGC / UGC rows are different catalogues at the same point →
    // one object. Coincident nova/HII/star are distinct kinds → not merged.
    const inputs = [
      at("PGC 28630", "G", "PGC"),
      at("NGC 3031", "G", "NGC/IC"),
      at("M 81", "G", "M"),
      at("UGC 5318", "G", undefined),
      at("M81N 2006-02b", "No*", undefined), // nova (star bucket)
      at("[JCF89] 80", "HII", undefined), // HII region (nebula bucket)
      at("Gaia DR3 foreground", "*", "Gaia"), // foreground star
    ];

    const merged = mergeObjects(inputs, []);
    const galaxies = merged.filter((m) =>
      (m.categories || []).includes("Galaxy"),
    );
    assert.equal(
      galaxies.length,
      1,
      "the four galaxy rows collapse to one marker",
    );

    const galaxy = galaxies[0];
    assert.equal(
      galaxy.name,
      "M 81",
      "labelled with the best human-readable designation",
    );
    assert.deepEqual(
      galaxy.aliases.map((a) => a.name).sort(),
      ["M 81", "NGC 3031", "PGC 28630", "UGC 5318"],
      "aliases are exactly the galaxy's own designations",
    );
    assert.deepEqual(galaxy.categories, ["Galaxy"]);
  });

  it("keeps distinct sources of one survey as separate markers", () => {
    // [ZBF2015] NGC6207 41/7/3 share a catalogue key → different objects, even
    // though they sit on top of each other.
    const inputs = [
      at("[ZBF2015] NGC6207 41", "HII", undefined),
      at("[ZBF2015] NGC6207 7", "HII", undefined),
      at("[ZBF2015] NGC6207 3", "HII", undefined),
    ];
    const merged = mergeObjects(inputs, []);
    assert.equal(
      merged.length,
      3,
      "same-survey distinct sources stay separate",
    );
    for (const m of merged) {
      assert.equal(m.aliases.length, 1, "each keeps only its own designation");
    }
  });

  it("does not merge two different galaxies from the same catalogue", () => {
    const inputs = [
      at("PGC 28630", "G", "PGC"),
      at("PGC 28631", "G", "PGC"), // a different galaxy, coincident
    ];
    const merged = mergeObjects(inputs, []);
    assert.equal(merged.length, 2);
  });

  it("still merges a galaxy's NGC + PGC names that arrive from SIMBAD untagged", () => {
    // SIMBAD entries have no catalog tag; identity must come from the name.
    const simbad = [
      new CatalogObject(
        "NGC 3031",
        "G",
        148.888,
        69.065,
        null,
        "simbad",
        undefined,
        undefined,
        undefined,
        null,
      ),
      new CatalogObject(
        "PGC 28630",
        "G",
        148.8881,
        69.0651,
        null,
        "simbad",
        undefined,
        undefined,
        undefined,
        null,
      ),
    ];
    const merged = mergeObjects([], simbad);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].name, "NGC 3031");
  });
});

describe("mergeObjects — real M 81 fragmentation (size-aware radius + spacing)", () => {
  // Local rows for one galaxy whose catalogue centres are 6.33″ apart, plus the
  // sizeless SIMBAD "M  81" (double-spaced) — exactly the live solve. All three
  // must collapse to ONE full-size marker.
  const local = (name, ra, dec, size) =>
    new CatalogObject(
      name,
      "G",
      ra,
      dec,
      null,
      "local",
      "NGC/IC",
      name,
      null,
      size,
    );

  it("collapses the double-space SIMBAD M 81, NGC 3031 and PGC 28630 into one full-size marker", () => {
    const inputs = [
      local("NGC3031", 148.888208, 69.065306, 21.63),
      local("PGC 28630", 148.892083, 69.066389, 21.38), // 6.33″ from NGC3031
    ];
    const simbad = [
      // SIMBAD main_id is double-spaced and carries no size (the tiny circle).
      new CatalogObject(
        "M  81",
        "Sy2",
        148.88822,
        69.0653,
        null,
        "simbad",
        undefined,
        undefined,
        undefined,
        null,
      ),
    ];

    const merged = mergeObjects(inputs, simbad);
    const galaxies = merged.filter((m) =>
      (m.categories || []).includes("Galaxy"),
    );
    assert.equal(galaxies.length, 1, "one galaxy marker, not three");

    const g = galaxies[0];
    assert.equal(g.name, "M 81", "single-spaced best name");
    assert.equal(
      g.sizeArcmin,
      21.63,
      "inherits the real size — not the sizeless SIMBAD row",
    );
    assert.deepEqual(
      g.aliases.map((a) => a.name).sort(),
      ["M 81", "NGC 3031", "PGC 28630"],
      "spaced, deduped designations",
    );
  });

  it("treats `M 81` and `M  81` as the same designation (no duplicate marker)", () => {
    const merged = mergeObjects(
      [
        new CatalogObject(
          "M 81",
          "G",
          148.888,
          69.065,
          null,
          "local",
          "M",
          "m81",
          null,
          21.63,
        ),
      ],
      [
        new CatalogObject(
          "M  81",
          "Sy2",
          148.888,
          69.065,
          null,
          "simbad",
          undefined,
          undefined,
          undefined,
          null,
        ),
      ],
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].sizeArcmin, 21.63);
  });

  it("does not let a large galaxy swallow a small distinct neighbour 90″ away", () => {
    // Different catalogue (different key) but a genuinely separate small galaxy.
    const big = new CatalogObject(
      "NGC 3031",
      "G",
      148.888,
      69.065,
      null,
      "local",
      "NGC/IC",
      "n",
      null,
      21.63,
    );
    const small = new CatalogObject(
      "PGC 99999",
      "G",
      148.888,
      69.065 + 90 / 3600,
      null,
      "local",
      "PGC",
      "p",
      null,
      1.0,
    );
    const merged = mergeObjects([big, small], []);
    assert.equal(merged.length, 2, "the 1′ galaxy 90″ away stays separate");
  });
});

describe("mergeObjects — zero-padding + sizeless cross-ID identity", () => {
  it("collapses the local zero-padded IC0063 and SIMBAD IC 63 into one marker", () => {
    // The real IC 63 (Ghost of Cassiopeia): OpenNGC stores "IC0063" (sized),
    // SIMBAD returns "IC 63" (sizeless) and their centres sit 19″ apart — past
    // any size-free radius. Same designation ⇒ one full-size marker.
    const local = new CatalogObject(
      "IC0063",
      "HII",
      14.8702,
      60.9117,
      null,
      "local",
      "NGC/IC",
      "ic0063",
      undefined,
      10.0,
    );
    const simbad = new CatalogObject(
      "IC 63",
      "HII",
      14.87,
      60.917,
      null,
      "simbad",
      undefined,
      undefined,
      undefined,
      null,
    );
    const merged = mergeObjects([local], [simbad]);
    assert.equal(
      merged.length,
      1,
      "the zero-padded and spaced forms are one object",
    );
    assert.equal(merged[0].name, "IC 63", "displayed without zero-padding");
    assert.equal(
      merged[0].sizeArcmin,
      10.0,
      "keeps the catalogued size, not the sizeless row",
    );
    assert.deepEqual(
      merged[0].aliases.map((a) => a.name),
      ["IC 63"],
      "deduped to one designation",
    );
  });

  it("merges across an OpenNGC vs SIMBAD nebula-code difference (RfN vs RNe)", () => {
    // Same designation, but the local row's OpenNGC type (RfN) and SIMBAD's
    // (RNe) used to bucket apart (other vs nebulae) and never merge.
    const local = new CatalogObject(
      "IC0059",
      "RfN",
      12.95,
      61.05,
      null,
      "local",
      "NGC/IC",
      "ic0059",
      undefined,
      10.0,
    );
    const simbad = new CatalogObject(
      "IC 59",
      "RNe",
      12.9505,
      61.0503,
      null,
      "simbad",
      undefined,
      undefined,
      undefined,
      null,
    );
    const merged = mergeObjects([local], [simbad]);
    assert.equal(
      merged.length,
      1,
      "one nebula marker despite the differing type codes",
    );
    assert.equal(merged[0].name, "IC 59");
  });

  it("inherits distanceLy from the member that carries it", () => {
    // The galaxy's NGC row has no distance; its coincident PGC row does. The
    // merged survivor must surface that distance.
    const ngc = new CatalogObject(
      "NGC 3034",
      "G",
      148.97,
      69.68,
      null,
      "local",
      "NGC/IC",
      "n",
      "Cigar Galaxy",
      11,
      undefined,
      undefined,
      null,
    );
    const pgc = new CatalogObject(
      "PGC 28655",
      "G",
      148.9675,
      69.6803,
      null,
      "local",
      "PGC",
      "p",
      undefined,
      10.7,
      undefined,
      undefined,
      11_500_000,
    );
    const merged = mergeObjects([ngc, pgc], []);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].distanceLy, 11_500_000);
  });

  it("merges a sizeless SIMBAD cross-ID into a sized local object beyond the bare floor", () => {
    // Different designations (NGC vs M) ~30″ apart; SIMBAD is sizeless. The
    // radius must fall back to the local object's known size so the cross-ID
    // still merges instead of collapsing to the 10″ floor.
    const local = new CatalogObject(
      "NGC 1976",
      "HII",
      83.8221,
      -5.3911,
      null,
      "local",
      "NGC/IC",
      "ngc1976",
      undefined,
      85.0,
    );
    const simbad = new CatalogObject(
      "M 42",
      "HII",
      83.8221,
      -5.3911 + 30 / 3600,
      null,
      "simbad",
      undefined,
      undefined,
      undefined,
      null,
    );
    const merged = mergeObjects([local], [simbad]);
    assert.equal(
      merged.length,
      1,
      "the sizeless cross-ID merges using the known size",
    );
    assert.equal(merged[0].name, "M 42", "best designation wins");
    assert.equal(merged[0].sizeArcmin, 85.0);
  });
});

/**
 * Builds a local deep-sky CatalogObject with the details of the rebuilt
 * catalogue.
 *
 * @param {string} catalog
 * @param {string} name
 * @param {Object} [fields] - ra, dec, type, magnitude, sizeArcmin, distanceLy, commonName
 * @param {Object} [details] - magnitudeBand, distanceMethod, redshift, morphType, altName, axisRatio, positionAngle, flags
 * @returns {CatalogObject}
 */
function galaxy(catalog, name, fields = {}, details = {}) {
  return new CatalogObject(
    name,
    fields.type ?? "G",
    fields.ra ?? 210.8,
    fields.dec ?? 54.35,
    fields.magnitude ?? null,
    fields.source ?? "local",
    catalog,
    name,
    fields.commonName,
    fields.sizeArcmin ?? null,
    undefined,
    undefined,
    fields.distanceLy ?? null,
    details,
  );
}

/** M 101 as the rebuilt catalogue returns it: three rows of one galaxy. */
function m101Rows() {
  return [
    galaxy("M", "M 101", { magnitude: 7.9, sizeArcmin: 24, distanceLy: 22_667_842 }, { magnitudeBand: "V" }),
    galaxy("NGC/IC", "NGC 5457", { magnitude: 7.9, sizeArcmin: 24, distanceLy: 22_667_842 }, { magnitudeBand: "V" }),
    galaxy(
      "PGC",
      "NGC 5457",
      { magnitude: 8.361, sizeArcmin: 23.99, distanceLy: 23_139_068, ra: 210.802368, dec: 54.349023 },
      {
        magnitudeBand: "B", distanceMethod: "standard-candle", redshift: 0.00079, morphType: "SABc",
        altName: "PGC 50063", axisRatio: 0.96, positionAngle: 28, flags: 0,
      },
    ),
  ];
}

describe("mergeObjects: fields of the rebuilt catalogue", () => {
  it("keeps the band with the magnitude and fills the rest from the member that has it", () => {
    const [m101] = mergeObjects(m101Rows(), []);
    assert.equal(m101.name, "M 101");
    // Magnitude and distance come from the Messier row, so its band does too.
    assert.equal(m101.magnitude, 7.9);
    assert.equal(m101.magnitudeBand, "V");
    assert.equal(m101.distanceLy, 22_667_842);
    assert.equal(m101.distanceMethod, null);
    // Only the HyperLEDA row knows these.
    assert.equal(m101.redshift, 0.00079);
    assert.equal(m101.morphType, "SABc");
    assert.equal(m101.axisRatio, 0.96);
    assert.equal(m101.positionAngle, 28);
  });

  it("takes the band from the member that supplied the magnitude", () => {
    const rows = [
      galaxy("NGC/IC", "NGC 5457", { sizeArcmin: 24 }),
      galaxy("PGC", "NGC 5457", { magnitude: 8.361 }, { magnitudeBand: "B", altName: "PGC 50063" }),
    ];
    const [merged] = mergeObjects(rows, []);
    assert.equal(merged.magnitude, 8.361);
    assert.equal(merged.magnitudeBand, "B");
  });

  it("never pairs a magnitude with the band of another member", () => {
    // The representative has a magnitude with no known band; the survey row's B must not leak onto it.
    const rows = [
      galaxy("OCL", "NGC 5457", { magnitude: 7.5 }),
      galaxy("PGC", "PGC 50063", { magnitude: 8.361 }, { magnitudeBand: "B" }),
    ];
    const [merged] = mergeObjects(rows, []);
    assert.equal(merged.magnitude, 7.5);
    assert.equal(merged.magnitudeBand, null);
  });

  it("takes the distance method from the member that supplied the distance", () => {
    const rows = [
      galaxy("NGC/IC", "NGC 5457", { magnitude: 7.9 }, { magnitudeBand: "V" }),
      galaxy("PGC", "NGC 5457", { distanceLy: 23_139_068 }, { distanceMethod: "standard-candle", altName: "PGC 50063" }),
    ];
    const [merged] = mergeObjects(rows, []);
    assert.equal(merged.distanceLy, 23_139_068);
    assert.equal(merged.distanceMethod, "standard-candle");
    assert.equal(merged.magnitudeBand, "V");
  });

  it("carries the fill flag with the distance and the other flags with the representative", () => {
    const rows = [
      galaxy("M", "M 101", {}, { flags: 1 }),
      galaxy("NGC/IC", "NGC 5457", { distanceLy: 23_139_068 }, { distanceMethod: "standard-candle", flags: 2 }),
    ];
    const [merged] = mergeObjects(rows, []);
    assert.equal(merged.name, "M 101");
    assert.equal(merged.flags, 3);

    const [plain] = mergeObjects([galaxy("M", "M 101"), galaxy("NGC/IC", "NGC 5457")], []);
    assert.equal(plain.flags, null);
  });

  it("gives every new field a null on an object that has none", () => {
    const [merged] = mergeObjects([star("Gaia", "Gaia DR3 lonely", 5, 5, 12)], []);
    for (const field of ["magnitudeBand", "distanceMethod", "redshift", "morphType", "altName", "axisRatio", "positionAngle", "flags"]) {
      assert.equal(merged[field], null, field);
    }
  });

  it("keeps a star's band and parallax method through the merge with its Gaia twin", () => {
    const hip = new CatalogObject("HD 5394", "Star", 14.1772155, 60.7167404, 2.15, "local", "HIP", "h", null, null, undefined, undefined, null, { magnitudeBand: "V" });
    const gaia = new CatalogObject("Gaia DR3 426558460884582016", "Star", 14.177451, 60.7167228, 2.06, "local", "Gaia", "g", null, null, undefined, undefined, 550, { magnitudeBand: "G", distanceMethod: "parallax" });
    const [merged] = mergeObjects([hip, gaia], []);
    assert.equal(merged.name, "HD 5394");
    assert.equal(merged.magnitude, 2.15);
    assert.equal(merged.magnitudeBand, "V");
    assert.equal(merged.distanceLy, 550);
    assert.equal(merged.distanceMethod, "parallax");
  });
});

describe("mergeObjects: second designations (altName)", () => {
  it("lists the second designation in the aliases, after the name it belongs to", () => {
    const [ugc] = mergeObjects([galaxy("PGC", "UGC 2826", {}, { altName: "PGC 13826" })], []);
    assert.deepEqual(ugc.aliases.map((a) => a.name), ["UGC 2826", "PGC 13826"]);
    assert.equal(ugc.aliases[1].catalog, "PGC");
    assert.equal(ugc.aliases[1].source, "local");

    const [survey] = mergeObjects(
      [galaxy("PGC", "PGC 3484680", { magnitude: 19.4 }, { altName: "SDSS J140305.80+541450.3" })],
      [],
    );
    assert.deepEqual(survey.aliases.map((a) => a.name), ["PGC 3484680", "SDSS J140305.80+541450.3"]);
    assert.equal(survey.aliases[1].magnitude, 19.4);
  });

  it("orders M 101's aliases Messier, NGC, PGC and names each only once", () => {
    const [m101] = mergeObjects(m101Rows(), []);
    assert.deepEqual(m101.aliases.map((a) => a.name), ["M 101", "NGC 5457", "PGC 50063"]);
  });

  it("merges the OpenNGC and HyperLEDA rows of one NGC designation into one object", () => {
    const merged = mergeObjects(m101Rows(), []);
    assert.equal(merged.length, 1);
    assert.deepEqual(merged[0].categories, ["Galaxy"]);
  });

  it("keeps two HyperLEDA galaxies apart even when they are shown under different catalogues", () => {
    // 4 arcsec apart, inside the merge radius. One is listed by its UGC name,
    // one by its PGC number: without the PGC number of the first they would
    // pass for two names of one galaxy.
    const rows = [
      galaxy("PGC", "UGC 8714", { ra: 210.8, dec: 54.35, sizeArcmin: 1.2 }, { altName: "PGC 48711" }),
      galaxy("PGC", "PGC 3484680", { ra: 210.8, dec: 54.3511, sizeArcmin: 0.2 }, { altName: "SDSS J140305.80+541450.3" }),
    ];
    const merged = mergeObjects(rows, []);
    assert.equal(merged.length, 2);
    assert.deepEqual(merged.map((m) => m.name).sort(), ["PGC 3484680", "UGC 8714"]);
  });

  it("recognises another catalogue's row by the second designation, whatever the position gap", () => {
    const hyperLeda = galaxy("PGC", "UGC 8714", { ra: 210.8, dec: 54.35 }, { altName: "PGC 48711" });
    const simbad = galaxy(undefined, "PGC 48711", { ra: 210.8, dec: 54.36, source: "simbad" });
    const merged = mergeObjects([hyperLeda], [simbad]);
    assert.equal(merged.length, 1);
    assert.deepEqual(merged[0].aliases.map((a) => a.name), ["UGC 8714", "PGC 48711"]);
  });

  it("keeps the representative's second designation on the merged object", () => {
    const [merged] = mergeObjects([galaxy("PGC", "UGC 8714", {}, { altName: "PGC 48711" })], []);
    assert.equal(merged.altName, "PGC 48711");
  });
});

describe("mergeObjects: duplicate entries of one catalogue", () => {
  /** NGC 1291 and the entry that repeats it, as the builder stores them. */
  const original = () => galaxy("NGC/IC", "NGC 1291", { ra: 49.3275, dec: -41.108, magnitude: 8.5, sizeArcmin: 9.8 });
  const duplicate = () =>
    galaxy("NGC/IC", "NGC 1269", { ra: 49.3275, dec: -41.108, magnitude: 8.5, sizeArcmin: 9.8 }, { altName: "NGC 1291" });

  it("folds a duplicate entry into the entry it repeats, whichever comes first", () => {
    for (const rows of [[original(), duplicate()], [duplicate(), original()]]) {
      const merged = mergeObjects(rows, []);
      assert.equal(merged.length, 1);
      assert.deepEqual(merged[0].aliases.map((a) => a.name).sort(), ["NGC 1269", "NGC 1291"]);
    }
  });

  it("folds them together even when their positions differ", () => {
    const far = galaxy("NGC/IC", "NGC 1269", { ra: 49.34, dec: -41.12 }, { altName: "NGC 1291" });
    assert.equal(mergeObjects([original(), far], []).length, 1);
  });

  it("still keeps a third NGC galaxy at the same place apart", () => {
    const other = galaxy("NGC/IC", "NGC 1300", { ra: 49.3275, dec: -41.108, magnitude: 10.4, sizeArcmin: 6 });
    const merged = mergeObjects([original(), duplicate(), other], []);
    assert.equal(merged.length, 2);
    assert.deepEqual(merged.map((m) => m.aliases.length).sort(), [1, 2]);
  });

  it("folds the HyperLEDA row of the original in as well", () => {
    const hyperLeda = galaxy("PGC", "NGC 1291", { ra: 49.3274, dec: -41.1081, magnitude: 9.4 }, { altName: "PGC 12209", magnitudeBand: "B" });
    const merged = mergeObjects([duplicate(), original(), hyperLeda], []);
    assert.equal(merged.length, 1);
    assert.deepEqual(merged[0].aliases.map((a) => a.name).sort(), ["NGC 1269", "NGC 1291", "PGC 12209"]);
  });
});
