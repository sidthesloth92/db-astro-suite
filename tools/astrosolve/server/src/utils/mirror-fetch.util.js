import { CatalogBuildError } from "../models/errors.model.js";
import {
  MIRROR_FETCH_BACKOFF_MS,
  MIRROR_FETCH_ROUNDS,
} from "../constants/catalog-build.constants.js";

/**
 * @callback MirrorRequest
 * @param {string} endpoint - The mirror URL to call
 * @param {Object} options - Request options, passed through untouched
 * @returns {Promise<*>} The response of that mirror
 */

/**
 * @callback MirrorFailureListener
 * @param {{ endpoint: string, round: number, error: Error }} failure
 * @returns {void}
 */

/**
 * Resolves after the given number of milliseconds.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Builds a request function that tries a list of mirror endpoints until one
 * answers. Each round tries every endpoint once, starting with the one that
 * answered last (the first in the list until one has), so a dead primary is
 * paid for once per run instead of once per request. Rounds are separated by a
 * linear backoff. When every endpoint fails in every round the returned
 * function throws a {@link CatalogBuildError} whose `cause` is the last error.
 *
 * The transport is injected, so the retry policy is testable without a
 * network and the same policy serves VizieR and SIMBAD.
 *
 * @param {Object} params
 * @param {string} params.name - Service name used in the error (for example "VizieR")
 * @param {readonly string[]} params.endpoints - Mirror URLs, primary first
 * @param {MirrorRequest} params.request - Performs one request against one endpoint
 * @param {number} [params.rounds] - How many times the whole list is tried
 * @param {number} [params.backoffMs] - Pause before round n + 1, multiplied by n
 * @param {(ms: number) => Promise<void>} [params.sleep] - Pause implementation
 * @param {MirrorFailureListener} [params.onFailure] - Called for every failed attempt
 * @returns {(options: Object) => Promise<*>} Request function with mirror fallback
 */
export function createMirroredRequest({
  name,
  endpoints,
  request,
  rounds = MIRROR_FETCH_ROUNDS,
  backoffMs = MIRROR_FETCH_BACKOFF_MS,
  sleep = wait,
  onFailure = () => {},
}) {
  let preferred = 0;

  return async function mirroredRequest(options) {
    let lastError = null;
    for (let round = 1; round <= rounds; round++) {
      const order = [
        preferred,
        ...endpoints.map((_, index) => index).filter((index) => index !== preferred),
      ];
      for (const index of order) {
        const endpoint = endpoints[index];
        try {
          const response = await request(endpoint, options);
          preferred = index;
          return response;
        } catch (error) {
          lastError = error;
          onFailure({ endpoint, round, error });
        }
      }
      if (round < rounds) await sleep(round * backoffMs);
    }
    throw new CatalogBuildError(
      name,
      `${name}: every mirror failed after ${rounds} round(s). Last error: ${lastError?.message ?? "none"}`,
      { endpoints: [...endpoints], cause: lastError },
    );
  };
}
