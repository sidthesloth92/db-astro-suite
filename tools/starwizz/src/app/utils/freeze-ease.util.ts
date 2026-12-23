/**
 * Easing helpers that make a freeze glide to a stop (and back up to speed)
 * instead of halting on a single frame. Shared by the 2D simulator and the
 * 3D scene so both slow down on exactly the same curve.
 */

/** Smoothstep (3t² − 2t³): zero slope at both ends, so motion eases in and out. */
export function motionScaleFor(ramp: number): number {
  const t = Math.max(0, Math.min(1, ramp));
  return t * t * (3 - 2 * t);
}

/**
 * Moves the linear freeze ramp one frame toward its target: down to 0 while
 * the scene is stopping, back up to 1 otherwise. It travels at a fixed rate,
 * so a full stop (or start) always takes `easeSeconds`.
 *
 * @param ramp - Current ramp in [0, 1] (1 = full motion, 0 = stopped)
 * @param isStopping - Whether the scene is heading for a stop
 * @param dtSeconds - Frame time in seconds
 * @param easeSeconds - How long a full stop or start takes
 */
export function stepMotionRamp(
  ramp: number,
  isStopping: boolean,
  dtSeconds: number,
  easeSeconds: number,
): number {
  if (easeSeconds <= 0) return isStopping ? 0 : 1;
  const step = dtSeconds / easeSeconds;
  return Math.max(0, Math.min(1, ramp + (isStopping ? -step : step)));
}

/**
 * Progress in [0, 1] of a pass (such as the Custom Path A→B glide) that
 * cruises at a steady speed and then glides to a stop at the end. The slow-down
 * uses the same smoothstep curve as {@link motionScaleFor} over its last
 * `easeSeconds`, and the cruise is a little faster so the whole pass still
 * takes exactly `durationSeconds`.
 *
 * @param elapsedSeconds - Time since the pass started
 * @param durationSeconds - Total length of the pass
 * @param easeSeconds - Length of the closing slow-down (capped at the pass length)
 */
export function easedPassProgress(
  elapsedSeconds: number,
  durationSeconds: number,
  easeSeconds: number,
): number {
  const duration = Math.max(0.001, durationSeconds);
  const ease = Math.max(0, Math.min(easeSeconds, duration));
  if (ease === 0) return Math.min(1, Math.max(0, elapsedSeconds) / duration);

  // Covering a smoothstep slow-down takes half its time at cruise speed, so
  // cruise at 1 / (duration − ease / 2) to land on 1 exactly at `duration`.
  const speed = 1 / (duration - ease / 2);
  const cruiseSeconds = duration - ease;
  const elapsed = Math.max(0, elapsedSeconds);
  if (elapsed <= cruiseSeconds) return elapsed * speed;

  // Distance covered while slowing: speed·ease·(G(1) − G(1 − s/ease)),
  // where G(u) = u³ − u⁴/2 is the integral of the smoothstep curve.
  const remaining = 1 - Math.min(elapsed - cruiseSeconds, ease) / ease;
  const integral = 0.5 - (remaining ** 3 - remaining ** 4 / 2);
  return Math.min(1, cruiseSeconds * speed + speed * ease * integral);
}
