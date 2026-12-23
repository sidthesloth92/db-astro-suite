import { TestBed } from '@angular/core/testing';
import { STORAGE_SERVICE_TOKEN, StorageService } from '@db-astro-suite/ui';
import {
  CUSTOM_PRESET_LIMIT,
  CUSTOM_PRESETS_STORAGE_KEY,
} from '../constants/custom-preset.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { EditorLook } from '../models/editor-look.model';
import { defaultLook } from '../utils/editor-look.util';
import { CustomPresetService } from './custom-preset.service';

/** In-memory stand-in for the browser's storage, shared by "tabs" in a test. */
class FakeStorage extends StorageService {
  /** What is stored, by key. */
  readonly items = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

/** A look on the default preset with Length set to the given value. */
function lookWithLength(length: number): EditorLook {
  const base = defaultLook();
  return { ...base, controls: { ...base.controls, length } };
}

/** Builds a saved preset as it would be stored. */
function makePreset(id: string, name: string, length = 1): CustomPreset {
  return { id, name, look: { ...lookWithLength(length), customPresetId: id } };
}

describe('CustomPresetService', () => {
  describe('with storage', () => {
    let storage: FakeStorage;

    /** Creates the service after the storage has been seeded. */
    function createService(): CustomPresetService {
      return TestBed.inject(CustomPresetService);
    }

    /** What is in storage right now, as written by the service. */
    function stored(): CustomPreset[] {
      const text = storage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
      // Justification for the cast: the spec reads back JSON the service
      // itself wrote from typed presets.
      return text === null ? [] : (JSON.parse(text) as CustomPreset[]);
    }

    /** Writes a list straight to storage, as another open tab would. */
    function writeFromAnotherTab(presets: readonly CustomPreset[]): void {
      storage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
    }

    beforeEach(() => {
      storage = new FakeStorage();
      TestBed.configureTestingModule({
        providers: [{ provide: STORAGE_SERVICE_TOKEN, useValue: storage }],
      });
    });

    it('should start with the presets stored on an earlier visit', () => {
      const presets = [makePreset('a', 'Soft'), makePreset('b', 'Sharp')];
      writeFromAnotherTab(presets);

      expect(createService().presets()).toEqual(presets);
    });

    it('should start empty when the stored presets are damaged', () => {
      storage.setItem(CUSTOM_PRESETS_STORAGE_KEY, '[{"broken"');

      expect(createService().presets()).toEqual([]);
    });

    describe('save', () => {
      it('should add the look under its name and store it', () => {
        const service = createService();

        const saved = service.save('  Soft   Newtonian ', lookWithLength(2));

        expect(saved).not.toBeNull();
        expect(saved?.name).toBe('Soft Newtonian');
        expect(saved?.look.controls.length).toBe(2);
        expect(saved?.look.customPresetId).toBe(saved?.id ?? 'missing');
        expect(service.presets()).toEqual(saved === null ? [] : [saved]);
        expect(stored()).toEqual(service.presets().slice());
      });

      it('should refuse a name that is only spaces', () => {
        const service = createService();

        expect(service.save('   ', lookWithLength(2))).toBeNull();
        expect(service.presets()).toEqual([]);
        expect(storage.items.has(CUSTOM_PRESETS_STORAGE_KEY)).toBeFalse();
      });

      it('should replace the preset with the same name, ignoring letter case, in place', () => {
        const service = createService();
        const first = service.save('Soft', lookWithLength(1.5));
        service.save('Sharp', lookWithLength(2));

        const replaced = service.save('SOFT', lookWithLength(2.5));

        expect(service.presets().length).toBe(2);
        expect(replaced?.id).toBe(first?.id ?? 'missing');
        expect(service.presets()[0].look.controls.length).toBe(2.5);
        expect(service.presets()[1].name).toBe('Sharp');
      });

      it(`should keep at most ${CUSTOM_PRESET_LIMIT} presets`, () => {
        const service = createService();
        for (let i = 0; i < CUSTOM_PRESET_LIMIT; i++) {
          expect(service.save(`Look ${i}`, lookWithLength(1))).not.toBeNull();
        }
        expect(service.hasRoom()).toBeFalse();

        expect(service.save('One too many', lookWithLength(2))).toBeNull();
        expect(service.presets().length).toBe(CUSTOM_PRESET_LIMIT);
      });

      it('should still replace an existing name when the list is full', () => {
        const service = createService();
        for (let i = 0; i < CUSTOM_PRESET_LIMIT; i++) {
          service.save(`Look ${i}`, lookWithLength(1));
        }

        const replaced = service.save('look 3', lookWithLength(2));

        expect(replaced).not.toBeNull();
        expect(service.presets().length).toBe(CUSTOM_PRESET_LIMIT);
        expect(service.findByName('Look 3')?.look.controls.length).toBe(2);
      });

      it('should keep a preset another tab saved since this one loaded', () => {
        const service = createService();
        writeFromAnotherTab([makePreset('other-tab', 'From the other tab')]);

        service.save('Mine', lookWithLength(2));

        expect(service.presets().map((preset) => preset.name)).toEqual([
          'From the other tab',
          'Mine',
        ]);
        expect(stored().map((preset) => preset.name)).toEqual(['From the other tab', 'Mine']);
      });

      it('should count presets another tab saved toward the limit', () => {
        const service = createService();
        writeFromAnotherTab(
          Array.from({ length: CUSTOM_PRESET_LIMIT }, (_unused, i) => makePreset(`p${i}`, `Look ${i}`)),
        );

        expect(service.save('One too many', lookWithLength(2))).toBeNull();
      });
    });

    describe('update', () => {
      it('should replace the look and keep the name and place', () => {
        const service = createService();
        const soft = service.save('Soft', lookWithLength(1.5));
        service.save('Sharp', lookWithLength(2));

        const updated = service.update(soft?.id ?? 'missing', lookWithLength(0.5));

        expect(updated?.name).toBe('Soft');
        expect(updated?.look.customPresetId).toBe(soft?.id ?? 'missing');
        expect(service.presets()[0].look.controls.length).toBe(0.5);
        expect(stored()[0].look.controls.length).toBe(0.5);
      });

      it('should do nothing for an unknown id', () => {
        const service = createService();
        service.save('Soft', lookWithLength(1.5));

        expect(service.update('nope', lookWithLength(0.5))).toBeNull();
        expect(service.presets()[0].look.controls.length).toBe(1.5);
      });

      it('should refuse to bring back a preset another tab deleted', () => {
        const service = createService();
        const soft = service.save('Soft', lookWithLength(1.5));
        writeFromAnotherTab([]);

        expect(service.update(soft?.id ?? 'missing', lookWithLength(0.5))).toBeNull();
        expect(service.presets()).toEqual([]);
        expect(stored()).toEqual([]);
      });
    });

    describe('remove', () => {
      it('should delete the preset and store the shorter list', () => {
        const service = createService();
        const soft = service.save('Soft', lookWithLength(1.5));
        service.save('Sharp', lookWithLength(2));

        service.remove(soft?.id ?? 'missing');

        expect(service.presets().map((preset) => preset.name)).toEqual(['Sharp']);
        expect(stored().map((preset) => preset.name)).toEqual(['Sharp']);
      });

      it('should change nothing for an unknown id', () => {
        const service = createService();
        service.save('Soft', lookWithLength(1.5));
        const before = service.presets();

        service.remove('nope');

        expect(service.presets()).toEqual(before);
      });

      it("should keep another tab's new preset when deleting", () => {
        const service = createService();
        const soft = service.save('Soft', lookWithLength(1.5));
        writeFromAnotherTab([...stored(), makePreset('other-tab', 'From the other tab')]);

        service.remove(soft?.id ?? 'missing');

        expect(service.presets().map((preset) => preset.name)).toEqual(['From the other tab']);
        expect(stored().map((preset) => preset.name)).toEqual(['From the other tab']);
      });
    });

    describe('lookups', () => {
      it('should find a preset by id', () => {
        const service = createService();
        const soft = service.save('Soft', lookWithLength(1.5));

        expect(service.find(soft?.id ?? 'missing')).toEqual(soft);
        expect(service.find('nope')).toBeNull();
        expect(service.find(null)).toBeNull();
      });

      it('should find a preset by name, ignoring letter case and spacing', () => {
        const service = createService();
        const soft = service.save('Soft Newtonian', lookWithLength(1.5));

        expect(service.findByName('  soft   NEWTONIAN ')).toEqual(soft);
        expect(service.findByName('Sharp')).toBeNull();
        expect(service.findByName('   ')).toBeNull();
      });

      it('should report room until the list is full', () => {
        const service = createService();
        expect(service.hasRoom()).toBeTrue();
        for (let i = 0; i < CUSTOM_PRESET_LIMIT - 1; i++) {
          service.save(`Look ${i}`, lookWithLength(1));
        }
        expect(service.hasRoom()).toBeTrue();

        service.save('Last one', lookWithLength(1));

        expect(service.hasRoom()).toBeFalse();
      });
    });
  });

  describe('without storage', () => {
    let service: CustomPresetService;

    beforeEach(() => {
      TestBed.configureTestingModule({});
      service = TestBed.inject(CustomPresetService);
    });

    it('should start empty', () => {
      expect(service.presets()).toEqual([]);
    });

    it('should save, update and delete presets in memory', () => {
      const soft = service.save('Soft', lookWithLength(1.5));
      expect(service.presets().length).toBe(1);

      service.update(soft?.id ?? 'missing', lookWithLength(0.5));
      expect(service.presets()[0].look.controls.length).toBe(0.5);

      service.remove(soft?.id ?? 'missing');
      expect(service.presets()).toEqual([]);
    });
  });
});
