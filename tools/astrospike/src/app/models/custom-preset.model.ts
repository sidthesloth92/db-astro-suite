import { EditorLook } from './editor-look.model';

/**
 * A look the user saved under a name of their own.
 */
export interface CustomPreset {
  /** Stable identifier, unique among the user's presets. */
  id: string;
  /** The name the user gave it. */
  name: string;
  /** The look it applies. Its `customPresetId` is this preset's own id. */
  look: EditorLook;
}
