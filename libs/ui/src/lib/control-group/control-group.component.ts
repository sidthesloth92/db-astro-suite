import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A titled block of related settings in an inspector panel (for example "Camera", "Motion",
 * "Timing"). Groups after the first are divided by a hairline.
 */
@Component({
  selector: 'dba-ui-control-group',
  standalone: true,
  templateUrl: './control-group.component.html',
  styleUrl: './control-group.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlGroupComponent {
  /** Heading of the group. */
  title = input.required<string>();
  /** Optional small tag shown at the right of the heading (e.g. "Custom path"). */
  tag = input<string | undefined>(undefined);
}
