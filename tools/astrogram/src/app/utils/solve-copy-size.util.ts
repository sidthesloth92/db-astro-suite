import type { ImageSize } from '../models/image-size.model';
import { SOLVE_COPY_LONG_SIDE_PX } from '../services/astrosolve.constants';
import type { UploadLimits } from '../services/models/upload-limits.model';

/**
 * The size of the copy of a photo sent for plate solving, or `null` when the
 * photo itself is sent: whenever the server accepts it, so every photo it
 * took before gives exactly the same result. A copy keeps the photo's shape,
 * its long side at `SOLVE_COPY_LONG_SIDE_PX` but its short side never under
 * the server's minimum.
 *
 * @param photo The photo's size in pixels.
 * @param bytes The photo's file size in bytes.
 * @param limits The server's upload limits.
 */
export function resolveSolveCopySize(
  photo: ImageSize,
  bytes: number,
  limits: UploadLimits,
): ImageSize | null {
  const longSide = Math.max(photo.width, photo.height);
  const shortSide = Math.min(photo.width, photo.height);
  if (longSide <= limits.maxDimension && bytes <= limits.maxBytes) {
    return null;
  }
  const scale = Math.min(
    1,
    Math.max(SOLVE_COPY_LONG_SIDE_PX / longSide, limits.minDimension / shortSide),
  );
  return {
    width: Math.max(1, Math.round(photo.width * scale)),
    height: Math.max(1, Math.round(photo.height * scale)),
  };
}
