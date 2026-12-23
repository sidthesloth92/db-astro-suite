import { UploadLimits } from './models/upload-limits.model';

/** localStorage key under which the Astrosolve access key is persisted. */
export const ACCESS_KEY_STORAGE_KEY = 'astrosolve_access_key';

/**
 * Fraction of the server's hard byte cap above which the UI warns the
 * user that the upload "will take a while" but still allows it. 80%
 * lines up with where solve queue cost meaningfully ticks up without
 * false-positively bothering most users.
 */
export const SOFT_SIZE_RATIO = 0.8;

/**
 * Used by `AstrosolveService.loadLimits()` when the `/api/v1/limits`
 * endpoint is unreachable on first load. Mirrors the server defaults so
 * client-side pre-validation behaves identically offline / during a
 * network blip rather than silently letting bad files through.
 */
export const FALLBACK_UPLOAD_LIMITS: UploadLimits = {
  maxBytes: 25 * 1024 * 1024,
  minDimension: 1000,
  maxDimension: 8000,
  allowedExtensions: ['.jpg', '.jpeg', '.png'],
};

/**
 * Largest photo file the app opens. A photo over the server's own limits is
 * still accepted: the solve is sent a smaller copy (see
 * `SOLVE_COPY_LONG_SIDE_PX`) and the labels are drawn on the photo itself.
 */
export const PHOTO_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Longest side, in pixels, of a photo the app opens. The export draws the
 * photo at full size, and desktop browsers cap a canvas side around this.
 */
export const PHOTO_MAX_SIDE_PX = 16384;

/**
 * Longest side, in pixels, of the copy sent for plate solving when the photo
 * is over the server's limits: the size the server checks the picture at, so
 * the copy is checked without being resized a second time. A second resize
 * (a 2,800 px copy) changed the verdict on faint galaxies that a 2,500 px
 * copy keeps.
 */
export const SOLVE_COPY_LONG_SIDE_PX = 2500;

/**
 * JPEG quality of the solve copy when its PNG (lossless, the first choice:
 * JPEG compression also changes faint verdicts) is over the server's byte
 * limit.
 */
export const SOLVE_COPY_JPEG_QUALITY = 0.92;
