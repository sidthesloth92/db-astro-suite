import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMirroredRequest } from "./mirror-fetch.util.js";
import { CatalogBuildError } from "../models/errors.model.js";

const PRIMARY = "https://primary.example/asu-tsv";
const MIRROR = "https://mirror.example/asu-tsv";

/**
 * Builds a fake transport that fails for the listed endpoints and records
 * every call it receives.
 *
 * @param {string[]} down - Endpoints that reject
 * @returns {{ calls: string[], request: (endpoint: string, options: Object) => Promise<string> }}
 */
function fakeTransport(down) {
  const calls = [];
  return {
    calls,
    request: async (endpoint, options) => {
      calls.push(endpoint);
      if (down.includes(endpoint)) throw new Error(`connect timeout ${endpoint}`);
      return `${endpoint}?source=${options.source}`;
    },
  };
}

/** Pause stub that records the requested delays instead of waiting. */
function recordingSleep() {
  const delays = [];
  return { delays, sleep: async (ms) => void delays.push(ms) };
}

describe("createMirroredRequest", () => {
  it("answers from the primary when it is up", async () => {
    const transport = fakeTransport([]);
    const get = createMirroredRequest({
      name: "VizieR",
      endpoints: [PRIMARY, MIRROR],
      request: transport.request,
    });
    assert.equal(await get({ source: "VII/294" }), `${PRIMARY}?source=VII/294`);
    assert.deepEqual(transport.calls, [PRIMARY]);
  });

  it("falls back to the mirror when the primary is down", async () => {
    const transport = fakeTransport([PRIMARY]);
    const failures = [];
    const get = createMirroredRequest({
      name: "VizieR",
      endpoints: [PRIMARY, MIRROR],
      request: transport.request,
      onFailure: (failure) => failures.push(failure),
    });
    assert.equal(await get({ source: "VII/294" }), `${MIRROR}?source=VII/294`);
    assert.deepEqual(transport.calls, [PRIMARY, MIRROR]);
    assert.equal(failures.length, 1);
    assert.equal(failures[0].endpoint, PRIMARY);
    assert.equal(failures[0].round, 1);
  });

  it("asks the mirror that answered last first on the next request", async () => {
    const transport = fakeTransport([PRIMARY]);
    const get = createMirroredRequest({
      name: "VizieR",
      endpoints: [PRIMARY, MIRROR],
      request: transport.request,
    });
    await get({ source: "a" });
    await get({ source: "b" });
    // The dead primary is paid for once, not once per request.
    assert.deepEqual(transport.calls, [PRIMARY, MIRROR, MIRROR]);
  });

  it("retries the whole list with a growing pause and then throws a typed error", async () => {
    const transport = fakeTransport([PRIMARY, MIRROR]);
    const { delays, sleep } = recordingSleep();
    const get = createMirroredRequest({
      name: "VizieR",
      endpoints: [PRIMARY, MIRROR],
      request: transport.request,
      rounds: 3,
      backoffMs: 100,
      sleep,
    });
    await assert.rejects(
      () => get({ source: "a" }),
      (err) => {
        assert.ok(err instanceof CatalogBuildError);
        assert.equal(err.source, "VizieR");
        assert.match(err.message, /every mirror failed after 3 round/);
        assert.match(err.details.cause.message, /connect timeout/);
        return true;
      },
    );
    assert.equal(transport.calls.length, 6);
    assert.deepEqual(delays, [100, 200]);
  });

  it("recovers in a later round when a mirror comes back", async () => {
    let attempts = 0;
    const { sleep } = recordingSleep();
    const get = createMirroredRequest({
      name: "SIMBAD",
      endpoints: [PRIMARY, MIRROR],
      request: async (endpoint) => {
        attempts += 1;
        if (attempts < 4) throw new Error("socket hang up");
        return endpoint;
      },
      sleep,
    });
    assert.equal(await get({}), MIRROR);
  });
});
