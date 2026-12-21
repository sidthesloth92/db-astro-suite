import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  IconButtonComponent,
  IconComponent,
  TextButtonComponent,
  brushIcon,
  minusIcon,
  plusIcon,
  redoIcon,
  rotateCcwIcon,
  targetIcon,
  trashIcon,
  undoIcon,
} from '@db-astro-suite/ui';
import {
  HIT_TEST_RADIUS_CSS_PX,
  PREVIEW_MAX_DIMENSION,
  STAGE_CLICK_HOLD_MS,
  STAGE_DRAG_THRESHOLD_CSS_PX,
  STAGE_MAX_ZOOM,
  STAGE_MIN_ZOOM,
  STAGE_WHEEL_ZOOM_FACTOR,
} from '../../constants/render.constants';
import { DETECTION_BADGE_LINGER_MS } from '../../constants/detection-badge.constants';
import { DEFAULT_MIST_PROFILE } from '../../constants/mist.constants';
import {
  BRUSH_CURSOR_LINE_WIDTH_CSS_PX,
  BRUSH_POINT_SPACING_RATIO,
  EXCLUDE_AREA_TINT_ALPHA,
} from '../../constants/exclude-area.constants';
import {
  HOVER_MARKER_RADIUS_CSS_PX,
  MARKER_LINE_WIDTH_CSS_PX,
  SELECTED_MARKER_RADIUS_CSS_PX,
} from '../../constants/star-marker.constants';
import { DetectedStar } from '../../models/detected-star.model';
import { ExcludeStrokePoint } from '../../models/exclude-area.model';
import { MistDrawRegion } from '../../models/mist-profile.model';
import { SpriteCache } from '../../models/spike-render-params.model';
import { StageViewport } from '../../models/stage-viewport.model';
import { SpikeEditorService } from '../../services/spike-editor.service';
import { pointerToImagePoint } from '../../utils/canvas-coords.util';
import { imageFileFromClipboard } from '../../utils/clipboard-image.util';
import { imageFileFormat } from '../../utils/image-format.util';
import { findNearestStar } from '../../utils/hit-test.util';
import { drawExcludedArea } from '../../utils/exclude-area.util';
import { buildMistLayer, drawMistLayer, mistLayerCacheKey } from '../../utils/mist-layer.util';
import { renderSpikes } from '../../utils/spike-render.util';
import {
  clampViewport,
  panViewport,
  viewportOrigin,
  zoomViewportAt,
} from '../../utils/stage-viewport.util';
import { releaseArmSprites, releaseSpriteCache } from '../../utils/spike-sprite.util';
import { drawStarMarkers } from '../../utils/star-markers.util';
import { isTextEntryTarget } from '../../utils/text-entry-target.util';
import { BrushBar } from '../brush-bar/brush-bar';
import { CompareHandle } from '../compare-handle/compare-handle';
import { ImageDropzone } from '../image-dropzone/image-dropzone';
import { StarControls } from '../star-controls/star-controls';

/**
 * Preview stage — owns the render pipeline from the loaded source image to the
 * visible canvases. Three canvases share one backing-store size and one CSS
 * box inside `.stage-frame`, so they are pixel-aligned by construction:
 *
 * - the "before" canvas holds the source image scaled to preview size, drawn
 *   exactly once per load and blitted at the start of every render frame;
 * - the "after" canvas is that blit, then — when the Mist control is raised —
 *   the image's own mist layer screened over the visible region, then the
 *   spikes from `renderSpikes` on top, revealed by a clip-path wipe driven by
 *   the compare divider;
 * - a transparent marker canvas on top carries the hover ring and the ring
 *   around the star being edited, and receives all stage pointer events.
 *
 * The mist layer (the photo's highlights lifted, spread, and re-saturated by
 * `buildMistLayer`) is built lazily on the first frame that needs it, from the
 * full-resolution bitmap so a zoomed frame samples the same haze as the fitted
 * view, and cached until the image or the mist profile changes. It lands under
 * the halos and arms, and is mapped through the viewport exactly like the base
 * blit so it tracks zoom and pan with the photo.
 *
 * The three concerns are deliberately kept on separate effects: dragging the
 * compare divider only re-evaluates a clip-path binding, and hovering a star
 * only repaints the marker overlay — neither re-renders the spikes.
 *
 * Also hosts the stage overlays: the image dropzone when empty, the detection
 * progress badge, the error banner, and the before/after tags. Dropping a file
 * anywhere on the stage (even with an image already loaded) loads it as the new
 * source image, and so does pasting one anywhere on the page.
 */
@Component({
  selector: 'dba-as-spike-stage',
  standalone: true,
  imports: [
    BrushBar,
    CompareHandle,
    IconButtonComponent,
    IconComponent,
    ImageDropzone,
    StarControls,
      TextButtonComponent,
  ],
  templateUrl: './spike-stage.html',
  styleUrl: './spike-stage.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:paste)': 'onDocumentPaste($event)',
    '(document:keydown)': 'onDocumentKeyDown($event)',
  },
})
export class SpikeStage {
  /** Shared editor state — image, detection, controls, and render params. */
  protected readonly editor = inject(SpikeEditorService);

  /** Host element — marker colors are resolved from its computed style. */
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Base preview canvas: the source image scaled to preview size, drawn once
   * per load. It is both the untouched "before" view and the blit source for
   * every "after" frame.
   */
  private readonly beforeCanvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('beforeCanvas');

  /** Visible "after" canvas the composited preview is drawn onto. */
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('afterCanvas');

  /** Transparent overlay canvas carrying the hover and disabled-star rings. */
  private readonly markerCanvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('markerCanvas');

  /** Sprite cache shared across render frames (keyed by color/gamma). */
  private readonly spriteCache: SpriteCache = new Map();

  /** Scale from full-resolution image pixels to preview canvas pixels. */
  private readonly previewScale = signal(1);

