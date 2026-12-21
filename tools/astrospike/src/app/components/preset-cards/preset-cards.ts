import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  IconComponent,
  checkIcon,
  chevronIcon,
  saveIcon,
  trashIcon,
} from '@db-astro-suite/ui';
import {
  CUSTOM_PRESET_LIMIT,
  CUSTOM_PRESET_NAME_MAX_LENGTH,
} from '../../constants/custom-preset.constants';
import { SPIKE_PRESETS, SPIKE_PRESET_ORDER } from '../../constants/spike-presets.constants';
import { CustomPreset } from '../../models/custom-preset.model';
import {
  ActivePresetSummary,
  CustomPresetOption,
  PresetGlyph,
} from '../../models/preset-glyph.model';
import { SpikePreset, SpikePresetId } from '../../models/spike-preset.model';
import { normalizePresetName, suggestCopyName } from '../../utils/custom-preset.util';

/**
 * Preset picker for the diffraction spike style: a card naming the active
 * preset, which expands a list of the built-ins followed by the looks the
 * user saved. While the look on screen differs from the preset the card
 * names, the card grows a footer with its save actions: "Save as new look"
 * for a built-in, "Save as new" and "Update" for a saved look. Naming a new
 * look happens in that footer, in place, so saving never needs the menu.
 *
 * A dropdown rather than permanent cards because the choice is made once and
 * then rarely revisited, while the sliders beneath it are worked constantly —
 * cards spent the pane's most valuable space on the least used control.
 *
 * Dumb component: the active preset and the saved looks are supplied by the
 * parent, and every pick, save and delete is emitted back out. The only state
 * it owns is its own: whether the menu is open, the name being typed, and
 * which delete is waiting to be confirmed.
 */
