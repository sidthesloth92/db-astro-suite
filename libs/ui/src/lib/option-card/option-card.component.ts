import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HelpIconComponent } from '../help-icon/help-icon.component';
import { SwitchComponent } from '../switch/switch.component';

/**
 * An on/off setting that owns further settings. The switch sits in the card header with a
 * one-line summary; the card's content (its settings) only appears while it is on.
 */
@Component({
  selector: 'dba-ui-option-card',
  standalone: true,
  imports: [HelpIconComponent, SwitchComponent],
  templateUrl: './option-card.component.html',
  styleUrl: './option-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OptionCardComponent {
  /** Name of the option, also the switch's accessible name. */
  label = input.required<string>();
  /** Whether the option is on (its settings are shown). */
  checked = input<boolean>(false);
  /** Whether the switch is locked (for example while recording). */
  disabled = input<boolean>(false);
  /** Short summary of the current settings, shown in the header while on (e.g. "15 s → 5 s"). */
  summary = input<string>('');
  /** Optional explanation shown in the help tooltip. */
  help = input<string | undefined>(undefined);

  /** Emits the new state when the switch is flipped. */
  checkedChange = output<boolean>();
}
