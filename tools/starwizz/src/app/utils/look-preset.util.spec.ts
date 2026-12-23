import { LookPreset } from '../models/look-preset.model';
import { matchingPresetId } from './look-preset.util';

type Key = 'speed' | 'size';

const PRESETS: readonly LookPreset<Key>[] = [
  { id: 'slow', label: 'Slow', glyph: 'drift', values: { speed: 1, size: 2 } },
  { id: 'fast', label: 'Fast', glyph: 'warp', values: { speed: 9 } },
];

describe('matchingPresetId', () => {
  it('should name the preset whose values all match the current settings', () => {
    const current: Record<Key, number> = { speed: 1, size: 2 };
    expect(matchingPresetId(PRESETS, (key) => current[key])).toBe('slow');
  });

  it('should ignore settings a preset leaves alone', () => {
    const current: Record<Key, number> = { speed: 9, size: 7 };
    expect(matchingPresetId(PRESETS, (key) => current[key])).toBe('fast');
  });

  it('should report no preset (Custom) once any value differs', () => {
    const current: Record<Key, number> = { speed: 1, size: 3 };
    expect(matchingPresetId(PRESETS, (key) => current[key])).toBeNull();
  });

  it('should treat values within rounding noise as equal', () => {
    const current: Record<Key, number> = { speed: 1 + 1e-9, size: 2 };
    expect(matchingPresetId(PRESETS, (key) => current[key])).toBe('slow');
  });
});
