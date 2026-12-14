import { PRESET_GLYPH_HEIGHT, PRESET_GLYPH_WIDTH } from '../constants/look-preset.constant';
import { LookPresetGlyph } from '../models/look-preset.model';
import { PresetGlyphShape } from '../models/preset-glyph.model';
import { seededRandom } from './seeded-random.util';

/** Seed per preview, so each card always draws the same stars. */
const GLYPH_SEEDS: Record<LookPresetGlyph, number> = {
  drift: 11,
  cruise: 23,
  warp: 37,
  spin: 41,
  sparse: 53,
  classic: 67,
  dense: 79,
  spiky: 83,
};

/**
 * The shapes of a preset card's little preview, in a 64 × 38 view box: radiating streaks for
 * the motion presets (longer for Warp), swirl arcs for Spin, and a star scatter for the rest,
 * with more or bigger stars to match the look.
 */
export function buildPresetGlyph(kind: LookPresetGlyph): PresetGlyphShape[] {
  const random = seededRandom(GLYPH_SEEDS[kind]);
  const cx = PRESET_GLYPH_WIDTH / 2;
  const cy = PRESET_GLYPH_HEIGHT / 2;
  const shapes: PresetGlyphShape[] = [];

  if (kind === 'warp' || kind === 'cruise') {
    for (let i = 0; i < 14; i++) {
      const angle = random() * Math.PI * 2;
      const inner = 4 + random() * 6;
      const length = kind === 'warp' ? 10 + random() * 10 : 3 + random() * 3;
      shapes.push({
        kind: 'line',
        x1: cx + Math.cos(angle) * inner,
        y1: cy + Math.sin(angle) * inner,
        x2: cx + Math.cos(angle) * (inner + length),
        y2: cy + Math.sin(angle) * (inner + length),
        opacity: 0.4 + random() * 0.5,
      });
    }
    return shapes;
  }

  if (kind === 'spin') {
    for (let i = 0; i < 4; i++) {
      const radius = 6 + i * 4;
      const d =
        `M${cx + radius} ${cy} A${radius} ${radius * 0.7} 0 0 1 ` +
        `${cx - radius * 0.4} ${cy + radius * 0.55}`;
      shapes.push({ kind: 'arc', d, opacity: 0.25 + i * 0.12 });
    }
    for (let i = 0; i < 8; i++) {
      shapes.push(dot(random() * PRESET_GLYPH_WIDTH, random() * PRESET_GLYPH_HEIGHT, 0.7, 0.6));
    }
    return shapes;
  }

  const count = kind === 'dense' ? 40 : kind === 'sparse' ? 9 : 18;
  for (let i = 0; i < count; i++) {
    const r = kind === 'spiky' ? 0.6 + random() * 1.2 : 0.4 + random() * 0.9;
    shapes.push({
      kind: 'dot',
      x: random() * PRESET_GLYPH_WIDTH,
      y: random() * PRESET_GLYPH_HEIGHT,
      r,
      opacity: 0.5 + random() * 0.5,
      isTinted: random() < 0.2,
      hasSpikes: kind === 'spiky' && r > 1.1,
    });
  }
  if (kind === 'drift') {
    for (let i = 0; i < 6; i++) {
      const x = random() * (PRESET_GLYPH_WIDTH - 4);
      const y = random() * (PRESET_GLYPH_HEIGHT - 4);
      shapes.push({ kind: 'line', x1: x, y1: y, x2: x + 2, y2: y + 0.6, opacity: 0.6 });
    }
  }
  return shapes;
}

/** A plain white star. */
function dot(x: number, y: number, r: number, opacity: number): PresetGlyphShape {
  return { kind: 'dot', x, y, r, opacity, isTinted: false, hasSpikes: false };
}
