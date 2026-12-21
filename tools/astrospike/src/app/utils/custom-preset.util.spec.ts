import {
  CUSTOM_PRESET_LIMIT,
  CUSTOM_PRESET_NAME_MAX_LENGTH,
} from '../constants/custom-preset.constants';
import { EditorLook } from '../models/editor-look.model';
import {
  newCustomPresetId,
  normalizePresetName,
  parseStoredJson,
  sanitizeCustomPresets,
  suggestCopyName,
} from './custom-preset.util';
import { defaultLook } from './editor-look.util';

/** A valid stored look that differs from the defaults. */
function look(): EditorLook {
  return { ...defaultLook(), presetId: 'jwst', spikeCount: 6, customPresetId: null };
}

/** A valid stored preset entry. */
function entry(id: string, name = `Preset ${id}`): Record<string, unknown> {
  return { id, name, look: look() };
}

describe('custom-preset.util', () => {
  describe('parseStoredJson', () => {
    it('should read nothing stored as undefined', () => {
      expect(parseStoredJson(null)).toBeUndefined();
    });

    it('should read text that is not JSON as undefined instead of throwing', () => {
      expect(parseStoredJson('{not json')).toBeUndefined();
      expect(parseStoredJson('')).toBeUndefined();
    });

    it('should parse stored JSON', () => {
      expect(parseStoredJson('[{"id":"a"}]')).toEqual([{ id: 'a' }]);
      expect(parseStoredJson('null')).toBeNull();
      expect(parseStoredJson('"text"')).toBe('text');
    });
  });

  describe('sanitizeCustomPresets', () => {
    it('should read anything but a list as no presets', () => {
      for (const raw of [undefined, null, 'presets', { 0: entry('a') }]) {
        expect(sanitizeCustomPresets(raw)).toEqual([]);
      }
    });

    it('should keep valid presets in order and tie each look to its preset', () => {
      const presets = sanitizeCustomPresets([entry('a', 'Wide field'), entry('b', 'Soft')]);
      expect(presets).toEqual([
        { id: 'a', name: 'Wide field', look: { ...look(), customPresetId: 'a' } },
        { id: 'b', name: 'Soft', look: { ...look(), customPresetId: 'b' } },
      ]);
    });

    it('should replace a stored look\'s own custom preset id with the preset\'s id', () => {
      const raw = [{ ...entry('a'), look: { ...look(), customPresetId: 'someone-else' } }];
      expect(sanitizeCustomPresets(raw)[0].look.customPresetId).toBe('a');
    });

    it('should drop damaged entries one by one and keep the rest', () => {
      const raw = [
        'not a preset',
        null,
        { name: 'No id', look: look() },
        { ...entry('a'), id: '' },
        { ...entry('a'), id: 7 },
        { ...entry('b'), name: '   ' },
        { ...entry('c'), name: 42 },
        { ...entry('d'), look: { ...look(), presetId: 'hubble' } },
        { ...entry('e'), look: undefined },
        entry('keep'),
      ];
      expect(sanitizeCustomPresets(raw).map((preset) => preset.id)).toEqual(['keep']);
    });

    it('should keep only the first of two presets sharing an id', () => {
      const presets = sanitizeCustomPresets([entry('a', 'First'), entry('a', 'Second')]);
      expect(presets.map((preset) => preset.name)).toEqual(['First']);
    });

    it('should tidy stored names', () => {
      const raw = [entry('a', '  Soft \t  Newtonian  '), entry('b', 'x'.repeat(40))];
      expect(sanitizeCustomPresets(raw).map((preset) => preset.name)).toEqual([
        'Soft Newtonian',
        'x'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH),
      ]);
    });

    it('should repair a stored look rather than drop the preset', () => {
      const raw = [{ ...entry('a'), look: { ...look(), controls: { length: 99 } } }];
      expect(sanitizeCustomPresets(raw)[0].look.controls.length).toBe(3);
    });

    it('should keep no more than the preset limit', () => {
      const raw = Array.from({ length: CUSTOM_PRESET_LIMIT + 5 }, (_, i) => entry(`p${i}`));
      const presets = sanitizeCustomPresets(raw);
      expect(presets.length).toBe(CUSTOM_PRESET_LIMIT);
      expect(presets[CUSTOM_PRESET_LIMIT - 1].id).toBe(`p${CUSTOM_PRESET_LIMIT - 1}`);
    });

    it('should not count dropped entries towards the limit', () => {
      const raw = [
        ...Array.from({ length: 5 }, () => ({ broken: true })),
        ...Array.from({ length: CUSTOM_PRESET_LIMIT }, (_, i) => entry(`p${i}`)),
      ];
      expect(sanitizeCustomPresets(raw).length).toBe(CUSTOM_PRESET_LIMIT);
    });
  });

  describe('normalizePresetName', () => {
    it('should trim surrounding space and collapse inner runs of space', () => {
      expect(normalizePresetName('  Milky \n\t Way   core ')).toBe('Milky Way core');
    });

    it('should cut a long name to the longest allowed length', () => {
      expect(normalizePresetName('a'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH + 10))).toBe(
        'a'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH),
      );
    });

    it('should not leave a trailing space where the cut falls', () => {
      const name = `${'a'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 1)} tail`;
      expect(normalizePresetName(name)).toBe('a'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 1));
    });

    it('should return null when nothing is left of the name', () => {
      expect(normalizePresetName('')).toBeNull();
      expect(normalizePresetName('   \t\n ')).toBeNull();
    });

    it('should return null for a name that is not text', () => {
      expect(normalizePresetName(undefined)).toBeNull();
      expect(normalizePresetName(12)).toBeNull();
      expect(normalizePresetName(null)).toBeNull();
    });
  });

  describe('newCustomPresetId', () => {
    it('should build a preset id from the time and a random part', () => {
      expect(newCustomPresetId()).toMatch(/^preset-[0-9a-z]+-[0-9a-z]{1,6}$/);
    });

    it('should give a different id on every call', () => {
      const ids = new Set(Array.from({ length: 50 }, () => newCustomPresetId()));
      expect(ids.size).toBe(50);
    });
  });

  describe('suggestCopyName', () => {
    it('should add 2 to a name without a number', () => {
      expect(suggestCopyName('Soft Newtonian', [])).toBe('Soft Newtonian 2');
    });

    it('should count on from a name that already ends in a number', () => {
      expect(suggestCopyName('Soft Newtonian 2', [])).toBe('Soft Newtonian 3');
      expect(suggestCopyName('X 9', [])).toBe('X 10');
    });

    it('should skip names already taken, ignoring case', () => {
      const taken = ['Soft Newtonian', 'soft newtonian 2', 'SOFT NEWTONIAN 3'];
      expect(suggestCopyName('Soft Newtonian', taken)).toBe('Soft Newtonian 4');
    });

    it('should shorten the base so the name stays within the limit', () => {
      const name = 'b'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH);
      const copy = suggestCopyName(name, []);
      expect(copy).toBe(`${'b'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 2)} 2`);
      expect(copy.length).toBe(CUSTOM_PRESET_NAME_MAX_LENGTH);
    });

    it('should not leave a double space where the base was shortened', () => {
      const name = `${'c'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 3)} dd`;
      expect(suggestCopyName(name, [])).toBe(`${'c'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 3)} 2`);
    });

    it('should keep within the limit when the number gains a digit', () => {
      const name = `${'d'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 2)} 9`;
      const copy = suggestCopyName(name, []);
      expect(copy).toBe(`${'d'.repeat(CUSTOM_PRESET_NAME_MAX_LENGTH - 3)} 10`);
      expect(copy.length).toBe(CUSTOM_PRESET_NAME_MAX_LENGTH);
    });
  });
});
