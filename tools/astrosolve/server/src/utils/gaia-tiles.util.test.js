import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  gaiaTiles,
  gaiaTileKey,
  gaiaTileKeyOf,
  gaiaDataQuery,
  gaiaCountQuery,
  gaiaGroupedCountQuery,
  parseGaiaGroupedCounts,
  parseGaiaCount,
  parseGaiaStars,
  gaiaTileStrips,
  gaiaStarToRowValues,
} from "./gaia-tiles.util.js";

const DENSE = { raLo: 270, raHi: 280, decLo: -30, decHi: -20 };

describe("gaiaTiles and gaiaTileKey", () => {
  it("covers the sky in 648 ten degree tiles", () => {
    const tiles = gaiaTiles();
    assert.equal(tiles.length, 648);
    assert.deepEqual(tiles[0], { raLo: 0, raHi: 10, decLo: -90, decHi: -80 });
    assert.deepEqual(tiles.at(-1), { raLo: 350, raHi: 360, decLo: 80, decHi: 90 });
    assert.equal(new Set(tiles.map(gaiaTileKey)).size, 648);
  });

  it("keeps the key format of the tiles already recorded in gaia_tiles", () => {
    assert.equal(gaiaTileKey(DENSE), "270_280_-30_-20");
    assert.equal(gaiaTileKey({ raLo: 0, raHi: 10, decLo: 0, decHi: 10 }), "0_10_0_10");
  });
});

describe("gaiaTileKeyOf", () => {
  it("finds the tile of a position, lower edges included and upper edges excluded", () => {
    assert.equal(gaiaTileKeyOf(275.3, -24.9), "270_280_-30_-20");
    assert.equal(gaiaTileKeyOf(270, -30), "270_280_-30_-20");
    assert.equal(gaiaTileKeyOf(280, -20), "280_290_-20_-10");
    assert.equal(gaiaTileKeyOf(0, 0), "0_10_0_10");
    assert.equal(gaiaTileKeyOf(359.99999, -0.00001), "350_360_-10_0");
  });

  it("counts the poles to the outermost bands", () => {
    assert.equal(gaiaTileKeyOf(123, 90), "120_130_80_90");
    assert.equal(gaiaTileKeyOf(123, -90), "120_130_-90_-80");
  });

  it("agrees with the tile list for every tile corner", () => {
    for (const tile of gaiaTiles()) {
      assert.equal(gaiaTileKeyOf(tile.raLo, tile.decLo), gaiaTileKey(tile));
      assert.equal(gaiaTileKeyOf(tile.raHi - 1e-9, tile.decHi - 1e-9), gaiaTileKey(tile));
    }
  });
});

describe("archive queries", () => {
  it("asks for the stars of a box down to magnitude 15, half-open on both axes", () => {
    assert.equal(
      gaiaDataQuery(DENSE),
      "SELECT source_id, ra, dec, phot_g_mean_mag, parallax FROM gaiadr3.gaia_source " +
        "WHERE phot_g_mean_mag <= 15 AND ra >= 270 AND ra < 280 AND dec >= -30 AND dec < -20",
    );
  });

  it("counts the same stars the data query returns", () => {
    assert.equal(
      gaiaCountQuery(DENSE),
      "SELECT COUNT(*) AS n FROM gaiadr3.gaia_source " +
        "WHERE phot_g_mean_mag <= 15 AND ra >= 270 AND ra < 280 AND dec >= -30 AND dec < -20",
    );
  });

  it("counts every tile in one grouped query", () => {
    assert.equal(
      gaiaGroupedCountQuery(),
      "SELECT FLOOR(ra/10) AS ra_bin, FLOOR((dec+90)/10) AS dec_bin, COUNT(*) AS n " +
        "FROM gaiadr3.gaia_source WHERE phot_g_mean_mag <= 15 GROUP BY ra_bin, dec_bin",
    );
  });
});

describe("parseGaiaGroupedCounts", () => {
  it("reads one count per tile key", () => {
    const counts = parseGaiaGroupedCounts("ra_bin,dec_bin,n\n27.0,6.0,784175\n0.0,9.0,20813\n");
    assert.equal(counts.get("270_280_-30_-20"), 784175);
    assert.equal(counts.get("0_10_0_10"), 20813);
    assert.equal(counts.size, 2);
  });

  it("adds a star on the pole to the last declination band", () => {
    const counts = parseGaiaGroupedCounts("ra_bin,dec_bin,n\n12.0,17.0,5\n12.0,18.0,1\n");
    assert.equal(counts.get("120_130_80_90"), 6);
  });

  it("returns null for anything that is not the count table", () => {
    assert.equal(parseGaiaGroupedCounts("<VOTABLE><INFO name='QUERY_STATUS' value='ERROR'/></VOTABLE>"), null);
    assert.equal(parseGaiaGroupedCounts("ra_bin,dec_bin,n\n27.0,6.0,many\n"), null);
    assert.equal(parseGaiaGroupedCounts(""), null);
  });
});

