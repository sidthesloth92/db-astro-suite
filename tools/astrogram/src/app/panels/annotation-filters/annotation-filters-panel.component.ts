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
import {
  ANNOTATION_CATALOG_FILTER_TILES,
  ANNOTATION_STAR_FILTER_TILES,
  ANNOTATION_TYPE_FILTER_TILES,
} from '../../constants/annotation-filter-tiles.constants';
import {
  DEEP_SKY_MAGNITUDE_ALL,
  DEEP_SKY_MAGNITUDE_MIN,
  DEEP_SKY_MAGNITUDE_STEP,
} from '../../constants/annotation-magnitude.constants';
import type { ColoredAnnotationKind } from '../../models/annotation-kind.model';
import type { BooleanAnnotationFilterKey } from '../../models/card-data.model';
import { CardDataService } from '../../services/card-data.service';

/**
 * Inspector panel that drives annotation filters: which catalogs +
 * object types render, plus the max-magnitude sliders for deep-sky
 * objects and for stars.
 * It doubles as the colour legend: each object type carries a swatch
 * showing, and editing, the colour of that type on the map.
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

  /** The star class tiles of the "Stars" section (the Unnamed Survey Stars labels button sits beside its tile). */
  protected readonly starTiles = ANNOTATION_STAR_FILTER_TILES;

  /** The catalogue tiles of the "Catalogs" section. */
  protected readonly catalogTiles = ANNOTATION_CATALOG_FILTER_TILES;

  /** Tiles of the "Object types" section: each type's checkbox and colour swatch. */
  protected readonly typeTiles = ANNOTATION_TYPE_FILTER_TILES;

  /** Current filter state used by the template. */
  readonly filters = computed(() => this.mapData().filters);

  /** Brightest stop of the deep-sky magnitude slider. */
  protected readonly deepSkyMagnitudeMin = DEEP_SKY_MAGNITUDE_MIN;

  /** Faintest stop of the deep-sky magnitude slider, read as "All". */
  protected readonly deepSkyMagnitudeAll = DEEP_SKY_MAGNITUDE_ALL;

  /** Step of the deep-sky magnitude slider. */
  protected readonly deepSkyMagnitudeStep = DEEP_SKY_MAGNITUDE_STEP;

  /**
   * Where the deep-sky slider stands: the magnitude limit, or its top stop
   * when there is none. A filter state that lacks the limit (one saved before
   * the slider existed) counts as the top stop, as in `isAnnotationShown`.
   */
  readonly deepSkyMagnitude = computed(() => {
    const value = this.filters().maxDeepSkyMagnitude;
    // Written so that a missing value also lands on the top stop.
    return value < DEEP_SKY_MAGNITUDE_ALL ? value : DEEP_SKY_MAGNITUDE_ALL;
  });

  /**
   * Value shown beside the deep-sky slider, and read out for it by a screen
   * reader: "All" at its top stop, else the limit with one decimal.
   */
  readonly deepSkyMagnitudeText = computed(() => {
    const value = this.deepSkyMagnitude();
    return value < DEEP_SKY_MAGNITUDE_ALL ? value.toFixed(1) : 'All';
  });

  /** Global label/magnitude/distance visibility used by the Display toggles. */
  readonly settings = computed(() => this.mapData().globalAnnotationSettings);

  /** Whether "Use one color" is on. */
  readonly isOneKindColor = computed(() => !!this.mapData().kindStylesBeforeOneColor);

  /** Colour of each object type, shown by the legend swatches. */
  readonly kindStyles = computed(() => this.mapData().kindStyles);

  /** Text of the button beside Unnamed Survey Stars: what a click on it will do. */
  readonly fieldStarLabelsAction = computed(() =>
    this.settings().showFieldStarLabels ? 'Hide labels' : 'Show labels',
  );

  /** Accessible name of that button, telling it apart from Display's "Show labels". */
  readonly fieldStarLabelsAriaLabel = computed(
    () => `${this.fieldStarLabelsAction()} on unnamed survey stars`,
  );

  /** Sets the ring and label colour of one object type from its swatch. */
  setKindColor(kind: ColoredAnnotationKind, hex: string): void {
    this.dataService.updateKindColor(kind, hex);
  }

  /** Switches "Use one color" on (every type in the Style panel colours) or off (type colours back). */
  toggleOneKindColor(): void {
    this.dataService.toggleOneKindColor();
  }

  /** Restores every object type to its own starting colour. */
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

  /** Updates the deep-sky max-magnitude slider. */
  setMaxDeepSkyMagnitude(value: number): void {
    this.dataService.stellarMapData.update((d) => ({
      ...d,
      filters: { ...d.filters, maxDeepSkyMagnitude: value },
    }));
  }
}
