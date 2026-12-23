import type { ImageSize } from '../models/image-size.model';
import { SOLVE_COPY_LONG_SIDE_PX } from '../services/astrosolve.constants';
import type { UploadLimits } from '../services/models/upload-limits.model';
import { resolveSolveCopySize } from './solve-copy-size.util';

const MB = 1024 * 1024;

/** The server defaults: 25 MB, 1000 px to 8000 px on a side. */
const LIMITS: UploadLimits = {
  maxBytes: 25 * MB,
  minDimension: 1000,
  maxDimension: 8000,
  allowedExtensions: ['.jpg', '.jpeg', '.png'],
};

/** Width over height. */
function shape(size: ImageSize): number {
  return size.width / size.height;
}

describe('resolveSolveCopySize', () => {
  describe('a photo the server accepts', () => {
    it('should be sent as it is', () => {
      expect(resolveSolveCopySize({ width: 6000, height: 4000 }, 10 * MB, LIMITS)).toBeNull();
      expect(resolveSolveCopySize({ width: 1200, height: 1000 }, 300_000, LIMITS)).toBeNull();
    });

    it('should be sent as it is when it sits exactly on the limits', () => {
      expect(resolveSolveCopySize({ width: 8000, height: 8000 }, 25 * MB, LIMITS)).toBeNull();
    });

    it('should be sent as it is even when it is larger than a copy would be', () => {
      // Every photo the server took before gives exactly the same result.
      expect(resolveSolveCopySize({ width: 7900, height: 5300 }, 24 * MB, LIMITS)).toBeNull();
    });
  });

  describe('a photo over the largest side the server takes', () => {
    it('should get a copy whose long side is the solve copy size', () => {
      expect(SOLVE_COPY_LONG_SIDE_PX).toBe(2500);
      expect(resolveSolveCopySize({ width: 12000, height: 8000 }, 10 * MB, LIMITS)).toEqual({
        width: 2500,
        height: 1667,
      });
    });

    it('should get a copy when it is over by a single pixel', () => {
      expect(resolveSolveCopySize({ width: 8001, height: 6000 }, 10 * MB, LIMITS)).toEqual({
        width: 2500,
        height: 1875,
      });
    });

    it('should size the copy of a portrait photo by its height', () => {
      expect(resolveSolveCopySize({ width: 8000, height: 12000 }, 10 * MB, LIMITS)).toEqual({
        width: 1667,
        height: 2500,
      });
    });

    it('should keep the shape of the photo', () => {
      const photos: readonly ImageSize[] = [
        { width: 9000, height: 6000 },
        { width: 16384, height: 10922 },
        { width: 6000, height: 9000 },
        { width: 10000, height: 10000 },
      ];
      for (const photo of photos) {
        const copy = resolveSolveCopySize(photo, 10 * MB, LIMITS);

        expect(copy).withContext(`${photo.width}×${photo.height}`).not.toBeNull();
        // Whole pixels: the shape is kept to within a pixel of the short side.
        expect(shape(copy ?? photo)).withContext(`${photo.width}×${photo.height}`).toBeCloseTo(shape(photo), 2);
      }
    });
  });

  describe('a photo over the largest file the server takes', () => {
    it('should get a copy even though its sides are within the limits', () => {
      expect(resolveSolveCopySize({ width: 6000, height: 4000 }, 25 * MB + 1, LIMITS)).toEqual({
        width: 2500,
        height: 1667,
      });
    });

    it('should never get a copy larger than the photo', () => {
      // Heavy in bytes but small in pixels: the copy is the same size, encoded again.
      expect(resolveSolveCopySize({ width: 2000, height: 1500 }, 30 * MB, LIMITS)).toEqual({
        width: 2000,
        height: 1500,
      });
    });
  });

  describe("the server's smallest side", () => {
    it('should keep the short side of the copy of a panorama at the minimum, with a longer long side', () => {
      // At 2500 px long the short side would be 469 px, under the 1000 px the server needs.
      expect(resolveSolveCopySize({ width: 16000, height: 3000 }, 10 * MB, LIMITS)).toEqual({
        width: 5333,
        height: 1000,
      });
    });

    it('should do the same for a tall panorama', () => {
      expect(resolveSolveCopySize({ width: 3000, height: 16000 }, 10 * MB, LIMITS)).toEqual({
        width: 1000,
        height: 5333,
      });
    });

    it('should never give a copy whose short side is under the minimum, for any photo the app opens', () => {
      const photos: readonly ImageSize[] = [
        { width: 16384, height: 1000 },
        { width: 16384, height: 4000 },
        { width: 9000, height: 1200 },
        { width: 1001, height: 9000 },
        { width: 12000, height: 12000 },
      ];
      for (const photo of photos) {
        const copy = resolveSolveCopySize(photo, 10 * MB, LIMITS);

        expect(Math.min(copy?.width ?? 0, copy?.height ?? 0))
          .withContext(`${photo.width}×${photo.height}`)
          .toBeGreaterThanOrEqual(LIMITS.minDimension);
      }
    });

    it('should follow the minimum the server publishes', () => {
      const strict: UploadLimits = { ...LIMITS, minDimension: 2000 };

      expect(resolveSolveCopySize({ width: 12000, height: 8000 }, 10 * MB, strict)).toEqual({
        width: 3000,
        height: 2000,
      });
    });
  });

  it('should give whole pixels', () => {
    const copy = resolveSolveCopySize({ width: 9999, height: 7777 }, 10 * MB, LIMITS);

    expect(Number.isInteger(copy?.width)).toBeTrue();
    expect(Number.isInteger(copy?.height)).toBeTrue();
  });
});
