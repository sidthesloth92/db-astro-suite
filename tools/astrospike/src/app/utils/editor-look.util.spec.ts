import { TestBed } from '@angular/core/testing';
import { AnalyticsService } from '@db-astro-suite/ui';
import { CONTROLS } from '../constants/controls.constants';
import {
  DEFAULT_PRESET_ID,
  DIFFUSION_PRESET_SEED_AMOUNT,
  SPIKE_PRESET_ORDER,
} from '../constants/spike-presets.constants';
import { EditorControlKey } from '../models/editor-controls.model';
import { EditorLook } from '../models/editor-look.model';
import { ImageLoadService } from '../services/image-load.service';
import { SpikeEditorService } from '../services/spike-editor.service';
import { SpikeExportService } from '../services/spike-export.service';
import { StarDetectionService } from '../services/star-detection.service';
import { defaultLook, isRecord, isSameLook, sanitizeLook, stockLook } from './editor-look.util';

/** Every slider key, for checks that must cover them all. */
const CONTROL_KEYS: readonly EditorControlKey[] = [
  'stars',
  'length',
  'chroma',
  'glow',
  'mist',
  'brightness',
  'rotation',
];

/** Every slider at its initial value. */
function initialControls(): Record<EditorControlKey, number> {
  return {
    stars: CONTROLS.stars.initial,
    length: CONTROLS.length.initial,
    chroma: CONTROLS.chroma.initial,
    glow: CONTROLS.glow.initial,
    mist: CONTROLS.mist.initial,
    brightness: CONTROLS.brightness.initial,
    rotation: CONTROLS.rotation.initial,
  };
}

/** A valid stored look with every field away from its default. */
function storedLook(): EditorLook {
  return {
    presetId: 'jwst',
    spikeCount: 4,
    controls: {
      stars: 0.8,
      length: 2,
      chroma: 0.5,
      glow: 0.3,
      mist: 0.2,
      brightness: 1.5,
      rotation: 30,
    },
    diffusionSnapshot: null,
    customPresetId: 'preset-abc',
  };
}

