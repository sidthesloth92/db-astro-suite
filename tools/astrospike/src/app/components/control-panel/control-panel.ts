import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
} from '@angular/core';
import {
  circleHelpIcon,
  IconComponent,
  InspectorSectionComponent,
  MicroSliderComponent,
  SegmentedTabsComponent,
  sparklesIcon,
  starsIcon,
  TextButtonComponent,
  TooltipDirective,
} from '@db-astro-suite/ui';
import {
  CONTROLS,
  EDITOR_CONTROL_KEYS,
  DIFFUSION_MODE_CONTROL_KEYS,
} from '../../constants/controls.constants';
import {
  SPIKE_COUNT_BY_TAB_ID,
  SPIKE_COUNT_TABS,
  TAB_ID_BY_SPIKE_COUNT,
} from '../../constants/spike-count.constants';
import { CustomPreset } from '../../models/custom-preset.model';
import { ControlMetadata, EditorControlKey } from '../../models/editor-controls.model';
import { SpikePresetId } from '../../models/spike-preset.model';
import { CustomPresetService } from '../../services/custom-preset.service';
import { SpikeEditorService } from '../../services/spike-editor.service';
import { formatControlSuffix, formatControlValue } from '../../utils/control-format.util';
import { isSameLook, stockLook } from '../../utils/editor-look.util';
import { ExportControls } from '../export-controls/export-controls';
import { PresetCards } from '../preset-cards/preset-cards';

/**
 * Right-hand controls pane. Groups the whole editor control set into two
 * inspector sections — Preset (a dropdown) and Spikes (the adjustment sliders
 * plus the 4/6 arm toggle) — with export pinned to the foot of the pane.
 *
 * The how-to and the global Reset live in the studio title bar, not here: they
 * act on the whole studio, and this pane is not rendered at all before an image
 * is loaded.
 *
 * Per-star controls are NOT here: they sit in a bar under the stage, so the
 * globals stay visible while one star is being tuned and this pane never opens
 * a void as a star is selected and deselected.
 *
 * Orchestration only: every control delegates straight to
 * {@link SpikeEditorService}; the only state the pane owns is whether its own
 * how-to is expanded.
 */
