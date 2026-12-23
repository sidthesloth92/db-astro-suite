import { NgClass, NgStyle } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import {
  IconButtonComponent,
  IconComponent,
  minusIcon,
  PillBadgeComponent,
  plusIcon,
  rotateCcwIcon,
  trashIcon,
} from '@db-astro-suite/ui';
import type { AnnotationKind } from '../../models/annotation-kind.model';
import type { AnnotationLabelAnchor } from '../../models/annotation-label-anchor.types';
import type { LabelLayoutItem } from '../../models/annotation-label-layout-item.model';
import type { AnnotationLabelTier } from '../../models/annotation-label-tier.types';
import type { MarkerViewInput } from '../../models/annotation-marker-view-input.model';
import type { AnnotationMarkerView } from '../../models/annotation-marker-view.model';
import { DistanceMethod, ImageAnnotation } from '../../models/annotation.models';
import { ViewState } from '../../models/stellar-view.model';
import { StellarUploadPanelComponent } from '../../panels/stellar-upload/stellar-upload-panel.component';
import { CardDataService } from '../../services/card-data.service';
import { DataCreditsDialogService } from '../../services/data-credits-dialog.service';
import { ExportCoordinatorService } from '../../services/export-coordinator.service';
import { resolveAnnotationColor } from '../../utils/annotation-color.util';
import { buildAnnotationDataLine } from '../../utils/annotation-data-line.util';
import { ANNOTATION_HIT_TOLERANCE_PX } from '../../utils/annotation-hit-test.constants';
import { findHitAnnotationId } from '../../utils/annotation-hit-test.util';
import { classifyAnnotationKind } from '../../utils/annotation-kind.util';
import {
  resolveAnnotationMapLabel,
  resolveAnnotationShowLabel,
} from '../../utils/annotation-label.util';
import { chooseLabelAnchors } from '../../utils/annotation-label-declutter.util';
import { isImageSizeKnown } from '../../utils/annotation-label-layout.util';
import { resolveLabelImageScale } from '../../utils/annotation-label-scale.util';
import {
  buildAnnotationMarkerView,
  buildLabelLayoutItem,
} from '../../utils/annotation-marker-view.util';
import { resolveSharedNameLabels } from '../../utils/annotation-shared-name.util';
import {
  formatDistanceSubline,
  formatMagnitudeSubline,
} from '../../utils/annotation-subline.util';
import { haveSameTierInputs, resolveAnnotationTiers } from '../../utils/annotation-tier.util';
import { createAnnotationViewMemo } from '../../utils/annotation-view-memo.util';
import { filterShownAnnotations } from '../../utils/annotation-visibility.util';
import {
  clampZoom,
  IDENTITY_VIEW,
  panByScreenDelta,
  zoomAtPoint,
} from '../../utils/stellar-view.util';
import { AnnotationLabelComponent } from '../annotation-label/annotation-label.component';
import { AnnotationMarkComponent } from '../annotation-mark/annotation-mark.component';
import { BaseCardPreviewComponent } from '../base-card-preview/base-card-preview';
import { WHEEL_ZOOM_SENSITIVITY, ZOOM_BUTTON_FACTOR } from './stellar-view.constants';

/**
 * Stellar-map preview surface. Wraps `BaseCardPreviewComponent` and
 * owns the canvas-level interactions (drag, hit-test, annotation
 * rendering). Upload / Solve flow is delegated to
 * `StellarUploadPanelComponent`, projected as an overlay when no image
 * is loaded. Adds a floating top toolbar (Add / Select / object count
 * pill) on top of the preview when an image is present.
 */
