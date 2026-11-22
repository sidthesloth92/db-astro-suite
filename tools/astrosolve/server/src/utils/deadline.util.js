/**
 * Waiting for a promise with a time limit.
 */

/**
 * What {@link settleWithin} resolves to.
 *
 * @template T
 * @typedef {{ timedOut: false, value: T } | { timedOut: true }} DeadlineResult
 */

/**
 * Waits for a promise for at most `timeoutMs`. The promise itself is not
 * cancelled: when the time runs out the caller stops waiting and whatever the
 * promise does afterwards (resolve or reject) is ignored, so a late rejection
 * never becomes an unhandled one.
 *
 * @template T
 * @param {Promise<T>} promise
 * @param {number} timeoutMs - Time limit in milliseconds
 * @returns {Promise<DeadlineResult<T>>} Rejects only when the promise rejects
 *   before the time limit
 */
export function settleWithin(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), Math.max(0, timeoutMs));
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