  /**
   * Zoom/pan state in image space. Zoomed frames render straight from the
   * full-resolution bitmap, so zooming reveals true detail rather than
   * upscaled preview pixels.
   */
  protected readonly viewport = signal<StageViewport>({ zoom: 1, centerX: 0, centerY: 0 });

  /** True while a pan drag is in progress — drives the grabbing cursor. */
  protected readonly isPanning = signal(false);

  /**
   * Offscreen cache of the source image at preview scale — the blit source for
   * un-zoomed frames, so the full bitmap is only resampled when zoomed.
   */
  private basePreviewCanvas: HTMLCanvasElement | null = null;

  /**
   * Offscreen cache of the image's mist layer, or null until a frame with a
   * non-zero Mist amount first asks for it. Built from the full-resolution
   * bitmap and dropped with the base preview when the image changes; the
   * profile it was built with is remembered in {@link mistLayerKey} so a
   * profile change (a tuning harness mutates the profile at runtime) rebuilds
   * it on the next frame.
   */
  private mistLayer: HTMLCanvasElement | null = null;

  /** Cache key of the profile {@link mistLayer} was built with, or '' when none. */
  private mistLayerKey = '';

  /** Pointer id of the press being tracked for the click-vs-drag decision. */
  private dragPointerId: number | null = null;

  /**
   * Star under the pointer when it was pressed, or null when the press began
   * on empty sky. A travelling press moves this star; on empty sky it pans.
   */
  private dragStarId: number | null = null;

  /** True while the tracked press is repositioning a star. */
  protected readonly isMovingStar = signal(false);

  /** CSS position of the tracked press, to measure travel against. */
  private dragStartX = 0;

  /** CSS y of the tracked press. */
  private dragStartY = 0;

  /** CSS position of the previous pan step. */
  private dragLastX = 0;

  /** CSS y of the previous pan step. */
  private dragLastY = 0;

  /** Pending requestAnimationFrame id, or null when no frame is scheduled. */
  private frameId: number | null = null;

  /**
   * Star whose toggle is waiting out the double-click window, or null. It
   * doubles as the memory of the last click: a second click on the same star
   * within the window is the second half of a double-click.
   */
  private pendingToggleStarId: number | null = null;

  /** Timer that applies {@link pendingToggleStarId}, or null when idle. */
  private pendingToggleTimer: ReturnType<typeof setTimeout> | null = null;

  /** Resolved CSS color of the hover ring, or '' before it is read. */
  private hoverMarkerColor = '';

  /** Resolved CSS color of the selection ring, or '' before it is read. */
  private selectedMarkerColor = '';

  /** True once both marker colors resolved to a non-empty value. */
  private hasMarkerColors = false;

  /** True while the image is loading or star detection is running. */
  protected readonly isProcessing = computed(
    () => this.editor.isImageLoading() || this.editor.isDetecting(),
  );

  /** Status line shown in the badge while processing. */
  protected readonly statusLine = computed(() =>
    this.editor.isDetecting() ? 'Detecting stars…' : 'Loading image…',
  );

  /**
   * True for a few seconds after detection finishes, while the badge states the
   * count it found.
   *
   * The count is stated once and then cleared: the standing figure is the star
   * magnitude readout's total, and a permanent badge would be a second, quieter
   * copy of it sitting on the photo forever.
   */
  protected readonly justDetected = signal(false);

  /** Timer clearing {@link justDetected}, or null when idle. */
  private detectedTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Effect: state the detected count when a detection run completes.
   */
  private readonly _detectedEffect = effect(() => {
    const detecting = this.editor.isDetecting();
    const found = this.editor.detectedStarCount();
    if (detecting || found <= 0) {
      return;
    }
    this.justDetected.set(true);
    if (this.detectedTimer !== null) {
      clearTimeout(this.detectedTimer);
    }
    this.detectedTimer = setTimeout(() => {
      this.detectedTimer = null;
      this.justDetected.set(false);
    }, DETECTION_BADGE_LINGER_MS);
  });

  /** First load/detection error to surface, or null when healthy. */
  protected readonly stageError = computed(
    () => this.editor.imageError() ?? this.editor.detectionError(),
  );

  /** True when the empty-state dropzone overlay should render. */
  protected readonly showDropzone = computed(
    () => !this.editor.hasImage() && !this.isProcessing() && this.stageError() === null,
  );

  /** True once an image is loaded, settled, and healthy — the editable state. */
  protected readonly isStageReady = computed(
    () => this.editor.hasImage() && !this.isProcessing() && this.stageError() === null,
  );

  /**
   * True when the before/after compare divider should render. Hidden while the
   * brush is on, so its grip never sits in the way of a stroke.
   */
  protected readonly showCompareHandle = computed(
    () => this.isStageReady() && !this.editor.isBrushing(),
  );

  /**
   * The star whose tuning bar is showing, or null. Resolved to the star rather
   * than passed as a bare id so the `@if` stays honest: star id 0 is the
   * brightest star, and a truthiness check on the id would hide its bar.
   */
  protected readonly editedStar = computed(() => {
    const id = this.editor.starControlsId();
    if (id === null) {
      return null;
    }
    return this.editor.allStars().find((star) => star.id === id) ?? null;
  });

  /** True while the pointer sits on a star — drives the pointer cursor. */
  protected readonly isOverStar = computed(() => this.editor.hoveredStarId() !== null);

  /** Zoom-in glyph for the canvas tool rail. */
  protected readonly plusIcon = plusIcon;

  /** Zoom-out glyph for the canvas tool rail. */
  protected readonly minusIcon = minusIcon;

  /** Reset-view glyph for the canvas tool rail. */
  protected readonly rotateCcwIcon = rotateCcwIcon;

  /** Undo glyph for the canvas tool rail. */
  protected readonly undoIcon = undoIcon;

  /** Redo glyph for the canvas tool rail. */
  protected readonly redoIcon = redoIcon;

  /** True while Undo can act: there is an edit to step back and nothing is in flight. */
  protected readonly canUndo = computed(() => this.editor.canUndo() && !this.editor.isBusy());

