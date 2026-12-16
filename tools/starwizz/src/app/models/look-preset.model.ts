/** Which little preview a preset card draws. */
export type LookPresetGlyph =
  | 'drift'
  | 'cruise'
  | 'warp'
  | 'sparse'
  | 'classic'
  | 'dense'
  | 'spiky';

/**
 * A named starting look ("Warp", "Dense"...) for one tab of the panel: the slider values it
 * sets, keyed by control. Controls it leaves out keep their current value.
 */
export interface LookPreset<K extends string> {
  /** Stable id, unique within its list. */
  id: string;
  /** Name on the preset card. */
  label: string;
  /** Preview drawn on the card. */
  glyph: LookPresetGlyph;
  /** Slider values the preset applies. */
  values: Partial<Record<K, number>>;
}
