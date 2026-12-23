import { TestBed } from '@angular/core/testing';
import { AnalyticsService, SharePromptService } from '@db-astro-suite/ui';
import { COMPARE_INITIAL_POSITION } from '../constants/compare-handle.constants';
import { CONTROLS } from '../constants/controls.constants';
import {
  DETECTION_FAILED,
  EXPORT_FAILED,
  EXPORT_NOT_READY,
} from '../constants/editor-messages.constants';
import {
  SAMPLE_IMAGE_FILE_NAME,
  SAMPLE_IMAGE_MOBILE_FILE_NAME,
} from '../constants/sample-image.constants';
import { DIFFUSION_PRESET_SEED_AMOUNT } from '../constants/spike-presets.constants';
import { EDIT_COALESCE_WINDOW_MS } from '../constants/edit-history.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { DetectedStar } from '../models/detected-star.model';
import { SupersededError } from '../models/detection.error';
import { ExportResult } from '../models/export-result.model';
import { UnsupportedFormatError } from '../models/image-load.error';
import { defaultLook } from '../utils/editor-look.util';
import { ImageLoadService } from './image-load.service';
import { SpikeEditorService } from './spike-editor.service';
import { SpikeExportService } from './spike-export.service';
import { StarDetectionService } from './star-detection.service';

/** Builds a detected star with the given id and flux (id = sorted index). */
function makeStar(id: number, flux: number): DetectedStar {
  return {
    id,
    x: 10 + id,
    y: 20 + id,
    flux,
    peak: flux / 10,
    area: 4,
    elongation: 1.1,
    color: { r: 255, g: 250, b: 240 },
    haloColor: { r: 255, g: 250, b: 240 },
  };
}

/** Four flux-descending stars matching the id = index contract. */
const STARS: readonly DetectedStar[] = [
  makeStar(0, 400),
  makeStar(1, 300),
  makeStar(2, 200),
  makeStar(3, 100),
];

/** Builds a small real ImageBitmap so the working-canvas draw succeeds. */
async function buildBitmap(width: number, height: number): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('spec canvas has no 2d context');
  }
  ctx.fillStyle = '#0a1020';
  ctx.fillRect(0, 0, width, height);
  return createImageBitmap(canvas);
}

