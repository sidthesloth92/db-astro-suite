/** One choice in a {@link PresetPickerComponent}. */
export interface PresetPickerOption {
  /** Stable id, emitted when the preset is chosen. */
  id: string;
  /** Visible name, for example "Warp". */
  label: string;
}
