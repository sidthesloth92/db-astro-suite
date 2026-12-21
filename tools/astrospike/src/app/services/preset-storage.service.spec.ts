import { TestBed } from '@angular/core/testing';
import { STORAGE_SERVICE_TOKEN, StorageService } from '@db-astro-suite/ui';
import { CUSTOM_PRESETS_STORAGE_KEY } from '../constants/custom-preset.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { defaultLook } from '../utils/editor-look.util';
import { PresetStorageService } from './preset-storage.service';

/** In-memory stand-in for the browser's storage. */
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

/** Builds a saved preset on the default look. */
function makePreset(id: string, name: string): CustomPreset {
  return { id, name, look: { ...defaultLook(), customPresetId: id } };
}

describe('PresetStorageService', () => {
  describe('with storage', () => {
    let storage: FakeStorage;
    let service: PresetStorageService;

    beforeEach(() => {
      storage = new FakeStorage();
      TestBed.configureTestingModule({
        providers: [{ provide: STORAGE_SERVICE_TOKEN, useValue: storage }],
      });
      service = TestBed.inject(PresetStorageService);
    });

    it('should read an empty list when nothing is stored yet', () => {
      expect(service.readCustomPresets()).toEqual([]);
    });

    it('should read back the presets it wrote', () => {
      const presets = [makePreset('a', 'Soft'), makePreset('b', 'Sharp')];

      service.writeCustomPresets(presets);

      expect(storage.items.has(CUSTOM_PRESETS_STORAGE_KEY)).toBeTrue();
      expect(service.readCustomPresets()).toEqual(presets);
    });

    it('should ignore stored text that is not JSON', () => {
      storage.setItem(CUSTOM_PRESETS_STORAGE_KEY, '{not json');

      expect(service.readCustomPresets()).toEqual([]);
    });

    it('should ignore stored JSON that is not a list', () => {
      storage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify({ id: 'a' }));

      expect(service.readCustomPresets()).toEqual([]);
    });

    it('should drop a damaged preset and keep the others', () => {
      const good = makePreset('a', 'Soft');
      storage.setItem(
        CUSTOM_PRESETS_STORAGE_KEY,
        JSON.stringify([good, { id: 'b', name: 'Broken', look: { presetId: 'nope' } }, 42]),
      );

      expect(service.readCustomPresets()).toEqual([good]);
    });

    it('should report "unknown" rather than "no presets" when storage refuses a read', () => {
      spyOn(storage, 'getItem').and.throwError('SecurityError');
      const warnSpy = spyOn(console, 'warn');

      expect(service.readCustomPresets()).toBeNull();
      expect(warnSpy).toHaveBeenCalled();
    });

    it('should keep working when storage refuses a write', () => {
      spyOn(storage, 'setItem').and.throwError('QuotaExceededError');
      const warnSpy = spyOn(console, 'warn');

      expect(() => service.writeCustomPresets([makePreset('a', 'Soft')])).not.toThrow();
      expect(warnSpy).toHaveBeenCalled();
    });
  });

  describe('without storage', () => {
    let service: PresetStorageService;

    beforeEach(() => {
      TestBed.configureTestingModule({});
      service = TestBed.inject(PresetStorageService);
    });

    it('should report that nothing could be read', () => {
      expect(service.readCustomPresets()).toBeNull();
    });

    it('should skip a write without failing', () => {
      expect(() => service.writeCustomPresets([makePreset('a', 'Soft')])).not.toThrow();
      expect(service.readCustomPresets()).toBeNull();
    });
  });
});