describe("parseGaiaCount", () => {
  it("reads the count", () => {
    assert.equal(parseGaiaCount("n\n784175\n"), 784175);
    assert.equal(parseGaiaCount("n\n0\n"), 0);
  });

  it("returns null for anything else", () => {
    assert.equal(parseGaiaCount("n\n"), null);
    assert.equal(parseGaiaCount("error"), null);
  });
});

describe("parseGaiaStars", () => {
  const BODY = [
    "source_id,ra,dec,phot_g_mean_mag,parallax",
    "4047809524680818432,277.7466554254939,-29.9920518745961,13.985624,0.854956375245088",
    "4095179681010333824,270.7242539972998,-20.05802483979624,14.837981,",
    "4095181708234896000,270.7799118144067,-20.012492272311544,,-0.31",
    "",
  ].join("\n");

  it("reads the stars, keeping the source id as text", () => {
    const stars = parseGaiaStars(BODY);
    assert.equal(stars.length, 3);
    assert.deepEqual(stars[0], {
      sourceId: "4047809524680818432",
      ra: 277.7466554254939,
      dec: -29.9920518745961,
      magnitude: 13.985624,
      parallax: 0.854956375245088,
    });
  });

  it("reads a missing parallax or magnitude as null", () => {
    const stars = parseGaiaStars(BODY);
    assert.equal(stars[1].parallax, null);
    assert.equal(stars[2].magnitude, null);
    assert.equal(stars[2].parallax, -0.31);
  });

  it("returns an empty list for an empty box", () => {
    assert.deepEqual(parseGaiaStars("source_id,ra,dec,phot_g_mean_mag,parallax\n"), []);
  });

  it("returns null for an answer with other columns or a broken row", () => {
    assert.equal(parseGaiaStars("# Tab Separated Table\nsource_id\tra\n"), null);
    assert.equal(parseGaiaStars("source_id,ra,dec,phot_g_mean_mag,parallax\n123,abc,1,2,3\n"), null);
    assert.equal(parseGaiaStars(""), null);
  });
});

describe("gaiaTileStrips", () => {
  it("fetches a sparse tile in one request", () => {
    assert.deepEqual(gaiaTileStrips(DENSE, 20813), [DENSE]);
    assert.deepEqual(gaiaTileStrips(DENSE, 0), [DENSE]);
  });

  it("cuts a dense tile into strips of at most a quarter of a million stars on average", () => {
    const strips = gaiaTileStrips(DENSE, 784175);
    assert.equal(strips.length, 4);
    assert.deepEqual(strips.map((s) => [s.raLo, s.raHi]), [[270, 272.5], [272.5, 275], [275, 277.5], [277.5, 280]]);
    assert.ok(strips.every((s) => s.decLo === -30 && s.decHi === -20));
  });

  it("leaves no gap and no overlap, and ends exactly on the tile edge", () => {
    const strips = gaiaTileStrips({ raLo: 350, raHi: 360, decLo: 80, decHi: 90 }, 1_700_000);
    assert.equal(strips.length, 7);
    assert.equal(strips[0].raLo, 350);
    assert.equal(strips.at(-1).raHi, 360);
    for (let i = 1; i < strips.length; i++) assert.equal(strips[i].raLo, strips[i - 1].raHi);
  });
});

describe("gaiaStarToRowValues", () => {
  it("names the row after the source id and converts the parallax", () => {
    const values = gaiaStarToRowValues({ sourceId: "42", ra: 1.5, dec: -2.5, magnitude: 12.3, parallax: 10 });
    assert.deepEqual(values.slice(0, 9), ["Gaia", "Gaia DR3 42", "Gaia DR3 42", null, "Star", 1.5, -2.5, 12.3, null]);
    assert.ok(Math.abs(values[9] - 326.156) < 0.001);
  });

  it("leaves the distance empty without a positive parallax", () => {
    assert.equal(gaiaStarToRowValues({ sourceId: "1", ra: 0, dec: 0, magnitude: 14, parallax: null })[9], null);
    assert.equal(gaiaStarToRowValues({ sourceId: "1", ra: 0, dec: 0, magnitude: 14, parallax: -0.3 })[9], null);
  });
});