describe('SpikeEditorService', () => {
  let service: SpikeEditorService;
  let imageLoadSpy: jasmine.SpyObj<ImageLoadService>;
  let detectionSpy: jasmine.SpyObj<StarDetectionService>;
  let exportSpy: jasmine.SpyObj<SpikeExportService>;
  let analyticsSpy: jasmine.SpyObj<AnalyticsService>;

  beforeEach(() => {
    imageLoadSpy = jasmine.createSpyObj<ImageLoadService>('ImageLoadService', ['loadImageFile']);
    detectionSpy = jasmine.createSpyObj<StarDetectionService>('StarDetectionService', ['detect']);
    exportSpy = jasmine.createSpyObj<SpikeExportService>('SpikeExportService', ['exportImage']);
    analyticsSpy = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackEvent']);

    TestBed.configureTestingModule({
      providers: [
        { provide: ImageLoadService, useValue: imageLoadSpy },
        { provide: StarDetectionService, useValue: detectionSpy },
        { provide: SpikeExportService, useValue: exportSpy },
        { provide: AnalyticsService, useValue: analyticsSpy },
      ],
    });
    service = TestBed.inject(SpikeEditorService);
  });

  describe('loadImage', () => {
    it('should populate image and star signals and settle flags on success', async () => {
      const bitmap = await buildBitmap(8, 8);
      const meta = { fileName: 'm31.png', width: 8, height: 8 };
      imageLoadSpy.loadImageFile.and.resolveTo({ bitmap, meta });
      detectionSpy.detect.and.resolveTo([...STARS]);

      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      expect(service.sourceImage()).toBe(bitmap);
      expect(service.imageMeta()).toEqual(meta);
      expect(service.allStars()).toEqual(STARS);
      expect(service.isImageLoading()).toBeFalse();
      expect(service.isDetecting()).toBeFalse();
      expect(service.imageError()).toBeNull();
      expect(service.detectionError()).toBeNull();
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_image_loaded', {
        width: 8,
        height: 8,
        starCount: STARS.length,
        source: 'user',
      });
      expect(service.renderParams()).not.toBeNull();
    });

    it('should surface the load error message and settle flags on load failure', async () => {
      const error = new UnsupportedFormatError();
      imageLoadSpy.loadImageFile.and.rejectWith(error);

      await service.loadImage(new File([''], 'notes.txt', { type: 'text/plain' }));

      expect(service.imageError()).toBe(error.message);
      expect(service.isImageLoading()).toBeFalse();
      expect(service.isDetecting()).toBeFalse();
      expect(service.sourceImage()).toBeNull();
      expect(detectionSpy.detect).not.toHaveBeenCalled();
    });

    it('should surface a detection error and settle flags on detection failure', async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.rejectWith(new Error('detection exploded'));

      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      expect(service.detectionError()).toBe(DETECTION_FAILED);
      expect(service.isImageLoading()).toBeFalse();
      expect(service.isDetecting()).toBeFalse();
    });

    it('should stay silent when detection is superseded by a newer run', async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.rejectWith(new SupersededError());

      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      expect(service.detectionError()).toBeNull();
      expect(service.isDetecting()).toBeFalse();
    });
  });

  describe('presets and controls', () => {
    it('should apply a preset and adopt its default spike count', () => {
      service.applyPreset('jwst');

      expect(service.presetId()).toBe('jwst');
      expect(service.spikeCount()).toBe(6);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_preset_applied', {
        preset: 'jwst',
      });
    });

    it('should leave slider values unchanged when applying a preset', () => {
      service.updateControl('length', 2.5);
      service.applyPreset('subtle');
      expect(service.controls.length()).toBe(2.5);
    });
  });

  describe('star cut and overrides', () => {
    beforeEach(() => {
      service.allStars.set(STARS);
      service.updateControl('stars', 0.5); // round(4^0.5) = 2 visible by default
    });

    it('should render only the stars inside the brightness cut by default', () => {
      expect(service.visibleStarCount()).toBe(2);
      expect(service.renderedStars().map((s) => s.id)).toEqual([0, 1]);
    });

    it('should force-include a star beyond the cut when toggled', () => {
      service.toggleStar(3);
      expect(service.overrides().get(3)).toBeTrue();
      expect(service.renderedStars().map((s) => s.id)).toEqual([0, 1, 3]);
    });

    it('should delete the override entry when a toggle restores default visibility', () => {
      service.toggleStar(3);
      service.toggleStar(3);
      expect(service.overrides().has(3)).toBeFalse();
      expect(service.renderedStars().map((s) => s.id)).toEqual([0, 1]);
    });

    it('should force-exclude a star inside the cut when toggled', () => {
      service.toggleStar(0);
      expect(service.overrides().get(0)).toBeFalse();
      expect(service.renderedStars().map((s) => s.id)).toEqual([1]);
    });
  });

  describe('per-star controls', () => {
    beforeEach(() => {
      service.allStars.set(STARS);
    });

    it('should mark no star when spikes are merely toggled', () => {
      service.toggleStar(2);
      expect(service.starControlsId()).toBeNull();
    });

    it('should open the controls for the star the user asked to edit', () => {
      service.openStarControls(2);
      expect(service.starControlsId()).toBe(2);
    });

    it('should spike a star that had none when its controls are opened', () => {
      // Star 3 sits below the default brightness cut, so it starts bare and
      // its sliders would otherwise have nothing to act on.
      expect(service.renderedStars().map((star) => star.id)).not.toContain(3);

      service.openStarControls(3);

      expect(service.renderedStars().map((star) => star.id)).toContain(3);
    });

    it('should leave an already spiked star exactly as it was', () => {
      const before = service.renderedStars().map((star) => star.id);
      expect(before).toContain(0);

      service.openStarControls(0);

      expect(service.renderedStars().map((star) => star.id)).toEqual(before);
    });

    it('should move the open controls to the most recently edited star', () => {
      service.openStarControls(1);
      service.openStarControls(3);
      expect(service.starControlsId()).toBe(3);
    });

    it('should close the controls on demand', () => {
      service.openStarControls(0);
      service.closeStarControls();
      expect(service.starControlsId()).toBeNull();
    });

    it('should close the controls when the image is cleared', () => {
      service.openStarControls(0);
      service.clearImage();
      expect(service.starControlsId()).toBeNull();
    });
  });

  describe('glow', () => {
    beforeEach(() => {
      service.allStars.set(STARS);
    });

    it('should start at zero so a preset renders exactly as it always did', () => {
      expect(service.controls.glow()).toBe(0);
      expect(service.renderParams()).toBeNull(); // no image yet
    });

    it('should carry the global amount into the render params', async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      service.updateControl('glow', 0.6);

      expect(service.renderParams()?.glowFactor).toBe(0.6);
    });

    it('should carry the chroma amount into the render params', async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      service.updateControl('chroma', 0.75);

      expect(service.renderParams()?.chromaFactor).toBe(0.75);
    });

    it('should pin one star to its own amount, absolute rather than relative', () => {
      // The global control stays at zero, which a multiplier could never
      // escape — the whole reason the per-star value is absolute.
      expect(service.controls.glow()).toBe(0);

      service.adjustStar(1, { glow: 0.8 });

      expect(service.adjustmentFor(1).glow).toBe(0.8);
      expect(service.adjustmentFor(0).glow).toBeNull();
    });

    it('should let a star pin zero while the global amount is high', () => {
      service.updateControl('glow', 1);
      service.adjustStar(1, { glow: 0 });

      expect(service.adjustmentFor(1).glow).toBe(0);
      // A pinned zero is a real deviation, so the entry must be kept.
      expect(service.starAdjustments().has(1)).toBeTrue();
    });

    it('should return a pinned star to the global amount on reset', () => {
      service.adjustStar(1, { glow: 0.5 });

      service.resetStarAdjustment(1);

      expect(service.adjustmentFor(1).glow).toBeNull();
      expect(service.starAdjustments().has(1)).toBeFalse();
    });
  });

  describe('mist', () => {
    it('should start at zero so a preset renders exactly as it always did', () => {
      expect(service.controls.mist()).toBe(0);
    });

    it('should carry the mist amount into the render params in Diffusion mode', async () => {
      await loadMistableImage();
      service.applyPreset('diffusion');

      service.updateControl('mist', 0.5);

      expect(service.renderParams()?.mistFactor).toBe(0.5);
    });

    it('should haze nothing on a spike preset, however much mist was left behind', async () => {
      await loadMistableImage();
      service.applyPreset('diffusion');
      service.updateControl('mist', 0.8);

      service.applyPreset('classic');

      // The amount is remembered for the next visit, but it draws nothing.
      expect(service.controls.mist()).toBe(0.8);
      expect(service.renderParams()?.mistFactor).toBe(0);
    });

    it('should bring a remembered mist back when the mode returns', async () => {
      await loadMistableImage();
      service.applyPreset('diffusion');
      service.updateControl('mist', 0.8);
      service.applyPreset('classic');

      service.applyPreset('diffusion');

      expect(service.renderParams()?.mistFactor).toBe(0.8);
    });

    /** Loads a small image so `renderParams` resolves. */
    async function loadMistableImage(): Promise<void> {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));
    }
  });

  describe('addStarAt', () => {
    beforeEach(async () => {
      const bitmap = await buildBitmap(64, 64);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 64, height: 64 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));
    });

    it('should add a star to the list and spike it', () => {
      service.addStarAt(30, 30);

      expect(service.allStars().length).toBe(STARS.length + 1);
      const placed = service.allStars().find((star) => !STARS.some((s) => s.id === star.id));
      expect(placed).toBeDefined();
      // Force-included, because placing a star is a request to see a spike.
      expect(service.renderedStars().map((star) => star.id)).toContain(placed!.id);
    });

    it('should keep the list sorted by flux after the insert', () => {
      service.addStarAt(20, 20);

      const fluxes = service.allStars().map((star) => star.flux);
      expect(fluxes).toEqual([...fluxes].sort((a, b) => b - a));
    });

    it('should give the placed star an id no detected star already holds', () => {
      service.addStarAt(20, 20);
      service.addStarAt(40, 40);

      const ids = service.allStars().map((star) => star.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('should record it as placed rather than detected', () => {
      service.addStarAt(30, 30);
      const placed = service.allStars().find((star) => service.isManualStar(star.id));

      expect(placed).toBeDefined();
      // The pill must keep reporting what detection actually found.
      expect(service.detectedStarCount()).toBe(STARS.length);
      expect(service.manualStarIds().size).toBe(1);
    });

    it('should honour the click position on a featureless patch', () => {
      // The stub image is flat, so measurement has no real core to find and
      // must not drag the star away from where the user put it.
      service.addStarAt(30, 40);
      const placed = service.allStars().find((star) => service.isManualStar(star.id));

      expect(placed!.x).toBeCloseTo(30, 0);
      expect(placed!.y).toBeCloseTo(40, 0);
    });

    it('should do nothing when no image is loaded', () => {
      service.clearImage();
      service.addStarAt(10, 10);

      expect(service.allStars()).toEqual([]);
      expect(service.manualStarIds().size).toBe(0);
    });

    it('should toggle a placed star like any other', () => {
      service.addStarAt(30, 30);
      const id = Array.from(service.manualStarIds())[0];

      service.toggleStar(id);

      expect(service.renderedStars().map((star) => star.id)).not.toContain(id);
    });
  });

  describe('placing and selecting', () => {
    beforeEach(async () => {
      const bitmap = await buildBitmap(64, 64);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 64, height: 64 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));
    });

    it('should report the id it placed so the caller can select it', () => {
      const id = service.addStarAt(30, 30);

      expect(id).not.toBeNull();
      expect(service.isManualStar(id!)).toBeTrue();
    });

    it('should return null when there is no image to place onto', () => {
      service.clearImage();
      expect(service.addStarAt(10, 10)).toBeNull();
    });

    it('should drop the selection when the mode is switched off', () => {
      service.toggleAddStarMode();
      const id = service.addStarAt(30, 30);
      service.openStarControls(id!);
      expect(service.starControlsId()).toBe(id);

      service.toggleAddStarMode();

      expect(service.isAddingStar()).toBeFalse();
      expect(service.starControlsId()).toBeNull();
      // The stars themselves survive; only the selection is cleared.
      expect(service.manualStarIds().size).toBe(1);
    });

    it('should leave the selection alone when the mode is switched on', () => {
      service.openStarControls(1);

      service.toggleAddStarMode();

      expect(service.starControlsId()).toBe(1);
    });
  });

  describe('place-a-star mode', () => {
    it('should start disarmed and toggle', () => {
      expect(service.isAddingStar()).toBeFalse();
      service.toggleAddStarMode();
      expect(service.isAddingStar()).toBeTrue();
      service.toggleAddStarMode();
      expect(service.isAddingStar()).toBeFalse();
    });

    it('should disarm when the image is cleared', () => {
      service.toggleAddStarMode();
      service.clearImage();
      expect(service.isAddingStar()).toBeFalse();
    });
  });

  describe('resetAll', () => {
    beforeEach(async () => {
      const bitmap = await buildBitmap(64, 64);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 64, height: 64 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));
    });

    it('should report a freshly loaded image as clean', () => {
      expect(service.isDirty()).toBeFalse();
    });

    const dirtiers: ReadonlyArray<{ name: string; act: () => void }> = [
      { name: 'a preset change', act: () => service.applyPreset('jwst') },
      { name: 'a slider move', act: () => service.updateControl('length', 2) },
      { name: 'a raised Mist', act: () => service.updateControl('mist', 0.5) },
      { name: 'an arm count override', act: () => service.setSpikeCount(6) },
      { name: 'a toggled star', act: () => service.toggleStar(0) },
      { name: 'a tuned star', act: () => service.adjustStar(1, { lengthFactor: 2 }) },
      { name: 'a placed star', act: () => service.addStarAt(20, 20) },
      { name: 'a moved divider', act: () => service.comparePosition.set(0.4) },
    ];

    for (const { name, act } of dirtiers) {
      it(`should become dirty after ${name}`, () => {
        act();
        expect(service.isDirty()).toBeTrue();
      });
    }

    it('should stay clean when only the export format changes', () => {
      // Output preference is not part of the look, so Reset has no business
      // discarding it and must not light up for it either.
      service.exportFormat.set('layer');
      service.jpegQuality.set(0.6);

      expect(service.isDirty()).toBeFalse();
    });

    it('should return every control, toggle and tweak to its default', () => {
      service.applyPreset('jwst');
      service.setSpikeCount(4);
      service.updateControl('length', 2.4);
      service.updateControl('chroma', 1);
      service.updateControl('glow', 0.8);
      service.updateControl('mist', 0.7);
      service.toggleStar(0);
      service.adjustStar(2, { glow: 0.5 });
      service.comparePosition.set(0.6);

      service.resetAll();

      expect(service.presetId()).toBe('classic');
      expect(service.spikeCount()).toBe(4);
      expect(service.controls.length()).toBe(1);
      expect(service.controls.chroma()).toBe(0.35);
      expect(service.controls.glow()).toBe(0);
      expect(service.controls.mist()).toBe(0);
      expect(service.overrides().size).toBe(0);
      expect(service.starAdjustments().size).toBe(0);
      expect(service.comparePosition()).toBe(COMPARE_INITIAL_POSITION);
      expect(service.isDirty()).toBeFalse();
    });

    it('should remove placed stars from the list, not merely unspike them', () => {
      service.addStarAt(20, 20);
      expect(service.allStars().length).toBe(STARS.length + 1);

      service.resetAll();

      expect(service.allStars().length).toBe(STARS.length);
      expect(service.manualStarIds().size).toBe(0);
    });

    it('should keep the image and its detections — detection is not re-run', () => {
      service.applyPreset('jwst');
      detectionSpy.detect.calls.reset();

      service.resetAll();

      expect(service.sourceImage()).not.toBeNull();
      expect(service.allStars().length).toBe(STARS.length);
      expect(detectionSpy.detect).not.toHaveBeenCalled();
    });

    it('should keep the export format and quality', () => {
      service.exportFormat.set('layer');
      service.jpegQuality.set(0.6);
      service.applyPreset('jwst');

      service.resetAll();

      expect(service.exportFormat()).toBe('layer');
      expect(service.jpegQuality()).toBe(0.6);
    });
  });

  describe('moveStar', () => {
    beforeEach(() => {
      service.imageMeta.set({ fileName: 'm82.png', width: 500, height: 300 });
      service.allStars.set(STARS);
    });

    it('should reposition the star and keep every other property intact', () => {
      const original = service.allStars();

      service.moveStar(1, 250.5, 120.25);

      const moved = service.allStars().find((s) => s.id === 1);
      expect(moved?.x).toBe(250.5);
      expect(moved?.y).toBe(120.25);
      expect(moved?.flux).toBe(300);
      // Immutable replacement, not in-place mutation.
      expect(service.allStars()).not.toBe(original);
      expect(original.find((s) => s.id === 1)?.x).toBe(11);
    });

    it('should clamp the target position to the image bounds', () => {
      service.moveStar(0, -40, 900);

      const moved = service.allStars().find((s) => s.id === 0);
      expect(moved?.x).toBe(0);
      expect(moved?.y).toBe(300);
    });

    it('should flow the new position into the rendered stars', () => {
      service.updateControl('stars', 1);
      service.moveStar(2, 33, 44);
      const rendered = service.renderedStars().find((s) => s.id === 2);
      expect(rendered?.x).toBe(33);
      expect(rendered?.y).toBe(44);
    });

    it('should ignore an unknown id and a missing image', () => {
      const before = service.allStars();
      service.moveStar(99, 5, 5);
      expect(service.allStars()).toBe(before);

      service.imageMeta.set(null);
      service.moveStar(0, 5, 5);
      expect(service.allStars()).toBe(before);
    });
  });

  describe('exportCurrent', () => {
    it('should set a guard error when no image is ready', async () => {
      await service.exportCurrent();
      expect(service.exportError()).toBe(EXPORT_NOT_READY);
      expect(exportSpy.exportImage).not.toHaveBeenCalled();
    });

    it('should export, retain the result, and track the event on success', async () => {
      const bitmap = await buildBitmap(8, 8);
      service.sourceImage.set(bitmap);
      service.imageMeta.set({ fileName: 'm31.png', width: 8, height: 8 });
      service.allStars.set(STARS);
      const result: ExportResult = {
        blob: new Blob(['x']),
        filename: 'm31_astrospike_8_8.png',
        sizeBytes: 1,
      };
      exportSpy.exportImage.and.resolveTo(result);

      await service.exportCurrent();

      expect(exportSpy.exportImage).toHaveBeenCalled();
      expect(service.lastExport()).toBe(result);
      expect(service.exportError()).toBeNull();
      expect(service.isExporting()).toBeFalse();
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_export', {
        format: 'png',
      });
    });

    it('should surface an export error and settle the flag on failure', async () => {
      const bitmap = await buildBitmap(8, 8);
      service.sourceImage.set(bitmap);
      service.imageMeta.set({ fileName: 'm31.png', width: 8, height: 8 });
      service.allStars.set(STARS);
      exportSpy.exportImage.and.rejectWith(new Error('encode failed'));
      const notify = spyOn(TestBed.inject(SharePromptService), 'notifyExportSucceeded');

      await service.exportCurrent();

      expect(service.exportError()).toBe(EXPORT_FAILED);
      expect(service.lastExport()).toBeNull();
      expect(service.isExporting()).toBeFalse();
      expect(notify).not.toHaveBeenCalled();
    });

    it('should invite the user to share once an export succeeds', async () => {
      const bitmap = await buildBitmap(8, 8);
      service.sourceImage.set(bitmap);
      service.imageMeta.set({ fileName: 'm31.png', width: 8, height: 8 });
      service.allStars.set(STARS);
      exportSpy.exportImage.and.resolveTo({ blob: new Blob(['x']), filename: 'm31.png', sizeBytes: 1 });
      const notify = spyOn(TestBed.inject(SharePromptService), 'notifyExportSucceeded');

      await service.exportCurrent();

      expect(notify).toHaveBeenCalledTimes(1);
    });
  });

  describe('the Diffusion preset', () => {
    it('should zero Length and seed the Glow amount when entered with Glow untouched', () => {
      service.applyPreset('diffusion');

      expect(service.presetId()).toBe('diffusion');
      expect(service.controls.length()).toBe(0);
      expect(service.controls.glow()).toBe(DIFFUSION_PRESET_SEED_AMOUNT);
    });

    it('should leave a Glow amount the user already raised alone', () => {
      service.updateControl('glow', 0.3);

      service.applyPreset('diffusion');

      expect(service.controls.glow()).toBe(0.3);
    });

    it('should restore Length, Glow and Brightness when leaving for a spike preset', () => {
      service.updateControl('length', 1.8);
      service.updateControl('glow', 0.25);
      service.updateControl('brightness', 1.4);

      service.applyPreset('diffusion');
      service.updateControl('brightness', 0.6);
      service.applyPreset('jwst');

      expect(service.presetId()).toBe('jwst');
      expect(service.controls.length()).toBe(1.8);
      expect(service.controls.glow()).toBe(0.25);
      expect(service.controls.brightness()).toBe(1.4);
    });

    it('should not re-snapshot the zeroed controls when re-applied while active', () => {
      service.updateControl('length', 2);

      service.applyPreset('diffusion');
      service.applyPreset('diffusion');
      service.applyPreset('classic');

      expect(service.controls.length()).toBe(2);
    });

    it('should leave Mist at zero when entered, since only the halos are seeded', () => {
      service.applyPreset('diffusion');

      expect(service.controls.mist()).toBe(0);
    });

    it('should keep a Mist amount set inside the mode when leaving for a spike preset', () => {
      // Mist is not part of the mode's snapshot: it is a pass over the photo
      // itself rather than a halo control, so the amount stays wherever the
      // user last put it instead of springing back on the way out.
      service.updateControl('mist', 0.4);
      service.applyPreset('diffusion');
      expect(service.controls.mist()).toBe(0.4);

      service.updateControl('mist', 0.8);
      service.applyPreset('jwst');

      expect(service.controls.mist()).toBe(0.8);
    });

    it('should reset to the defaults and drop the snapshot when Reset runs inside the mode', () => {
      service.updateControl('length', 2.2);
      service.applyPreset('diffusion');

      service.resetAll();

      expect(service.presetId()).toBe('classic');
      expect(service.controls.length()).toBe(CONTROLS['length'].initial);
      expect(service.controls.glow()).toBe(CONTROLS['glow'].initial);
      // A stale snapshot must not resurrect the pre-mode values later.
      service.applyPreset('jwst');
      expect(service.controls.length()).toBe(CONTROLS['length'].initial);
    });
  });

  describe('loadSampleImage', () => {
    it('should fetch the bundled sample and load it under the sample analytics source', async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'sample.jpg', width: 8, height: 8 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      spyOn(window, 'fetch').and.resolveTo(
        new Response(new Blob(['x'], { type: 'image/jpeg' }), { status: 200 }),
      );

      await service.loadSampleImage();

      expect(imageLoadSpy.loadImageFile).toHaveBeenCalledTimes(1);
      const file = imageLoadSpy.loadImageFile.calls.mostRecent().args[0];
      // Which of the two samples arrives depends on the Karma window's width;
      // both are legitimate, the point is that a bundled sample was chosen.
      expect([SAMPLE_IMAGE_FILE_NAME, SAMPLE_IMAGE_MOBILE_FILE_NAME]).toContain(file.name);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith(
        'astrospike_image_loaded',
        jasmine.objectContaining({ source: 'sample' }),
      );
    });

    it("should stand aside when the user's own image wins the race", async () => {
      const bitmap = await buildBitmap(8, 8);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'mine.png', width: 8, height: 8 },
      });
      detectionSpy.detect.and.resolveTo([...STARS]);
      let releaseFetch: (response: Response) => void = () => undefined;
      spyOn(window, 'fetch').and.returnValue(
        new Promise<Response>((resolve) => {
          releaseFetch = resolve;
        }),
      );

      const samplePromise = service.loadSampleImage();
      await service.loadImage(new File([''], 'mine.png', { type: 'image/png' }));
      releaseFetch(new Response(new Blob(['x'], { type: 'image/jpeg' }), { status: 200 }));
      await samplePromise;

      // Only the user's load reached the loader; the sample stepped aside.
      expect(imageLoadSpy.loadImageFile).toHaveBeenCalledTimes(1);
      expect(imageLoadSpy.loadImageFile.calls.mostRecent().args[0].name).toBe('mine.png');
    });

    it('should log a failed fetch and leave the editor clean for the dropzone', async () => {
      spyOn(window, 'fetch').and.resolveTo(new Response(null, { status: 404 }));
      const consoleSpy = spyOn(console, 'error');

      await service.loadSampleImage();

      expect(consoleSpy).toHaveBeenCalled();
      expect(service.hasImage()).toBeFalse();
      // The sample is a nicety; its failure must never read as a user error.
      expect(service.imageError()).toBeNull();
    });
  });

  // ==================== Added with undo/redo, custom presets and the brush ====================

  /** A saved look built on JWST with a longer Length. */
  function makeCustomPreset(id: string, length: number): CustomPreset {
    const base = defaultLook();
    return {
      id,
      name: `Look ${id}`,
      look: {
        ...base,
        presetId: 'jwst',
        spikeCount: 6,
        controls: { ...base.controls, length },
        customPresetId: id,
      },
    };
  }

  /** Makes the loader and detector succeed with the four fixture stars. */
  async function stubSuccessfulLoad(): Promise<void> {
    const bitmap = await buildBitmap(64, 64);
    imageLoadSpy.loadImageFile.and.resolveTo({
      bitmap,
      meta: { fileName: 'm31.png', width: 64, height: 64 },
    });
    detectionSpy.detect.and.resolveTo([...STARS]);
  }

  /** Puts a ready image with the fixture stars in place, recording no history. */
  async function placeReadyImage(): Promise<void> {
    service.sourceImage.set(await buildBitmap(64, 64));
    service.imageMeta.set({ fileName: 'm31.png', width: 64, height: 64 });
    service.allStars.set(STARS);
  }

  describe('undo and redo', () => {
    let now: number;

    beforeEach(async () => {
      now = 1000;
      // The coalescing window is measured with performance.now, which
      // jasmine.clock does not mock.
      spyOn(performance, 'now').and.callFake(() => now);
      await placeReadyImage();
    });

    it('should have nothing to undo or redo at first', () => {
      expect(service.canUndo()).toBeFalse();
      expect(service.canRedo()).toBeFalse();
    });

    it('should undo and redo a slider change', () => {
      service.updateControl('length', 2);

      service.undo();
      expect(service.controls.length()).toBe(CONTROLS.length.initial);
      expect(service.canRedo()).toBeTrue();

      service.redo();
      expect(service.controls.length()).toBe(2);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_undo', {});
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_redo', {});
    });

    it('should undo a whole slider drag in one step', () => {
      service.updateControl('length', 1.5);
      now += 300;
      service.updateControl('length', 2);
      now += 300;
      service.updateControl('length', 2.5);

      service.undo();

      expect(service.controls.length()).toBe(CONTROLS.length.initial);
      expect(service.canUndo()).toBeFalse();
    });

    it('should start a new step after a pause longer than the join window', () => {
      service.updateControl('length', 1.5);
      now += EDIT_COALESCE_WINDOW_MS + 1;
      service.updateControl('length', 2);

      service.undo();

      expect(service.controls.length()).toBe(1.5);
      expect(service.canUndo()).toBeTrue();
    });

    it('should keep quick changes to two different sliders as separate steps', () => {
      service.updateControl('length', 2);
      now += 10;
      service.updateControl('glow', 0.5);

      service.undo();

      expect(service.controls.glow()).toBe(CONTROLS.glow.initial);
      expect(service.controls.length()).toBe(2);
    });

    it('should drop the redo side when a new edit is made after an undo', () => {
      service.updateControl('length', 2);
      service.undo();
      expect(service.canRedo()).toBeTrue();

      service.updateControl('glow', 0.3);

      expect(service.canRedo()).toBeFalse();
    });

    it('should not record a slider set to the value it already has', () => {
      service.updateControl('length', CONTROLS.length.initial);
      expect(service.canUndo()).toBeFalse();
    });

    const mutators: readonly { name: string; edit: () => void; read: () => unknown }[] = [
      { name: 'a preset change', edit: () => service.applyPreset('jwst'), read: () => service.look() },
      { name: 'an arm-count change', edit: () => service.setSpikeCount(6), read: () => service.spikeCount() },
      { name: 'a star toggle', edit: () => service.toggleStar(0), read: () => service.overrides() },
      {
        name: 'a star tweak',
        edit: () => service.adjustStar(0, { lengthFactor: 2 }),
        read: () => service.starAdjustments(),
      },
      { name: 'a star move', edit: () => service.moveStar(0, 3, 3), read: () => service.allStars() },
      {
        name: 'a brush stroke',
        edit: () => {
          service.beginExcludeStroke({ x: 10, y: 20 }, 0.6);
          service.endExcludeStroke();
        },
        read: () => service.excludeStrokes(),
      },
    ];
    for (const { name, edit, read } of mutators) {
      it(`should take back ${name} in one undo step`, () => {
        const before = read();

        edit();
        expect(service.canUndo()).toBeTrue();
        service.undo();

        expect(read()).toEqual(before);
        expect(service.canUndo()).toBeFalse();
      });
    }

    it('should take back a Reset', () => {
      service.updateControl('length', 2);
      now += EDIT_COALESCE_WINDOW_MS + 1;
      service.resetAll();
      expect(service.controls.length()).toBe(CONTROLS.length.initial);

      service.undo();

      expect(service.controls.length()).toBe(2);
    });

    it('should take back dropping a star tweak', () => {
      service.adjustStar(0, { lengthFactor: 2 });
      service.resetStarAdjustment(0);

      service.undo();

      expect(service.adjustmentFor(0).lengthFactor).toBe(2);
    });

    it('should not re-apply a preset that changes nothing as an undo step', () => {
      service.applyPreset('classic');
      expect(service.canUndo()).toBeFalse();
    });

    it('should refuse to undo or redo while the editor is busy', () => {
      service.updateControl('length', 2);
      service.isDetecting.set(true);

      service.undo();
      expect(service.controls.length()).toBe(2);

      service.isDetecting.set(false);
      service.undo();
      service.isDetecting.set(true);
      service.redo();
      expect(service.controls.length()).toBe(CONTROLS.length.initial);
    });

    it('should forget the history when a new image loads', async () => {
      service.updateControl('length', 2);
      await stubSuccessfulLoad();

      await service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));

      expect(service.canUndo()).toBeFalse();
      expect(service.canRedo()).toBeFalse();
    });

    it('should forget an edit made while detection was running once the stars arrive', async () => {
      const bitmap = await buildBitmap(64, 64);
      imageLoadSpy.loadImageFile.and.resolveTo({
        bitmap,
        meta: { fileName: 'm31.png', width: 64, height: 64 },
      });
      let releaseStars: (stars: DetectedStar[]) => void = () => undefined;
      detectionSpy.detect.and.returnValue(
        new Promise<DetectedStar[]>((resolve) => {
          releaseStars = resolve;
        }),
      );

      const loading = service.loadImage(new File([''], 'm31.png', { type: 'image/png' }));
      await new Promise((resolve) => setTimeout(resolve));
      expect(service.isDetecting()).toBeTrue();
      service.updateControl('length', 2);
      expect(service.canUndo()).toBeTrue();
      releaseStars([...STARS]);
      await loading;

      expect(service.canUndo()).toBeFalse();
      expect(service.allStars()).toEqual(STARS);
      expect(service.controls.length()).toBe(2);
    });

    it('should forget the history when the image is cleared', () => {
      service.updateControl('length', 2);

      service.clearImage();

      expect(service.canUndo()).toBeFalse();
    });
  });

  describe('custom presets', () => {
    it('should apply the whole saved look and name it in the picker', () => {
      service.applyCustomPreset(makeCustomPreset('p1', 2));

      expect(service.presetId()).toBe('jwst');
      expect(service.spikeCount()).toBe(6);
      expect(service.controls.length()).toBe(2);
      expect(service.customPresetId()).toBe('p1');
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_custom_preset_applied', {
        preset: 'jwst',
      });
    });

    it('should let the user undo applying a saved look', () => {
      service.applyCustomPreset(makeCustomPreset('p1', 2));

      service.undo();

      expect(service.look()).toEqual(defaultLook());
    });

    it('should not spend an undo step on re-applying the look already on screen', () => {
      const preset = makeCustomPreset('p1', 2);
      service.applyCustomPreset(preset);

      service.applyCustomPreset(preset);
      service.undo();

      expect(service.look()).toEqual(defaultLook());
      expect(service.canUndo()).toBeFalse();
    });

    it('should name a just-saved preset without touching the look or the history', () => {
      service.updateControl('length', 2);
      const lookBefore = service.look();
      const preset = makeCustomPreset('p1', 2);

      service.noteCustomPresetSaved(preset, true);

      expect(service.customPresetId()).toBe('p1');
      expect(service.look().controls).toEqual(lookBefore.controls);
      expect(service.look().presetId).toBe(lookBefore.presetId);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_custom_preset_saved', {
        preset: 'jwst',
        replaced: true,
      });
      service.undo();
      expect(service.canUndo()).toBeFalse();
    });

    it('should name an updated preset as the active one', () => {
      service.noteCustomPresetUpdated(makeCustomPreset('p2', 2));

      expect(service.customPresetId()).toBe('p2');
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_custom_preset_updated', {
        preset: 'jwst',
      });
    });

    it('should stop naming a deleted preset and keep its look on screen', () => {
      service.applyCustomPreset(makeCustomPreset('p1', 2));

      service.noteCustomPresetDeleted('p1');

      expect(service.customPresetId()).toBeNull();
      expect(service.presetId()).toBe('jwst');
      expect(service.controls.length()).toBe(2);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_custom_preset_deleted', {});
    });

    it('should keep naming the active preset when a different one is deleted', () => {
      service.applyCustomPreset(makeCustomPreset('p1', 2));

      service.noteCustomPresetDeleted('p2');

      expect(service.customPresetId()).toBe('p1');
    });

    it('should drop the saved look name when a built-in preset is picked', () => {
      service.applyCustomPreset(makeCustomPreset('p1', 2));

      service.applyPreset('classic');

      expect(service.customPresetId()).toBeNull();
      // The sliders carry over, as they do between built-ins.
      expect(service.controls.length()).toBe(2);
    });
  });

  describe('compare divider', () => {
    it('should start in from the left edge, clear of the phone swipe-back zone', () => {
      expect(service.comparePosition()).toBe(COMPARE_INITIAL_POSITION);
    });

    it('should report a fresh editor as clean with the divider at its start', () => {
      expect(service.isDirty()).toBeFalse();
    });

    it('should report a moved divider as dirty and return it to its start on Reset', () => {
      service.comparePosition.set(0);
      expect(service.isDirty()).toBeTrue();

      service.resetAll();

      expect(service.comparePosition()).toBe(COMPARE_INITIAL_POSITION);
      expect(service.isDirty()).toBeFalse();
    });
  });

  describe('clearImage', () => {
    it('should keep the look while removing the image', async () => {
      await placeReadyImage();
      service.applyPreset('jwst');
      service.updateControl('length', 2);
      service.exportFormat.set('jpeg');

      service.clearImage();

      expect(service.hasImage()).toBeFalse();
      expect(service.allStars()).toEqual([]);
      expect(service.presetId()).toBe('jwst');
      expect(service.controls.length()).toBe(2);
      expect(service.exportFormat()).toBe('jpeg');
    });
  });

  describe('loadPastedImage', () => {
    it('should load the pasted file like a dropped one and count the paste', async () => {
      await stubSuccessfulLoad();
      const file = new File([''], 'pasted.png', { type: 'image/png' });

      await service.loadPastedImage(file);

      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_image_pasted', {});
      expect(imageLoadSpy.loadImageFile).toHaveBeenCalledWith(file);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith(
        'astrospike_image_loaded',
        jasmine.objectContaining({ source: 'user' }),
      );
      expect(service.allStars()).toEqual(STARS);
    });
  });

  describe('hide-spikes brush', () => {
    beforeEach(async () => {
      // Stars 0 and 1 are inside the default brightness cut; 2 and 3 are not.
      await placeReadyImage();
    });

    /** Paints (or erases, per the brush mode) one dab over an image point. */
    function dab(x: number, y: number, radius = 0.6): void {
      service.beginExcludeStroke({ x, y }, radius);
      service.endExcludeStroke();
    }

    function renderedIds(): number[] {
      return service.renderedStars().map((star) => star.id);
    }

    it('should enter brush mode and set aside the other canvas tools', () => {
      service.toggleAddStarMode();
      service.starControlsId.set(1);
      service.hoveredStarId.set(0);

      service.toggleBrushMode();

      expect(service.isBrushing()).toBeTrue();
      expect(service.isAddingStar()).toBeFalse();
      expect(service.starControlsId()).toBeNull();
      expect(service.hoveredStarId()).toBeNull();
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_brush_opened', {});
    });

    it('should leave brush mode on a second toggle and keep the painted areas', () => {
      service.toggleBrushMode();
      dab(10, 20);

      service.toggleBrushMode();

      expect(service.isBrushing()).toBeFalse();
      expect(service.excludeStrokes().length).toBe(1);
      expect(renderedIds()).toEqual([1]);
    });

    it('should leave brush mode when place-a-star mode is switched on', () => {
      service.toggleBrushMode();

      service.toggleAddStarMode();

      expect(service.isBrushing()).toBeFalse();
      expect(service.isAddingStar()).toBeTrue();
    });

    it('should start a stroke in the current brush mode', () => {
      service.brushMode.set('erase');

      service.beginExcludeStroke({ x: 5, y: 6 }, 4);

      expect(service.activeStroke()).toEqual({ mode: 'erase', radius: 4, points: [{ x: 5, y: 6 }] });
    });

    it('should not start a stroke without an image or with no brush size', () => {
      service.beginExcludeStroke({ x: 5, y: 6 }, 0);
      expect(service.activeStroke()).toBeNull();

      service.sourceImage.set(null);
      service.beginExcludeStroke({ x: 5, y: 6 }, 4);

      expect(service.activeStroke()).toBeNull();
      expect(service.canUndo()).toBeFalse();
    });

    it('should extend the stroke in progress and finish it into the painted areas', () => {
      service.beginExcludeStroke({ x: 1, y: 1 }, 2);
      service.extendExcludeStroke({ x: 2, y: 2 });
      service.extendExcludeStroke({ x: 3, y: 3 });

      service.endExcludeStroke();

      expect(service.activeStroke()).toBeNull();
      expect(service.excludeStrokes()).toEqual([
        { mode: 'paint', radius: 2, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] },
      ]);
    });

    it('should ignore a brush move when no stroke is in progress', () => {
      service.extendExcludeStroke({ x: 2, y: 2 });
      expect(service.activeStroke()).toBeNull();
    });

    it('should hide the spikes of a star under the stroke while it is still being painted', () => {
      service.beginExcludeStroke({ x: 10, y: 20 }, 0.6);

      expect(service.excludedStarIds().has(0)).toBeTrue();
      expect(renderedIds()).toEqual([1]);
    });

    it('should take spikes away from painted stars only', () => {
      dab(10, 20);

      expect([...service.excludedStarIds()]).toEqual([0]);
      expect(renderedIds()).toEqual([1]);
      expect(service.renderParams()?.stars.map((star) => star.id)).toEqual([1]);
    });

    it('should give spikes back where an erasing stroke passes', () => {
      dab(10, 20);
      service.brushMode.set('erase');

      dab(10, 20);

      expect(service.excludedStarIds().size).toBe(0);
      expect(renderedIds()).toEqual([0, 1]);
    });

    it('should still show a star the user turned on inside a painted area', () => {
      service.overrides.set(new Map([[0, true]]));
      service.excludeStrokes.set([{ mode: 'paint', radius: 0.6, points: [{ x: 10, y: 20 }] }]);

      expect(renderedIds()).toEqual([0, 1]);
    });

    it('should bring a hidden star back when it is clicked', () => {
      dab(10, 20);

      service.toggleStar(0);

      expect(renderedIds()).toEqual([0, 1]);
      expect(service.overrides().get(0)).toBeTrue();
    });

    it('should hide a star that was turned on when a later stroke paints over it', () => {
      service.toggleStar(3); // beyond the cut, so it is forced on
      service.toggleStar(2);
      expect(renderedIds()).toEqual([0, 1, 2, 3]);

      dab(13, 23);

      expect(service.overrides().has(3)).toBeFalse();
      expect(service.overrides().get(2)).toBeTrue();
      expect(renderedIds()).toEqual([0, 1, 2]);
    });

    it('should leave turned-on stars alone when erasing', () => {
      service.toggleStar(3);
      service.brushMode.set('erase');

      dab(13, 23);

      expect(service.overrides().get(3)).toBeTrue();
    });

    it('should count only the spikes the areas take away', () => {
      expect(service.hiddenSpikeCount()).toBe(0);

      dab(10, 20); // inside the cut: loses its spikes
      dab(13, 23); // below the cut: had no spikes to lose

      expect(service.hiddenSpikeCount()).toBe(1);
    });

    it('should make the look dirty once an area is painted', () => {
      expect(service.isDirty()).toBeFalse();

      dab(10, 20);

      expect(service.isDirty()).toBeTrue();
    });

    it('should undo each stroke as one step, however many points it has', () => {
      dab(10, 20);
      service.beginExcludeStroke({ x: 30, y: 30 }, 2);
      service.extendExcludeStroke({ x: 31, y: 30 });
      service.extendExcludeStroke({ x: 32, y: 30 });
      service.endExcludeStroke();

      service.undo();
      expect(service.excludeStrokes().length).toBe(1);

      service.undo();
      expect(service.excludeStrokes()).toEqual([]);
      expect(service.canUndo()).toBeFalse();
    });

    it('should refuse to undo in the middle of a stroke', () => {
      dab(10, 20);
      service.beginExcludeStroke({ x: 30, y: 30 }, 2);

      service.undo();
      expect(service.activeStroke()).not.toBeNull();
      expect(service.excludeStrokes().length).toBe(1);

      service.endExcludeStroke();
      expect(service.excludeStrokes().length).toBe(2);
    });

    it('should refuse to redo in the middle of a stroke', () => {
      dab(10, 20);
      service.undo();
      expect(service.canRedo()).toBeTrue();
      // Painting starts a new line of edits, so the redo side is dropped
      // the moment the stroke begins.
      service.beginExcludeStroke({ x: 30, y: 30 }, 2);

      service.redo();

      expect(service.activeStroke()).not.toBeNull();
      expect(service.excludeStrokes()).toEqual([]);
    });

    it('should clear every painted area as one undo step', () => {
      dab(10, 20);
      dab(13, 23);

      service.clearExcludeAreas();
      expect(service.excludeStrokes()).toEqual([]);
      expect(renderedIds()).toEqual([0, 1]);
      expect(analyticsSpy.trackEvent).toHaveBeenCalledWith('astrospike_brush_cleared', {});

      service.undo();
      expect(service.excludeStrokes().length).toBe(2);
    });

    it('should record nothing when there is nothing to clear', () => {
      service.clearExcludeAreas();

      expect(service.canUndo()).toBeFalse();
      expect(analyticsSpy.trackEvent).not.toHaveBeenCalledWith('astrospike_brush_cleared', {});
    });

    it('should remove the painted areas and leave brush mode on Reset', () => {
      service.toggleBrushMode();
      dab(10, 20);
      service.beginExcludeStroke({ x: 30, y: 30 }, 2);

      service.resetAll();

      expect(service.excludeStrokes()).toEqual([]);
      expect(service.activeStroke()).toBeNull();
      expect(service.isBrushing()).toBeFalse();
      expect(renderedIds()).toEqual([0, 1]);
    });

    it('should remove the painted areas and leave brush mode when a new image loads', async () => {
      service.toggleBrushMode();
      dab(10, 20);
      await stubSuccessfulLoad();

      await service.loadImage(new File([''], 'next.png', { type: 'image/png' }));

      expect(service.excludeStrokes()).toEqual([]);
      expect(service.activeStroke()).toBeNull();
      expect(service.isBrushing()).toBeFalse();
    });
  });
});
