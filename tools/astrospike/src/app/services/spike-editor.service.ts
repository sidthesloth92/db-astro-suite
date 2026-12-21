import { DOCUMENT } from '@angular/common';
import {
  computed,
  inject,
  Injectable,
  OnDestroy,
  signal,
  WritableSignal,
} from '@angular/core';
import { AnalyticsService, MOBILE_BREAKPOINT_PX, SharePromptService } from '@db-astro-suite/ui';
import { COMPARE_INITIAL_POSITION } from '../constants/compare-handle.constants';
import { CONTROLS } from '../constants/controls.constants';
import {
  DETECTION_FAILED,
  EXPORT_FAILED,
  EXPORT_NOT_READY,
  IMAGE_LOAD_FAILED,
} from '../constants/editor-messages.constants';
import {
  EDIT_COALESCE_WINDOW_MS,
  EDIT_HISTORY_LIMIT,
} from '../constants/edit-history.constants';
import { DEFAULT_JPEG_QUALITY } from '../constants/export.constants';
import {
  DEFAULT_PRESET_ID,
  DIFFUSION_PRESET_SEED_AMOUNT,
  SPIKE_PRESETS,
} from '../constants/spike-presets.constants';
import {
  MANUAL_STAR_AREA,
  MANUAL_STAR_SNAP_RADIUS_PX,
  MANUAL_STAR_WINDOW_RADIUS_PX,
} from '../constants/manual-star.constants';
import {
  SAMPLE_IMAGE_FILE_NAME,
  SAMPLE_IMAGE_MOBILE_FILE_NAME,
  SAMPLE_IMAGE_MOBILE_URL,
  SAMPLE_IMAGE_URL,
} from '../constants/sample-image.constants';
import { BRUSH_SIZE_DEFAULT_CSS_PX } from '../constants/exclude-area.constants';
import { DEFAULT_STAR_ADJUSTMENT } from '../constants/star-adjustment.constants';
import { CustomPreset } from '../models/custom-preset.model';
import { DetectedStar } from '../models/detected-star.model';
import { StarDetectionError, SupersededError } from '../models/detection.error';
import { EditHistory } from '../models/edit-history.model';
import { EditorControlKey } from '../models/editor-controls.model';
import { EditorLook } from '../models/editor-look.model';
import { EditorSnapshot } from '../models/editor-snapshot.model';
import {
  ExcludeStroke,
  ExcludeStrokeMode,
  ExcludeStrokePoint,
} from '../models/exclude-area.model';
import { ExportFormat, ExportResult } from '../models/export-result.model';
import { DiffusionModeSnapshot } from '../models/diffusion-mode-snapshot.model';
import { ImageLoadError } from '../models/image-load.error';
import { LoadedImage, LoadedImageResult } from '../models/loaded-image.model';
import { SpikePresetId } from '../models/spike-preset.model';
import { SpikeRenderParams } from '../models/spike-render-params.model';
import { StarAdjustment } from '../models/star-adjustment.model';
import { emptyHistory, recordHistory, redoHistory, undoHistory } from '../utils/edit-history.util';
import { defaultLook } from '../utils/editor-look.util';
import {
  applyStrokeToHidden,
  isSameIdSet,
  isUnderStroke,
  starsInExcludedArea,
} from '../utils/exclude-area.util';
import { fluxReferenceFor } from '../utils/flux-reference.util';
import { imageFileFormat } from '../utils/image-format.util';
import { fluxForManualPeak, fluxSortedInsertIndex } from '../utils/manual-star.util';
import { refineStar } from '../utils/star-refine.util';
import { applyOverrides } from '../utils/star-overrides.util';
import { sliceCountForValue } from '../utils/stars-cut.util';
import { ImageLoadService } from './image-load.service';
import { SpikeExportService } from './spike-export.service';
import { StarDetectionService } from './star-detection.service';

/**
 * @class SpikeEditorService
 * @description
 * Single source of truth for the AstroSpike editor. Holds the loaded image,
 * the detected star cache, every user control, per-star overrides, and export
 * state as Angular signals, and orchestrates the load → detect → render →
 * export flow across the image, detection, and export services.
 *
 * Detection runs exactly once per loaded image: `allStars` is a flux-sorted
 * cache that control changes never re-compute — the spike cut, overrides, and
 * render params are all derived signals over that cache.
 *
 * @responsibilities
 * - Own image lifecycle (load, replace, clear) and its loading/error state
 * - Run star detection once per image and cache the result
 * - Expose derived render parameters for the preview stage and export
 * - Manage per-star include/exclude overrides and the compare slider
 * - Orchestrate exports and surface every failure to the UI
 * - Keep the undo and redo history of the look and the star edits
 */
