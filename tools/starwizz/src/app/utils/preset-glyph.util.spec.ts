import { PRESET_GLYPH_HEIGHT, PRESET_GLYPH_WIDTH } from '../constants/look-preset.constant';
import { LookPresetGlyph } from '../models/look-preset.model';
import { PresetGlyphShape } from '../models/preset-glyph.model';
import { buildPresetGlyph } from './preset-glyph.util';

const count = (shapes: PresetGlyphShape[], kind: PresetGlyphShape['kind']) =>
  shapes.filter((shape) => shape.kind === kind).length;

describe('buildPresetGlyph', () => {
  it('should draw the same preview every time for a preset', () => {
    expect(buildPresetGlyph('dense')).toEqual(buildPresetGlyph('dense'));
  });

  it('should draw radiating streaks for the motion presets, longer for Warp', () => {
    const length = (shapes: PresetGlyphShape[]) =>
      shapes.reduce(
        (sum, s) => (s.kind === 'line' ? sum + Math.hypot(s.x2 - s.x1, s.y2 - s.y1) : sum),
        0,
      );
    const warp = buildPresetGlyph('warp');
    const cruise = buildPresetGlyph('cruise');
    expect(count(warp, 'line')).toBeGreaterThan(0);
    expect(count(warp, 'dot')).toBe(0);
    expect(length(warp)).toBeGreaterThan(length(cruise));
  });

  it('should draw more stars for Dense than Classic, and more for Classic than Sparse', () => {
    expect(count(buildPresetGlyph('dense'), 'dot')).toBeGreaterThan(count(buildPresetGlyph('classic'), 'dot'));
    expect(count(buildPresetGlyph('classic'), 'dot')).toBeGreaterThan(count(buildPresetGlyph('sparse'), 'dot'));
  });

  it('should give spikes only to stars in the Spiky preview', () => {
    const spiked = (kind: LookPresetGlyph) =>
      buildPresetGlyph(kind).filter((s) => s.kind === 'dot' && s.hasSpikes).length;
    expect(spiked('spiky')).toBeGreaterThan(0);
    expect(spiked('classic')).toBe(0);
  });

  it('should keep every star inside the preview', () => {
    for (const kind of ['drift', 'sparse', 'classic', 'dense', 'spiky'] as const) {
      for (const shape of buildPresetGlyph(kind)) {
        if (shape.kind !== 'dot') continue;
        expect(shape.x).toBeGreaterThanOrEqual(0);
        expect(shape.x).toBeLessThanOrEqual(PRESET_GLYPH_WIDTH);
        expect(shape.y).toBeGreaterThanOrEqual(0);
        expect(shape.y).toBeLessThanOrEqual(PRESET_GLYPH_HEIGHT);
      }
    }
  });
});
