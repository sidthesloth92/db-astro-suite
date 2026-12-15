import { DiffusionModeSnapshot } from './diffusion-mode-snapshot.model';
import { EditorControlKey } from './editor-controls.model';
import { SpikePresetId } from './spike-preset.model';

/**
 * The whole look the controls pane describes, independent of any one image:
 * the preset, the arm count and every slider. It is what a custom preset
 * saves and what undo restores.
 */
export interface EditorLook {
  /** The active built-in preset. A custom preset is built on one of these. */
  presetId: SpikePresetId;
  /** Number of spike arms per star. */
  spikeCount: 4 | 6;
  /** Value of every editor slider. */
  controls: Readonly<Record<EditorControlKey, number>>;
  /**
   * What the Diffusion mode will restore when it is left, or null outside the
   * mode. Carried with the look so leaving the mode after a reload still
   * brings the spikes back.
   */
  diffusionSnapshot: DiffusionModeSnapshot | null;
  /** Id of the custom preset this look was applied from, or null. */
  customPresetId: string | null;
}
