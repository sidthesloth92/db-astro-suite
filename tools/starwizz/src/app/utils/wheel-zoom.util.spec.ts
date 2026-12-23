import { WHEEL_ZOOM_MAX_STEP } from '../constants/simulation.constant';
import { wheelZoomFactor } from './wheel-zoom.util';

const wheel = (deltaY: number, patch: Partial<Pick<WheelEvent, 'deltaMode' | 'ctrlKey'>> = {}) => ({
  deltaY,
  deltaMode: 0,
  ctrlKey: false,
  ...patch,
});

describe('wheelZoomFactor', () => {
  it('should zoom in on scroll up and out on scroll down', () => {
    expect(wheelZoomFactor(wheel(-100))).toBeGreaterThan(1);
    expect(wheelZoomFactor(wheel(100))).toBeLessThan(1);
    expect(wheelZoomFactor(wheel(0))).toBe(1);
  });

  it('should zoom about 5% for one mouse-wheel notch', () => {
    expect(wheelZoomFactor(wheel(-100))).toBeCloseTo(1.05, 2);
  });

  it('should zoom a trackpad swipe of many small events gently, not to full zoom', () => {
    let scale = 1;
    for (let i = 0; i < 40; i++) scale *= wheelZoomFactor(wheel(-8));
    expect(scale).toBeLessThan(1.3);
    expect(scale).toBeGreaterThan(1.1);
  });

  it('should zoom further for a longer scroll', () => {
    expect(wheelZoomFactor(wheel(-150))).toBeGreaterThan(wheelZoomFactor(wheel(-50)));
  });

  it('should cap a fast flick at one 10% step', () => {
    expect(wheelZoomFactor(wheel(-5000))).toBeCloseTo(Math.exp(WHEEL_ZOOM_MAX_STEP), 10);
    expect(wheelZoomFactor(wheel(5000))).toBeCloseTo(Math.exp(-WHEEL_ZOOM_MAX_STEP), 10);
  });

  it('should treat a trackpad pinch (small deltas) as a quicker zoom than scrolling', () => {
    expect(wheelZoomFactor(wheel(-3, { ctrlKey: true }))).toBeGreaterThan(wheelZoomFactor(wheel(-3)));
  });

  it('should convert line and page wheel units to pixels', () => {
    expect(wheelZoomFactor(wheel(-1, { deltaMode: 1 }))).toBeCloseTo(wheelZoomFactor(wheel(-16)), 10);
    expect(wheelZoomFactor(wheel(-0.1, { deltaMode: 2 }))).toBeCloseTo(wheelZoomFactor(wheel(-40)), 10);
  });
});
