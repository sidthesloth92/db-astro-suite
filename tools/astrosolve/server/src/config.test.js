import { describe, it } from "node:test";
import assert from "node:assert/strict";

/** Environment variables of the settings under test. */
const VARIABLES = Object.freeze([
  "ASTROSOLVE_UPLOAD_MAX_BYTES",
  "ASTROSOLVE_MEASURE_ENABLED",
  "ASTROSOLVE_MEASURE_TIMEOUT_MS",
]);

/**
 * Loads the configuration as the server would read it at startup with the
 * given environment. The configuration is read once, when its module is first
 * evaluated, so each environment is imported under its own query string to
 * get a fresh copy; this is the one place where the import cannot be at the
 * top of the file. The variables of the process are put back afterwards.
 *
 * @param {Object<string, string>} [env] - Values of the variables under test; the others are unset
 * @returns {Promise<Readonly<Object<string, unknown>>>} The frozen configuration object
 */
async function loadConfig(env = {}) {
  const saved = VARIABLES.map((name) => [name, process.env[name]]);
  for (const name of VARIABLES) delete process.env[name];
  Object.assign(process.env, env);
  try {
    const loaded = await import(`./config.js?env=${encodeURIComponent(JSON.stringify(env))}`);
    return loaded.default;
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

describe("config.uploadMaxBytes", () => {
  it("defaults to 25 MB", async () => {
    const config = await loadConfig();
    assert.equal(config.uploadMaxBytes, 25 * 1024 * 1024);
  });

  it("takes the value of ASTROSOLVE_UPLOAD_MAX_BYTES", async () => {
    const config = await loadConfig({ ASTROSOLVE_UPLOAD_MAX_BYTES: "5242880" });
    assert.equal(config.uploadMaxBytes, 5 * 1024 * 1024);
  });

  it("keeps the default when the variable is not a positive number", async () => {
    for (const value of ["", "abc", "0", "-1"]) {
      const config = await loadConfig({ ASTROSOLVE_UPLOAD_MAX_BYTES: value });
      assert.equal(config.uploadMaxBytes, 25 * 1024 * 1024, JSON.stringify(value));
    }
  });
});

describe("config.measureEnabled", () => {
  it("is on by default", async () => {
    const config = await loadConfig();
    assert.equal(config.measureEnabled, true);
  });

  it("is switched off by ASTROSOLVE_MEASURE_ENABLED=false", async () => {
    const config = await loadConfig({ ASTROSOLVE_MEASURE_ENABLED: "false" });
    assert.equal(config.measureEnabled, false);
  });

  it("stays on for any other value", async () => {
    for (const value of ["true", "", "0", "no"]) {
      const config = await loadConfig({ ASTROSOLVE_MEASURE_ENABLED: value });
      assert.equal(config.measureEnabled, true, JSON.stringify(value));
    }
  });
});

describe("config.measureTimeoutMs", () => {
  it("defaults to 5 seconds", async () => {
    const config = await loadConfig();
    assert.equal(config.measureTimeoutMs, 5_000);
  });

  it("takes the value of ASTROSOLVE_MEASURE_TIMEOUT_MS", async () => {
    const config = await loadConfig({ ASTROSOLVE_MEASURE_TIMEOUT_MS: "1500" });
    assert.equal(config.measureTimeoutMs, 1_500);
  });

  it("keeps the default when the variable is not a positive number", async () => {
    for (const value of ["", "soon", "0", "-250"]) {
      const config = await loadConfig({ ASTROSOLVE_MEASURE_TIMEOUT_MS: value });
      assert.equal(config.measureTimeoutMs, 5_000, JSON.stringify(value));
    }
  });
});