  /** True while Redo can act: there is an undone edit and nothing is in flight. */
  protected readonly canRedo = computed(() => this.editor.canRedo() && !this.editor.isBusy());

  /** Remove-image glyph for the canvas tool rail. */
  protected readonly trashIcon = trashIcon;

  /** Place-a-star glyph for the canvas tool rail. */
  protected readonly targetIcon = targetIcon;

  /** Brush glyph for the hide-spikes tool on the canvas tool rail. */
  protected readonly brushIcon = brushIcon;

  /**
   * Where the brush ring is drawn, in image pixels, or null when the pointer
   * is off the canvas or the brush is off.
   */
  private readonly brushCursor = signal<ExcludeStrokePoint | null>(null);

  /** Pointer id of the brush stroke in progress, or null between strokes. */
  private brushPointerId: number | null = null;

  /** Last point recorded on the stroke in progress, to space points out. */
  private lastBrushPoint: ExcludeStrokePoint | null = null;

  /** Offscreen layer the painted areas are drawn on before being tinted in. */
  private areaLayer: HTMLCanvasElement | null = null;

  /** Resolved CSS colour of the painted-area tint, or '' before it is read. */
  private excludeAreaColor = '';

  /**
   * Clip applied to the marker canvas: the same wipe as the after canvas,
   * except while the brush is on. Painting must reach the whole image, even
   * the part of it the divider is showing as the original.
   */
  protected readonly markerClipPath = computed(() =>
    this.editor.isBrushing() ? 'none' : this.afterClipPath(),
  );

  /** True once the view is fully zoomed in — disables the zoom-in button. */
  protected readonly isMaxZoom = computed(() => this.viewport().zoom >= STAGE_MAX_ZOOM);

  /** True while the whole image is in view — disables the zoom-out button. */
  protected readonly isMinZoom = computed(() => this.viewport().zoom <= STAGE_MIN_ZOOM);

  /**
   * True while the Reset tool has anything to undo: an edited look, or a view
   * that is zoomed away from the whole-image fit. Disabled otherwise, so the
   * button itself communicates "nothing to reset".
   */
  protected readonly canReset = computed(() => this.editor.isDirty() || !this.isMinZoom());

  /** Aspect ratio (width / height) the preview frame is laid out at. */
  protected readonly frameAspect = computed(() => {
    const bitmap = this.editor.sourceImage();
    if (bitmap === null || bitmap.height === 0) {
      return 1;
    }
    return bitmap.width / bitmap.height;
  });

  /**
   * Clip applied to the after canvas: everything left of the divider is cut
   * away so the untouched before canvas shows through there, leaving the
   * original on the left and the spiked result on the right.
   *
   * This is deliberately a template binding rather than part of the render
   * effect — dragging the divider updates a clip-path and costs zero spike
   * re-renders.
   *
   * The seam is the raw position, and the divider line uses the same mapping,
   * so the line always sits exactly on the cut and both reach the true edges.
   */
  protected readonly afterClipPath = computed(
    () => `inset(0 0 0 ${this.editor.comparePosition() * 100}%)`,
  );

  /**
   * Effect: on every source-image change, compute the preview scale, resize
   * all three canvas backing stores to the scaled dimensions, and draw the
   * bitmap into the before canvas once.
   */
  private readonly _imageEffect = effect(() => {
    const bitmap = this.editor.sourceImage();
    if (bitmap === null) {
      this.previewScale.set(1);
      // A toggle waiting on a star that no longer exists must not fire.
      this.clearPendingToggleTimer();
      this.releaseMistLayer();
      this.resizeCanvases(0, 0);
      return;
    }
    // Sprites are keyed by star colour, so a new image's palette would
    // otherwise accumulate on top of the previous one's for the life of the
    // component (each arm sprite is 512x64 RGBA).
    releaseSpriteCache(this.spriteCache);
    // The mist is the previous image's highlights: it is rebuilt from the new
    // bitmap on the first frame that needs it.
    this.releaseMistLayer();
    const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    this.resizeCanvases(width, height);
    if (this.basePreviewCanvas === null) {
      this.basePreviewCanvas = document.createElement('canvas');
    }
    this.basePreviewCanvas.width = width;
    this.basePreviewCanvas.height = height;
    const baseCtx = this.basePreviewCanvas.getContext('2d');
    if (baseCtx === null) {
      return;
    }
    baseCtx.drawImage(bitmap, 0, 0, width, height);
    this.viewport.set({ zoom: 1, centerX: bitmap.width / 2, centerY: bitmap.height / 2 });
    this.previewScale.set(scale);
    this.scheduleRender();
  });

  /**
   * Effect: re-render whenever the render params or the preview scale change.
   * Frames are coalesced via `scheduleRender`'s pending-flag pattern. It must
   * never read `comparePosition` — the divider drives clipping only.
   */
  private readonly _renderEffect = effect(() => {
    this.editor.renderParams();
    this.previewScale();
    this.viewport();
    this.scheduleRender();
  });

  /**
   * Effect: drop the tinted arm sprites when the chroma amount changes.
   *
   * Arm sprites are keyed by chroma, so without this a slider drag would leave
   * a full set behind at every value it passed through — hundreds of colours
   * times twenty stops, which runs to gigabytes. Chroma is global, so the moment
   * it changes every existing arm sprite is dead. The masks and glow sprites do
   * not depend on it and are deliberately kept.
   */
  private readonly _chromaEffect = effect(() => {
    this.editor.controls.chroma();
    releaseArmSprites(this.spriteCache);
    this.scheduleRender();
  });

