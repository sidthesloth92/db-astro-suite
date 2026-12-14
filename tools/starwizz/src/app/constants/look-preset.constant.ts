import { LookPreset } from '../models/look-preset.model';
import { Scene3dControlKey } from '../models/scene3d-settings.model';
import { ControlKey } from '../models/simulation.model';

/**
 * Scene-tab presets for 2D. "Cruise" is the app's default look, so a fresh start shows it
 * selected rather than "Custom".
 */
export const SCENE_2D_PRESETS: readonly LookPreset<ControlKey>[] = [
  { id: 'drift', label: 'Drift', glyph: 'drift', values: { zoomRate: 1, rotationRate: 0 } },
  { id: 'cruise', label: 'Cruise', glyph: 'cruise', values: { zoomRate: 3, rotationRate: 3 } },
  { id: 'warp', label: 'Warp', glyph: 'warp', values: { zoomRate: 15, rotationRate: 0 } },
  { id: 'spin', label: 'Spin', glyph: 'spin', values: { zoomRate: 4, rotationRate: 12 } },
];

/** Stars-tab presets for 2D. "Classic" is the default look. */
export const STARS_2D_PRESETS: readonly LookPreset<ControlKey>[] = [
  {
    id: 'sparse',
    label: 'Sparse',
    glyph: 'sparse',
    values: { starCount: 600, twinkleStrength: 3, baseStarSize: 8, spikeAmount: 2, colorfulStarRatio: 2 },
  },
  {
    id: 'classic',
    label: 'Classic',
    glyph: 'classic',
    values: { starCount: 1700, twinkleStrength: 6, baseStarSize: 12, spikeAmount: 7, colorfulStarRatio: 4 },
  },
  {
    id: 'dense',
    label: 'Dense',
    glyph: 'dense',
    values: { starCount: 2000, twinkleStrength: 5, baseStarSize: 6, spikeAmount: 3, colorfulStarRatio: 6 },
  },
  {
    id: 'spiky',
    label: 'Spiky',
    glyph: 'spiky',
    values: { starCount: 1200, twinkleStrength: 2, baseStarSize: 16, spikeAmount: 10, colorfulStarRatio: 3 },
  },
];

/** Scene-tab presets for 3D. "Cruise" is the default look. */
export const SCENE_3D_PRESETS: readonly LookPreset<Scene3dControlKey>[] = [
  { id: 'glide', label: 'Glide', glyph: 'drift', values: { speed: 2, rotation: 0 } },
  { id: 'cruise', label: 'Cruise', glyph: 'cruise', values: { speed: 4, rotation: 0 } },
  { id: 'hyper', label: 'Hyper', glyph: 'warp', values: { speed: 9, rotation: 0 } },
  { id: 'roll', label: 'Roll', glyph: 'spin', values: { speed: 3.5, rotation: 6 } },
];

/** Stars-tab presets for 3D. "Classic" is the default look. */
export const STARS_3D_PRESETS: readonly LookPreset<Scene3dControlKey>[] = [
  { id: 'sparse', label: 'Sparse', glyph: 'sparse', values: { starAmount: 60, starSize: 1.4, twinkle: 2 } },
  {
    id: 'classic',
    label: 'Classic',
    glyph: 'classic',
    values: { starAmount: 100, starSize: 1, twinkle: 0, spikes: 5 },
    sharpStars: true,
  },
  { id: 'dense', label: 'Dense', glyph: 'dense', values: { starAmount: 280, starSize: 0.7, twinkle: 3 } },
  {
    id: 'spiky',
    label: 'Spiky',
    glyph: 'spiky',
    values: { starAmount: 80, starSize: 1.6, spikes: 10 },
    sharpStars: true,
  },
];

/** Width of the preset preview's view box. */
export const PRESET_GLYPH_WIDTH = 64;

/** Height of the preset preview's view box. */
export const PRESET_GLYPH_HEIGHT = 38;
