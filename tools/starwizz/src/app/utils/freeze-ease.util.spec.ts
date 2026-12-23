import { easedPassProgress, motionScaleFor, stepMotionRamp } from './freeze-ease.util';

describe('motionScaleFor', () => {
  it('should be stopped at 0, full speed at 1 and halfway at 0.5', () => {
    expect(motionScaleFor(0)).toBe(0);
    expect(motionScaleFor(1)).toBe(1);
    expect(motionScaleFor(0.5)).toBeCloseTo(0.5, 10);
  });

  it('should ease gently near both ends rather than change speed abruptly', () => {
    // Smoothstep is flat at the ends: a tiny ramp step barely changes the speed.
    expect(motionScaleFor(0.05)).toBeLessThan(0.01);
    expect(motionScaleFor(0.95)).toBeGreaterThan(0.99);
  });

  it('should clamp ramps outside 0..1', () => {
    expect(motionScaleFor(-2)).toBe(0);
    expect(motionScaleFor(3)).toBe(1);
  });
});

describe('stepMotionRamp', () => {
  it('should take exactly the ease time to glide from full speed to a stop', () => {
    let ramp = 1;
    for (let frame = 0; frame < 60; frame++) ramp = stepMotionRamp(ramp, true, 1 / 60, 1);
    expect(ramp).toBeCloseTo(0, 10);
  });

  it('should be halfway after half the ease time', () => {
    let ramp = 1;
    for (let frame = 0; frame < 30; frame++) ramp = stepMotionRamp(ramp, true, 1 / 60, 1);
    expect(ramp).toBeCloseTo(0.5, 10);
  });

  it('should come back up to speed once the scene is no longer stopping', () => {
    expect(stepMotionRamp(0, false, 0.25, 1)).toBeCloseTo(0.25, 10);
    expect(stepMotionRamp(0.9, false, 0.5, 1)).toBe(1);
    expect(stepMotionRamp(0.1, true, 0.5, 1)).toBe(0);
  });

  it('should stop or start at once when there is no ease time', () => {
    expect(stepMotionRamp(1, true, 0.01, 0)).toBe(0);
    expect(stepMotionRamp(0, false, 0.01, 0)).toBe(1);
  });
});

describe('easedPassProgress', () => {
  it('should start at 0 and land exactly on 1 at the pass duration', () => {
    expect(easedPassProgress(0, 8, 1)).toBe(0);
    expect(easedPassProgress(8, 8, 1)).toBeCloseTo(1, 10);
    expect(easedPassProgress(12, 8, 1)).toBe(1);
  });

  it('should only ever move forward', () => {
    let previous = 0;
    for (let t = 0; t <= 8; t += 0.05) {
      const progress = easedPassProgress(t, 8, 1);
      expect(progress).toBeGreaterThanOrEqual(previous - 1e-12);
      previous = progress;
    }
  });

  it('should keep the same speed into the slow-down, with no jolt', () => {
    const speedAt = (t: number) => (easedPassProgress(t + 1e-4, 8, 1) - easedPassProgress(t, 8, 1)) / 1e-4;
    const cruise = speedAt(6.5);
    expect(speedAt(7 + 1e-4)).toBeCloseTo(cruise, 3);
  });

  it('should be coming to rest at the very end', () => {
    const speedAt = (t: number) => (easedPassProgress(t, 8, 1) - easedPassProgress(t - 1e-3, 8, 1)) / 1e-3;
    expect(speedAt(8)).toBeLessThan(speedAt(6.5) * 0.01);
  });

  it('should be a plain steady pass when there is no slow-down', () => {
    expect(easedPassProgress(2, 8, 0)).toBeCloseTo(0.25, 10);
  });

  it('should cap the slow-down at the pass length', () => {
    // The whole 2 s pass is one slow-down, and it still lands on 1 at 2 s.
    expect(easedPassProgress(2, 2, 5)).toBeCloseTo(1, 10);
    expect(easedPassProgress(1, 2, 5)).toBeGreaterThan(0.5);
  });
});
