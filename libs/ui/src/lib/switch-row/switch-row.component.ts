import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HelpIconComponent } from '../help-icon/help-icon.component';
import { SwitchComponent } from '../switch/switch.component';

/** A plain on/off setting: label (with optional help) on the left, the switch on the right. */
@Component({
  selector: 'dba-ui-switch-row',
  standalone: true,
  imports: [HelpIconComponent, SwitchComponent],
  templateUrl: './switch-row.component.html',
  styleUrl: './switch-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'dba-help-scope' },
})
export class SwitchRowComponent {
  /** Visible name of the setting, also the switch's accessible name. */
  label = input.required<string>();
  /** Whether the setting is on. */
  checked = input<boolean>(false);
  /** Whether the switch is locked (for example while recording). */
  disabled = input<boolean>(false);
  /** Optional explanation shown in the help tooltip. */
  help = input<string | undefined>(undefined);

  /** Emits the new state when the switch is flipped. */
  checkedChange = output<boolean>();
}
