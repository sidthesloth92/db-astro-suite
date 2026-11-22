import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseOpenNgcCsv,
  openNgcDuplicateTarget,
  resolveDuplicateTarget,
  openNgcBFallbackMagnitude,
  needsBBand,
  planDuplicateFill,
} from "./openngc.util.js";

const HEADER =
  "Name;Type;RA;Dec;Const;MajAx;MinAx;PosAng;B-Mag;V-Mag;J-Mag;H-Mag;K-Mag;SurfBr;Hubble;Pax;Pm-RA;Pm-Dec;RadVel;Redshift;Cstar U-Mag;Cstar B-Mag;Cstar V-Mag;M;NGC;IC;Cstar Names;Identifiers;Common names;NED notes;OpenNGC notes;Sources";
const CSV = [
  HEADER,
  "IC0011;Dup;00:52:59.35;+56:37:18.8;Cas;;;;;;;;;;;;;;;;;;;;0281;;;;;;;Type:1",
  "IC0002;G;00:11:00.88;-12:49:22.3;Cet;0.98;0.32;142;15.46;;12.26;11.48;11.17;23.45;Sb;;;;6787;0.022639;;;;;;;;2MASX J00110081-1249206;;;;Type:1",
  "NGC0224;G;00:42:44.35;+41:16:08.6;And;177.83;69.66;35;4.36;3.44;2.09;1.28;0.98;23.63;Sb;;;;-300;-0.001001;;;;031;;;;2MASX J00424433+4116074;Andromeda Galaxy;;;Type:1",
  "NGC0412;NonEx;01:10:20.48;-20:00:56.9;Cet;;;;;;;;;;;;;;;;;;;;;;;;;;;Type:1",
].join("\n");

describe("parseOpenNgcCsv", () => {
  it("reads the records keyed by the header names", () => {
    const records = parseOpenNgcCsv(CSV);
    assert.equal(records.length, 4);
    assert.equal(records[0].Name, "IC0011");
    assert.equal(records[0].Type, "Dup");
    assert.equal(records[0].NGC, "0281");
    assert.equal(records[2]["V-Mag"], "3.44");
    assert.equal(records[2].M, "031");
    assert.equal(records[2]["Common names"], "Andromeda Galaxy");
  });

  it("returns nothing for an empty file", () => {
    assert.deepEqual(parseOpenNgcCsv(""), []);
  });
});

describe("openNgcDuplicateTarget", () => {
  it("names the NGC entry a duplicate points to", () => {
    assert.equal(openNgcDuplicateTarget({ NGC: "0281", IC: "" }), "NGC0281");
  });

  it("names the IC entry when there is no NGC number", () => {
    assert.equal(openNgcDuplicateTarget({ NGC: "", IC: "1234" }), "IC1234");
  });

  it("prefers the NGC number when both are given, and returns null when neither is", () => {
    assert.equal(openNgcDuplicateTarget({ NGC: "0281", IC: "0011" }), "NGC0281");
    assert.equal(openNgcDuplicateTarget({ NGC: "", IC: "" }), null);
    assert.equal(openNgcDuplicateTarget({}), null);
  });
});

describe("resolveDuplicateTarget", () => {
  const targets = new Map([
    ["IC0011", "NGC0281"],
    ["IC0100", "IC0200"],
    ["IC0200", "NGC0300"],
    ["IC0500", "IC0600"],
    ["IC0600", "IC0500"],
  ]);

  it("returns the entry a duplicate points to", () => {
    assert.equal(resolveDuplicateTarget("IC0011", targets), "NGC0281");
  });

  it("follows a duplicate of a duplicate to the entry with the data", () => {
    assert.equal(resolveDuplicateTarget("IC0100", targets), "NGC0300");
  });

  it("gives up on a loop and on an entry that is not a duplicate", () => {
    assert.equal(resolveDuplicateTarget("IC0500", targets), null);
    assert.equal(resolveDuplicateTarget("NGC0281", targets), null);
  });
});

describe("openNgcBFallbackMagnitude and needsBBand", () => {
  it("returns the B magnitude of a record without a V magnitude", () => {
    assert.equal(openNgcBFallbackMagnitude({ "B-Mag": "15.46", "V-Mag": "" }), 15.46);
  });

  it("returns null when the record has a V magnitude or no magnitude", () => {
    assert.equal(openNgcBFallbackMagnitude({ "B-Mag": "4.36", "V-Mag": "3.44" }), null);
    assert.equal(openNgcBFallbackMagnitude({ "B-Mag": "", "V-Mag": "" }), null);
  });

  it("asks for the band only on a row that still holds that B magnitude without a band", () => {
    assert.equal(needsBBand({ magnitude: 15.46, magBand: null }, 15.46), true);
    assert.equal(needsBBand({ magnitude: 15.46, magBand: "B" }, 15.46), false);
    assert.equal(needsBBand({ magnitude: 14.9, magBand: null }, 15.46), false);
    assert.equal(needsBBand({ magnitude: null, magBand: null }, 15.46), false);
  });
});

describe("planDuplicateFill", () => {
  const target = {
    name: "NGC0281", type: "Cl+N", magnitude: 7.4, magBand: null, sizeArcmin: 35,
    distanceLy: 9_200, distanceMethod: "literature",
  };
  const bare = { name: "IC0011", type: "Dup", magnitude: null, sizeArcmin: null, distanceLy: null, flags: null };

  it("gives a duplicate the type, magnitude, size and distance of its target, and the target's name", () => {
    assert.deepEqual(planDuplicateFill(bare, target), {
      type: "Cl+N",
      altName: "NGC 281",
      magnitude: 7.4,
      magBand: null,
      sizeArcmin: 35,
      distanceLy: 9_200,
      distanceMethod: "literature",
      flags: 2,
    });
  });

  it("keeps a distance the duplicate already has", () => {
    const changes = planDuplicateFill({ ...bare, distanceLy: 9_000 }, target);
    assert.equal("distanceLy" in changes, false);
    assert.equal("flags" in changes, false);
    assert.equal(changes.type, "Cl+N");
  });

  it("carries the band of a B magnitude over", () => {
    const changes = planDuplicateFill(bare, { ...target, magBand: "B" });
    assert.equal(changes.magBand, "B");
  });

  it("still links the two rows when the target has no data either", () => {
    const empty = { name: "IC1234", type: "G", magnitude: null, sizeArcmin: null, distanceLy: null };
    assert.deepEqual(planDuplicateFill(bare, empty), { type: "G", altName: "IC 1234" });
  });
});
