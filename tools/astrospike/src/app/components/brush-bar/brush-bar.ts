import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  MicroSliderComponent,
  SegmentedTabsComponent,
  TextButtonComponent,
} from '@db-astro-suite/ui';
import {
  BRUSH_MODE_TABS,
  BRUSH_SIZE_MAX_CSS_PX,
  BRUSH_SIZE_MIN_CSS_PX,
  BRUSH_SIZE_STEP_CSS_PX,
} from '../../constants/exclude-area.constants';
import { SpikeEditorService } from '../../services/spike-editor.service';

/**
 * Bar floated over the bottom of the stage while the brush tool is on: paint
 * or erase, the brush size, a way to clear every painted area, and Done.
 *
 * Smart child of the stage, like the per-star bar: it reads and drives the
 * shared editor state directly. The painting itself happens on the canvas.
 */
@Component({
  selector: 'dba-as-brush-bar',
  standalone: true,
  imports: [MicroSliderComponent, SegmentedTabsComponent, TextButtonComponent],
  templateUrl: './brush-bar.html',
  styleUrl: './brush-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrushBar {
  /** Shared editor state: brush mode, size and the painted areas. */
  protected readonly editor = inject(SpikeEditorService);

  /** Paint / Erase options. */
  protected readonly modeTabs = BRUSH_MODE_TABS;

  /** Smallest brush radius, in CSS pixels. */
  protected readonly sizeMin = BRUSH_SIZE_MIN_CSS_PX;

  /** Largest brush radius, in CSS pixels. */
  protected readonly sizeMax = BRUSH_SIZE_MAX_CSS_PX;

  /** Brush size slider step, in CSS pixels. */
  protected readonly sizeStep = BRUSH_SIZE_STEP_CSS_PX;

  /** True once there is a painted area to clear. */
  protected readonly hasAreas = computed(
    () => this.editor.excludeStrokes().length > 0 || this.editor.activeStroke() !== null,
  );

  /** How many stars the painted areas have taken spikes away from, as a short line. */
  protected readonly hiddenLabel = computed(() => {
    const count = this.editor.hiddenSpikeCount();
    return count === 1 ? '1 spike hidden' : `${count} spikes hidden`;
  });

  /**
   * Switches between painting and erasing.
   * @param id The chosen tab id.
   */
  protected onModeChange(id: string): void {
    this.editor.brushMode.set(id === 'erase' ? 'erase' : 'paint');
  }

  /**
   * Sets the brush radius.
   * @param size Radius in CSS pixels.
   */
  protected onSizeChange(size: number): void {
    this.editor.brushSize.set(size);
  }

  /** Removes every painted area. */
  protected onClear(): void {
    this.editor.clearExcludeAreas();
  }

  /** Leaves brush mode. The painted areas stay in effect. */
  protected onDone(): void {
    this.editor.toggleBrushMode();
  }
}
