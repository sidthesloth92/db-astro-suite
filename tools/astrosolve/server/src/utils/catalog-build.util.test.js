import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import {
  resolveCatalogBuildConfig,
  minimumRowsFor,
  assertMinimumRows,
  missingColumns,
} from "./catalog-build.util.js";
import { CatalogBuildError } from "../models/errors.model.js";

const SERVER_ROOT = path.resolve("/srv/astrosolve");

describe("resolveCatalogBuildConfig", () => {
  it("defaults to the working catalogue and the cache beside it", () => {
    const config = resolveCatalogBuildConfig({ env: {}, argv: [], serverRoot: SERVER_ROOT });
    assert.equal(config.dbPath, path.join(SERVER_ROOT, "data/local-catalog/celestial.sqlite"));
    assert.equal(config.cacheDir, path.join(SERVER_ROOT, "data/local-catalog/cache"));
    assert.equal(config.rebuild, false);
  });

  it("takes the database path from LOCAL_CATALOG_DB and the cache from CATALOG_CACHE_DIR", () => {
    const config = resolveCatalogBuildConfig({
      env: { LOCAL_CATALOG_DB: "/tmp/clone.sqlite", CATALOG_CACHE_DIR: "/tmp/cache" },
      argv: [],
      serverRoot: SERVER_ROOT,
    });
    assert.equal(config.dbPath, path.resolve("/tmp/clone.sqlite"));
    assert.equal(config.cacheDir, path.resolve("/tmp/cache"));
  });

  it("resolves a relative override against the working directory", () => {
    const config = resolveCatalogBuildConfig({
      env: { LOCAL_CATALOG_DB: "tmp/clone.sqlite" },
      argv: [],
      serverRoot: SERVER_ROOT,
    });
    assert.equal(config.dbPath, path.resolve("tmp/clone.sqlite"));
  });

  it("asks for a rebuild on --rebuild or REBUILD=1", () => {
    const base = { serverRoot: SERVER_ROOT };
    assert.equal(resolveCatalogBuildConfig({ ...base, env: {}, argv: ["--rebuild"] }).rebuild, true);
    assert.equal(resolveCatalogBuildConfig({ ...base, env: { REBUILD: "1" }, argv: [] }).rebuild, true);
    assert.equal(resolveCatalogBuildConfig({ ...base, env: { REBUILD: "0" }, argv: [] }).rebuild, false);
  });

  it("returns a frozen object", () => {
    const config = resolveCatalogBuildConfig({ env: {}, argv: [], serverRoot: SERVER_ROOT });
    assert.ok(Object.isFrozen(config));
  });
});

describe("minimumRowsFor", () => {
  it("returns the constant of a listed source", () => {
    assert.equal(minimumRowsFor("openngc"), 13_000);
    assert.equal(minimumRowsFor("hyperleda_v3"), 3_300_000);
    assert.equal(minimumRowsFor("milliquas_v2"), 900_000);
  });

  it("asks an unlisted source for one row", () => {
    assert.equal(minimumRowsFor("simbad_distances"), 1);
  });
});

describe("assertMinimumRows", () => {
  it("passes a source that reaches its minimum", () => {
    assert.doesNotThrow(() => assertMinimumRows("milliquas_v2", 1_021_800));
    assert.doesNotThrow(() => assertMinimumRows("milliquas_v2", 900_000));
  });

  it("fails a short source with a typed error naming the source", () => {
    assert.throws(
      () => assertMinimumRows("milliquas_v2", 12),
      (err) => {
        assert.ok(err instanceof CatalogBuildError);
        assert.equal(err.source, "milliquas_v2");
        assert.deepEqual(err.details, { rows: 12, minRows: 900_000 });
        assert.match(err.message, /12 rows, fewer than its minimum of 900000/);
        return true;
      },
    );
  });

  it("uses the minimum it is given over the constant", () => {
    assert.doesNotThrow(() => assertMinimumRows("hyperleda_v3", 40_000, 40_000));
    assert.throws(() => assertMinimumRows("hyperleda_v3", 39_999, 40_000), CatalogBuildError);
  });
});

describe("missingColumns", () => {
  it("lists only the columns the table lacks, in the wanted order", () => {
    const wanted = [{ name: "altName" }, { name: "magBand" }, { name: "flags" }];
    assert.deepEqual(missingColumns(["id", "name", "magBand"], wanted), [
      { name: "altName" },
      { name: "flags" },
    ]);
  });

  it("returns nothing when the table is already up to date", () => {
    assert.deepEqual(missingColumns(["altName"], [{ name: "altName" }]), []);
  });
});
