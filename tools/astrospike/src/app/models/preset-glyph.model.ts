import { SpikePresetId } from './spike-preset.model';

/**
 * What the preset picker needs to draw a preset's star glyph. A built-in
 * preset satisfies it as it is; a custom preset supplies the built-in it is
 * based on and its own arm count.
 */
export interface PresetGlyph {
  /** The built-in preset the glyph stands for. */
  id: SpikePresetId;
  /** Number of arms the glyph draws. */
  spikeCount: 4 | 6;
}

/**
 * One saved look as the picker's menu lists it.
 */
export interface CustomPresetOption {
  /** The saved look's id. */
  id: string;
  /** The name the user gave it. */
  name: string;
  /** One line describing it. */
  description: string;
  /** The glyph drawn beside it. */
  glyph: PresetGlyph;
}

/**
 * What the picker's trigger row shows for whichever preset is active.
 */
export interface ActivePresetSummary {
  /** The preset's name. */
  label: string;
  /** One line describing it. */
  description: string;
  /** The glyph drawn beside it. */
  glyph: PresetGlyph;
}
