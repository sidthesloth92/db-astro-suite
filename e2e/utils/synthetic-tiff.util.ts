/**
 * Builds a small synthetic star field as a 16-bit TIFF, so tests can open a
 * deep source without committing a binary fixture.
 *
 * The file is the simplest TIFF there is: little-endian, uncompressed,
 * chunky RGB, 16 bits per sample, one strip. Stars are round Gaussian points
 * at fixed positions on a dark, flat sky, which star detection finds reliably.
 */

/** One point source in the synthetic field. */
interface SyntheticStar {
  x: number;
  y: number;
  /** Peak level, 0 to 65535. */
  peak: number;
  /** Gaussian sigma in pixels. */
  sigma: number;
}

/** TIFF field type codes used here. */
const TIFF_SHORT = 3;
const TIFF_LONG = 4;

/** Flat sky level, 16-bit. */
const SKY_LEVEL = 900;

/**
 * Fixed star positions for a 320 x 240 field: spread over the frame so a brush
 * stroke across the middle covers some of them and leaves others.
 */
const STARS: readonly SyntheticStar[] = [
  { x: 40, y: 40, peak: 62000, sigma: 2.2 },
  { x: 110, y: 60, peak: 52000, sigma: 1.8 },
  { x: 200, y: 45, peak: 58000, sigma: 2.0 },
  { x: 280, y: 70, peak: 48000, sigma: 1.6 },
  { x: 60, y: 120, peak: 60000, sigma: 2.4 },
  { x: 160, y: 120, peak: 64000, sigma: 2.6 },
  { x: 250, y: 130, peak: 50000, sigma: 1.8 },
  { x: 90, y: 190, peak: 56000, sigma: 2.0 },
  { x: 190, y: 200, peak: 46000, sigma: 1.6 },
  { x: 290, y: 195, peak: 60000, sigma: 2.2 },
];

/** Width of the synthetic TIFF, in pixels. */
export const SYNTHETIC_TIFF_WIDTH = 320;

/** Height of the synthetic TIFF, in pixels. */
export const SYNTHETIC_TIFF_HEIGHT = 240;

/** Level of one pixel: flat sky plus every star's Gaussian, clipped to 16 bits. */
function levelAt(x: number, y: number): number {
  let level = SKY_LEVEL;
  for (const star of STARS) {
    const dx = x - star.x;
    const dy = y - star.y;
    level += star.peak * Math.exp(-(dx * dx + dy * dy) / (2 * star.sigma * star.sigma));
  }
  return Math.min(65535, Math.round(level));
}

/**
 * Returns the bytes of a 320 x 240, 16-bit RGB TIFF holding a handful of
 * bright stars on a dark sky.
 */
export function buildSixteenBitStarfieldTiff(): Buffer {
  const width = SYNTHETIC_TIFF_WIDTH;
  const height = SYNTHETIC_TIFF_HEIGHT;
  const samplesPerPixel = 3;
  const pixelBytes = width * height * samplesPerPixel * 2;

  // Layout: 8-byte header, the IFD, two 3-SHORT arrays, then the pixel strip.
  const entryCount = 11;
  const ifdOffset = 8;
  const ifdSize = 2 + entryCount * 12 + 4;
  const bitsOffset = ifdOffset + ifdSize;
  const sampleFormatOffset = bitsOffset + 6;
  const stripOffset = sampleFormatOffset + 6;
  const buffer = Buffer.alloc(stripOffset + pixelBytes);

  buffer.write("II", 0, "ascii");
  buffer.writeUInt16LE(42, 2);
  buffer.writeUInt32LE(ifdOffset, 4);

  // Entries must be sorted by tag number.
  const entries: readonly [tag: number, type: number, count: number, value: number][] = [
    [256, TIFF_LONG, 1, width], // ImageWidth
    [257, TIFF_LONG, 1, height], // ImageLength
    [258, TIFF_SHORT, 3, bitsOffset], // BitsPerSample -> 16,16,16
    [259, TIFF_SHORT, 1, 1], // Compression: none
    [262, TIFF_SHORT, 1, 2], // PhotometricInterpretation: RGB
    [273, TIFF_LONG, 1, stripOffset], // StripOffsets
    [277, TIFF_SHORT, 1, samplesPerPixel], // SamplesPerPixel
    [278, TIFF_LONG, 1, height], // RowsPerStrip
    [279, TIFF_LONG, 1, pixelBytes], // StripByteCounts
    [284, TIFF_SHORT, 1, 1], // PlanarConfiguration: chunky
    [339, TIFF_SHORT, 3, sampleFormatOffset], // SampleFormat -> uint x3
  ];
  buffer.writeUInt16LE(entryCount, ifdOffset);
  entries.forEach(([tag, type, count, value], index) => {
    const at = ifdOffset + 2 + index * 12;
    buffer.writeUInt16LE(tag, at);
    buffer.writeUInt16LE(type, at + 2);
    buffer.writeUInt32LE(count, at + 4);
    // A single SHORT sits left-justified in the 4-byte value field.
    if (type === TIFF_SHORT && count === 1) {
      buffer.writeUInt16LE(value, at + 8);
    } else {
      buffer.writeUInt32LE(value, at + 8);
    }
  });
  buffer.writeUInt32LE(0, ifdOffset + 2 + entryCount * 12); // No next IFD.

  for (let i = 0; i < 3; i++) {
    buffer.writeUInt16LE(16, bitsOffset + i * 2);
    buffer.writeUInt16LE(1, sampleFormatOffset + i * 2);
  }

  let at = stripOffset;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = levelAt(x, y);
      for (let channel = 0; channel < samplesPerPixel; channel++) {
        buffer.writeUInt16LE(level, at);
        at += 2;
      }
    }
  }
  return buffer;
}
