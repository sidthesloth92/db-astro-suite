import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PRESET_GLYPH_HEIGHT, PRESET_GLYPH_WIDTH } from '../../constants/look-preset.constant';
import { LookPresetGlyph } from '../../models/look-preset.model';
import { buildPresetGlyph } from '../../utils/preset-glyph.util';

/** The little star-field preview drawn on a preset card. Decorative only. */
@Component({
  selector: 'dba-sw-preset-thumb',
  standalone: true,
  templateUrl: './preset-thumb.html',
  styleUrl: './preset-thumb.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresetThumb {
  /** Which preview to draw. */
  glyph = input.required<LookPresetGlyph>();

  /** SVG view box of the preview. */
  protected readonly viewBox = `0 0 ${PRESET_GLYPH_WIDTH} ${PRESET_GLYPH_HEIGHT}`;

  /** Shapes of the preview. */
  protected readonly shapes = computed(() => buildPresetGlyph(this.glyph()));
}