  /**
   * Effect: repaint the marker overlay whenever the hovered or edited star
   * changes. It touches only the overlay canvas, so hovering and opening a
   * star's controls never cost a spike re-render.
   */
  private readonly _markerEffect = effect(() => {
    const hoveredId = this.editor.hoveredStarId();
    const editedId = this.editor.starControlsId();
    const stars = this.editor.allStars();
    // Read so the painted areas and the brush ring repaint as they change.
    this.editor.excludeStrokes();
    this.editor.activeStroke();
    this.editor.isBrushing();
    this.editor.brushSize();
    this.brushCursor();
    // Read so the overlay is repainted after a resize cleared its backing
    // store, and after every zoom/pan step so the rings track their stars.
    const scale = this.previewScale();
    this.viewport();
    const byId = (id: number | null) =>
      id === null ? null : (stars.find((s) => s.id === id) ?? null);
    this.drawMarkers(byId(hoveredId), byId(editedId), scale);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.frameId !== null) {
        cancelAnimationFrame(this.frameId);
        this.frameId = null;
      }
      this.clearPendingToggleTimer();
      if (this.detectedTimer !== null) {
        clearTimeout(this.detectedTimer);
        this.detectedTimer = null;
      }
      releaseSpriteCache(this.spriteCache);
      this.releaseMistLayer();
    });
  }

  /** Dropzone or stage picked a file — load it as the (new) source image. */
  protected onFileSelected(file: File): void {
    this.clearPendingToggleTimer();
    void this.editor.loadImage(file);
  }

  /**
   * Paste anywhere on the page: an image on the clipboard loads exactly as a
   * dropped file does, replacing any current image. A paste into a text field
   * is left alone, and so is one that carries no image.
   *
   * An image of a type the loader cannot read is only reported when there is
   * nothing loaded to lose. Over a loaded image it is ignored: the load would
   * fail, and the failure would cost the user the photo and the star edits
   * they were working on for a paste that could never have worked.
   */
  protected onDocumentPaste(event: ClipboardEvent): void {
    if (isTextEntryTarget(event.target)) {
      return;
    }
    const file = imageFileFromClipboard(event.clipboardData);
    if (file === null || (this.editor.hasImage() && imageFileFormat(file) === null)) {
      return;
    }
    event.preventDefault();
    // A star click still waiting out its double-click window belongs to the
    // image being replaced; it must not land on the new one.
    this.clearPendingToggleTimer();
    void this.editor.loadPastedImage(file);
  }

  /**
   * Keyboard undo and redo: Cmd or Ctrl with Z undoes, adding Shift redoes,
   * and Ctrl with Y redoes as well (Ctrl only: Cmd with Y opens the browser
   * history on a Mac). Left to the browser while the user is typing in a text
   * field, where the same keys undo their typing.
   */
  protected onDocumentKeyDown(event: KeyboardEvent): void {
    if (
      event.key === 'Escape' &&
      this.editor.isBrushing() &&
      !event.defaultPrevented &&
      !isTextEntryTarget(event.target)
    ) {
      this.brushCursor.set(null);
      this.editor.toggleBrushMode();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || isTextEntryTarget(event.target)) {
      return;
    }
    // Some browser-generated key events (form autofill, for one) carry no key.
    const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
    const isUndo = key === 'z' && !event.shiftKey;
    const isRedo =
      (key === 'z' && event.shiftKey) ||
      (key === 'y' && !event.shiftKey && event.ctrlKey && !event.metaKey);
    if ((!isUndo && !isRedo) || !this.isStageReady()) {
      return;
    }
    event.preventDefault();
    // A star click still waiting out its double-click window is an edit the
    // user has already made: it lands first, so the undo that follows can
    // take it back instead of racing it.
    this.flushPendingToggle();
    if (isUndo) {
      this.editor.undo();
    } else {
      this.editor.redo();
    }
  }

  /** Tool rail: step back one edit. */
  protected onUndo(): void {
    this.flushPendingToggle();
    this.editor.undo();
  }

  /** Tool rail: re-apply the edit most recently undone. */
  protected onRedo(): void {
    this.editor.redo();
  }

  /** Error-banner action — clear the editor back to the empty dropzone. */
  protected onTryAnother(): void {
    this.editor.clearImage();
  }

  /** Drag hovering anywhere over the stage — allow the drop. */
  protected onStageDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  /**
   * Drop anywhere on the stage — loads the file, replacing any current image.
   * The dropzone overlay stops propagation of its own drops, so this fires
   * only for stage-level drops (i.e. while an image is already loaded).
   */
  protected onStageDrop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files.item(0) ?? null;
    if (file !== null) {
      this.clearPendingToggleTimer();
      void this.editor.loadImage(file);
    }
  }

  /**
   * Pointer pressed — start tracking it. Whether this becomes a click (toggle
   * the star under it) or a pan is decided by how far it travels.
   */
  protected onStagePointerDown(event: PointerEvent): void {
    if (!this.editor.hasImage() || this.isProcessing()) {
      return;
    }
    if (this.editor.isBrushing()) {
      this.startBrushStroke(event);
      return;
    }
    this.dragPointerId = event.pointerId;
    // In place-a-star mode a press grabs nothing: dragging pans, releasing
    // places. Picking up a star here would fight the tool.
    this.dragStarId = this.editor.isAddingStar()
      ? null
      : (this.starAt(event.clientX, event.clientY)?.id ?? null);
    this.dragStartX = event.clientX;
    this.dragStartY = event.clientY;
    this.dragLastX = event.clientX;
    this.dragLastY = event.clientY;
  }

  /**
   * Pointer moved — hover-track the star under it; while pressed and past the
   * drag threshold on a zoomed view, pan the viewport instead.
   */
  protected onStagePointerMove(event: PointerEvent): void {
    if (this.editor.isBrushing()) {
      this.moveBrush(event);
      return;
    }
    if (this.dragPointerId === event.pointerId) {
      const travel = Math.hypot(event.clientX - this.dragStartX, event.clientY - this.dragStartY);

      // A travelling press that started ON a star repositions that star —
      // the manual fix for a detection that missed the core.
      if (this.isMovingStar() || (travel > STAGE_DRAG_THRESHOLD_CSS_PX && this.dragStarId !== null)) {
        if (!this.isMovingStar()) {
          this.isMovingStar.set(true);
          this.markerCanvasRef().nativeElement.setPointerCapture(event.pointerId);
        }
        const point = this.imagePointAt(event.clientX, event.clientY);
        if (point !== null && this.dragStarId !== null) {
          this.editor.moveStar(this.dragStarId, point.x, point.y);
          this.editor.hoveredStarId.set(this.dragStarId);
        }
        return;
      }

      if (this.isPanning() || (travel > STAGE_DRAG_THRESHOLD_CSS_PX && this.viewport().zoom > 1)) {
        if (!this.isPanning()) {
          this.isPanning.set(true);
          this.markerCanvasRef().nativeElement.setPointerCapture(event.pointerId);
          this.editor.hoveredStarId.set(null);
        }
        this.panBy(this.dragLastX - event.clientX, this.dragLastY - event.clientY);
        this.dragLastX = event.clientX;
        this.dragLastY = event.clientY;
        return;
      }
    }
    // Hover stays live while placing: a click on an existing star selects it
    // rather than stacking a duplicate, so the user has to be able to see that
    // the pointer is over one before committing.
    const star = this.starAt(event.clientX, event.clientY);
    this.editor.hoveredStarId.set(star?.id ?? null);
  }

  /**
   * Pointer released — a press that never became a pan toggles the star under
   * it; a pan just ends.
   */
  protected onStagePointerUp(event: PointerEvent): void {
    if (this.brushPointerId === event.pointerId) {
      this.finishBrushStroke(event);
      return;
    }
    if (this.dragPointerId !== event.pointerId) {
      return;
    }
    this.dragPointerId = null;
    this.dragStarId = null;
    const canvas = this.markerCanvasRef().nativeElement;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    if (this.isMovingStar()) {
      this.isMovingStar.set(false);
      return;
    }
    if (this.isPanning()) {
      this.isPanning.set(false);
      return;
    }
    // A press that travelled is a (possibly aborted) drag, never a click — an
    // empty-sky drag that happens to end over a star must not toggle it.
    const travel = Math.hypot(event.clientX - this.dragStartX, event.clientY - this.dragStartY);
    if (travel > STAGE_DRAG_THRESHOLD_CSS_PX) {
      return;
    }
    if (this.editor.isAddingStar()) {
      this.placeStarAt(event);
      return;
    }
    const star = this.starAt(event.clientX, event.clientY);
    if (star !== null) {
      // Second click on the star already waiting: this is a double-click, so
      // drop the toggle entirely and let `dblclick` open the controls.
      if (this.pendingToggleStarId === star.id) {
        this.cancelPendingToggle();
        return;
      }
      // A plain click only toggles the spikes and leaves no marker. Landing on
      // a different star than the one being edited retires those controls,
      // since their ring no longer has anything to do with the pointer.
      if (this.editor.starControlsId() !== star.id) {
        this.editor.closeStarControls();
      }
      // Another star was waiting: it was a single click after all, so let it
      // land now rather than losing it.
      this.flushPendingToggle();
      this.schedulePendingToggle(star.id);
      return;
    }
    // Clicking empty sky is how the user dismisses the per-star controls.
    this.flushPendingToggle();
    this.editor.closeStarControls();
  }

  /**
   * Holds a star's toggle for {@link STAGE_CLICK_HOLD_MS} so a second click can
   * cancel it. Acting immediately is what made a double-click flash the star's
   * spikes off and back on before its controls appeared.
   */
  private schedulePendingToggle(id: number): void {
    this.pendingToggleStarId = id;
    this.pendingToggleTimer = setTimeout(() => {
      this.pendingToggleTimer = null;
      this.pendingToggleStarId = null;
      this.editor.toggleStar(id);
    }, STAGE_CLICK_HOLD_MS);
  }

  /** Applies a waiting toggle immediately, if there is one. */
  private flushPendingToggle(): void {
    const id = this.pendingToggleStarId;
    this.clearPendingToggleTimer();
    if (id !== null) {
      this.editor.toggleStar(id);
    }
  }

  /** Drops a waiting toggle without applying it. */
  private cancelPendingToggle(): void {
    this.clearPendingToggleTimer();
  }

  /** Clears the hold timer and the star it was holding. */
  private clearPendingToggleTimer(): void {
    if (this.pendingToggleTimer !== null) {
      clearTimeout(this.pendingToggleTimer);
      this.pendingToggleTimer = null;
    }
    this.pendingToggleStarId = null;
  }

  /** Pointer left the preview — nothing is hovered any more. */
  protected onStagePointerLeave(): void {
    this.editor.hoveredStarId.set(null);
    if (this.brushPointerId === null) {
      this.brushCursor.set(null);
    }
  }

  /** Wheel over the preview — zoom toward the cursor. */
  protected onStageWheel(event: WheelEvent): void {
    if (!this.editor.hasImage() || this.isProcessing()) {
      return;
    }
    event.preventDefault();
    const bitmap = this.editor.sourceImage();
    if (bitmap === null) {
      return;
    }
    const anchor = this.imagePointAt(event.clientX, event.clientY);
    if (anchor === null) {
      return;
    }
    const factor = event.deltaY < 0 ? STAGE_WHEEL_ZOOM_FACTOR : 1 / STAGE_WHEEL_ZOOM_FACTOR;
    this.viewport.set(
      zoomViewportAt(
        this.viewport(),
        anchor.x,
        anchor.y,
        factor,
        bitmap.width,
        bitmap.height,
        STAGE_MIN_ZOOM,
        STAGE_MAX_ZOOM,
      ),
    );
  }

  /** Tool rail: zoom in one step about the centre of the view. */
  protected onZoomIn(): void {
    this.zoomAboutCentre(STAGE_WHEEL_ZOOM_FACTOR);
  }

  /** Tool rail: zoom out one step about the centre of the view. */
  protected onZoomOut(): void {
    this.zoomAboutCentre(1 / STAGE_WHEEL_ZOOM_FACTOR);
  }

  /**
   * Tool rail: the studio Reset. Returns every control and per-star edit to
   * how a freshly loaded image arrives AND restores the fitted, whole-image
   * view — one button, everything back, which is what the ↺ glyph promises.
   * It lives here on the rail, next to the work it throws away, rather than
   * in the title bar where it went unnoticed.
   */
  protected onReset(): void {
    this.editor.resetAll();
    this.resetViewport();
  }

  /** Tool rail: drop the loaded image and return to the dropzone. */
  protected onRemoveImage(): void {
    this.editor.clearImage();
  }

  /**
   * Tool rail: turn the hide-spikes brush on or off. While it is on, dragging
   * on the canvas paints (or erases) areas whose stars get no spikes.
   */
  protected onToggleBrush(): void {
    this.flushPendingToggle();
    this.brushCursor.set(null);
    this.editor.toggleBrushMode();
  }

  /**
   * Tool rail: enter or leave place-a-star mode. It stays on until switched
   * off, so a field with several missed stars takes one click each.
   */
  protected onToggleAddStar(): void {
    this.editor.toggleAddStarMode();
  }

  /** Applies a zoom step anchored on the current view centre. */
  private zoomAboutCentre(factor: number): void {
    const bitmap = this.editor.sourceImage();
    if (bitmap === null) {
      return;
    }
    const view = this.viewport();
    this.viewport.set(
      zoomViewportAt(
        view,
        view.centerX,
        view.centerY,
        factor,
        bitmap.width,
        bitmap.height,
        STAGE_MIN_ZOOM,
        STAGE_MAX_ZOOM,
      ),
    );
  }

  /** Restores the fitted, whole-image view. */
  private resetViewport(): void {
    const bitmap = this.editor.sourceImage();
    if (bitmap === null) {
      return;
    }
    this.viewport.set(
      clampViewport(
        { zoom: 1, centerX: bitmap.width / 2, centerY: bitmap.height / 2 },
        bitmap.width,
        bitmap.height,
        STAGE_MIN_ZOOM,
        STAGE_MAX_ZOOM,
      ),
    );
  }

  /**
   * Double click — on a star it opens that star's controls in the side pane;
   * on empty sky it resets the view to the whole image.
   *
   * Neither click that precedes it toggles anything: the first is held for the
   * double-click window and the second cancels it. So opening a star's
   * controls leaves its spikes alone instead of flashing them off and on.
   */
  protected onStageDoubleClick(event: MouseEvent): void {
    this.cancelPendingToggle();
    if (this.editor.isAddingStar() || this.editor.isBrushing()) {
      return;
    }
    const star = this.starAt(event.clientX, event.clientY);
    if (star !== null) {
      this.editor.openStarControls(star.id);
      return;
    }
    this.editor.closeStarControls();
    this.resetViewport();
  }

  /** Pans the viewport by a CSS-pixel delta, converted into image space. */
  private panBy(cssDx: number, cssDy: number): void {
    const bitmap = this.editor.sourceImage();
    if (bitmap === null) {
      return;
    }
    const canvas = this.markerCanvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) {
      return;
    }
    const cssToImage = canvas.width / rect.width / this.effectiveScale();
    this.viewport.set(
      panViewport(
        this.viewport(),
        cssDx * cssToImage,
        cssDy * cssToImage,
        bitmap.width,
        bitmap.height,
        STAGE_MIN_ZOOM,
        STAGE_MAX_ZOOM,
      ),
    );
  }

  /**
   * Places a star under the pointer and selects it, so its bar opens ready to
   * tune. The mode stays armed, so the next click places and selects the next
   * one.
   *
   * A click that lands on a star that already exists selects that star rather
   * than placing a duplicate on top of it. Placement snaps to a nearby core, so
   * without this a click on a detected star would produce two stars sharing one
   * position and drawing their spikes twice over.
   *
   * That check is also what makes a double-click safe: the second click lands on
   * the star the first one just placed, so it selects it instead of stacking a
   * twin. Nothing needs to count clicks — which is just as well, since
   * `pointerup` carries a `detail` of 0 in Chrome and cannot report one.
   */
  private placeStarAt(event: PointerEvent): void {
    const existing = this.starAt(event.clientX, event.clientY);
    if (existing !== null) {
      this.editor.openStarControls(existing.id);
      return;
    }
    const point = this.imagePointAt(event.clientX, event.clientY);
    if (point === null) {
      return;
    }
    const placed = this.editor.addStarAt(point.x, point.y);
    if (placed !== null) {
      this.editor.openStarControls(placed);
    }
  }

  /** The star bar asked to be dismissed. */
  protected onStarBarClosed(): void {
    this.editor.closeStarControls();
  }

  /** Divider moved — store the new compare position for the clip-path wipe. */
  protected onComparePositionChange(position: number): void {
    this.editor.comparePosition.set(position);
  }

  /** Brush radius in full-resolution image pixels for the current zoom. */
  private brushRadiusImagePx(): number {
    const canvas = this.markerCanvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) {
      return 0;
    }
    return (this.editor.brushSize() * canvas.width) / rect.width / this.effectiveScale();
  }

  /** Starts a brush stroke where the pointer went down. */
  private startBrushStroke(event: PointerEvent): void {
    const point = this.imagePointAt(event.clientX, event.clientY);
    if (point === null) {
      return;
    }
    this.brushPointerId = event.pointerId;
    this.lastBrushPoint = point;
    this.markerCanvasRef().nativeElement.setPointerCapture(event.pointerId);
    this.brushCursor.set(point);
    this.editor.beginExcludeStroke(point, this.brushRadiusImagePx());
  }

  /**
   * Moves the brush ring, and extends the stroke while one is in progress.
   * Points closer together than a fraction of the brush radius are skipped:
   * they add nothing to the stroke's shape and cost work every time the
   * hidden stars are worked out.
   */
  private moveBrush(event: PointerEvent): void {
    const point = this.imagePointAt(event.clientX, event.clientY);
    this.brushCursor.set(point);
    if (point === null || this.brushPointerId !== event.pointerId) {
      return;
    }
    const last = this.lastBrushPoint;
    const spacing = this.brushRadiusImagePx() * BRUSH_POINT_SPACING_RATIO;
    if (last !== null && Math.hypot(point.x - last.x, point.y - last.y) < spacing) {
      return;
    }
    this.lastBrushPoint = point;
    this.editor.extendExcludeStroke(point);
  }

  /**
   * Ends the stroke in progress, keeping its final point. A cancelled pointer
   * (the browser took the gesture over) adds no point: some browsers report
   * it at the page corner, which would drag the stroke across the image.
   */
  private finishBrushStroke(event: PointerEvent): void {
    const point =
      event.type === 'pointercancel' ? null : this.imagePointAt(event.clientX, event.clientY);
    const last = this.lastBrushPoint;
    if (point !== null && last !== null && (point.x !== last.x || point.y !== last.y)) {
      this.editor.extendExcludeStroke(point);
    }
    this.brushPointerId = null;
    this.lastBrushPoint = null;
    const canvas = this.markerCanvasRef().nativeElement;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    this.editor.endExcludeStroke();
  }

  /**
   * Resolves the star under a client position, searching ALL detected stars
   * (not just the rendered ones) so a faint star below the brightness cut can
   * still be force-enabled. Returns null while the stage is not interactive.
   */
  private starAt(clientX: number, clientY: number): DetectedStar | null {
    if (!this.editor.hasImage() || this.isProcessing()) {
      return null;
    }
    const point = this.imagePointAt(clientX, clientY);
    if (point === null) {
      return null;
    }
    const canvas = this.markerCanvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    // The hit radius is on-screen CSS pixels: convert it to canvas pixels
    // through the element's CSS ratio, then to full-resolution image pixels.
    const radius = (HIT_TEST_RADIUS_CSS_PX * canvas.width) / rect.width / this.effectiveScale();
    return findNearestStar(this.editor.allStars(), point.x, point.y, radius);
  }

  /** Scale from full-resolution image pixels to canvas pixels, zoom included. */
  private effectiveScale(): number {
    return this.previewScale() * this.viewport().zoom;
  }

  /**
   * Maps a client position to full-resolution image coordinates through the
   * current viewport, or null while the canvas has no layout.
   */
  private imagePointAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const bitmap = this.editor.sourceImage();
    const canvas = this.markerCanvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    if (bitmap === null || canvas.width === 0 || rect.width === 0 || rect.height === 0) {
      return null;
    }
    const offset = pointerToImagePoint(
      clientX,
      clientY,
      rect,
      canvas.width,
      canvas.height,
      this.effectiveScale(),
    );
    const origin = viewportOrigin(this.viewport(), bitmap.width, bitmap.height);
    return { x: origin.x + offset.x, y: origin.y + offset.y };
  }

  /** Resizes every canvas backing store, which also clears their contents. */
  private resizeCanvases(width: number, height: number): void {
    for (const ref of [this.beforeCanvasRef(), this.canvasRef(), this.markerCanvasRef()]) {
      ref.nativeElement.width = width;
      ref.nativeElement.height = height;
    }
  }

  /** Schedules one coalesced render frame; no-op if one is already pending. */
  private scheduleRender(): void {
    if (this.frameId !== null) {
      return;
    }
    this.frameId = requestAnimationFrame(() => {
      this.frameId = null;
      this.renderFrame();
    });
  }

  /**
   * Draws one preview frame: blit the base preview from the before canvas,
   * screen the mist over it when the Mist amount is raised, then render the
   * spikes with the render params rescaled from full-resolution image space
   * to preview space (star coordinates are full-res, so `scale` maps them).
   * The mist goes first so the halos and arms sit on top of the haze rather
   * than under it.
   */
  private renderFrame(): void {
    const before = this.beforeCanvasRef().nativeElement;
    const bitmap = this.editor.sourceImage();
    if (before.width === 0 || before.height === 0 || bitmap === null) {
      return;
    }
    const beforeCtx = before.getContext('2d');
    const ctx = this.canvasRef().nativeElement.getContext('2d');
    if (beforeCtx === null || ctx === null) {
      return;
    }
    const view = this.viewport();
    if (view.zoom === 1 && this.basePreviewCanvas !== null) {
      // Fast path: the fitted view blits the cached preview.
      beforeCtx.drawImage(this.basePreviewCanvas, 0, 0);
    } else {
      // Zoomed: resample the visible region straight from the full-resolution
      // bitmap, so zooming shows true detail instead of preview upscaling.
      const origin = viewportOrigin(view, bitmap.width, bitmap.height);
      beforeCtx.drawImage(
        bitmap,
        origin.x,
        origin.y,
        bitmap.width / view.zoom,
        bitmap.height / view.zoom,
        0,
        0,
        before.width,
        before.height,
      );
    }
    ctx.drawImage(before, 0, 0);
    const params = this.editor.renderParams();
    if (params !== null) {
      if (params.mistFactor > 0) {
        drawMistLayer(
          ctx,
          this.mistLayerFor(bitmap),
          params.mistFactor,
          this.visibleMistRegion(bitmap, view, ctx.canvas),
        );
      }
      const scale = this.effectiveScale();
      const origin = viewportOrigin(view, bitmap.width, bitmap.height);
      renderSpikes(
        ctx,
        {
          ...params,
          scale,
          offsetX: -origin.x * scale,
          offsetY: -origin.y * scale,
        },
        this.spriteCache,
      );
    }
  }

  /**
   * Returns the cached mist layer for the bitmap, building it on first use
   * and rebuilding it when the profile has changed since. The layer is
   * deterministic in the image and the profile, so nothing else invalidates
   * it; the Mist amount is applied at draw time.
   */
  private mistLayerFor(bitmap: ImageBitmap): HTMLCanvasElement {
    const key = mistLayerCacheKey(DEFAULT_MIST_PROFILE);
    if (this.mistLayer !== null && this.mistLayerKey === key) {
      return this.mistLayer;
    }
    this.releaseMistLayer();
    const layer = buildMistLayer(bitmap, bitmap.width, bitmap.height, DEFAULT_MIST_PROFILE);
    this.mistLayer = layer;
    this.mistLayerKey = key;
    return layer;
  }

  /**
   * The image region the mist is drawn for and the canvas rectangle it fills —
   * the same region the base blit shows, so the haze tracks zoom and pan like
   * the photo: the whole image at zoom 1, otherwise the viewport's window.
   */
  private visibleMistRegion(
    bitmap: ImageBitmap,
    view: StageViewport,
    target: HTMLCanvasElement,
  ): MistDrawRegion {
    const origin = view.zoom === 1 ? { x: 0, y: 0 } : viewportOrigin(view, bitmap.width, bitmap.height);
    return {
      sourceX: origin.x,
      sourceY: origin.y,
      sourceWidth: bitmap.width / view.zoom,
      sourceHeight: bitmap.height / view.zoom,
      imageWidth: bitmap.width,
      imageHeight: bitmap.height,
      targetWidth: target.width,
      targetHeight: target.height,
    };
  }

  /** Gives up the mist layer's pixel buffer, so the next frame rebuilds it. */
  private releaseMistLayer(): void {
    if (this.mistLayer !== null) {
      this.mistLayer.width = 0;
      this.mistLayer.height = 0;
      this.mistLayer = null;
    }
    this.mistLayerKey = '';
  }

  /**
   * Repaints the marker overlay from scratch. Marker sizes are converted from
   * CSS pixels to canvas pixels so they stay a constant on-screen size however
   * far the preview is downscaled.
   */
  private drawMarkers(
    hoveredStar: DetectedStar | null,
    editedStar: DetectedStar | null,
    scale: number,
  ): void {
    const canvas = this.markerCanvasRef().nativeElement;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (canvas.width === 0) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const cssToCanvas = rect.width === 0 ? 1 : canvas.width / rect.width;
    this.resolveMarkerColors();
    const bitmap = this.editor.sourceImage();
    const view = this.viewport();
    const effectiveScale = scale * view.zoom;
    const origin =
      bitmap === null ? { x: 0, y: 0 } : viewportOrigin(view, bitmap.width, bitmap.height);
    if (this.editor.isBrushing()) {
      this.drawBrushOverlay(
        ctx,
        effectiveScale,
        -origin.x * effectiveScale,
        -origin.y * effectiveScale,
        cssToCanvas,
      );
      return;
    }
    drawStarMarkers(ctx, {
      hoveredStar,
      selectedStar: editedStar,
      scale: effectiveScale,
      offsetX: -origin.x * effectiveScale,
      offsetY: -origin.y * effectiveScale,
      hoverRadiusPx: HOVER_MARKER_RADIUS_CSS_PX * cssToCanvas,
      selectedRadiusPx: SELECTED_MARKER_RADIUS_CSS_PX * cssToCanvas,
      lineWidthPx: MARKER_LINE_WIDTH_CSS_PX * cssToCanvas,
      hoverColor: this.hoverMarkerColor,
      selectedColor: this.selectedMarkerColor,
    });
  }

  /**
   * Draws what the brush tool shows: the painted areas as a translucent tint,
   * and a ring the size of the brush under the pointer. Only while the tool is
   * on; the areas never reach the rendered image or the export.
   */
  private drawBrushOverlay(
    ctx: CanvasRenderingContext2D,
    scale: number,
    offsetX: number,
    offsetY: number,
    cssToCanvas: number,
  ): void {
    const canvas = ctx.canvas;
    const active = this.editor.activeStroke();
    const strokes =
      active === null ? this.editor.excludeStrokes() : [...this.editor.excludeStrokes(), active];
    if (strokes.length > 0) {
      if (this.areaLayer === null) {
        this.areaLayer = document.createElement('canvas');
      }
      const layer = this.areaLayer;
      if (layer.width !== canvas.width || layer.height !== canvas.height) {
        layer.width = canvas.width;
        layer.height = canvas.height;
      }
      const layerCtx = layer.getContext('2d');
      if (layerCtx !== null) {
        layerCtx.clearRect(0, 0, layer.width, layer.height);
        drawExcludedArea(layerCtx, strokes, scale, offsetX, offsetY, this.excludeAreaColor);
        ctx.save();
        ctx.globalAlpha = EXCLUDE_AREA_TINT_ALPHA;
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
      }
    }
    const cursor = this.brushCursor();
    if (cursor === null) {
      return;
    }
    const radius = this.editor.brushSize() * cssToCanvas;
    ctx.save();
    ctx.lineWidth = BRUSH_CURSOR_LINE_WIDTH_CSS_PX * cssToCanvas;
    ctx.strokeStyle = this.editor.brushMode() === 'paint' ? this.excludeAreaColor : this.hoverMarkerColor;
    ctx.beginPath();
    ctx.arc(cursor.x * scale + offsetX, cursor.y * scale + offsetY, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Reads the marker colors from the host's computed style so the overlay
   * stays theme-driven and the marker renderer stays DOM-free. Retries until
   * both custom properties resolve, then caches them.
   */
  private resolveMarkerColors(): void {
    if (this.hasMarkerColors) {
      return;
    }
    const styles = getComputedStyle(this.host.nativeElement);
    this.hoverMarkerColor = styles.getPropertyValue('--as-marker-hover-color').trim();
    this.selectedMarkerColor = styles.getPropertyValue('--as-marker-selected-color').trim();
    this.excludeAreaColor = styles.getPropertyValue('--as-exclude-area-color').trim();
    this.hasMarkerColors =
      this.hoverMarkerColor !== '' && this.selectedMarkerColor !== '' && this.excludeAreaColor !== '';
  }
}
