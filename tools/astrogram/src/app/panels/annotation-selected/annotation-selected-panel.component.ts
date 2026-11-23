import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import {
  AnalyticsService,
  ColorSwatchInputComponent,
  IconComponent,
  InspectorFieldComponent,
  InspectorSectionComponent,
  MicroSliderComponent,
  SwitchComponent,
  TooltipDirective,
  rotateCcwIcon,
  tagIcon,
  targetIcon,
} from '@db-astro-suite/ui';
import type { AnnotationFact } from '../../models/annotation-fact.model';
import type { AnnotationColorField, AnnotationKind } from '../../models/annotation-kind.model';
import type { AnnotationStyle } from '../../models/annotation-settings.models';
import type { ImageAnnotation } from '../../models/annotation.models';
import { CardDataService } from '../../services/card-data.service';
import { resolveAnnotationColor } from '../../utils/annotation-color.util';
import { buildAnnotationFacts } from '../../utils/annotation-facts.util';
import { ANNOTATION_KIND_LABELS } from '../../utils/annotation-kind.constants';
import { classifyAnnotationKind } from '../../utils/annotation-kind.util';
import {
  resolveAnnotationShowLabel,
  resolveCustomLabelOverride,
} from '../../utils/annotation-label.util';
import { resolveAnnotationRadius } from '../../utils/annotation-star.util';

/**
 * Inspector panel that exposes per-annotation overrides for the
 * currently-selected annotation. Mirrors the control surface of the
 * global Annotation Style panel (circle colour / thickness / opacity,
 * label colour / font size / opacity, show-magnitude) and layers in
 * the per-annotation extras: custom label, size override, delete.
 * For a catalogue object it also lists what is known about it
 * (magnitude, distance and so on) and says why a value is missing.
 *
 * Each override falls back to the matching `GlobalAnnotationSettings`
 * value when undefined, so the displayed slider/swatch always reflects
 * the effective render value. Colours fall back to the colour of the
 * object's kind (galaxy, nebula, star and so on) before the global
 * colour, and an overridden colour can be applied to the whole kind.
 */
