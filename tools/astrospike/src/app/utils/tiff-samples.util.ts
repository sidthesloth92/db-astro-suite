import { TiffSampleLayout } from '../models/decoded-tiff.model';

/**
 * Converts one band of decoded TIFF samples to opaque 8-bit RGBA.
 *
 * The output array clamps and rounds on assignment, so samples above full
 * scale saturate at 255, negative ones floor at 0, and a NaN becomes 0.
 *
 * @param samples Interleaved samples, `layout.channelCount` per pixel.
 * @param layout How the samples map onto 8-bit RGBA.
 * @param out The RGBA destination for the whole image.
 * @param outOffset Byte offset in `out` where this band starts.
 * @returns The largest sample in the band, used to spot a floating point file
 *   that does not store the usual 0 to 1 range.
 */
export function writeRgbaBand(
  samples: ArrayLike<number>,
  layout: TiffSampleLayout,
  out: Uint8ClampedArray,
  outOffset: number,
): number {
  const { channelCount, scale, isInverted } = layout;
  const pixelCount = Math.floor(samples.length / channelCount);
  let largest = Number.NEGATIVE_INFINITY;
  let target = outOffset;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const source = pixel * channelCount;
    for (let channel = 0; channel < 3; channel++) {
      const sample = samples[channelCount === 3 ? source + channel : source];
      // An infinite sample says nothing about the range the file stores.
      if (sample > largest && sample !== Number.POSITIVE_INFINITY) {
        largest = sample;
      }
      const level = sample * scale;
      out[target + channel] = isInverted ? 255 - level : level;
    }
    out[target + 3] = 255;
    target += 4;
  }
  return largest;
}

/**
 * Picks the multiplier that takes a floating point TIFF's samples to 0-255.
 *
 * Floating point files normally store 0 to 1, and that is the reading unless
 * the data clearly says otherwise. A known full scale (255 or 65535) is taken
 * only when the largest sample sits in the upper part of it, which is what a
 * file really stored in that range looks like. A largest sample beyond every
 * known scale becomes the scale itself.
 *
 * Everything in between stays 0 to 1 and clips: a file that peaks at 3.5 is a
 * 0 to 1 image with a few overshooting pixels (a hot pixel, a stacking
 * artefact), and scaling the whole frame down to fit them would turn the
 * picture nearly black to preserve pixels nobody wants.
 *
 * @param largestSample The largest finite sample found in the file.
 * @param fullScaleCandidates Known full-scale values, smallest first.
 * @param minFill Smallest share of a full scale the largest sample must reach
 *   for that scale to be taken as the file's range.
 */
export function floatScaleFor(
  largestSample: number,
  fullScaleCandidates: readonly number[],
  minFill: number,
): number {
  const matched = fullScaleCandidates.find(
    (candidate) => largestSample <= candidate && largestSample >= candidate * minFill,
  );
  if (matched !== undefined) {
    return 255 / matched;
  }
  const widest = fullScaleCandidates[fullScaleCandidates.length - 1] ?? 1;
  return largestSample > widest ? 255 / largestSample : 255;
}

/**
 * Number of image rows to convert per band: at least one whole block (strip
 * or tile row), and otherwise as many whole blocks as fit the pixel target.
 * Bands that split a block would decode that block once per band.
 * @param width Image width in pixels.
 * @param blockRows Rows in one strip or tile.
 * @param targetPixels Pixel budget for one band.
 */
export function tiffBandRows(width: number, blockRows: number, targetPixels: number): number {
  const rows = Math.max(1, Math.floor(blockRows));
  const targetRows = Math.max(1, Math.floor(targetPixels / Math.max(1, width)));
  return Math.max(1, Math.floor(targetRows / rows)) * rows;
}
