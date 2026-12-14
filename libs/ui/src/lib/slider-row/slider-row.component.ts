import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HelpIconComponent } from '../help-icon/help-icon.component';
import { MicroSliderComponent } from '../micro-slider/micro-slider.component';

/**
 * One-line slider for inspector panels: label (with optional help), the track, and the
 * formatted value, side by side. Roughly half the height of a label-above slider.
 */
@Component({
  selector: 'dba-ui-slider-row',
  standalone: true,
  imports: [HelpIconComponent, MicroSliderComponent],
  templateUrl: './slider-row.component.html',
  styleUrl: './slider-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'dba-help-scope' },
})
export class SliderRowComponent {
  /** Visible name of the setting, also used as the slider's accessible name. */
  label = input.required<string>();
  /** Current value. */
  value = input.required<number>();
  /** Lowest value. */
  min = input<number>(0);
  /** Highest value. */
  max = input<number>(100);
  /** Step between values. */
  step = input<number>(1);
  /** Resting point for a slider that works both ways from the middle (see MicroSliderComponent). */
  fillFrom = input<number | undefined>(undefined);
  /** Value as shown to the right of the track (for example "3 ↻" or "150 px/s"). */
  valueText = input<string>('');
  /** Optional explanation shown in the help tooltip. */
  help = input<string | undefined>(undefined);

  /** Emits the new value while the slider moves. */
  valueChange = output<number>();
}
