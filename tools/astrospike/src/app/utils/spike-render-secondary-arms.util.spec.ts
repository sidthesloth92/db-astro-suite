import { DEFAULT_HALO_PROFILE, SPIKE_PRESETS } from '../constants/spike-presets.constants';
import { DetectedStar } from '../models/detected-star.model';
import { SecondaryArms, SpikePreset } from '../models/spike-preset.model';
import { SpikeRenderParams } from '../models/spike-render-params.model';
import { renderSpikes } from './spike-render.util';

const CANVAS_SIZE = 200;
const CENTER = 100;

/** A JWST-like pair: two arms a quarter turn from the first main arm. */
const PAIR: SecondaryArms = {
  count: 2,
  angleOffsetDeg: 90,
  lengthRatio: 0.4,
  intensityRatio: 0.75,
  thicknessRatio: 0.8,
};

/**
 * A six-arm test preset standing on a vertical arm. On the 200 px canvas a
 * reference star's main arms are 80 px long and 4 px thick, so its secondary
 * arms reach 32 px. The core glow is off, so nothing but arms lights the
 * frame away from the very centre.
 */
function makePreset(secondaryArms: SecondaryArms | null = PAIR): SpikePreset {
  return {
    id: 'jwst',
    label: 'Test',
    description: 'Test preset',
    spikeCount: 6,
    lengthScale: 0.4,
    intensityScale: 1,
    thicknessRatio: 0.05,
    falloffGamma: 1,
    glowRadiusRatio: 2,
    glowIntensity: 0,
    rotationOffsetDeg: 90,
    haloProfile: DEFAULT_HALO_PROFILE,
    ...(secondaryArms === null ? {} : { secondaryArms }),
  };
}

/** A white reference star at the canvas centre. */
function makeStar(): DetectedStar {
  return {
    id: 0,
    x: CENTER,
    y: CENTER,
    flux: 100,
    peak: 1,
    area: 5,
    elongation: 1,
    color: { r: 255, g: 255, b: 255 },
    haloColor: { r: 255, g: 255, b: 255 },
  };
}

/** Render params for the single reference star, with selective overrides. */
function makeParams(overrides: Partial<SpikeRenderParams> = {}): SpikeRenderParams {
  return {
    stars: [makeStar()],
    fluxRef: 100,
    forcedStarIds: new Set<number>(),
    adjustments: new Map(),
    offsetX: 0,
    offsetY: 0,
    preset: makePreset(),
    spikeCount: 6,
    lengthFactor: 1,
    intensityFactor: 1,
    rotationDeg: 0,
    glowFactor: 0,
    mistFactor: 0,
    chromaFactor: 0,
    imageMaxDimension: CANVAS_SIZE,
    scale: 1,
    ...overrides,
  };
}

/** Renders the params onto a fresh black canvas. */
function render(params: SpikeRenderParams): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('2D context unavailable in test');
  }
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  renderSpikes(ctx, params, new Map());
  return ctx;
}

/** Summed RGB at `radius` px from the centre along `angleDeg` (y pointing down). */
function brightnessAtAngle(ctx: CanvasRenderingContext2D, angleDeg: number, radius: number): number {
  const rad = (angleDeg * Math.PI) / 180;
  const x = Math.round(CENTER + Math.cos(rad) * radius);
  const y = Math.round(CENTER + Math.sin(rad) * radius);
  const d = ctx.getImageData(x, y, 1, 1).data;
  return d[0] + d[1] + d[2];
}

describe('renderSpikes secondary arms', () => {
  it('should draw the pair a quarter turn from the first main arm, where no main arm runs', () => {
    const withPair = render(makeParams());
    const withoutPair = render(makeParams({ preset: makePreset(null) }));

    for (const angle of [0, 180]) {
      expect(brightnessAtAngle(withoutPair, angle, 15)).withContext(`${angle} without`).toBe(0);
      expect(brightnessAtAngle(withPair, angle, 15)).withContext(`${angle} with`).toBeGreaterThan(50);
    }
  });

  it('should keep the pair shorter than the main arms', () => {
    const ctx = render(makeParams());
    // Main arms reach 80 px, the pair 0.4 of that.
    expect(brightnessAtAngle(ctx, 90, 50)).toBeGreaterThan(0);
    expect(brightnessAtAngle(ctx, 0, 50)).toBe(0);
    expect(brightnessAtAngle(ctx, 0, 36)).toBe(0);
  });

  it('should dim the pair by its intensity ratio', () => {
    const bright = render(makeParams({ preset: makePreset({ ...PAIR, intensityRatio: 0.9 }) }));
    const dim = render(makeParams({ preset: makePreset({ ...PAIR, intensityRatio: 0.3 }) }));
    expect(brightnessAtAngle(bright, 0, 15)).toBeGreaterThan(brightnessAtAngle(dim, 0, 15) + 30);
  });

  it('should turn the pair with the rest of the pattern', () => {
    const turned = render(makeParams({ rotationDeg: 30 }));
    const turnedWithout = render(makeParams({ rotationDeg: 30, preset: makePreset(null) }));
    // A 30 degree turn moves the pair from 0 and 180 to 30 and 210.
    expect(brightnessAtAngle(turnedWithout, 30, 15)).toBe(0);
    expect(brightnessAtAngle(turned, 30, 15)).toBeGreaterThan(50);
    expect(brightnessAtAngle(turned, 210, 15)).toBeGreaterThan(50);
  });

  it('should draw nothing extra once the arm count is switched away from the preset\'s own', () => {
    const params = { spikeCount: 4 as const };
    const withPair = render(makeParams({ ...params }));
    const withoutPair = render(makeParams({ ...params, preset: makePreset(null) }));
    const a = withPair.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    const b = withoutPair.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    expect(a).toEqual(b);
  });

  it('should draw no pair when Length is zero', () => {
    const ctx = render(makeParams({ lengthFactor: 0 }));
    expect(brightnessAtAngle(ctx, 0, 10)).toBe(0);
    expect(brightnessAtAngle(ctx, 180, 10)).toBe(0);
  });

  describe('the JWST preset', () => {
    const jwst = SPIKE_PRESETS.jwst;

    it('should carry a pair that sits midway between two of its six main arms', () => {
      const pair = jwst.secondaryArms;
      expect(pair?.count).toBe(2);
      expect(jwst.spikeCount).toBe(6);
      // Main arms are 60 degrees apart, so midway is 30 past any of them.
      expect((pair?.angleOffsetDeg ?? 0) % 60).toBe(30);
    });

    it('should give a star its short horizontal pair', () => {
      // On a 600 px image the main arms reach 96 px and the pair about 38 px,
      // while the core glow ends near 10 px.
      const sized = { imageMaxDimension: 600 };
      const real = render(makeParams({ ...sized, preset: jwst }));
      const withoutPair = render(
        makeParams({ ...sized, preset: { ...jwst, secondaryArms: undefined } }),
      );
      for (const angle of [0, 180]) {
        expect(brightnessAtAngle(withoutPair, angle, 20)).withContext(`${angle} without`).toBe(0);
        expect(brightnessAtAngle(real, angle, 20)).withContext(`${angle} with`).toBeGreaterThan(0);
      }
      expect(brightnessAtAngle(real, 0, 45)).toBe(0);
    });

    it('should leave the other built-in presets without secondary arms', () => {
      expect(SPIKE_PRESETS.subtle.secondaryArms).toBeUndefined();
      expect(SPIKE_PRESETS.classic.secondaryArms).toBeUndefined();
      expect(SPIKE_PRESETS.diffusion.secondaryArms).toBeUndefined();
    });
  });
});