@Component({
  selector: 'dba-ag-stellar-map-preview',
  standalone: true,
  imports: [
    NgClass,
    NgStyle,
    AnnotationLabelComponent,
    AnnotationMarkComponent,
    BaseCardPreviewComponent,
    StellarUploadPanelComponent,
    IconButtonComponent,
    IconComponent,
    PillBadgeComponent,
  ],
  templateUrl: './stellar-map-preview.html',
  styleUrls: ['./stellar-map-preview.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StellarMapPreviewComponent implements OnInit {
  private readonly dataService = inject(CardDataService);
  private readonly exportCoordinator = inject(ExportCoordinatorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dataCredits = inject(DataCreditsDialogService);
  readonly mapData = this.dataService.stellarMapData;
  readonly cardData = this.dataService.cardData;
  readonly selectedAnnotationId = this.dataService.selectedAnnotationId;

  /** When true, suppresses the `@author` text in the title bar (used by the mobile shell where the top bar is already cramped). */
  readonly hideAuthor = input<boolean>(false);

  ngOnInit(): void {
    const unregister = this.exportCoordinator.register(() => this.exportCard());
    this.destroyRef.onDestroy(unregister);
  }

  /** Opens the Data credits dialog listing every source behind the solve and the labels. */
  openDataCredits(): void {
    this.dataCredits.open();
  }

  /** Plus glyph used on the Add annotation FAB. */
  protected readonly plusIcon = plusIcon;
  /** Trash glyph used on the in-toolbar delete-selected button. */
  protected readonly trashIcon = trashIcon;
  /** Minus glyph used on the zoom-out button. */
  protected readonly minusIcon = minusIcon;
  /** Reset glyph used on the reset-view button. */
  protected readonly rotateCcwIcon = rotateCcwIcon;

  // ── Zoom / pan view state ──────────────────────────────────────────────────
  /** Current zoom multiplier + pan offsets driving the shared layer transform. */
  private readonly view = signal<ViewState>(IDENTITY_VIEW);
  /** CSS transform string forwarded to the base card's zoomable layers. */
  readonly viewTransform = computed(() => {
    const v = this.view();
    // Round to 4 dp so floating-point drift from the projection math doesn't
    // leak sub-pixel noise (e.g. `-19.999996%`) into the emitted CSS.
    const round = (n: number): number => Number(n.toFixed(4));
    return `translate(${round(v.panXPct)}%, ${round(v.panYPct)}%) scale(${round(v.zoom)})`;
  });
  /** True when the map is zoomed in (drives pan affordance + reset/zoom-out enablement). */
  readonly isZoomed = computed(() => this.view().zoom > 1);

  /** Resets the view to fit whenever the background image changes (new upload or clear). */
  private readonly _backgroundImage = computed(() => this.mapData().backgroundImage);
  private readonly _resetViewOnImageChange = effect(() => {
    this._backgroundImage();
    this.view.set(IDENTITY_VIEW);
  });

  /** Zooms in one step about the card centre. */
  zoomIn(): void {
    this.view.update((v) => zoomAtPoint(v, 0.5, 0.5, v.zoom * ZOOM_BUTTON_FACTOR));
  }

  /** Zooms out one step about the card centre. */
  zoomOut(): void {
    this.view.update((v) => zoomAtPoint(v, 0.5, 0.5, v.zoom / ZOOM_BUTTON_FACTOR));
  }

  /** Snaps the view back to fit (zoom 1, no pan). */
  resetView(): void {
    this.view.set(IDENTITY_VIEW);
  }

  /**
   * Cursor-centered wheel zoom. The content point under the pointer stays put
   * while the surrounding image scales. `preventDefault` stops the page from
   * scrolling underneath the gesture.
   */
  onWheel(event: WheelEvent): void {
    if (!this.mapData().backgroundImage) return;
    event.preventDefault();
    const rect = this.annotationsLayerRef().nativeElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    this.view.update((current) =>
      zoomAtPoint(current, u, v, current.zoom * Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY)),
    );
  }

  /** The currently-selected annotation, or `null` when nothing is selected. */
  readonly selectedAnnotation = computed<ImageAnnotation | null>(() => {
    const id = this.selectedAnnotationId();
    if (!id) return null;
    return this.mapData().annotations.find((ann) => ann.id === id) ?? null;
  });

  /** Removes the currently-selected annotation, if any. */
  deleteSelectedAnnotation(): void {
    const id = this.selectedAnnotationId();
    if (!id) return;
    this.dataService.removeAnnotation(id);
  }

  /**
   * Deletes the selected annotation on Backspace/Delete. Ignored while the user
   * is typing in a field (so editing the label text isn't hijacked) or when a
   * modifier is held. `preventDefault` also stops Backspace from navigating back.
   */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Backspace' && event.key !== 'Delete') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!this.selectedAnnotationId()) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.isContentEditable ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }
    event.preventDefault();
    this.deleteSelectedAnnotation();
  }

  private readonly _dragId = signal<string | null>(null);
  /** Captured at drag-start: pointer origin AND the annotation's original position. Lets us move by relative delta instead of snapping the circle's centre under the pointer. */
  private readonly _dragStart = signal<{
    pointerX: number;
    pointerY: number;
    annXPercent: number;
    annYPercent: number;
  } | null>(null);
  /** Pointerdown on an *unselected* marker records intent here; pointerup commits the select. No drag fires until the marker is already selected. */
  private readonly _pendingSelectId = signal<string | null>(null);
  /** True while an annotation drag is in progress. */
  readonly isDragging = computed(() => this._dragId() !== null);

  /** Pending RAF id while a drag-move is queued — coalesces high-frequency pointermove events to one update per frame. */
  private _moveRaf: number | null = null;
  /** Latest pointer position pending commit on the next animation frame. */
  private _pendingMove: { clientX: number; clientY: number } | null = null;

  // ── Pan / pinch gesture state ──────────────────────────────────────────────
  /** Active non-marker pointers on the layer, keyed by `pointerId`. Size 1 → pan, size ≥ 2 → pinch. */
  private readonly _pointers = new Map<number, { x: number; y: number }>();
  /** Pan origin: pointer position + view captured at grab time. Null when not panning. */
  private _panStart: { pointerX: number; pointerY: number; view: ViewState } | null = null;
  /** True once a pan/pinch has moved beyond the click threshold — suppresses deselect-on-release. */
  private _gestureMoved = false;
  /** Pinch anchor: start finger spread/midpoint, the view, and the invariant (untransformed) layer box. */
  private _pinchStart: {
    dist: number;
    midX: number;
    midY: number;
    view: ViewState;
    originLeft: number;
    originTop: number;
    baseWidth: number;
    baseHeight: number;
  } | null = null;

  private readonly base = viewChild.required<BaseCardPreviewComponent>('base');
  private readonly uploadPanel = viewChild.required<StellarUploadPanelComponent>('upload');
  private readonly annotationsLayerRef = viewChild.required<ElementRef>('annotationsLayer');

  /** Triggers the underlying export pipeline. */
  exportCard(): void {
    this.base().exportCard();
  }

  /** Number of currently-visible annotations (drives the toolbar pill). */
  readonly visibleCount = computed(() => this.visibleAnnotations().length);

  /** Resets the map document via the upload panel (single source of truth). */
  clearAll(): void {
    this.uploadPanel().resetMap();
  }

  /** Deselect everything. */
  deselectAll(): void {
    this.dataService.selectAnnotation(null);
  }

  /**
   * Begins an annotation interaction once a press has been resolved to a
   * specific annotation. Two-stroke:
   * - already selected → start a delta-based drag (capturing the pointer origin
   *   and the annotation's current position, so we move by a delta — no snap).
   * - not selected → record pending-select intent only; pointerup commits it.
   *   No drag fires until the annotation is already selected.
   */
  pressAnnotation(ann: ImageAnnotation, event: PointerEvent): void {
    if (this.dataService.selectedAnnotationId() === ann.id) {
      this._dragId.set(ann.id);
      this._dragStart.set({
        pointerX: event.clientX,
        pointerY: event.clientY,
        annXPercent: ann.xPercent,
        annYPercent: ann.yPercent,
      });
    } else {
      this._pendingSelectId.set(ann.id);
    }
  }

  /**
   * Single pointerdown handler for the whole map. Selection is driven by the
   * annotation's RING (`findHitAnnotationId`) or its LABEL, never the filled
   * centre, so a small circle nested inside a bigger one stays selectable
   * (clicking the big circle's interior no longer always grabs the outer one).
   * A press on the outline of the already-selected annotation always grabs
   * it, whatever other marker is near, and it can also be grabbed anywhere on
   * its body for a forgiving drag. A press that lands on no annotation (the
   * sky beside a ring included) pans / pinches the map.
   *
   * Pointer events unify mouse + touch; the pointer is captured on the layer so
   * subsequent move/up events keep firing even if the finger drifts away.
   */
  onLayerPointerdown(event: PointerEvent): void {
    const targetEl = event.target as HTMLElement | null;
    const layer = this.annotationsLayerRef().nativeElement as HTMLElement;
    const selectedId = this.dataService.selectedAnnotationId();

    // Label click selects its annotation; otherwise hit-test the outlines of
    // this map's markers, the selected one first.
    const labelMarker = targetEl?.closest?.('.annotation-label')
      ? (targetEl.closest('.annotation-marker') as HTMLElement | null)
      : null;
    let hitId: string | null =
      labelMarker?.dataset?.['annotationId'] ??
      findHitAnnotationId(layer, event, ANNOTATION_HIT_TOLERANCE_PX, selectedId);

    // The selected annotation can be grabbed anywhere on its body to drag it.
    if (!hitId && selectedId) {
      const markerEl = targetEl?.closest?.('.annotation-marker') as HTMLElement | null;
      if (markerEl?.dataset?.['annotationId'] === selectedId) {
        hitId = selectedId;
      }
    }

    if (hitId) {
      event.preventDefault();
      layer.setPointerCapture?.(event.pointerId);
      const ann = this.mapData().annotations.find((a) => a.id === hitId);
      if (ann) {
        this.pressAnnotation(ann, event);
      }
      return;
    }

    // No annotation under the press → pan / pinch the empty background. A press
    // is always tracked so a second finger can upgrade the gesture to pinch.
    layer.setPointerCapture?.(event.pointerId);
    this._pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this._pointers.size >= 2) {
      this._beginPinch();
      this._panStart = null;
      return;
    }
    if (this.view().zoom > 1) {
      this._panStart = { pointerX: event.clientX, pointerY: event.clientY, view: this.view() };
      this._gestureMoved = false;
    }
  }

  /**
   * Repositions the active annotation while dragging, or pans/pinches the
   * view. Pointermove can fire at 120+ Hz; each signal write triggers a full
   * CD pass over every marker + computeds, which is too expensive to do per
   * event. We coalesce to one update per animation frame via RAF.
   */
  onLayerPointermove(event: PointerEvent): void {
    if (this._pointers.has(event.pointerId)) {
      this._pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (!this._dragId() && !this._panStart && !this._pinchStart) {
      return;
    }
    this._pendingMove = { clientX: event.clientX, clientY: event.clientY };
    if (this._moveRaf !== null) {
      return;
    }
    this._moveRaf = requestAnimationFrame(() => {
      this._moveRaf = null;
      if (this._dragId()) {
        this._applyMarkerDrag();
      } else if (this._pinchStart) {
        this._applyPinch();
      } else if (this._panStart) {
        this._applyPan();
      }
    });
  }

  /** Commits the queued marker-drag move (delta from the drag origin, no snap-to-pointer). */
  private _applyMarkerDrag(): void {
    const dragId = this._dragId();
    const pending = this._pendingMove;
    const start = this._dragStart();
    this._pendingMove = null;
    if (!dragId || !pending || !start) {
      return;
    }
    const rect = this.annotationsLayerRef().nativeElement.getBoundingClientRect();
    const dxPct = ((pending.clientX - start.pointerX) / rect.width) * 100;
    const dyPct = ((pending.clientY - start.pointerY) / rect.height) * 100;
    this.dataService.updateAnnotationPosition(
      dragId,
      start.annXPercent + dxPct,
      start.annYPercent + dyPct,
    );
  }

  /** Commits the queued pan move (absolute offset from the grab origin). */
  private _applyPan(): void {
    const start = this._panStart;
    const pending = this._pendingMove;
    this._pendingMove = null;
    if (!start || !pending) {
      return;
    }
    const dx = pending.clientX - start.pointerX;
    const dy = pending.clientY - start.pointerY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      this._gestureMoved = true;
    }
    const rect = this.annotationsLayerRef().nativeElement.getBoundingClientRect();
    this.view.set(panByScreenDelta(start.view, dx, dy, rect.width, rect.height));
  }

  /** Commits a pinch update: scale by the finger-spread ratio about the start midpoint, then follow the midpoint translation. */
  private _applyPinch(): void {
    const start = this._pinchStart;
    this._pendingMove = null;
    if (!start) {
      return;
    }
    const pts = [...this._pointers.values()];
    if (pts.length < 2) {
      return;
    }
    const [a, b] = pts;
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || start.dist;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const nextZoom = clampZoom((start.view.zoom * dist) / start.dist);
    // Content fraction under the start midpoint, using the captured invariant
    // box so the anchor stays stable across frames.
    const u =
      (start.midX - start.originLeft - (start.view.panXPct / 100) * start.baseWidth) /
      (start.view.zoom * start.baseWidth);
    const v =
      (start.midY - start.originTop - (start.view.panYPct / 100) * start.baseHeight) /
      (start.view.zoom * start.baseHeight);
    const zoomed = zoomAtPoint(start.view, u, v, nextZoom);
    this.view.set(
      panByScreenDelta(
        zoomed,
        midX - start.midX,
        midY - start.midY,
        start.baseWidth * zoomed.zoom,
        start.baseHeight * zoomed.zoom,
      ),
    );
  }

  /** Captures the pinch anchor (finger spread/midpoint + invariant layer box) when a second finger lands. */
  private _beginPinch(): void {
    const pts = [...this._pointers.values()];
    if (pts.length < 2) {
      return;
    }
    const [a, b] = pts;
    const rect = this.annotationsLayerRef().nativeElement.getBoundingClientRect();
    const view = this.view();
    const baseWidth = rect.width / view.zoom;
    const baseHeight = rect.height / view.zoom;
    this._pinchStart = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      view,
      originLeft: rect.left - (view.panXPct / 100) * baseWidth,
      originTop: rect.top - (view.panYPct / 100) * baseHeight,
      baseWidth,
      baseHeight,
    };
    this._gestureMoved = true; // a pinch is never a click
  }

  /** Ends a drag / pan / pinch and resolves selection. */
  onLayerPointerup(event: PointerEvent): void {
    // Drop any RAF-queued move so the final position from this event
    // (handled below) isn't overwritten by a stale pending update.
    if (this._moveRaf !== null) {
      cancelAnimationFrame(this._moveRaf);
      this._moveRaf = null;
      this._pendingMove = null;
    }
    const dragId = this._dragId();
    if (dragId) {
      // Drag end. If the pointer barely moved, treat as a toggle-deselect
      // (clicking a selected marker again clears the selection).
      const start = this._dragStart();
      if (start) {
        const dx = event.clientX - start.pointerX;
        const dy = event.clientY - start.pointerY;
        if (Math.sqrt(dx * dx + dy * dy) < 3) {
          this.dataService.selectAnnotation(null);
        }
        // else: drag was committed via the move handler; leave selection as-is.
      }
      this._dragId.set(null);
      this._dragStart.set(null);
      return;
    }

    // Pan / pinch release. A tracked pointer means this press began on the
    // empty background; resolve the gesture before falling back to selection.
    if (this._pointers.has(event.pointerId)) {
      const wasGesture = this._panStart !== null || this._pinchStart !== null;
      this._pointers.delete(event.pointerId);

      if (this._pinchStart && this._pointers.size < 2) {
        // Dropped below two fingers — end the pinch. If one finger remains and
        // we're still zoomed, hand off to a fresh pan so it doesn't jump.
        this._pinchStart = null;
        const remaining = [...this._pointers.values()][0];
        if (remaining && this.view().zoom > 1) {
          this._panStart = { pointerX: remaining.x, pointerY: remaining.y, view: this.view() };
          this._gestureMoved = true;
        }
      } else if (this._panStart && this._pointers.size === 0) {
        const moved = this._gestureMoved;
        this._panStart = null;
        // A no-movement empty-area tap still clears the current selection.
        if (!moved) {
          this.dataService.selectAnnotation(null);
        }
      }

      if (wasGesture) {
        return;
      }
    }

    const pendingId = this._pendingSelectId();
    if (pendingId) {
      this._pendingSelectId.set(null);
      this.dataService.selectAnnotation(pendingId);
      return;
    }
    // Empty area click → deselect.
    const target = event.target as HTMLElement | null;
    if (!target?.closest?.('.annotation-marker')) {
      this.dataService.selectAnnotation(null);
    }
  }

  /** Cancels an in-progress drag / pan / pinch (e.g. system gesture takeover). */
  onLayerPointercancel(event: PointerEvent): void {
    if (this._moveRaf !== null) {
      cancelAnimationFrame(this._moveRaf);
      this._moveRaf = null;
      this._pendingMove = null;
    }
    this._pointers.delete(event.pointerId);
    if (this._pointers.size < 2) {
      this._pinchStart = null;
    }
    if (this._pointers.size === 0) {
      this._panStart = null;
    }
    this._dragId.set(null);
    this._dragStart.set(null);
    this._pendingSelectId.set(null);
  }

  /** Adds a new custom annotation at the centre of the canvas. */
  addCenterAnnotation(): void {
    const d = this.mapData();
    const radiusDb =
      d.naturalWidth && d.naturalHeight
        ? Math.round(Math.min(d.naturalWidth, d.naturalHeight) * 0.125)
        : 80;
    const ann: ImageAnnotation = {
      id: 'custom-' + Date.now(),
      xPercent: 50,
      yPercent: 50,
      radiusDb,
      label: 'Custom',
      visible: true,
      source: 'custom',
    };
    this.dataService.addAnnotation(ann);
  }

  /** Direct selection bypassing the ring hit-test (used by label clicks). */
  directSelect(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const current = this.dataService.selectedAnnotationId();
    this.dataService.selectAnnotation(current === id ? null : id);
  }

  /**
   * Full label of an annotation (the user's own, else the catalogue label),
   * shown in the toolbar while it is selected. The label drawn on the map can
   * be shorter: see `resolveAnnotationMapLabel`.
   */
  effectiveLabel(ann: ImageAnnotation): string {
    return ann.style?.customLabel || ann.label;
  }

  /**
   * Whether an annotation's text label is drawn. Its own show-label override
   * always wins; otherwise the global toggle decides, except that an anonymous
   * field star is a bare mark and only shows its label while it is selected,
   * unless field star labels are switched on in the Stars section.
   * The rule itself lives in `resolveAnnotationShowLabel`.
   *
   * @param ann The annotation to test.
   * @param kind Its kind, when the caller has already classified it.
   */
  effectiveShowLabel(
    ann: ImageAnnotation,
    kind: AnnotationKind = classifyAnnotationKind(ann),
  ): boolean {
    // The selection is read lazily, so `markerViews` only tracks it while a
    // bare anonymous star is on the map and a click does not restyle every marker.
    return resolveAnnotationShowLabel(
      ann,
      kind,
      this.mapData().globalAnnotationSettings,
      () => this.selectedAnnotationId() === ann.id,
    );
  }

  effectiveShowMagnitude(ann: ImageAnnotation): boolean {
    const override = ann.style?.showMagnitude;
    if (override !== undefined) {
      return override;
    }
    return this.mapData().globalAnnotationSettings.showMagnitude ?? false;
  }

  /** Effective per-annotation distance visibility (override → global). */
  effectiveShowDistance(ann: ImageAnnotation): boolean {
    const override = ann.style?.showDistance;
    if (override !== undefined) {
      return override;
    }
    return this.mapData().globalAnnotationSettings.showDistance ?? false;
  }

  /**
   * Magnitude drawn under a label: one decimal place after a `mag ` prefix
   * ("mag 14.2"). The band is left to the detail pane.
   */
  formatMagnitude(magnitude: number): string {
    return formatMagnitudeSubline(magnitude);
  }

  /**
   * Compact light-year label for an annotation's distance, marked `~` when the
   * distance is an estimate (empty when unknown).
   */
  formatDistance(distanceLy: number | undefined, method?: DistanceMethod): string {
    return formatDistanceSubline(distanceLy, method);
  }

  /**
   * Annotations that pass the filter panel and are drawn on the map. The rule
   * itself lives in `isAnnotationShown`.
   */
  readonly visibleAnnotations = computed(() =>
    filterShownAnnotations(this.mapData().annotations, this.mapData().filters),
  );

  /** Whether labels are sized by importance (a state that lacks the setting counts as on). */
  private readonly isSizedByImportance = computed(
    () => this.mapData().globalAnnotationSettings.sizeLabelsByImportance !== false,
  );

  /** The shorter side of the image in px (0 while unknown), which decides the target. */
  private readonly imageShortSide = computed(() => {
    const d = this.mapData();
    return Math.min(d.naturalWidth ?? 0, d.naturalHeight ?? 0);
  });

  /**
   * The drawn annotations, as far as the tiers are concerned: a new list that
   * only moves an object (a drag) counts as unchanged, so the tiers are not
   * ranked again on every drag frame.
   */
  private readonly tierAnnotations = computed(() => this.visibleAnnotations(), {
    equal: haveSameTierInputs,
  });

  /**
   * How important each drawn annotation is, which sizes its label (see
   * `resolveAnnotationTiers`), or null while "Size labels by importance" is
   * off and every label is the normal size.
   */
  private readonly labelTiers = computed<ReadonlyMap<string, AnnotationLabelTier> | null>(() =>
    this.isSizedByImportance()
      ? resolveAnnotationTiers(this.tierAnnotations(), this.imageShortSide())
      : null,
  );

  /** Reuses the view of an annotation whose object and inputs are unchanged. */
  private readonly markerViewMemo = createAnnotationViewMemo<AnnotationMarkerView>();

  /** Reuses the candidate label places of an annotation whose object and inputs are unchanged. */
  private readonly labelItemMemo = createAnnotationViewMemo<LabelLayoutItem>();

  /**
   * Render-ready markers, one per visible annotation, in the chosen label
   * style. The drawing rules live in `buildAnnotationMarkerView`, which
   * object a shared popular name is drawn on in `resolveSharedNameLabels`,
   * and where each label sits among the others in `chooseLabelAnchors`. A
   * view is rebuilt only when its annotation object (they are replaced, never
   * changed), one of its inputs, its drawn label or its label's anchor
   * changes, so dragging one object of a wide field (thousands of objects)
   * rebuilds that view and those of the labels that make room for it, and
   * change detection passes (pan, zoom, hover) rebuild none. The candidate
   * places of a label are kept apart from its view and only depend on what
   * the layout reads, so a colour or opacity change rebuilds no candidates.
   */
  readonly markerViews = computed<AnnotationMarkerView[]>(() => {
    const d = this.mapData();
    const g = d.globalAnnotationSettings;
    const tiers = this.labelTiers();
    const imageWidth = d.naturalWidth ?? 0;
    const imageHeight = d.naturalHeight ?? 0;
    const labelScale = resolveLabelImageScale(this.imageShortSide());
    const visible = this.visibleAnnotations();
    // A popular name that several objects carry is drawn on one of them only:
    // the largest of those whose label is drawn.
    const sharedNameLabels = resolveSharedNameLabels(
      visible.filter(
        (annotation) => !!annotation.commonName && this.effectiveShowLabel(annotation),
      ),
    );
    // What the layout of every label depends on besides its own annotation
    // (the label scale follows from the image size)...
    const sharedLayoutKey = [g.labelStyle, g.fontSize, g.thickness, imageWidth, imageHeight].join('|');
    // ...and what its view depends on besides that.
    const sharedViewKey = `${g.circleOpacity}|${g.labelOpacity}`;
    const drafts = visible.map((annotation) => {
      const kind = classifyAnnotationKind(annotation);
      const showLabel = this.effectiveShowLabel(annotation, kind);
      const tier = tiers?.get(annotation.id) ?? 'notable';
      const isDistanceShown = showLabel && this.effectiveShowDistance(annotation);
      const isMagnitudeShown = showLabel && this.effectiveShowMagnitude(annotation);
      const ringColor = resolveAnnotationColor('color', annotation.style, kind, d);
      const textColor = resolveAnnotationColor('labelColor', annotation.style, kind, d);
      const label = sharedNameLabels.get(annotation.id) ?? resolveAnnotationMapLabel(annotation);
      // The drawn label comes last: it is free text, so it may hold the separator.
      const layoutKey = `${sharedLayoutKey}|${tier}|${+showLabel}|${+isDistanceShown}|${+isMagnitudeShown}|${label}`;
      const viewKey = `${sharedViewKey}|${ringColor}|${textColor}|${layoutKey}`;
      const toInput = (labelAnchor?: AnnotationLabelAnchor): MarkerViewInput => ({
        annotation,
        kind,
        tier,
        showLabel,
        label,
        dataLine: showLabel
          ? buildAnnotationDataLine(annotation, isDistanceShown, isMagnitudeShown)
          : null,
        ringColor,
        textColor,
        settings: g,
        imageWidth,
        imageHeight,
        labelScale,
        labelAnchor,
      });
      return { annotation, layoutKey, viewKey, showLabel, toInput };
    });
    // The labels are laid out together, so that they overlap as little as
    // possible: each gets the anchor that keeps it clear of the others. While
    // the size of the image is unknown there is nothing to lay them out on,
    // and every label takes its usual place.
    const anchors = isImageSizeKnown(imageWidth, imageHeight)
      ? chooseLabelAnchors(
          drafts
            .filter((draft) => draft.showLabel)
            .map((draft) =>
              this.labelItemMemo(draft.annotation, draft.layoutKey, () =>
                buildLabelLayoutItem(draft.toInput()),
              ),
            ),
        )
      : new Map<string, AnnotationLabelAnchor>();
    return drafts.map((draft) => {
      const anchor = anchors.get(draft.annotation.id);
      return this.markerViewMemo(draft.annotation, `${anchor ?? ''}|${draft.viewKey}`, () =>
        buildAnnotationMarkerView(draft.toInput(anchor)),
      );
    });
  });
}