@Injectable({ providedIn: 'root' })
export class SpikeEditorService implements OnDestroy {
  private readonly imageLoadService = inject(ImageLoadService);
  private readonly starDetectionService = inject(StarDetectionService);
  private readonly spikeExportService = inject(SpikeExportService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly sharePrompt = inject(SharePromptService);
  private readonly document = inject(DOCUMENT);

  /** The look the controls start on: the defaults. */
  private readonly initialLook: EditorLook = defaultLook();

  // ==================== Image State ====================

  /** The decoded full-resolution source image, or null before a load. */
  public readonly sourceImage = signal<ImageBitmap | null>(null);

  /** Metadata (name, dimensions) of the loaded image, or null. */
  public readonly imageMeta = signal<LoadedImage | null>(null);

  /** True while a file is being validated and decoded. */
  public readonly isImageLoading = signal<boolean>(false);

  /** User-facing image load error, or null when healthy. */
  public readonly imageError = signal<string | null>(null);

  // ==================== Detection State ====================

  /** True while star detection is running on the loaded image. */
  public readonly isDetecting = signal<boolean>(false);

  /** User-facing detection error, or null when healthy. */
  public readonly detectionError = signal<string | null>(null);

  /**
   * Flux-descending cache of every detected star for the current image.
   * Populated once per load — control changes never trigger re-detection.
   */
  public readonly allStars = signal<readonly DetectedStar[]>([]);

  // ==================== Control State ====================

  /** Identifier of the active spike preset. */
  public readonly presetId = signal<SpikePresetId>(this.initialLook.presetId);

  /**
   * Id of the custom preset the look was last applied from, or null. It only
   * names the preset in the picker: the look itself lives in the controls, and
   * moving a slider afterwards does not clear it, exactly as moving a slider
   * does not clear a built-in preset.
   */
  public readonly customPresetId = signal<string | null>(this.initialLook.customPresetId);

  /**
   * Config-driven editor slider signals, initialized from CONTROLS metadata:
   * stars (cut), length, chroma, glow, mist, brightness, rotation.
   */
  public readonly controls: Record<EditorControlKey, WritableSignal<number>> = {
    stars: signal(this.initialLook.controls.stars),
    length: signal(this.initialLook.controls.length),
    chroma: signal(this.initialLook.controls.chroma),
    glow: signal(this.initialLook.controls.glow),
    mist: signal(this.initialLook.controls.mist),
    brightness: signal(this.initialLook.controls.brightness),
    rotation: signal(this.initialLook.controls.rotation),
  };

  /** Number of spike arms rendered per star. */
  public readonly spikeCount = signal<4 | 6>(this.initialLook.spikeCount);

  // ==================== Interaction State ====================

  /**
   * Per-star manual overrides keyed by star id: `true` force-includes a star
   * beyond the brightness cut, `false` force-excludes one inside it.
   */
  public readonly overrides = signal<ReadonlyMap<number, boolean>>(new Map());

  /** Id of the star currently under the pointer, or null. */
  public readonly hoveredStarId = signal<number | null>(null);

  /**
   * Id of the star whose per-star controls are open in the pane, or null.
   *
   * Opening is a deliberate act (a double-click on the star) — a plain click
   * only toggles that star's spikes and marks nothing, so the canvas stays
   * clean while the user works through a field star by star. While a star IS
   * open, the stage rings it: with its controls docked in the side pane, that
   * ring is the only thing tying the two together.
   */
  public readonly starControlsId = signal<number | null>(null);

  /**
   * Per-star spike tweaks keyed by star id. Only stars the user actually
   * adjusted appear here; everything else renders on the global controls.
   */
  public readonly starAdjustments = signal<ReadonlyMap<number, StarAdjustment>>(new Map());

  /**
   * True while the canvas is in place-a-star mode, where a click marks a star
   * detection missed instead of toggling the spikes of one it found.
   */
  public readonly isAddingStar = signal<boolean>(false);

  /**
   * Ids of stars the user placed by hand. They behave exactly like detected
   * stars once placed — draggable, tunable, toggleable — so this set exists
   * only to keep the reported detection count and their labels honest.
   */
  public readonly manualStarIds = signal<ReadonlySet<number>>(new Set());

  /**
   * True while the canvas is in brush mode, where dragging paints (or erases)
   * the areas whose stars get no spikes.
   */
  public readonly isBrushing = signal<boolean>(false);

  /** Whether the brush paints hidden area or erases it. */
  public readonly brushMode = signal<ExcludeStrokeMode>('paint');

  /** Brush radius in on-screen CSS pixels, so it feels the same at any zoom. */
  public readonly brushSize = signal<number>(BRUSH_SIZE_DEFAULT_CSS_PX);

  /**
   * Finished brush strokes over the current image, oldest first. Together
   * with {@link activeStroke} they mark the areas whose stars get no spikes
   * and no glow.
   */
  public readonly excludeStrokes = signal<readonly ExcludeStroke[]>([]);

  /**
   * The stroke being painted right now, or null between strokes. Kept apart
   * from the finished strokes so that painting only re-tests this one stroke,
   * and so nothing (an undo, a reset) can ever append to the wrong stroke.
   */
  public readonly activeStroke = signal<ExcludeStroke | null>(null);

  /** Before/after compare divider position in [0, 1]. */
  public readonly comparePosition = signal<number>(COMPARE_INITIAL_POSITION);

  // ==================== Export State ====================

  /** Selected export encoding. */
  public readonly exportFormat = signal<ExportFormat>('png');

  /** JPEG encoder quality in (0, 1]. */
  public readonly jpegQuality = signal<number>(DEFAULT_JPEG_QUALITY);

  /** True while an export is rendering/encoding. */
  public readonly isExporting = signal<boolean>(false);

  /** User-facing export error, or null when healthy. */
  public readonly exportError = signal<string | null>(null);

  /** The most recent successful export, or null. */
  public readonly lastExport = signal<ExportResult | null>(null);

  // ==================== Derived State ====================

  /** The active spike preset object. */
  public readonly preset = computed(() => SPIKE_PRESETS[this.presetId()]);

  /** How many of the brightest stars the stars-cut slider keeps visible. */
  public readonly visibleStarCount = computed(() =>
    sliceCountForValue(this.controls.stars(), this.allStars().length),
  );

  /** Ids of the stars hidden by the finished strokes alone. */
  private readonly settledExcludedStarIds = computed(() =>
    starsInExcludedArea(this.allStars(), this.excludeStrokes()),
  );

  /**
   * Ids of the stars inside a painted area, the stroke in progress included.
   * A brush move that changes no star's state returns an equal set, which
   * stops the spikes re-rendering on every pointer move.
   */
  public readonly excludedStarIds = computed(
    () => {
      const settled = this.settledExcludedStarIds();
      const active = this.activeStroke();
      return active === null ? settled : applyStrokeToHidden(this.allStars(), settled, active);
    },
    { equal: isSameIdSet },
  );

  /** Stars the brightness cut and the overrides give spikes, before any area. */
  private readonly cutStars = computed(() =>
    applyOverrides(this.allStars(), this.visibleStarCount(), this.overrides()),
  );

  /**
   * Stars that actually receive spikes: the brightness cut plus overrides,
   * less any star inside a painted area. A star the user explicitly turned on
   * (clicked, or placed by hand) still shows inside an area: painting clears
   * that choice for the stars it covers, so only a later click brings one back.
   */
  public readonly renderedStars = computed(() => {
    const overrides = this.overrides();
    const excluded = this.excludedStarIds();
    const stars = this.cutStars();
    return excluded.size === 0
      ? stars
      : stars.filter((star) => !excluded.has(star.id) || overrides.get(star.id) === true);
  });

  /**
   * How many stars the painted areas are taking spikes away from: stars that
   * would otherwise have them. Faint stars below the cut are not counted,
   * since they had no spikes to lose.
   */
  public readonly hiddenSpikeCount = computed(
    () => this.cutStars().length - this.renderedStars().length,
  );

  /**
   * Everything the spike renderer needs for the current frame, or null until
   * an image is loaded and detection has settled. `scale` stays 1 — the
   * preview stage applies its own preview scale on top.
   */
  public readonly renderParams = computed<SpikeRenderParams | null>(() => {
    const meta = this.imageMeta();
    if (this.sourceImage() === null || meta === null || this.isDetecting()) {
      return null;
    }
    const all = this.allStars();
    const forcedStarIds = new Set<number>();
    for (const [id, forcedOn] of this.overrides()) {
      if (forcedOn) {
        forcedStarIds.add(id);
      }
    }
    return {
      stars: this.renderedStars(),
      // Anchored on the detected list (never the rendered one, so toggling a
      // star off cannot rescale the others) through the outlier-robust
      // reference pick.
      fluxRef: fluxReferenceFor(all),
      forcedStarIds,
      adjustments: this.starAdjustments(),
      offsetX: 0,
      offsetY: 0,
      preset: this.preset(),
      spikeCount: this.spikeCount(),
      lengthFactor: this.controls.length(),
      intensityFactor: this.controls.brightness(),
      rotationDeg: this.controls.rotation(),
      glowFactor: this.controls.glow(),
      // Mist is the Diffusion mode's own pass. Its amount is remembered
      // across a trip out of the mode, so gating the value here — not just
      // hiding the slider — is what stops a remembered haze from lingering
      // on a spike preset with no control to turn it off.
      mistFactor: this.presetId() === 'diffusion' ? this.controls.mist() : 0,
      chromaFactor: this.controls.chroma(),
      imageMaxDimension: Math.max(meta.width, meta.height),
      scale: 1,
    };
  });

  /** How many stars detection found, excluding any the user placed by hand. */
  public readonly detectedStarCount = computed(
    () => this.allStars().length - this.manualStarIds().size,
  );

  /**
   * True once anything about the look departs from a freshly loaded image:
   * a preset, a slider, a toggled or tuned star, a placed star, or the compare
   * divider. Export format and JPEG quality are deliberately excluded — they
   * describe the output, not the look, and resetting the look should not throw
   * away the user's choice of file type.
   */
  public readonly isDirty = computed(() => {
    if (this.presetId() !== DEFAULT_PRESET_ID || this.customPresetId() !== null) {
      return true;
    }
    if (this.spikeCount() !== SPIKE_PRESETS[DEFAULT_PRESET_ID].spikeCount) {
      return true;
    }
    for (const key of Object.keys(this.controls) as EditorControlKey[]) {
      if (this.controls[key]() !== CONTROLS[key].initial) {
        return true;
      }
    }
    return (
      this.overrides().size > 0 ||
      this.starAdjustments().size > 0 ||
      this.manualStarIds().size > 0 ||
      this.excludeStrokes().length > 0 ||
      this.activeStroke() !== null ||
      this.comparePosition() !== COMPARE_INITIAL_POSITION
    );
  });

  /** True once a source image is loaded. */
  public readonly hasImage = computed(() => this.sourceImage() !== null);

  /** True while any load, detection, or export operation is in flight. */
  public readonly isBusy = computed(
    () => this.isImageLoading() || this.isDetecting() || this.isExporting(),
  );

  // ==================== Private State ====================

  /**
   * Monotonic id of the latest {@link loadImage} run. Terminal branches of
   * older runs (including superseded detections) compare against it before
   * touching state, so a stale run can never clobber a newer one.
   */
  private loadGeneration = 0;

  /**
   * The Length, Glow, and Brightness values as they were the moment the Glow
   * preset was entered, or null outside the mode. Entering the mode seeds
   * those controls, so leaving it restores them — switching back to a spike
   * preset must look the way that preset looked before the detour.
   */
  private readonly diffusionModeSnapshot = signal<DiffusionModeSnapshot | null>(
    this.initialLook.diffusionSnapshot,
  );

  /** Undo and redo history of the look and the star edits. */
  private readonly history = signal<EditHistory<EditorSnapshot>>(emptyHistory());

  /**
   * What the last recorded edit changed, or null when it must not be joined.
   * A change carrying the same tag soon after joins that edit's undo step.
   */
  private lastEditTag: string | null = null;

  /** When the last edit was recorded, in `performance.now()` milliseconds. */
  private lastEditAt = 0;

  // ==================== Look & History (derived) ====================

  /**
   * The whole look as one value: preset, arm count, every slider, what the
   * Diffusion mode restores on leaving, and the custom preset it came from.
   */
  public readonly look = computed<EditorLook>(() => ({
    presetId: this.presetId(),
    spikeCount: this.spikeCount(),
    controls: {
      stars: this.controls.stars(),
      length: this.controls.length(),
      chroma: this.controls.chroma(),
      glow: this.controls.glow(),
      mist: this.controls.mist(),
      brightness: this.controls.brightness(),
      rotation: this.controls.rotation(),
    },
    diffusionSnapshot: this.diffusionModeSnapshot(),
    customPresetId: this.customPresetId(),
  }));

  /** True while there is an edit to undo. */
  public readonly canUndo = computed(() => this.history().past.length > 0);

  /** True while there is an undone edit to redo. */
  public readonly canRedo = computed(() => this.history().future.length > 0);

  // ==================== Image Lifecycle ====================

  /**
   * Fetches the bundled sample astrophoto and loads it exactly as a dropped
   * file, so a first-time visitor sees spikes on real stars immediately. The
   * sample matches the screen: portrait Cygnus below the mobile breakpoint
   * (a landscape frame leaves most of a phone empty), landscape Pleiades
   * above it.
   *
   * A nicety, not a requirement: if the user beats the fetch with their own
   * image the sample steps aside, and if the fetch fails the studio simply
   * opens on the dropzone — the failure is logged, never shown.
   */
  async loadSampleImage(): Promise<void> {
    // Read the viewport directly: this runs from the app initializer, before
    // BreakpointService has had its first afterNextRender measurement.
    const width = this.document.defaultView?.innerWidth ?? Number.POSITIVE_INFINITY;
    const isMobile = width < MOBILE_BREAKPOINT_PX;
    const url = isMobile ? SAMPLE_IMAGE_MOBILE_URL : SAMPLE_IMAGE_URL;
    const fileName = isMobile ? SAMPLE_IMAGE_MOBILE_FILE_NAME : SAMPLE_IMAGE_FILE_NAME;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Sample image responded ${response.status}`);
      }
      const blob = await response.blob();
      if (this.hasImage() || this.isImageLoading()) {
        return; // The user already loaded their own image; theirs wins.
      }
      await this.loadImage(
        new File([blob], fileName, { type: blob.type || 'image/jpeg' }),
        'sample',
      );
    } catch (error) {
      console.error('Failed to load the sample image:', error);
    }
  }

  /**
   * Loads a new image and runs star detection on it exactly once.
   *
   * Resets overrides, hover, compare, and errors up front. Every terminal
   * branch — success, load error, detection error, or a superseded detection
   * — settles the loading flags (guarded by the run generation so a stale
   * run never disturbs a newer one).
   *
   * @param file The user-selected image file.
   * @param source Where the image came from — the bundled sample or the user.
   *   Carried into analytics so sample pageviews never read as user uploads.
   */
  async loadImage(file: File, source: 'user' | 'sample' = 'user'): Promise<void> {
    const generation = ++this.loadGeneration;
    this.resetInteractionState();
    this.clearHistory();
    this.imageError.set(null);
    this.detectionError.set(null);
    this.exportError.set(null);
    this.isImageLoading.set(true);

    let loaded: LoadedImageResult;
    try {
      loaded = await this.imageLoadService.loadImageFile(file);
    } catch (error) {
      if (generation === this.loadGeneration) {
        this.imageError.set(error instanceof ImageLoadError ? error.message : IMAGE_LOAD_FAILED);
      }
      this.settleLoadingFlags(generation);
      return;
    }

    if (generation !== this.loadGeneration) {
      loaded.bitmap.close(); // A newer load owns the editor now.
      return;
    }

    this.sourceImage()?.close();
    this.sourceImage.set(loaded.bitmap);
    this.imageMeta.set(loaded.meta);
    this.allStars.set([]);
    this.isImageLoading.set(false);
    this.isDetecting.set(true);

    try {
      const imageData = this.readImageData(loaded.bitmap);
      const stars = await this.starDetectionService.detect(imageData);
      if (generation === this.loadGeneration) {
        this.allStars.set(stars);
        // A slider moved while detection was running recorded an undo step
        // holding an empty star list. Undoing to it would wipe the stars that
        // just arrived, so the history starts over from the detected field.
        this.clearHistory();
        this.analyticsService.trackEvent('astrospike_image_loaded', {
          width: loaded.meta.width,
          height: loaded.meta.height,
          starCount: stars.length,
          source,
        });
        if (imageFileFormat(file) === 'tiff') {
          this.analyticsService.trackEvent('astrospike_tiff_loaded', {
            bitsPerSample: loaded.meta.sourceBitsPerSample ?? 8,
          });
        }
      }
    } catch (error) {
      // A superseded run is an expected, silent outcome — a newer image load
      // took over. Anything else surfaces to the user.
      if (!(error instanceof SupersededError) && generation === this.loadGeneration) {
        console.error('Star detection failed:', error);
        this.detectionError.set(DETECTION_FAILED);
      }
    } finally {
      this.settleLoadingFlags(generation);
    }
  }

  /**
   * Loads an image the user pasted from the clipboard. Identical to a dropped
   * file apart from the analytics event that counts how often paste is used.
   * @param file The pasted image file.
   */
  async loadPastedImage(file: File): Promise<void> {
    this.analyticsService.trackEvent('astrospike_image_pasted', {});
    await this.loadImage(file);
  }

  /**
   * Clears the loaded image and everything that belonged to it: stars,
   * overrides, per-star tweaks, the undo history, export results, and every
   * flag.
   *
   * The look survives: preset, arm count, sliders, and the export format and
   * quality. Those belong to the user's work, not to the image. On a phone,
   * removing the image is the only way to load another one, so this keeps
   * that the same as dropping a new image on desktop, which has always kept
   * the look. Reset is what returns the look to its defaults.
   */
  clearImage(): void {
    this.loadGeneration++; // Invalidate any in-flight load/detection run.
    this.sourceImage()?.close();
    this.sourceImage.set(null);
    this.imageMeta.set(null);
    this.allStars.set([]);
    this.resetInteractionState();
    this.clearHistory();
    this.imageError.set(null);
    this.detectionError.set(null);
    this.exportError.set(null);
    this.lastExport.set(null);
    this.isImageLoading.set(false);
    this.isDetecting.set(false);
    this.isExporting.set(false);
  }

  // ==================== Control Methods ====================

  /**
   * Activates a preset: sets the preset id AND its default spike count. For
   * the spike presets the user's slider values are deliberately left
   * unchanged.
   *
   * The Diffusion preset is a mode, so it does touch the sliders: entering it from
   * a spike preset remembers Length, Glow, and Brightness, zeroes Length
   * (which removes the arms and their core glow, leaving the halos on their
   * own), and seeds Glow if it was zero so the mode visibly does something
   * the moment it is picked — an amount the user already raised is left
   * alone. Leaving for a spike preset restores what was remembered, so the
   * preset returned to looks exactly as it did before the detour. Re-applying
   * Diffusion while it is active changes nothing.
   * @param id The preset to activate.
   */
  applyPreset(id: SpikePresetId): void {
    const previous = this.presetId();
    const changesNothing =
      id === previous &&
      this.spikeCount() === SPIKE_PRESETS[id].spikeCount &&
      this.customPresetId() === null;
    if (!changesNothing) {
      this.recordEdit();
    }
    const remembered = this.diffusionModeSnapshot();
    if (id === 'diffusion' && previous !== 'diffusion') {
      this.diffusionModeSnapshot.set({
        length: this.controls.length(),
        glow: this.controls.glow(),
        brightness: this.controls.brightness(),
      });
      this.controls.length.set(0);
      if (this.controls.glow() === 0) {
        this.controls.glow.set(DIFFUSION_PRESET_SEED_AMOUNT);
      }
    } else if (id !== 'diffusion' && previous === 'diffusion' && remembered !== null) {
      this.controls.length.set(remembered.length);
      this.controls.glow.set(remembered.glow);
      this.controls.brightness.set(remembered.brightness);
      this.diffusionModeSnapshot.set(null);
    }
    this.presetId.set(id);
    this.spikeCount.set(SPIKE_PRESETS[id].spikeCount);
    this.customPresetId.set(null);
    this.analyticsService.trackEvent('astrospike_preset_applied', { preset: id });
  }

  /**
   * Applies a look the user saved: its preset, arm count and every slider,
   * all at once, and names it in the picker.
   * @param preset The custom preset to apply.
   */
  applyCustomPreset(preset: CustomPreset): void {
    const target: EditorLook = { ...preset.look, customPresetId: preset.id };
    // Re-applying a look that is already on screen changes nothing, so it
    // must not cost the user an undo step.
    if (JSON.stringify(target) !== JSON.stringify(this.look())) {
      this.recordEdit();
    }
    this.applyLook(target);
    this.analyticsService.trackEvent('astrospike_custom_preset_applied', {
      preset: preset.look.presetId,
    });
  }

  /**
   * Names a just-saved custom preset as the one the current look belongs to.
   * The look itself is untouched: it is what was saved.
   * @param preset The preset that was saved.
   * @param isReplacing True when the save replaced a preset of the same name.
   */
  noteCustomPresetSaved(preset: CustomPreset, isReplacing: boolean): void {
    this.customPresetId.set(preset.id);
    this.analyticsService.trackEvent('astrospike_custom_preset_saved', {
      preset: preset.look.presetId,
      replaced: isReplacing,
    });
  }

  /**
   * Records that the user updated a custom preset with the look on screen.
   * The look itself is untouched: it is what was saved.
   * @param preset The preset that was updated.
   */
  noteCustomPresetUpdated(preset: CustomPreset): void {
    this.customPresetId.set(preset.id);
    this.analyticsService.trackEvent('astrospike_custom_preset_updated', {
      preset: preset.look.presetId,
    });
  }

  /**
   * Stops naming a custom preset that was deleted. The look it applied stays
   * exactly as it is; the picker falls back to the built-in preset underneath.
   * @param id The deleted custom preset's id.
   */
  noteCustomPresetDeleted(id: string): void {
    if (this.customPresetId() === id) {
      this.customPresetId.set(null);
    }
    this.analyticsService.trackEvent('astrospike_custom_preset_deleted', {});
  }

  /**
   * Updates an editor slider to a new value.
   * @param key The control to update.
   * @param value The new numeric value.
   */
  updateControl(key: EditorControlKey, value: number): void {
    if (this.controls[key]() === value) {
      return;
    }
    this.recordEdit(`control:${key}`);
    this.controls[key].set(value);
  }

  /**
   * Sets the number of spike arms rendered per star.
   * @param count The new arm count.
   */
  setSpikeCount(count: 4 | 6): void {
    if (this.spikeCount() === count) {
      return;
    }
    this.recordEdit();
    this.spikeCount.set(count);
  }

  /**
   * Toggles whether a star receives spikes. The override map is replaced
   * immutably; when the toggled state equals the star's default visibility
   * (inside the brightness cut) the entry is deleted instead of stored, so
   * the map only ever holds true deviations from the cut.
   *
   * Toggling deliberately leaves no marker behind: the appearing or vanishing
   * spikes are the feedback, and a ring on every clicked star would litter the
   * image the user is trying to judge.
   * @param id Id of the star to toggle.
   */
  toggleStar(id: number): void {
    const stars = this.allStars();
    const index = stars.findIndex((star) => star.id === id);
    if (index === -1) {
      return;
    }
    const isRendered = this.renderedStars().some((star) => star.id === id);
    const target = !isRendered;
    const defaultVisible = index < this.visibleStarCount();
    this.recordEdit();
    // Inside a painted area the cut alone does not show a star, so turning one
    // on there has to be stored even where the cut would have shown it.
    const isExcluded = this.excludedStarIds().has(id);
    this.overrides.update((current) => {
      const next = new Map(current);
      if (target === defaultVisible && !(target && isExcluded)) {
        next.delete(id);
      } else {
        next.set(id, target);
      }
      return next;
    });
  }

  /**
   * Opens one star's per-star controls in the pane, replacing whichever star
   * was open before, and gives that star spikes if it has none.
   *
   * Whether a star arrives spiked depends on where it falls against the
   * brightness cut. Without the toggle, opening a star from inside the cut
   * would give you working sliders while opening a fainter one would give you
   * three sliders that visibly do nothing — the same gesture behaving two
   * different ways. The panel's own button reverses it in one click.
   * @param id Id of the star to edit.
   */
  openStarControls(id: number): void {
    if (!this.renderedStars().some((star) => star.id === id)) {
      this.toggleStar(id);
    }
    this.starControlsId.set(id);
  }

  /** Closes the per-star controls and drops the stage's editing ring. */
  closeStarControls(): void {
    this.starControlsId.set(null);
  }

  /**
   * Returns the tweaks applied to a star, or the neutral default when it has
   * never been adjusted.
   * @param id Id of the star to read.
   */
  adjustmentFor(id: number): StarAdjustment {
    return this.starAdjustments().get(id) ?? DEFAULT_STAR_ADJUSTMENT;
  }

  /**
   * Applies a partial tweak to one star, merging it over whatever that star
   * already carried. The map is replaced immutably, and an adjustment that
   * returns to the neutral default is deleted rather than stored so the map
   * only ever holds real deviations.
   * @param id Id of the star to adjust.
   * @param patch The fields to change.
   */
  adjustStar(id: number, patch: Partial<StarAdjustment>): void {
    const before = this.adjustmentFor(id);
    const after: StarAdjustment = { ...before, ...patch };
    if (
      after.lengthFactor === before.lengthFactor &&
      after.intensityFactor === before.intensityFactor &&
      after.rotationDeg === before.rotationDeg &&
      after.glow === before.glow
    ) {
      return;
    }
    this.recordEdit(`star:${id}:${Object.keys(patch).sort().join(',')}`);
    this.starAdjustments.update((current) => {
      const next = new Map(current);
      const merged: StarAdjustment = { ...this.adjustmentFor(id), ...patch };
      const isDefault =
        merged.lengthFactor === DEFAULT_STAR_ADJUSTMENT.lengthFactor &&
        merged.intensityFactor === DEFAULT_STAR_ADJUSTMENT.intensityFactor &&
        merged.rotationDeg === DEFAULT_STAR_ADJUSTMENT.rotationDeg &&
        merged.glow === DEFAULT_STAR_ADJUSTMENT.glow;
      if (isDefault) {
        next.delete(id);
      } else {
        next.set(id, merged);
      }
      return next;
    });
  }

  /**
   * Drops a star's tweaks, returning it to the global controls.
   * @param id Id of the star to reset.
   */
  resetStarAdjustment(id: number): void {
    if (!this.starAdjustments().has(id)) {
      return;
    }
    this.recordEdit();
    this.starAdjustments.update((current) => {
      if (!current.has(id)) {
        return current;
      }
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  /**
   * Returns the whole look to how a freshly loaded image arrives: default
   * preset and arm count, every slider back to its initial value, every
   * per-star toggle and tweak dropped, every hand-placed star and painted area
   * removed, and the compare divider closed.
   *
   * The image itself and its detected stars survive — detection is expensive
   * and its result has not changed. Export format and quality survive too, for
   * the reason given on {@link isDirty}.
   */
  resetAll(): void {
    if (this.isDirty()) {
      this.recordEdit();
    }
    const placed = this.manualStarIds();
    if (placed.size > 0) {
      this.allStars.update((stars) => stars.filter((star) => !placed.has(star.id)));
    }
    this.applyLook(defaultLook());
    this.resetInteractionState();
    this.analyticsService.trackEvent('astrospike_reset', {});
  }

  /**
   * Enters or leaves place-a-star mode.
   *
   * Leaving also drops the selection. Placing a star selects it so it can be
   * tuned straight away, so by the time the user switches the tool off there is
   * a bar open for whichever star they placed last — and they have finished
   * with it, or they would not be leaving.
   */
  toggleAddStarMode(): void {
    const adding = !this.isAddingStar();
    this.isAddingStar.set(adding);
    if (adding) {
      this.isBrushing.set(false);
    } else {
      this.closeStarControls();
    }
  }

  // ==================== Hidden Areas (brush) ====================

  /**
   * Enters or leaves brush mode. Entering leaves place-a-star mode and closes
   * any star's controls, since the brush bar takes their place.
   */
  toggleBrushMode(): void {
    const brushing = !this.isBrushing();
    this.isBrushing.set(brushing);
    if (brushing) {
      this.isAddingStar.set(false);
      this.closeStarControls();
      this.hoveredStarId.set(null);
      this.analyticsService.trackEvent('astrospike_brush_opened', {});
    }
  }

  /**
   * Starts a stroke at a point, recording one undo step for the whole stroke.
   * @param point Where the brush touched, in image pixels.
   * @param radius Brush radius in image pixels.
   */
  beginExcludeStroke(point: ExcludeStrokePoint, radius: number): void {
    if (this.sourceImage() === null || !(radius > 0)) {
      return;
    }
    this.commitActiveStroke(); // A stroke left open (a lost pointerup) ends here.
    this.recordEdit();
    this.activeStroke.set({ mode: this.brushMode(), radius, points: [point] });
  }

  /**
   * Continues the stroke in progress to a new point.
   * @param point The brush's new position, in image pixels.
   */
  extendExcludeStroke(point: ExcludeStrokePoint): void {
    this.activeStroke.update((stroke) =>
      stroke === null ? null : { ...stroke, points: [...stroke.points, point] },
    );
  }

  /**
   * Finishes the stroke in progress. A painted stroke also drops the "turned
   * on" choice of every star it covers, so painting over a star hides it
   * whatever was done to it before.
   */
  endExcludeStroke(): void {
    const stroke = this.commitActiveStroke();
    if (stroke === null || stroke.mode !== 'paint') {
      return;
    }
    const covered = new Set(
      this.allStars()
        .filter((star) => this.overrides().get(star.id) === true && isUnderStroke(stroke, star.x, star.y))
        .map((star) => star.id),
    );
    if (covered.size === 0) {
      return;
    }
    this.overrides.update((current) => {
      const next = new Map(current);
      for (const id of covered) {
        next.delete(id);
      }
      return next;
    });
  }

  /** Removes every painted area, as one undo step. */
  clearExcludeAreas(): void {
    this.commitActiveStroke();
    if (this.excludeStrokes().length === 0) {
      return;
    }
    this.recordEdit();
    this.excludeStrokes.set([]);
    this.analyticsService.trackEvent('astrospike_brush_cleared', {});
  }

  /** True when a star was placed by hand rather than found by detection. */
  isManualStar(id: number): boolean {
    return this.manualStarIds().has(id);
  }

  /**
   * Places a star at a point detection missed, and gives it spikes.
   *
   * The point is measured on the full-resolution image exactly as detection
   * measures the stars it finds — same window, same local background, same
   * peak and colour — so a placed star is indistinguishable from a detected one
   * downstream. Its flux is borrowed from the detected star of nearest peak
   * brightness, which is what makes its spike match the field rather than
   * arriving at some arbitrary size.
   *
   * It is force-included regardless of where the brightness cut sits, since
   * placing a star is a request to see a spike there.
   *
   * @param x Target x in full-resolution image pixels.
   * @param y Target y in full-resolution image pixels.
   * @returns Id of the placed star, or null when nothing could be placed.
   */
  addStarAt(x: number, y: number): number | null {
    const bitmap = this.sourceImage();
    if (bitmap === null) {
      return null;
    }
    const window = this.readWindowAround(bitmap, x, y);
    if (window === null) {
      return null;
    }
    const refined = refineStar(
      window.data,
      window.width,
      window.height,
      x - window.originX,
      y - window.originY,
      MANUAL_STAR_WINDOW_RADIUS_PX,
    );
    // Snap to the measured core only when it is genuinely close; otherwise the
    // click wins. See MANUAL_STAR_SNAP_RADIUS_PX.
    const measuredX = window.originX + refined.x;
    const measuredY = window.originY + refined.y;
    const snapped = Math.hypot(measuredX - x, measuredY - y) <= MANUAL_STAR_SNAP_RADIUS_PX;
    const stars = this.allStars();
    const id = stars.reduce((highest, star) => Math.max(highest, star.id), -1) + 1;
    const placed: DetectedStar = {
      id,
      x: snapped ? measuredX : x,
      y: snapped ? measuredY : y,
      flux: fluxForManualPeak(stars, refined.peak),
      peak: refined.peak,
      area: MANUAL_STAR_AREA,
      elongation: 1,
      color: refined.color,
      haloColor: refined.haloColor,
    };
    this.recordEdit();
    this.allStars.update((current) => {
      const next = current.slice();
      next.splice(fluxSortedInsertIndex(current, placed.flux), 0, placed);
      return next;
    });
    this.manualStarIds.update((current) => new Set(current).add(id));
    this.overrides.update((current) => new Map(current).set(id, true));
    this.analyticsService.trackEvent('astrospike_star_added', { starCount: stars.length + 1 });
    return id;
  }

  /**
   * Moves a detected star to a new position, clamped to the image bounds. This
   * is the manual escape hatch for imperfect detection: the user drags the
   * detection onto the star's true centre and the spikes follow. The star list
   * is replaced immutably; flux ordering, ids, overrides, and colour are
   * untouched, so the move survives every slider change exactly like a toggle.
   * @param id Id of the star to move.
   * @param x Target x in full-resolution image pixels.
   * @param y Target y in full-resolution image pixels.
   */
  moveStar(id: number, x: number, y: number): void {
    const meta = this.imageMeta();
    if (meta === null) {
      return;
    }
    const clampedX = Math.min(meta.width, Math.max(0, x));
    const clampedY = Math.min(meta.height, Math.max(0, y));
    const moving = this.allStars().find((star) => star.id === id);
    if (moving === undefined || (moving.x === clampedX && moving.y === clampedY)) {
      return;
    }
    this.recordEdit(`move:${id}`);
    this.allStars.update((stars) => {
      const index = stars.findIndex((star) => star.id === id);
      if (index === -1) {
        return stars;
      }
      const next = stars.slice();
      next[index] = { ...next[index], x: clampedX, y: clampedY };
      return next;
    });
  }

  // ==================== Undo & Redo ====================

  /**
   * Steps back one edit: a slider drag, a preset change, a toggled, tuned,
   * moved or placed star, or a Reset. Does nothing while the editor is busy
   * or when there is nothing to undo.
   */
  undo(): void {
    // Not mid-stroke: the stroke's undo step is the state before it began,
    // and restoring that under a brush still on the canvas would leave the
    // rest of the stroke painting onto whatever the undo brought back.
    if (this.isBusy() || this.activeStroke() !== null) {
      return;
    }
    const step = undoHistory(this.history(), this.captureSnapshot());
    if (step === null) {
      return;
    }
    this.history.set(step.history);
    this.restoreSnapshot(step.snapshot);
    this.analyticsService.trackEvent('astrospike_undo', {});
  }

  /**
   * Re-applies the edit most recently undone. Does nothing while the editor
   * is busy or when there is nothing to redo.
   */
  redo(): void {
    if (this.isBusy() || this.activeStroke() !== null) {
      return;
    }
    const step = redoHistory(this.history(), this.captureSnapshot());
    if (step === null) {
      return;
    }
    this.history.set(step.history);
    this.restoreSnapshot(step.snapshot);
    this.analyticsService.trackEvent('astrospike_redo', {});
  }

  // ==================== Export ====================

  /**
   * Exports the current composited image at full resolution using the active
   * format and quality, retaining the result in {@link lastExport}. Surfaces
   * a guard message when no image/detection is ready and {@link EXPORT_FAILED}
   * on any render/encode failure.
   */
  async exportCurrent(): Promise<void> {
    const bitmap = this.sourceImage();
    const params = this.renderParams();
    const meta = this.imageMeta();
    if (bitmap === null || params === null || meta === null) {
      this.exportError.set(EXPORT_NOT_READY);
      return;
    }
    this.exportError.set(null);
    this.isExporting.set(true);
    try {
      const result = await this.spikeExportService.exportImage(
        bitmap,
        params,
        this.exportFormat(),
        this.jpegQuality(),
        meta.fileName,
      );
      this.lastExport.set(result);
      this.analyticsService.trackEvent('astrospike_export', { format: this.exportFormat() });
      this.sharePrompt.notifyExportSucceeded();
    } catch (error) {
      console.error('Export failed:', error);
      this.exportError.set(EXPORT_FAILED);
    } finally {
      this.isExporting.set(false);
    }
  }

  /** Closes the source bitmap on teardown. */
  ngOnDestroy(): void {
    this.loadGeneration++;
    this.sourceImage()?.close();
  }

  // ==================== Private Helpers ====================

  /**
   * Moves the stroke in progress into the finished strokes.
   * @returns The stroke that was committed, or null when none was open.
   */
  private commitActiveStroke(): ExcludeStroke | null {
    const stroke = this.activeStroke();
    if (stroke === null) {
      return null;
    }
    this.activeStroke.set(null);
    this.excludeStrokes.update((strokes) => [...strokes, stroke]);
    return stroke;
  }

  /**
   * Records the state as it is right now as an undo step, and must be called
   * BEFORE the change it guards.
   *
   * A change that carries the same tag as the previous one and follows it
   * within {@link EDIT_COALESCE_WINDOW_MS} joins that step instead of adding
   * one, which is what makes a whole slider drag or star drag a single undo.
   * @param tag What the change touches, or null for a change that always
   *   stands as its own step.
   */
  private recordEdit(tag: string | null = null): void {
    const now = performance.now();
    const joinsPrevious =
      tag !== null && tag === this.lastEditTag && now - this.lastEditAt <= EDIT_COALESCE_WINDOW_MS;
    this.lastEditTag = tag;
    this.lastEditAt = now;
    if (joinsPrevious) {
      return;
    }
    const before = this.captureSnapshot();
    this.history.update((history) => recordHistory(history, before, EDIT_HISTORY_LIMIT));
  }

  /** Forgets every undo and redo step. */
  private clearHistory(): void {
    this.history.set(emptyHistory());
    this.lastEditTag = null;
  }

  /** Captures everything undo restores, by reference. */
  private captureSnapshot(): EditorSnapshot {
    return {
      look: this.look(),
      stars: this.allStars(),
      overrides: this.overrides(),
      starAdjustments: this.starAdjustments(),
      manualStarIds: this.manualStarIds(),
      excludeStrokes: this.excludeStrokes(),
    };
  }

  /**
   * Puts a captured state back. A star that is selected or hovered but does
   * not exist in the restored list (a placed star being undone) is let go of.
   */
  private restoreSnapshot(snapshot: EditorSnapshot): void {
    // Whatever comes next is a new edit, never the tail of the one before.
    this.lastEditTag = null;
    this.applyLook(snapshot.look);
    this.allStars.set(snapshot.stars);
    this.overrides.set(snapshot.overrides);
    this.starAdjustments.set(snapshot.starAdjustments);
    this.manualStarIds.set(snapshot.manualStarIds);
    this.excludeStrokes.set(snapshot.excludeStrokes);
    const exists = (id: number | null) =>
      id !== null && snapshot.stars.some((star) => star.id === id);
    if (!exists(this.starControlsId())) {
      this.starControlsId.set(null);
    }
    if (!exists(this.hoveredStarId())) {
      this.hoveredStarId.set(null);
    }
  }

  /** Sets the preset, arm count and every slider from one look. */
  private applyLook(look: EditorLook): void {
    this.presetId.set(look.presetId);
    this.spikeCount.set(look.spikeCount);
    this.controls.stars.set(look.controls.stars);
    this.controls.length.set(look.controls.length);
    this.controls.chroma.set(look.controls.chroma);
    this.controls.glow.set(look.controls.glow);
    this.controls.mist.set(look.controls.mist);
    this.controls.brightness.set(look.controls.brightness);
    this.controls.rotation.set(look.controls.rotation);
    this.diffusionModeSnapshot.set(look.diffusionSnapshot);
    this.customPresetId.set(look.customPresetId);
  }

  /** Clears overrides, hover, and the compare divider for a fresh image. */
  private resetInteractionState(): void {
    this.overrides.set(new Map());
    this.starAdjustments.set(new Map());
    this.hoveredStarId.set(null);
    this.starControlsId.set(null);
    this.manualStarIds.set(new Set());
    this.isAddingStar.set(false);
    this.isBrushing.set(false);
    this.excludeStrokes.set([]);
    this.activeStroke.set(null);
    this.comparePosition.set(COMPARE_INITIAL_POSITION);
  }

  /**
   * Settles the loading/detecting flags for a finished run — a no-op when a
   * newer run has taken ownership of the flags.
   * @param generation The finished run's generation id.
   */
  private settleLoadingFlags(generation: number): void {
    if (generation !== this.loadGeneration) {
      return;
    }
    this.isImageLoading.set(false);
    this.isDetecting.set(false);
  }

  /**
   * Reads a small square of full-resolution pixels around an image point.
   *
   * Deliberately a window rather than the whole frame: the full read that
   * detection performs costs 4 bytes a pixel, which is a third of a gigabyte on
   * a 60-megapixel image, and placing one star needs a few thousand pixels.
   *
   * @param bitmap The decoded source image.
   * @param x Centre x in full-resolution pixels.
   * @param y Centre y in full-resolution pixels.
   * @returns The window's pixels and its origin, or null without a context.
   */
  private readWindowAround(
    bitmap: ImageBitmap,
    x: number,
    y: number,
  ): { data: Uint8ClampedArray; width: number; height: number; originX: number; originY: number } | null {
    const radius = MANUAL_STAR_WINDOW_RADIUS_PX;
    const centerX = Math.min(bitmap.width - 1, Math.max(0, Math.round(x)));
    const centerY = Math.min(bitmap.height - 1, Math.max(0, Math.round(y)));
    const originX = Math.max(0, centerX - radius);
    const originY = Math.max(0, centerY - radius);
    const width = Math.min(bitmap.width - originX, radius * 2 + 1);
    const height = Math.min(bitmap.height - originY, radius * 2 + 1);
    if (width <= 0 || height <= 0) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx === null) {
      return null;
    }
    ctx.drawImage(bitmap, originX, originY, width, height, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return { data: imageData.data, width, height, originX, originY };
  }

  /**
   * Draws the bitmap ONCE to a local working canvas and reads its pixels.
   * The ImageData stays local to the load flow — it is handed straight to
   * detection (which transfers the buffer) and never stored.
   * @param bitmap The loaded source image.
   */
  private readImageData(bitmap: ImageBitmap): ImageData {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx === null) {
      throw new StarDetectionError('Could not create a drawing context for star detection.');
    }
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  }
}