@Component({
  selector: 'dba-as-preset-cards',
  standalone: true,
  imports: [IconComponent, NgTemplateOutlet],
  templateUrl: './preset-cards.html',
  styleUrl: './preset-cards.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresetCards {
  /** Id of the built-in preset currently applied to the editor. */
  readonly activeId = input.required<SpikePresetId>();

  /** The looks the user saved, in display order. */
  readonly customPresets = input<readonly CustomPreset[]>([]);

  /** Id of the saved look the editor was last set from, or null. */
  readonly activeCustomId = input<string | null>(null);

  /**
   * True when the look on screen differs from the preset the card names: the
   * active saved look as it was saved, or the active built-in's stock look.
   */
  readonly isEdited = input<boolean>(false);

  /** Emits the built-in preset the user picked. */
  readonly presetSelected = output<SpikePresetId>();

  /** Emits the saved look the user picked. */
  readonly customPresetSelected = output<CustomPreset>();

  /** Emits the name the current look should be saved under. */
  readonly customPresetSaved = output<string>();

  /** Emits the id of the saved look the user deleted. */
  readonly customPresetDeleted = output<string>();

  /** Emits the id of the saved look to update with the look on screen. */
  readonly customPresetUpdated = output<string>();

  /** Built-in presets offered in the menu, in display order. */
  protected readonly presets: readonly SpikePreset[] = SPIKE_PRESET_ORDER.map(
    (id) => SPIKE_PRESETS[id],
  );

  /** Chevron glyph on the trigger, rotated when the menu is open. */
  protected readonly chevronIcon = chevronIcon;

  /** Tick glyph marking the selected option. */
  protected readonly checkIcon = checkIcon;

  /** Disk glyph on the footer's primary save action. */
  protected readonly saveIcon = saveIcon;

  /** Bin glyph on each saved look's delete button. */
  protected readonly trashIcon = trashIcon;

  /** Longest name a saved look may carry. */
  protected readonly nameMaxLength = CUSTOM_PRESET_NAME_MAX_LENGTH;

  /** Most looks a user may save. */
  protected readonly presetLimit = CUSTOM_PRESET_LIMIT;

  /** Whether the menu is expanded. */
  protected readonly isOpen = signal(false);

  /** Whether the footer is showing the name field for saving the current look. */
  protected readonly isNaming = signal(false);

  /** Id of the saved look whose delete is waiting for a second click, or null. */
  protected readonly pendingDeleteId = signal<string | null>(null);

  /**
   * The name being typed for the current look.
   *
   * A plain signal behind a plain text field rather than a form control: it
   * is one field, and pulling the forms package into the main bundle for it
   * costs every visitor about 45 kB. What makes a name acceptable lives in
   * {@link canSave}, never in the template.
   */
  protected readonly typedName = signal('');

  /** The name field, present only while a name is being typed. */
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');

  /**
   * Effect: put the cursor in the name field the moment it appears, with any
   * suggested name selected, so the user can type straight over it.
   */
  private readonly _focusNameFieldEffect = effect(() => {
    const field = this.nameField()?.nativeElement;
    field?.focus();
    field?.select();
  });

  /** The saved look that is active, or null when a built-in is. */
  private readonly activeCustom = computed(() => {
    const id = this.activeCustomId();
    return id === null ? null : (this.customPresets().find((preset) => preset.id === id) ?? null);
  });

  /** The saved looks as the menu lists them: name, description and glyph. */
  protected readonly customOptions = computed<readonly CustomPresetOption[]>(() =>
    this.customPresets().map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: this.describe(preset),
      glyph: this.glyphFor(preset),
    })),
  );

  /** The saved look that is active and edited, or null. Offers Update in the footer. */
  protected readonly editedCustom = computed(() =>
    this.isEdited() ? this.activeCustom() : null,
  );

  /**
   * True while the card shows its footer: the look has unsaved edits, or a
   * name is being typed for it. Hidden while the menu is open, which sits
   * over the same space.
   */
  protected readonly hasFooter = computed(
    () => !this.isOpen() && (this.isEdited() || this.isNaming()),
  );

  /** True while a built-in, rather than a saved look, is the active preset. */
  protected readonly isBuiltInActive = computed(() => this.activeCustom() === null);

  /** What the trigger row shows: the active saved look, or the active built-in. */
  protected readonly activeSummary = computed<ActivePresetSummary>(() => {
    const custom = this.activeCustom();
    if (custom !== null) {
      return {
        label: custom.name,
        description: this.describe(custom),
        glyph: this.glyphFor(custom),
      };
    }
    const preset = SPIKE_PRESETS[this.activeId()];
    return { label: preset.label, description: preset.description, glyph: preset };
  });

  /** The saved look that already carries the typed name, or null. */
  protected readonly nameClash = computed(() => {
    const typed = normalizePresetName(this.typedName())?.toLowerCase() ?? null;
    if (typed === null) {
      return null;
    }
    return this.customPresets().find((preset) => preset.name.toLowerCase() === typed) ?? null;
  });

  /** True when every slot is taken, so only an existing name can be saved. */
  protected readonly isFull = computed(() => this.customPresets().length >= CUSTOM_PRESET_LIMIT);

  /**
   * True while the typed name can be saved: it holds something other than
   * spaces, and there is either room for a new look or a look to replace.
   * The field's own length limit keeps the name within bounds.
   */
  protected readonly canSave = computed(
    () =>
      normalizePresetName(this.typedName()) !== null &&
      (!this.isFull() || this.nameClash() !== null),
  );

  /** Expands or collapses the menu. */
  protected onToggle(): void {
    this.isOpen.update((open) => !open);
    this.resetMenuState();
  }

  /**
   * Emits the chosen built-in preset and closes the menu.
   * @param id The preset the user picked.
   */
  protected onPick(id: SpikePresetId): void {
    this.closeMenu();
    this.presetSelected.emit(id);
  }

  /**
   * Emits the chosen saved look and closes the menu.
   * @param id Id of the saved look the user picked.
   */
  protected onPickCustom(id: string): void {
    const preset = this.customPresets().find((candidate) => candidate.id === id);
    this.closeMenu();
    if (preset !== undefined) {
      this.customPresetSelected.emit(preset);
    }
  }

  /**
   * Deletes a saved look on the second click. The first click only arms the
   * button, so a stray click cannot throw a look away.
   * @param id The saved look to delete.
   */
  protected onDelete(id: string): void {
    if (this.pendingDeleteId() !== id) {
      this.pendingDeleteId.set(id);
      return;
    }
    this.pendingDeleteId.set(null);
    this.customPresetDeleted.emit(id);
  }

  /**
   * Updates the active saved look with the look on screen.
   * @param id The saved look to update.
   */
  protected onUpdate(id: string): void {
    this.closeMenu();
    this.customPresetUpdated.emit(id);
  }

  /**
   * Turns the footer into the name field, to save the look as a new preset.
   * A copy of a saved look starts from that look's name with the next free
   * number; an edited built-in starts empty.
   */
  protected onSaveAsNew(): void {
    const custom = this.activeCustom();
    this.typedName.set(
      custom === null
        ? ''
        : suggestCopyName(
            custom.name,
            this.customPresets().map((preset) => preset.name),
          ),
    );
    this.isNaming.set(true);
  }

  /**
   * Turns the name field back into the save actions without saving. Escape
   * is claimed here so it does not also leave a canvas tool.
   */
  protected onCancelNaming(event?: Event): void {
    event?.preventDefault();
    this.isNaming.set(false);
  }

  /** Follows the name field as the user types. */
  protected onNameInput(event: Event): void {
    // Justification for the cast: this handler is bound only to the name
    // field's input event, so the target is always that HTMLInputElement.
    this.typedName.set((event.target as HTMLInputElement).value);
  }

  /**
   * Emits the typed name and closes the menu, when the name can be saved.
   * Bound to Enter in the field as well as to the form: the Save button is
   * redrawn a frame after each keystroke, and a browser will not submit a
   * form through a button that is still disabled.
   */
  protected onSubmitName(event: Event): void {
    event.preventDefault();
    const name = normalizePresetName(this.typedName());
    if (name === null || !this.canSave()) {
      return;
    }
    this.isNaming.set(false);
    this.customPresetSaved.emit(name);
  }

  /**
   * One line describing a saved look: the built-in it is built on.
   * @param preset The saved look.
   */
  private describe(preset: CustomPreset): string {
    return `Saved look · built on ${SPIKE_PRESETS[preset.look.presetId].label}`;
  }

  /**
   * The glyph for a saved look: its built-in's shape with its own arm count.
   * @param preset The saved look.
   */
  private glyphFor(preset: CustomPreset): PresetGlyph {
    return { id: preset.look.presetId, spikeCount: preset.look.spikeCount };
  }

  /** Collapses the menu and clears whatever was in progress inside it. */
  private closeMenu(): void {
    this.isOpen.set(false);
    this.resetMenuState();
  }

  /** Drops a half-typed name and an armed delete. */
  private resetMenuState(): void {
    this.isNaming.set(false);
    this.pendingDeleteId.set(null);
  }
}
