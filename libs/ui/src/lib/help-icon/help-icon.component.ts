import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { circleHelpIcon } from '../icons/circle-help.icon';
import { TooltipDirective } from '../tooltip/tooltip.directive';

/**
 * Small "?" that explains the control next to it in a tooltip.
 *
 * To keep busy panels calm it stays hidden until the row it sits in is hovered (any ancestor
 * with the `dba-help-scope` class) or it is focused with the keyboard. Touch screens have no
 * hover, so there it is always shown.
 */
@Component({
  selector: 'dba-ui-help-icon',
  standalone: true,
  imports: [IconComponent, TooltipDirective],
  templateUrl: './help-icon.component.html',
  styleUrl: './help-icon.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpIconComponent {
  /** Explanation shown in the tooltip and read out by screen readers. */
  text = input.required<string>();

  /** Question-mark glyph. */
  protected readonly icon = circleHelpIcon;
}
