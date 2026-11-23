import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  ColorSwatchInputComponent,
  IconComponent,
  InspectorFieldComponent,
  InspectorSectionComponent,
  MicroSliderComponent,
  SelectComponent,
  SwitchComponent,
  TooltipDirective,
  paletteIcon,
  tagIcon,
  targetIcon,
} from '@db-astro-suite/ui';
import {
  ANNOTATION_LABEL_STYLE_OPTIONS,
  LABEL_STYLES_WITH_OWN_TEXT_COLOR,
  OWN_TEXT_COLOR_NOTE,
} from '../../constants/annotation-label-style.constants';
import type { GlobalAnnotationSettings } from '../../models/annotation-settings.models';
import { CardDataService } from '../../services/card-data.service';
import { isAnnotationLabelStyle } from '../../utils/annotation-label-style.util';

/**
 * Inspector panel that drives the global annotation style: the label style
 * (Minimal, Atlas, Callout, Signal, Tag) and whether labels are sized by
 * importance, then circle colour / thickness / opacity, plus label colour /
 * size / opacity and the show-magnitude toggle. Its two colour pickers also overwrite the
 * colour of every object type, so one pick recolours the whole map.
 * Replaces `AnnotationSettingsComponent`.
 */
@Component({
  selector: 'dba-ag-annotation-style-panel',
  standalone: true,
  imports: [
    InspectorSectionComponent,
    InspectorFieldComponent,
    ColorSwatchInputComponent,
    MicroSliderComponent,
    SelectComponent,
    SwitchComponent,
    IconComponent,
    TooltipDirective,
  ],
  templateUrl: './annotation-style-panel.component.html',
  styleUrls: ['./annotation-style-panel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationStylePanelComponent {
  private readonly dataService = inject(CardDataService);

  /** Current global annotation settings. */
  readonly settings = computed(() => this.dataService.stellarMapData().globalAnnotationSettings);

  /** Glyphs rendered next to the Label style, Circle and Label section titles. */
  protected readonly paletteIcon = paletteIcon;
  protected readonly targetIcon = targetIcon;
  protected readonly tagIcon = tagIcon;

  /** Entries of the "Label style" dropdown. */
  protected readonly labelStyleOptions = ANNOTATION_LABEL_STYLE_OPTIONS;

  /** True while the chosen style draws its own text colour, so the label colour has no effect. */
  readonly hasOwnTextColor = computed(() =>
    LABEL_STYLES_WITH_OWN_TEXT_COLOR.has(this.settings().labelStyle),
  );

  /** Note shown under the label colour picker while `hasOwnTextColor` is true. */
  protected readonly ownTextColorNote = OWN_TEXT_COLOR_NOTE;

  /** One-line description of the chosen label style, shown under the dropdown. */
  readonly labelStyleDescription = computed(
    () =>
      ANNOTATION_LABEL_STYLE_OPTIONS.find((option) => option.value === this.settings().labelStyle)
        ?.description ?? '',
  );

  /** Circle opacity as 0–100 for the slider readout. */
  readonly circleOpacityPercent = computed(() => Math.round(this.settings().circleOpacity * 100));
  /** Label opacity as 0–100 for the slider readout. */
  readonly labelOpacityPercent = computed(() => Math.round(this.settings().labelOpacity * 100));

  /**
   * Switches every label on the map to another style. A value the dropdown
   * should never send (not a known style) is ignored.
   */
  setLabelStyle(value: string | number | boolean): void {
    if (isAnnotationLabelStyle(value)) {
      this.dataService.setLabelStyle(value);
    }
  }

  /** Generic patcher over the GlobalAnnotationSettings. */
  update(patch: Partial<GlobalAnnotationSettings>): void {
    this.dataService.updateGlobalAnnotationSettings(patch);
  }

  /**
   * Sets one circle colour for everything: the global colour and the colour
   * of every object type. Objects with their own colour keep it.
   */
  setCircleColor(hex: string): void {
    this.update({ color: hex });
    this.dataService.applyColorToAllKinds('color', hex);
  }

  /**
   * Sets one label colour for everything: the global colour and the colour
   * of every object type. Objects with their own colour keep it.
   */
  setLabelColor(hex: string): void {
    this.update({ labelColor: hex });
    this.dataService.applyColorToAllKinds('labelColor', hex);
  }

  /** Sets the circle opacity (slider emits 0–100, model stores 0–1). */
  setCircleOpacity(value: number): void {
    this.update({ circleOpacity: Math.max(0, Math.min(100, value)) / 100 });
  }

  /** Sets the label opacity (slider emits 0–100, model stores 0–1). */
  setLabelOpacity(value: number): void {
    this.update({ labelOpacity: Math.max(0, Math.min(100, value)) / 100 });
  }
}