@Component({
  selector: 'dba-as-control-panel',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ExportControls,
    IconComponent,
    InspectorSectionComponent,
    MicroSliderComponent,
    PresetCards,
    SegmentedTabsComponent,
    TextButtonComponent,
    TooltipDirective,
  ],
  templateUrl: './control-panel.html',
  styleUrl: './control-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlPanel {
  /** Emitted when the header's How-to action is pressed. */
  readonly howToRequested = output<void>();

  /** Shared editor state — image meta, stars, controls, and export state. */
  protected readonly editor = inject(SpikeEditorService);

  /** The looks the user saved under their own names. */
  protected readonly customPresets = inject(CustomPresetService);

  /** Circle-help glyph rendered next to each slider as the tooltip affordance. */
  protected readonly circleHelpIcon = circleHelpIcon;

  /** Chip glyph for the Preset section. */
  protected readonly sparklesIcon = sparklesIcon;

  /** Chip glyph for the Spikes section. */
  protected readonly starsIcon = starsIcon;

  /** True while the Diffusion preset — the halo-only mode — is active. */
  protected readonly isDiffusionMode = computed(() => this.editor.presetId() === 'diffusion');

  /**
   * Slider keys shown in the adjustment section, in display order. The Glow
   * preset trims the set to the controls that still do anything: everything
   * else shapes arms the mode has zeroed away.
   */
  protected readonly controlKeys = computed(() =>
    this.isDiffusionMode() ? DIFFUSION_MODE_CONTROL_KEYS : EDITOR_CONTROL_KEYS,
  );

  /** Title of the adjustment section, following the active mode. */
  protected readonly adjustmentsTitle = computed(() => (this.isDiffusionMode() ? 'Diffusion' : 'Spikes'));

  /** Subtitle of the adjustment section, following the active mode. */
  protected readonly adjustmentsSub = computed(() =>
    this.isDiffusionMode() ? 'Shape the halos and haze' : 'Shape the spike pattern',
  );

  /**
   * True when the look on screen differs from the preset the picker names:
   * the user's saved look it was applied from, or otherwise the built-in's
   * stock look. Drives the picker's Edited tag and its save footer.
   */
  protected readonly isLookEdited = computed(() => {
    const look = this.editor.look();
    const preset = this.customPresets.find(this.editor.customPresetId());
    return !isSameLook(preset?.look ?? stockLook(look.presetId), look);
  });

  /** Segmented-tab options for the spike arm count. */
  protected readonly spikeCountTabs = SPIKE_COUNT_TABS;

  /** Segmented-tab id matching the editor's current spike arm count. */
  protected readonly spikeCountTabId = computed(
    () => TAB_ID_BY_SPIKE_COUNT[this.editor.spikeCount()],
  );

  /**
   * Slider metadata (label, description, min/max/step) for a control key.
   * @param key The control to describe.
   */
  protected controlMeta(key: EditorControlKey): ControlMetadata {
    return CONTROLS[key];
  }

  /**
   * Current raw value of a slider control.
   * @param key The control to read.
   */
  protected controlValue(key: EditorControlKey): number {
    return this.editor.controls[key]();
  }

  /**
   * Unit-aware readout rendered alongside a slider's label.
   * @param key The control to format.
   */
  protected controlReadout(key: EditorControlKey): string {
    return formatControlValue(key, this.editor.controls[key](), this.editor.allStars().length);
  }

  /**
   * The dimmer trailing part of a readout — the star cut's "of N" total — or an
   * empty string for controls that have none.
   * @param key The control to format.
   */
  protected controlSuffix(key: EditorControlKey): string {
    return formatControlSuffix(key, this.editor.allStars().length);
  }

  /**
   * Forwards a slider drag to the editor. Every drag event is applied live —
   * the render pipeline downstream is already frame-coalesced.
   * @param key The control being dragged.
   * @param value The new numeric value.
   */
  protected onControlChange(key: EditorControlKey, value: number): void {
    this.editor.updateControl(key, value);
  }

  /**
   * Applies the preset the user picked from the cards.
   * @param id The chosen preset.
   */
  protected onPresetSelected(id: SpikePresetId): void {
    this.editor.applyPreset(id);
  }

  /**
   * Applies the saved look the user picked.
   * @param preset The chosen saved look.
   */
  protected onCustomPresetSelected(preset: CustomPreset): void {
    this.editor.applyCustomPreset(preset);
  }

  /**
   * Saves the current look under the name the user typed, and names it as
   * the active preset. A name already in use replaces that saved look.
   * @param name The name to save under.
   */
  protected onCustomPresetSaved(name: string): void {
    const isReplacing = this.customPresets.findByName(name) !== null;
    const saved = this.customPresets.save(name, this.editor.look());
    if (saved !== null) {
      this.editor.noteCustomPresetSaved(saved, isReplacing);
    }
  }

  /**
   * Updates a saved look with the look on screen.
   * @param id The saved look to update.
   */
  protected onCustomPresetUpdated(id: string): void {
    const updated = this.customPresets.update(id, this.editor.look());
    if (updated !== null) {
      this.editor.noteCustomPresetUpdated(updated);
    }
  }

  /**
   * Deletes a saved look. The look on screen is left exactly as it is.
   * @param id The saved look to delete.
   */
  protected onCustomPresetDeleted(id: string): void {
    this.customPresets.remove(id);
    this.editor.noteCustomPresetDeleted(id);
  }

  /**
   * Overrides the spike arm count from the segmented toggle. The override is
   * independent of the sliders, so it survives every later slider change until
   * another preset is applied.
   * @param tabId The chosen segmented-tab id.
   */
  protected onSpikeCountChange(tabId: string): void {
    this.editor.setSpikeCount(SPIKE_COUNT_BY_TAB_ID[tabId]);
  }

  /** Relays the header's How-to press to whoever owns the overlay. */
  protected onHowTo(): void {
    this.howToRequested.emit();
  }

}
