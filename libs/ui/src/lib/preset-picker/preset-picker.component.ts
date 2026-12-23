import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, input, output } from '@angular/core';
import { PresetPickerOption } from './preset-picker.model';

/**
 * A row of preset cards ("start from a look, then tune"). The card matching the current
 * settings is highlighted; when none matches, the heading reads "Custom". Each card can show
 * a small preview drawn by the consumer through `thumbTemplate`.
 */
@Component({
  selector: 'dba-ui-preset-picker',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './preset-picker.component.html',
  styleUrl: './preset-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresetPickerComponent {
  /** Presets to offer, in display order. */
  options = input.required<readonly PresetPickerOption[]>();
  /** Id of the preset matching the current settings, or null when they match none. */
  value = input<string | null>(null);
  /** Heading above the cards. */
  label = input<string>('Presets');
  /** Optional preview drawn inside each card. */
  thumbTemplate = input<TemplateRef<{ $implicit: PresetPickerOption }> | undefined>(undefined);

  /** Emits the id of the preset the user picked. */
  presetSelect = output<string>();
}
