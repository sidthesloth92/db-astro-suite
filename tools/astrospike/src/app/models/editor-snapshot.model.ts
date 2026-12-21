import { DetectedStar } from './detected-star.model';
import { EditorLook } from './editor-look.model';
import { ExcludeStroke } from './exclude-area.model';
import { StarAdjustment } from './star-adjustment.model';

/**
 * Everything undo and redo restore: the look plus every edit made to the
 * stars of the current image. All of it is immutable state the editor already
 * replaces rather than mutates, so a snapshot holds references, not copies.
 */
export interface EditorSnapshot {
  /** Preset, arm count and sliders. */
  look: EditorLook;
  /** The star list, including moved and hand-placed stars. */
  stars: readonly DetectedStar[];
  /** Per-star include and exclude overrides. */
  overrides: ReadonlyMap<number, boolean>;
  /** Per-star spike tweaks. */
  starAdjustments: ReadonlyMap<number, StarAdjustment>;
  /** Ids of the stars placed by hand. */
  manualStarIds: ReadonlySet<number>;
  /** Brush strokes marking where stars get no spikes. */
  excludeStrokes: readonly ExcludeStroke[];
}