@Component({
  selector: 'dba-ag-annotation-selected-panel',
  standalone: true,
  imports: [
    InspectorSectionComponent,
    InspectorFieldComponent,
    MicroSliderComponent,
    ColorSwatchInputComponent,
    SwitchComponent,
    IconComponent,
    TooltipDirective,
  ],
  templateUrl: './annotation-selected-panel.component.html',
  styleUrls: ['./annotation-selected-panel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationSelectedPanelComponent {
  private readonly dataService = inject(CardDataService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly document = inject(DOCUMENT);

  /** The Information section, which takes focus after "Find". */
  private readonly informationSection = viewChild('informationSection', { read: ElementRef });

  /**
   * After "Find" on desktop the inspector swaps the filters panel, and the
   * focused "Find" button with it, for this panel. Once this panel has
   * rendered, focus moves to its Information section, but only when focus was
   * lost with that swap and the reveal request is for the object shown here,
   * so a marker click or any other route to this panel never moves focus.
   */
  private readonly focusAfterFind = afterNextRender(() => {
    const request = this.dataService.revealRequest();
    const annotation = this.annotation();
    const active = this.document.activeElement;
    const isFocusLost = active === null || active === this.document.body;
    if (request && annotation && request.annotationId === annotation.id && isFocusLost) {
      this.informationSection()?.nativeElement.focus();
    }
  });

  /** Target glyph rendered in the Identity + Circle section titles. */
  protected readonly targetIcon = targetIcon;
  /** Tag glyph rendered in the Label section title. */
  protected readonly tagIcon = tagIcon;
  /** Counter-clockwise rotate glyph rendered on the Revert button. */
  protected readonly rotateCcwIcon = rotateCcwIcon;

  /** Currently-selected annotation, or null when none is selected. */
  readonly annotation = computed<ImageAnnotation | null>(() => {
    const id = this.dataService.selectedAnnotationId();
    if (!id) {
      return null;
    }
    return this.dataService.stellarMapData().annotations.find((a) => a.id === id) ?? null;
  });

  /** Global settings used as fallbacks when an override isn't set. */
  readonly globalSettings = computed(
    () => this.dataService.stellarMapData().globalAnnotationSettings,
  );

  /** Effective label (override OR original). */
  readonly effectiveLabel = computed(() => {
    const a = this.annotation();
    if (!a) {
      return '';
    }
    return a.style?.customLabel ?? a.label ?? '';
  });

  /** All designations for the selected object — shown as selectable chips. */
  readonly aliases = computed(() => this.annotation()?.aliases ?? []);

  /** Human-readable category labels for the selected object. */
  readonly categories = computed(() => this.annotation()?.categories ?? []);

  /** The name currently used as the label, for highlighting the matching chip. */
  readonly activeName = computed(() => this.effectiveLabel());

  /** Kind of the selected object (`'other'` for custom circles and when nothing is selected). */
  readonly kind = computed<AnnotationKind>(() => {
    const a = this.annotation();
    return a ? classifyAnnotationKind(a) : 'other';
  });

  /**
   * Read-only facts of the selected catalogue object: magnitude and distance
   * (or why one is missing), then size, morphology, redshift and whether it
   * shows in the picture, when known. Empty for a custom circle and when
   * nothing is selected.
   */
  readonly facts = computed<AnnotationFact[]>(() => {
    const a = this.annotation();
    return a ? buildAnnotationFacts(a, this.kind()) : [];
  });

  /** True when the selected object's kind has a colour of its own (every kind but `'other'`). */
  readonly hasKindColor = computed(() => this.kind() !== 'other');

  /** Plural name of the selected object's kind (e.g. "galaxies"), for the apply-to-all action. */
  readonly kindPluralLabel = computed(() => ANNOTATION_KIND_LABELS[this.kind()].plural);

  /** Effective circle radius for the size slider (the size the ring is drawn at). */
  readonly effectiveRadius = computed(() => {
    const a = this.annotation();
    if (!a) {
      return 0;
    }
    return resolveAnnotationRadius(a, this.kind());
  });

  /** Effective thickness for the thickness slider. */
  readonly effectiveThickness = computed(() => {
    const a = this.annotation();
    if (!a) {
      return this.globalSettings().thickness;
    }
    return a.style?.thickness ?? this.globalSettings().thickness;
  });

  /** Max radius the slider allows — half the smaller image dimension. */
  readonly maxRadius = computed(() => {
    const d = this.dataService.stellarMapData();
    if (d.naturalWidth && d.naturalHeight) {
      return Math.floor(Math.min(d.naturalWidth, d.naturalHeight) / 2);
    }
    return 400;
  });

  /** Effective circle colour (override → kind colour → global). */
  readonly effectiveColor = computed(() =>
    resolveAnnotationColor(
      'color',
      this.annotation()?.style,
      this.kind(),
      this.dataService.stellarMapData(),
    ),
  );

  /** Effective circle opacity 0–1 (override → global). */
  readonly effectiveCircleOpacity = computed(
    () => this.annotation()?.style?.opacity ?? this.globalSettings().circleOpacity,
  );

  /** Circle opacity expressed in 0–100 for the slider readout. */
  readonly circleOpacityPercent = computed(() =>
    Math.round(this.effectiveCircleOpacity() * 100),
  );

  /** Effective label colour (override → kind colour → global). */
  readonly effectiveLabelColor = computed(() =>
    resolveAnnotationColor(
      'labelColor',
      this.annotation()?.style,
      this.kind(),
      this.dataService.stellarMapData(),
    ),
  );

  /** Effective label font size (override → global). */
  readonly effectiveFontSize = computed(
    () => this.annotation()?.style?.fontSize ?? this.globalSettings().fontSize,
  );

  /** Effective label opacity 0–1 (override → global). */
  readonly effectiveLabelOpacity = computed(
    () => this.annotation()?.style?.labelOpacity ?? this.globalSettings().labelOpacity,
  );

  /** Label opacity expressed in 0–100 for the slider readout. */
  readonly labelOpacityPercent = computed(() =>
    Math.round(this.effectiveLabelOpacity() * 100),
  );

  /** Effective show-magnitude toggle (override → global). */
  readonly effectiveShowMagnitude = computed(
    () => this.annotation()?.style?.showMagnitude ?? this.globalSettings().showMagnitude,
  );

  /**
   * Effective show-label toggle: whether the label stays on while the object
   * is not selected (override → anonymous-star rule → global). An anonymous
   * field star reads off until it is pinned or field star labels are switched
   * on, even though its label shows while it is selected.
   */
  readonly effectiveShowLabel = computed(() => {
    const a = this.annotation();
    if (!a) {
      return this.globalSettings().showLabels;
    }
    return resolveAnnotationShowLabel(a, this.kind(), this.globalSettings());
  });

  /** Effective show-distance toggle (override → global). */
  readonly effectiveShowDistance = computed(
    () => this.annotation()?.style?.showDistance ?? this.globalSettings().showDistance,
  );

  /**
   * True when the selected annotation has any per-annotation overrides
   * set (label, size, colour, etc.). Drives the Revert button's enabled
   * state — there's nothing to revert when the annotation already
   * inherits everything from the global settings.
   */
  readonly hasOverrides = computed(() => {
    const style = this.annotation()?.style;
    return !!style && Object.keys(style).length > 0;
  });

  /**
   * Returns a computed that flips to `true` when the named per-annotation
   * style field is currently overridden. Used to drive the small "Use
   * global" chip rendered next to each control's label.
   */
  private isOverridden<K extends keyof AnnotationStyle>(field: K) {
    return computed(() => this.annotation()?.style?.[field] !== undefined);
  }

  readonly isLabelOverridden = this.isOverridden('customLabel');
  readonly isSizeOverridden = this.isOverridden('radiusOverride');
  readonly isColorOverridden = this.isOverridden('color');
  readonly isThicknessOverridden = this.isOverridden('thickness');
  readonly isCircleOpacityOverridden = this.isOverridden('opacity');
  readonly isLabelColorOverridden = this.isOverridden('labelColor');
  readonly isFontSizeOverridden = this.isOverridden('fontSize');
  readonly isLabelOpacityOverridden = this.isOverridden('labelOpacity');
  readonly isShowMagOverridden = this.isOverridden('showMagnitude');
  readonly isShowLabelOverridden = this.isOverridden('showLabel');
  readonly isShowDistanceOverridden = this.isOverridden('showDistance');

  /** Title of the circle-colour revert chip: names what the colour falls back to. */
  readonly colorRevertTitle = computed(() =>
    this.hasKindColor() ? 'Use type color' : 'Use global circle color',
  );

  /** Title of the label-colour revert chip: names what the colour falls back to. */
  readonly labelColorRevertTitle = computed(() =>
    this.hasKindColor() ? 'Use type color' : 'Use global label color',
  );

  /** True when the object's own circle colour can be applied to its whole kind. */
  readonly canApplyColorToKind = computed(() => this.hasKindColor() && this.isColorOverridden());

  /** True when the object's own label colour can be applied to its whole kind. */
  readonly canApplyLabelColorToKind = computed(
    () => this.hasKindColor() && this.isLabelColorOverridden(),
  );

  /** Patches the annotation style for the current selection. */
  updateStyle(patch: Partial<AnnotationStyle>): void {
    const id = this.dataService.selectedAnnotationId();
    if (id) {
      this.dataService.updateAnnotationStyle(id, patch);
    }
  }

  /**
   * Clears every per-annotation override on the selection so the
   * annotation falls back to the original label and global styling.
   */
  revertOverrides(): void {
    const id = this.dataService.selectedAnnotationId();
    if (!id) {
      return;
    }
    this.analyticsService.trackButtonClicked('revert_annotation_style', 'annotation');
    this.dataService.resetAnnotationStyle(id, undefined);
  }

  /**
   * Clears a single override on the selected annotation so just that
   * control falls back to its global value. The dedicated `customLabel`
   * field reverts to the WCS-resolved `annotation.label`.
   */
  clearField(field: keyof AnnotationStyle): void {
    const id = this.dataService.selectedAnnotationId();
    if (!id) {
      return;
    }
    this.dataService.clearAnnotationStyleField(id, field);
  }

  /**
   * Applies the selected object's own circle or label colour to its whole
   * kind ("Apply to all galaxies"): the kind takes that colour and the
   * object's override is cleared, so it follows the kind like the rest.
   * Other objects of the kind that have their own colour keep it.
   */
  applyColorToKind(field: AnnotationColorField): void {
    const annotation = this.annotation();
    const kind = this.kind();
    const hex = annotation?.style?.[field];
    if (!annotation || kind === 'other' || hex === undefined) {
      return;
    }
    this.analyticsService.trackButtonClicked('apply_color_to_kind', 'annotation');
    this.dataService.updateKindColorField(kind, field, hex);
    this.dataService.clearAnnotationStyleField(annotation.id, field);
  }

  /** Sets the per-annotation circle opacity (slider emits 0–100, model stores 0–1). */
  setCircleOpacity(value: number): void {
    this.updateStyle({ opacity: Math.max(0, Math.min(100, value)) / 100 });
  }

  /** Sets the per-annotation label opacity (slider emits 0–100, model stores 0–1). */
  setLabelOpacity(value: number): void {
    this.updateStyle({ labelOpacity: Math.max(0, Math.min(100, value)) / 100 });
  }

  /**
   * Handles edits to the custom-label input. Typing the original name clears
   * the override, except for a survey galaxy the map shows by a short label:
   * there the full name is kept as the label (see `resolveCustomLabelOverride`).
   */
  onLabelInput(event: Event): void {
    const annotation = this.annotation();
    if (!annotation) {
      return;
    }
    const target = event.target as HTMLInputElement;
    this.analyticsService.trackButtonClicked('edit_annotation', 'annotation');
    this.updateStyle({ customLabel: resolveCustomLabelOverride(annotation, target.value) });
  }

  /**
   * Selects one of the object's known designations as the label. Picking the
   * annotation's original name clears the override instead of pinning it,
   * except for a survey galaxy the map shows by a short label: picking its full
   * name pins it, so the map draws the full name.
   */
  selectName(name: string): void {
    const annotation = this.annotation();
    if (!annotation) {
      return;
    }
    this.analyticsService.trackButtonClicked('pick_annotation_name', 'annotation');
    this.updateStyle({ customLabel: resolveCustomLabelOverride(annotation, name) });
  }
}