describe('editor-look.util', () => {
  describe('defaultLook', () => {
    it('should give the default preset with its own arm count and every slider at its initial value', () => {
      expect(defaultLook()).toEqual({
        presetId: DEFAULT_PRESET_ID,
        spikeCount: 4,
        controls: initialControls(),
        diffusionSnapshot: null,
        customPresetId: null,
      });
    });
  });

  describe('stockLook', () => {
    it('should give the defaults with the preset and its own arm count for a spike preset', () => {
      expect(stockLook('subtle')).toEqual({ ...defaultLook(), presetId: 'subtle', spikeCount: 4 });
      expect(stockLook('jwst')).toEqual({ ...defaultLook(), presetId: 'jwst', spikeCount: 6 });
    });

    it('should match the default look for the default preset', () => {
      expect(stockLook(DEFAULT_PRESET_ID)).toEqual(defaultLook());
    });

    it('should zero Length, seed Glow and remember the defaults for Diffusion', () => {
      expect(stockLook('diffusion')).toEqual({
        presetId: 'diffusion',
        spikeCount: 4,
        controls: { ...initialControls(), length: 0, glow: DIFFUSION_PRESET_SEED_AMOUNT },
        diffusionSnapshot: {
          length: CONTROLS.length.initial,
          glow: CONTROLS.glow.initial,
          brightness: CONTROLS.brightness.initial,
        },
        customPresetId: null,
      });
    });
  });

  describe('stockLook against the editor', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          { provide: ImageLoadService, useValue: jasmine.createSpyObj('ImageLoadService', ['loadImageFile']) },
          { provide: StarDetectionService, useValue: jasmine.createSpyObj('StarDetectionService', ['detect']) },
          { provide: SpikeExportService, useValue: jasmine.createSpyObj('SpikeExportService', ['exportImage']) },
          { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackEvent']) },
        ],
      });
    });

    it('should open the editor on the default look', () => {
      expect(TestBed.inject(SpikeEditorService).look()).toEqual(defaultLook());
    });

    for (const presetId of SPIKE_PRESET_ORDER) {
      it(`should match what picking ${presetId} from the defaults gives`, () => {
        const editor = TestBed.inject(SpikeEditorService);
        editor.applyPreset(presetId);
        expect(editor.look()).toEqual(stockLook(presetId));
      });
    }
  });

  describe('isRecord', () => {
    it('should accept a plain object and refuse null, arrays and primitives', () => {
      expect(isRecord({ a: 1 })).toBeTrue();
      expect(isRecord(null)).toBeFalse();
      expect(isRecord([1])).toBeFalse();
      expect(isRecord('look')).toBeFalse();
      expect(isRecord(4)).toBeFalse();
    });
  });

  describe('sanitizeLook', () => {
    it('should keep a valid look exactly as stored', () => {
      expect(sanitizeLook(storedLook())).toEqual(storedLook());
    });

    it('should reject data that is not an object', () => {
      for (const raw of [undefined, null, 'classic', 3, [storedLook()]]) {
        expect(sanitizeLook(raw)).withContext(String(raw)).toBeNull();
      }
    });

    it('should reject a look without a known built-in preset', () => {
      expect(sanitizeLook({ ...storedLook(), presetId: 'hubble' })).toBeNull();
      expect(sanitizeLook({ ...storedLook(), presetId: undefined })).toBeNull();
      expect(sanitizeLook({ ...storedLook(), presetId: 2 })).toBeNull();
    });

    it('should not accept names every object carries as a preset', () => {
      for (const presetId of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
        expect(sanitizeLook({ ...storedLook(), presetId })).withContext(presetId).toBeNull();
      }
    });

    it('should repair a bad slider value on its own and keep the others', () => {
      const raw = { ...storedLook(), controls: { ...storedLook().controls, length: 'long' } };
      expect(sanitizeLook(raw)?.controls).toEqual({
        ...storedLook().controls,
        length: CONTROLS.length.initial,
      });
    });

    it('should reset sliders that are not finite numbers to their initial values', () => {
      const raw = {
        ...storedLook(),
        controls: { stars: Number.NaN, glow: Number.POSITIVE_INFINITY, mist: null, rotation: '45' },
      };
      expect(sanitizeLook(raw)?.controls).toEqual(initialControls());
    });

    it('should clamp sliders to their ranges', () => {
      const raw = {
        ...storedLook(),
        controls: { ...storedLook().controls, length: 10, brightness: -1, rotation: 720 },
      };
      const controls = sanitizeLook(raw)?.controls;
      expect(controls?.length).toBe(CONTROLS.length.max);
      expect(controls?.brightness).toBe(CONTROLS.brightness.min);
      expect(controls?.rotation).toBe(CONTROLS.rotation.max);
    });

    it('should give every slider its initial value when the controls are missing', () => {
      const raw = { ...storedLook(), controls: 'none' };
      expect(sanitizeLook(raw)?.controls).toEqual(initialControls());
    });

    it('should fall back to the preset\'s own arm count for anything but 4 or 6', () => {
      expect(sanitizeLook({ ...storedLook(), spikeCount: 5 })?.spikeCount).toBe(6);
      expect(sanitizeLook({ ...storedLook(), spikeCount: '4' })?.spikeCount).toBe(6);
      expect(sanitizeLook({ ...storedLook(), presetId: 'classic', spikeCount: 6 })?.spikeCount).toBe(6);
    });

    it('should drop a custom preset id that is empty or not text', () => {
      expect(sanitizeLook({ ...storedLook(), customPresetId: '' })?.customPresetId).toBeNull();
      expect(sanitizeLook({ ...storedLook(), customPresetId: 12 })?.customPresetId).toBeNull();
      expect(sanitizeLook({ ...storedLook(), customPresetId: undefined })?.customPresetId).toBeNull();
    });

    it('should drop a Diffusion snapshot stored on a spike preset', () => {
      const raw = { ...storedLook(), diffusionSnapshot: { length: 2, glow: 0.4, brightness: 1 } };
      expect(sanitizeLook(raw)?.diffusionSnapshot).toBeNull();
    });

    it('should keep a valid Diffusion snapshot', () => {
      const raw = {
        ...storedLook(),
        presetId: 'diffusion',
        diffusionSnapshot: { length: 2, glow: 0.4, brightness: 0.5 },
      };
      expect(sanitizeLook(raw)?.diffusionSnapshot).toEqual({ length: 2, glow: 0.4, brightness: 0.5 });
    });

    it('should always give a Diffusion look something to restore on leaving', () => {
      const raw = { ...storedLook(), presetId: 'diffusion', diffusionSnapshot: null };
      expect(sanitizeLook(raw)?.diffusionSnapshot).toEqual({
        length: CONTROLS.length.initial,
        glow: CONTROLS.glow.initial,
        brightness: storedLook().controls.brightness,
      });
    });

    it('should repair a damaged Diffusion snapshot field by field', () => {
      const raw = {
        ...storedLook(),
        presetId: 'diffusion',
        diffusionSnapshot: { length: 9, glow: 'bright', brightness: Number.NaN },
      };
      expect(sanitizeLook(raw)?.diffusionSnapshot).toEqual({
        length: CONTROLS.length.max,
        glow: CONTROLS.glow.initial,
        brightness: storedLook().controls.brightness,
      });
    });

    it('should leave out fields a look does not have', () => {
      const look = sanitizeLook({ ...storedLook(), extra: 'ignored' });
      expect(look).toEqual(storedLook());
    });
  });

  describe('isSameLook', () => {
    it('should match a look with itself', () => {
      expect(isSameLook(storedLook(), storedLook())).toBeTrue();
    });

    it('should ignore which custom preset a look came from', () => {
      expect(isSameLook(storedLook(), { ...storedLook(), customPresetId: null })).toBeTrue();
    });

    it('should ignore what the Diffusion mode would restore', () => {
      const a = stockLook('diffusion');
      const b = { ...a, diffusionSnapshot: { length: 2.5, glow: 0.9, brightness: 0.1 } };
      expect(isSameLook(a, b)).toBeTrue();
    });

    it('should tell looks apart by preset or arm count', () => {
      expect(isSameLook(storedLook(), { ...storedLook(), presetId: 'classic' })).toBeFalse();
      expect(isSameLook(storedLook(), { ...storedLook(), spikeCount: 6 })).toBeFalse();
    });

    it('should tell looks apart by any one slider', () => {
      for (const key of CONTROL_KEYS) {
        const changed = { ...storedLook(), controls: { ...storedLook().controls, [key]: 0.123 } };
        expect(isSameLook(storedLook(), changed)).withContext(key).toBeFalse();
      }
    });
  });
});
