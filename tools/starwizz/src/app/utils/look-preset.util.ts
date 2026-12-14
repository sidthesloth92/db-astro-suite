import { LookPreset } from '../models/look-preset.model';

/** Two slider values closer than this count as equal (sliders step in 0.05 or more). */
const VALUE_TOLERANCE = 1e-6;

/**
 * Id of the first preset whose values all match the current settings, or null when none does
 * (the panel then reads "Custom").
 *
 * @param presets - Presets to check, in display order
 * @param read - Current value of a control
 * @param hasSharpStars - Current Sharp Stars setting, for presets that set it (3D)
 */
export function matchingPresetId<K extends string>(
  presets: readonly LookPreset<K>[],
  read: (control: K) => number,
  hasSharpStars?: boolean,
): string | null {
  const match = presets.find((preset) => {
    if (preset.sharpStars !== undefined && preset.sharpStars !== hasSharpStars) {
      return false;
    }
    // Object.keys widens to string[]; the keys come straight from preset.values, so they are K.
    return (Object.keys(preset.values) as K[]).every((control) => {
      const wanted = preset.values[control];
      return wanted === undefined || Math.abs(read(control) - wanted) < VALUE_TOLERANCE;
    });
  });
  return match?.id ?? null;
}
