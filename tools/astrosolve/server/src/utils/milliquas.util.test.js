import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { milliquasLineToRow } from "./milliquas.util.js";

describe("milliquasLineToRow", () => {
  it("maps a quasar with its R magnitude, redshift and light-travel distance", () => {
    const row = milliquasLineToRow(
      "000.000628600\t+35.517843900\tSDSS J000000.15+353104.2 \t17.93\t 0.845",
    );
    assert.equal(row.catalog, "MILLIQUAS");
    assert.equal(row.type, "QSO");
    assert.equal(row.name, "SDSS J000000.15+353104.2");
    assert.equal(row.entryId, "SDSS J000000.15+353104.2");
    assert.equal(row.ra, 0.0006286);
    assert.equal(row.dec, 35.5178439);
    assert.equal(row.magnitude, 17.93);
    assert.equal(row.magBand, "R");
    assert.equal(row.redshift, 0.845);
    assert.equal(row.distanceMethod, "redshift");
    // z = 0.845: about 7.1 billion years of light travel.
    assert.ok(Math.abs(row.distanceLy - 7.1e9) < 0.1e9, `distance ${row.distanceLy}`);
  });

  it("reads a southern declination", () => {
    const row = milliquasLineToRow("000.000657500\t-20.074344000\tUVQSJ000000.15-200427.7  \t17.90\t 0.291");
    assert.equal(row.dec, -20.074344);
    assert.equal(row.name, "UVQSJ000000.15-200427.7");
  });

  it("keeps a quasar without a redshift, with no distance and no method", () => {
    const row = milliquasLineToRow("010.5\t+41.2\tQSO B0039+4056\t19.20\t      ");
    assert.equal(row.redshift, null);
    assert.equal(row.distanceLy, null);
    assert.equal(row.distanceMethod, null);
    assert.equal(row.magnitude, 19.2);
  });

  it("gives no distance for a zero or negative redshift but keeps the value", () => {
    for (const z of ["0.000", "-0.001"]) {
      const row = milliquasLineToRow(`010.5\t+41.2\tNearby AGN\t12.00\t${z}`);
      assert.equal(row.redshift, Number(z));
      assert.equal(row.distanceLy, null);
      assert.equal(row.distanceMethod, null);
    }
  });

  it("has no band when there is no magnitude", () => {
    const row = milliquasLineToRow("010.5\t+41.2\tDark quasar\t     \t 2.100");
    assert.equal(row.magnitude, null);
    assert.equal(row.magBand, null);
    assert.equal(row.distanceMethod, "redshift");
  });

  it("copes with a line that stops after the name", () => {
    const row = milliquasLineToRow("010.5\t+41.2\tShort line");
    assert.equal(row.name, "Short line");
    assert.equal(row.magnitude, null);
    assert.equal(row.redshift, null);
  });

  it("drops the header, unit and malformed lines", () => {
    assert.equal(milliquasLineToRow("_RAJ2000\t_DEJ2000\tName\tRmag\tz"), null);
    assert.equal(milliquasLineToRow("deg\tdeg\t \tmag\t"), null);
    assert.equal(milliquasLineToRow("010.5\t+41.2\t   \t19.2\t1.0"), null);
    assert.equal(milliquasLineToRow(""), null);
  });
});
