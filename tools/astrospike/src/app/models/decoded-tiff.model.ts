/**
 * A TIFF decoded to the 8-bit RGBA pixels the editor works in.
 */
export interface DecodedTiff {
  /** Opaque RGBA pixels, four bytes per pixel, row by row. */
  data: Uint8ClampedArray<ArrayBuffer>;
  /** Image width in pixels. */
  width: number;
  /** Image height in pixels. */
  height: number;
  /** Bits per channel the file stored before the reduction to 8. */
  bitsPerSample: number;
}

/**
 * How one TIFF's samples map onto 8-bit RGBA.
 */
export interface TiffSampleLayout {
  /** Samples read per pixel: 1 for grayscale, 3 for colour. */
  channelCount: 1 | 3;
  /** Multiplier taking a full-scale stored sample to 255. */
  scale: number;
  /** True when the file stores zero as white and the result must be flipped. */
  isInverted: boolean;
}
