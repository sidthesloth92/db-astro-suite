import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  ColorSwatchInputComponent,
  IconComponent,
  InspectorSectionComponent,
  MicroSliderComponent,
  TooltipDirective,
  checkIcon,
  eyeIcon,
  globeIcon,
  layersIcon,
  rotateCcwIcon,
  starsIcon,
} from '@db-astro-suite/ui';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import type { BooleanAnnotationFilterKey } from '../../models/card-data.model';
import { CardDataService } from '../../services/card-data.service';
import {
  MAX_STAR_MAGNITUDE_LIMIT,
  STAR_MAGNITUDE_LIMIT_STEP,
} from '../../utils/annotation-visibility.constants';
import { PictureSummaryComponent } from '../picture-summary/picture-summary.component';

/**
 * Inspector panel that drives annotation filters: which catalogs +
 * object types render, plus the max-magnitude slider for stars.
 * It doubles as the colour legend: each object type carries a swatch
 * showing, and editing, the colour of that type on the map. After a
 * solve it opens with a short summary of the picture.
 * Replaces the filter accordion inside the legacy
 * `AnnotationControlsComponent`.
 */
@Component({
  selector: 'dba-ag-annotation-filters-panel',
  standalone: true,
  imports: [
    InspectorSectionComponent,
    MicroSliderComponent,
    ColorSwatchInputComponent,
    IconComponent,
    TooltipDirective,
    PictureSummaryComponent,
  ],
  templateUrl: './annotation-filters-panel.component.html',
  styleUrls: ['./annotation-filters-panel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationFiltersPanelComponent {
  private readonly dataService = inject(CardDataService);

  /** Reactive view of the stellar-map document. */
  readonly mapData = this.dataService.stellarMapData;

  /** Glyphs surfaced in section titles + check tiles. */
  protected readonly checkIcon = checkIcon;
  protected readonly eyeIcon = eyeIcon;
  protected readonly globeIcon = globeIcon;
  protected readonly layersIcon = layersIcon;
  protected readonly starsIcon = starsIcon;
  /** Counter-clockwise rotate glyph rendered on the reset-colours button. */
  protected readonly rotateCcwIcon = rotateCcwIcon;

  /** Faintest magnitude the "Max magnitude" slider reaches. */
  protected readonly maxMagnitudeLimit = MAX_STAR_MAGNITUDE_LIMIT;
  /** Step of the "Max magnitude" slider. */
  protected readonly magnitudeLimitStep = STAR_MAGNITUDE_LIMIT_STEP;

  /** Current filter state used by the template. */
  readonly filters = computed(() => this.mapData().filters);

  /** Global label/magnitude/distance visibility used by the Display toggles. */
  readonly settings = computed(() => this.mapData().globalAnnotationSettings);

  /** Colour of each object type, shown by the legend swatches. */
  readonly kindStyles = computed(() => this.mapData().kindStyles);

  /** Text of the button beside Field Stars: what a click on it will do. */
  readonly fieldStarLabelsAction = computed(() =>
    this.settings().showFieldStarLabels ? 'Hide labels' : 'Show labels',
  );

  /** Accessible name of that button, telling it apart from Display's "Show labels". */
  readonly fieldStarLabelsAriaLabel = computed(
    () => `${this.fieldStarLabelsAction()} on field stars`,
  );

  /** Sets the ring and label colour of one object type from its swatch. */
  setKindColor(kind: ColoredAnnotationKind, hex: string): void {
    this.dataService.updateKindColor(kind, hex);
  }

  /** Restores the default colour of every object type. */
  resetKindColors(): void {
    this.dataService.resetKindColors();
  }

  /** Flips a boolean filter by key. */
  toggle(key: BooleanAnnotationFilterKey): void {
    this.dataService.stellarMapData.update((d) => ({
      ...d,
      filters: { ...d.filters, [key]: !d.filters[key] },
    }));
  }

  /** Flips a global label/magnitude/distance visibility setting, or the field star labels. */
  toggleGlobal(
    key: 'showLabels' | 'showMagnitude' | 'showDistance' | 'showFieldStarLabels',
  ): void {
    this.dataService.updateGlobalAnnotationSettings({ [key]: !this.settings()[key] });
  }

  /** Updates the max-magnitude slider. */
  setMaxMagnitude(value: number): void {
    this.dataService.stellarMapData.update((d) => ({
      ...d,
      filters: { ...d.filters, maxStarMagnitude: value },
    }));
  }
}
