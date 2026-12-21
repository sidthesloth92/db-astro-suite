import {
  TIFF_FLOAT_FULL_SCALE_CANDIDATES,
  TIFF_FLOAT_FULL_SCALE_MIN_FILL,
} from '../constants/tiff.constants';
import { TiffSampleLayout } from '../models/decoded-tiff.model';
import { floatScaleFor, tiffBandRows, writeRgbaBand } from './tiff-samples.util';

/** Gray layout with the given scale. */
function gray(scale: number, isInverted = false): TiffSampleLayout {
  return { channelCount: 1, scale, isInverted };
}

/** RGB layout with the given scale. */
function rgb(scale: number): TiffSampleLayout {
  return { channelCount: 3, scale, isInverted: false };
}

/** Converts samples into a fresh RGBA buffer sized for them. */
function convert(samples: ArrayLike<number>, layout: TiffSampleLayout): number[] {
  const out = new Uint8ClampedArray((samples.length / layout.channelCount) * 4);
  writeRgbaBand(samples, layout, out, 0);
  return Array.from(out);
}

/** The scale the decoder settles on for a float file peaking at `largest`. */
function floatScale(largest: number): number {
  return floatScaleFor(largest, TIFF_FLOAT_FULL_SCALE_CANDIDATES, TIFF_FLOAT_FULL_SCALE_MIN_FILL);
}

describe('tiff-samples.util', () => {
  describe('writeRgbaBand', () => {
    it('should spread 8-bit gray samples over red, green and blue with an opaque alpha', () => {
      expect(convert(Uint8Array.from([0, 128, 255]), gray(1))).toEqual([
        0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255,
      ]);
    });

    it('should bring 16-bit samples down to 8 bits', () => {
      const samples = Uint16Array.from([0, 32768, 65535]);
      expect(convert(samples, gray(255 / 65535))).toEqual([
        0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255,
      ]);
    });

    it('should bring 32-bit integer samples down to 8 bits', () => {
      const samples = Uint32Array.from([0, 2 ** 31, 2 ** 32 - 1]);
      expect(convert(samples, gray(255 / (2 ** 32 - 1)))).toEqual([
        0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255,
      ]);
    });

    it('should keep the channels of interleaved RGB samples apart', () => {
      expect(convert(Uint8Array.from([10, 20, 30, 40, 50, 60]), rgb(1))).toEqual([
        10, 20, 30, 255, 40, 50, 60, 255,
      ]);
    });

    it('should map 0 to 1 floating point samples onto 0 to 255', () => {
      expect(convert(Float32Array.from([0, 0.25, 1]), gray(255))).toEqual([
        0, 0, 0, 255, 64, 64, 64, 255, 255, 255, 255, 255,
      ]);
    });

    it('should flip a file that stores zero as white', () => {
      expect(convert(Uint8Array.from([0, 55, 255]), gray(1, true))).toEqual([
        255, 255, 255, 255, 200, 200, 200, 255, 0, 0, 0, 255,
      ]);
    });

    it('should saturate overshooting samples, floor negative ones and read NaN as black', () => {
      expect(convert(Float32Array.from([3.5, -0.5, Number.NaN]), gray(255))).toEqual([
        255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255,
      ]);
    });

    it('should write at the band offset and leave the rest of the image alone', () => {
      const out = new Uint8ClampedArray(12).fill(7);
      writeRgbaBand(Uint8Array.from([100]), gray(1), out, 4);
      expect(Array.from(out)).toEqual([7, 7, 7, 7, 100, 100, 100, 255, 7, 7, 7, 7]);
    });

    it('should ignore a trailing partial pixel', () => {
      const out = new Uint8ClampedArray(8);
      writeRgbaBand(Uint8Array.from([1, 2, 3, 4, 5]), rgb(1), out, 0);
      expect(Array.from(out)).toEqual([1, 2, 3, 255, 0, 0, 0, 0]);
    });

    it('should return the largest sample in the band', () => {
      const out = new Uint8ClampedArray(12);
      expect(writeRgbaBand(Float32Array.from([0.2, 41000, 3]), gray(255), out, 0)).toBe(41000);
    });

    it('should look at every channel of an RGB band for the largest sample', () => {
      const out = new Uint8ClampedArray(8);
      expect(writeRgbaBand(Uint16Array.from([1, 2, 900, 4, 5, 6]), rgb(1), out, 0)).toBe(900);
    });

    it('should leave infinite and NaN samples out of the largest sample', () => {
      const out = new Uint8ClampedArray(16);
      const samples = Float32Array.from([0.5, Number.POSITIVE_INFINITY, Number.NaN, 0.75]);
      expect(writeRgbaBand(samples, gray(255), out, 0)).toBe(0.75);
    });

    it('should report no largest sample for an empty band', () => {
      expect(writeRgbaBand(new Float32Array(0), gray(255), new Uint8ClampedArray(0), 0)).toBe(
        Number.NEGATIVE_INFINITY,
      );
    });
  });

  describe('floatScaleFor', () => {
    it('should read a file that peaks at 1 as the usual 0 to 1 range', () => {
      expect(floatScale(1)).toBe(255);
    });

    it('should keep 0 to 1 for a dim file that never reaches 1', () => {
      expect(floatScale(0.3)).toBe(255);
    });

    it('should not darken a 0 to 1 frame for a single hot pixel', () => {
      expect(floatScale(3.5)).toBe(255);
    });

    it('should read a file peaking in the upper part of 255 as 0 to 255', () => {
      expect(floatScale(255)).toBe(1);
      expect(floatScale(200)).toBe(1);
      expect(floatScale(255 * TIFF_FLOAT_FULL_SCALE_MIN_FILL)).toBe(1);
    });

    it('should read a file peaking in the upper part of 65535 as 0 to 65535', () => {
      expect(floatScale(65535)).toBe(255 / 65535);
      expect(floatScale(40000)).toBe(255 / 65535);
    });

    it('should keep 0 to 1 and clip for a peak short of the fill a known range needs', () => {
      expect(floatScale(255 * TIFF_FLOAT_FULL_SCALE_MIN_FILL - 1)).toBe(255);
      expect(floatScale(10000)).toBe(255);
    });

    it('should take a peak beyond every known range as the range itself', () => {
      expect(floatScale(100000)).toBe(255 / 100000);
    });

    it('should fall back to a full scale of 1 when no candidates are given', () => {
      expect(floatScaleFor(0.5, [], 0.25)).toBe(255);
      expect(floatScaleFor(4, [], 0.25)).toBe(255 / 4);
    });
  });

  describe('tiffBandRows', () => {
    it('should take as many whole blocks as fit the pixel target', () => {
      expect(tiffBandRows(1000, 16, 4_000_000)).toBe(4000);
    });

    it('should round down to a whole number of blocks', () => {
      expect(tiffBandRows(1000, 3, 4_000_000)).toBe(3999);
    });

    it('should take one whole block when a single block is over the target', () => {
      expect(tiffBandRows(10_000, 1000, 4_000_000)).toBe(1000);
    });

    it('should take at least one row for an image wider than the target', () => {
      expect(tiffBandRows(10_000, 1, 5_000)).toBe(1);
    });

    it('should treat a missing block height or width as one', () => {
      expect(tiffBandRows(100, 0, 1_000)).toBe(10);
      expect(tiffBandRows(0, 4, 10)).toBe(8);
    });
  });
});
