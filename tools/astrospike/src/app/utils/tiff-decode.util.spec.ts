import {
  LZW_CLEAR_CODE,
  LZW_END_CODE,
  LZW_FIRST_FREE_CODE,
  LZW_MAX_CODE_BITS,
  LZW_MIN_CODE_BITS,
  LZW_TABLE_SIZE,
} from '../constants/tiff.constants';
import { MAX_CANVAS_DIMENSION } from '../constants/render.constants';
import {
  ImageDecodeError,
  ImageTooLargeError,
  UnsupportedTiffError,
} from '../models/image-load.error';
import { decodeTiff } from './tiff-decode.util';

/** TIFF field type SHORT (16-bit unsigned). */
const SHORT = 3;
/** TIFF field type LONG (32-bit unsigned). */
const LONG = 4;

/** One IFD entry to write. */
interface TagSpec {
  tag: number;
  type: typeof SHORT | typeof LONG;
  values: readonly number[];
}

/** What the spec's hand-built single-strip TIFF holds. */
interface TiffSpec {
  width: number;
  height: number;
  /** Bits per sample, one entry per sample. */
  bitsPerSample: readonly number[];
  /** PhotometricInterpretation. */
  photometric: number;
  /** The strip as stored (already compressed when `compression` says so). */
  strip: Uint8Array;
  /** Compression tag; 1 is none. */
  compression?: number;
  /** SampleFormat tag, one value for every sample; omitted when absent. */
  sampleFormat?: number;
  /** ExtraSamples tag values, for an alpha channel. */
  extraSamples?: readonly number[];
  /** ColorMap tag values, for a palette image. */
  colorMap?: readonly number[];
}

/**
 * Builds a minimal little-endian TIFF: header, the strip, out-of-line tag
 * values, then a single IFD.
 */
function buildTiff(spec: TiffSpec): Uint8Array<ArrayBuffer> {
  const samplesPerPixel = spec.bitsPerSample.length;
  const tags: TagSpec[] = [
    { tag: 256, type: LONG, values: [spec.width] },
    { tag: 257, type: LONG, values: [spec.height] },
    { tag: 258, type: SHORT, values: spec.bitsPerSample },
    { tag: 259, type: SHORT, values: [spec.compression ?? 1] },
    { tag: 262, type: SHORT, values: [spec.photometric] },
    { tag: 273, type: LONG, values: [8] },
    { tag: 277, type: SHORT, values: [samplesPerPixel] },
    { tag: 278, type: LONG, values: [spec.height] },
    { tag: 279, type: LONG, values: [spec.strip.length] },
    { tag: 284, type: SHORT, values: [1] },
  ];
  if (spec.colorMap !== undefined) {
    tags.push({ tag: 320, type: SHORT, values: spec.colorMap });
  }
  if (spec.extraSamples !== undefined) {
    tags.push({ tag: 338, type: SHORT, values: spec.extraSamples });
  }
  if (spec.sampleFormat !== undefined) {
    tags.push({
      tag: 339,
      type: SHORT,
      values: Array.from({ length: samplesPerPixel }, () => spec.sampleFormat ?? 1),
    });
  }
  tags.sort((a, b) => a.tag - b.tag);

  const valueBytes = (tag: TagSpec) => tag.values.length * (tag.type === SHORT ? 2 : 4);
  const align = (offset: number) => offset + (offset % 2);
  let cursor = align(8 + spec.strip.length);
  const outOfLine = new Map<TagSpec, number>();
  for (const tag of tags) {
    if (valueBytes(tag) > 4) {
      outOfLine.set(tag, cursor);
      cursor = align(cursor + valueBytes(tag));
    }
  }
  const ifdOffset = cursor;
  const total = ifdOffset + 2 + tags.length * 12 + 4;

  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x49; // 'I'
  bytes[1] = 0x49; // 'I'
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);
  bytes.set(spec.strip, 8);

  const writeValues = (tag: TagSpec, offset: number): void => {
    tag.values.forEach((value, index) => {
      if (tag.type === SHORT) {
        view.setUint16(offset + index * 2, value, true);
      } else {
        view.setUint32(offset + index * 4, value, true);
      }
    });
  };
  view.setUint16(ifdOffset, tags.length, true);
  tags.forEach((tag, index) => {
    const entry = ifdOffset + 2 + index * 12;
    view.setUint16(entry, tag.tag, true);
    view.setUint16(entry + 2, tag.type, true);
    view.setUint32(entry + 4, tag.values.length, true);
    const valueOffset = outOfLine.get(tag);
    if (valueOffset === undefined) {
      writeValues(tag, entry + 8);
    } else {
      view.setUint32(entry + 8, valueOffset, true);
      writeValues(tag, valueOffset);
    }
  });
  view.setUint32(ifdOffset + 2 + tags.length * 12, 0, true);
  return bytes;
}

/** Little-endian bytes of 16-bit unsigned samples. */
function uint16Strip(samples: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((value, index) => view.setUint16(index * 2, value, true));
  return bytes;
}

/** Little-endian bytes of 32-bit float samples. */
function float32Strip(samples: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(samples.length * 4);
  const view = new DataView(bytes.buffer);
  samples.forEach((value, index) => view.setFloat32(index * 4, value, true));
  return bytes;
}

/**
 * Writes every byte as a literal LZW code without ever clearing, so a strip
 * of more than 3838 bytes fills the 4096-entry table and runs on past it,
 * the shape of file that sent the reader's built-in decoder into a loop.
 */
function literalLzw(data: Uint8Array): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let count = 0;
  const write = (code: number, bits: number): void => {
    buffer = (buffer << bits) | code;
    count += bits;
    while (count >= 8) {
      bytes.push((buffer >>> (count - 8)) & 0xff);
      count -= 8;
      buffer &= (1 << count) - 1;
    }
  };
  let bits = LZW_MIN_CODE_BITS;
  let nextFree = LZW_FIRST_FREE_CODE;
  write(LZW_CLEAR_CODE, bits);
  data.forEach((byte, index) => {
    write(byte, bits);
    if (index > 0 && nextFree < LZW_TABLE_SIZE) {
      nextFree++;
    }
    if (nextFree >= (1 << bits) - 1 && bits < LZW_MAX_CODE_BITS) {
      bits++;
    }
  });
  write(LZW_END_CODE, bits);
  if (count > 0) {
    bytes.push((buffer << (8 - count)) & 0xff);
  }
  return Uint8Array.from(bytes);
}

/** Decodes a hand-built TIFF. */
function decode(spec: TiffSpec) {
  return decodeTiff(new Blob([buildTiff(spec)]));
}

/** RGBA bytes of the pixel at `index`. */
function pixelAt(data: Uint8ClampedArray, index: number): number[] {
  return Array.from(data.subarray(index * 4, index * 4 + 4));
}

describe('tiff-decode.util', () => {
  describe('decodeTiff', () => {
    it('should decode an uncompressed 8-bit grayscale file', async () => {
      const result = await decode({
        width: 2,
        height: 2,
        bitsPerSample: [8],
        photometric: 1,
        strip: Uint8Array.from([0, 64, 128, 255]),
      });

      expect(result.width).toBe(2);
      expect(result.height).toBe(2);
      expect(result.bitsPerSample).toBe(8);
      expect(Array.from(result.data)).toEqual([
        0, 0, 0, 255, 64, 64, 64, 255, 128, 128, 128, 255, 255, 255, 255, 255,
      ]);
    });

    it('should decode an uncompressed 16-bit RGB file down to 8 bits', async () => {
      const result = await decode({
        width: 2,
        height: 1,
        bitsPerSample: [16, 16, 16],
        photometric: 2,
        strip: uint16Strip([65535, 0, 0, 0, 32768, 65535]),
      });

      expect(result.bitsPerSample).toBe(16);
      expect(pixelAt(result.data, 0)).toEqual([255, 0, 0, 255]);
      expect(pixelAt(result.data, 1)).toEqual([0, 128, 255, 255]);
    });

    it('should ignore the alpha channel of an RGBA file', async () => {
      const result = await decode({
        width: 2,
        height: 1,
        bitsPerSample: [8, 8, 8, 8],
        photometric: 2,
        extraSamples: [2],
        strip: Uint8Array.from([10, 20, 30, 0, 40, 50, 60, 128]),
      });

      expect(pixelAt(result.data, 0)).toEqual([10, 20, 30, 255]);
      expect(pixelAt(result.data, 1)).toEqual([40, 50, 60, 255]);
    });

    it('should flip a grayscale file that stores zero as white', async () => {
      const result = await decode({
        width: 2,
        height: 1,
        bitsPerSample: [8],
        photometric: 0,
        strip: Uint8Array.from([0, 200]),
      });

      expect(pixelAt(result.data, 0)).toEqual([255, 255, 255, 255]);
      expect(pixelAt(result.data, 1)).toEqual([55, 55, 55, 255]);
    });

    it('should read a 32-bit float file as 0 to 1', async () => {
      const result = await decode({
        width: 3,
        height: 1,
        bitsPerSample: [32],
        photometric: 1,
        sampleFormat: 3,
        strip: float32Strip([0, 0.25, 1]),
      });

      expect(result.bitsPerSample).toBe(32);
      expect(Array.from(result.data)).toEqual([0, 0, 0, 255, 64, 64, 64, 255, 255, 255, 255, 255]);
    });

    it('should not darken a 0 to 1 float frame because of a single hot pixel', async () => {
      const result = await decode({
        width: 4,
        height: 1,
        bitsPerSample: [32],
        photometric: 1,
        sampleFormat: 3,
        strip: float32Strip([0.25, 0.25, 3.5, 0.25]),
      });

      expect(pixelAt(result.data, 0)).toEqual([64, 64, 64, 255]);
      expect(pixelAt(result.data, 2)).toEqual([255, 255, 255, 255]);
    });

    it('should rescale a float file that clearly stores 0 to 65535', async () => {
      const result = await decode({
        width: 3,
        height: 1,
        bitsPerSample: [32],
        photometric: 1,
        sampleFormat: 3,
        strip: float32Strip([0, 32768, 65535]),
      });

      expect(Array.from(result.data)).toEqual([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255]);
    });

    it('should rescale a float file that clearly stores 0 to 255', async () => {
      const result = await decode({
        width: 3,
        height: 1,
        bitsPerSample: [32, 32, 32],
        photometric: 2,
        sampleFormat: 3,
        strip: float32Strip([10, 20, 30, 100, 200, 250, 0, 0, 0]),
      });

      expect(pixelAt(result.data, 0)).toEqual([10, 20, 30, 255]);
      expect(pixelAt(result.data, 1)).toEqual([100, 200, 250, 255]);
    });

    it('should decode an 8-bit palette file through the reader\'s colour conversion', async () => {
      const colorMap = new Array<number>(3 * 256).fill(0);
      colorMap[1] = 65535; // index 1: red
      colorMap[256 + 2] = 65535; // index 2: green
      const result = await decode({
        width: 3,
        height: 1,
        bitsPerSample: [8],
        photometric: 3,
        colorMap,
        strip: Uint8Array.from([0, 1, 2]),
      });

      expect(pixelAt(result.data, 0)).toEqual([0, 0, 0, 255]);
      expect(pixelAt(result.data, 1)).toEqual([255, 0, 0, 255]);
      expect(pixelAt(result.data, 2)).toEqual([0, 255, 0, 255]);
    });

    it('should decode an LZW strip that fills the string table and runs on past it', async () => {
      const width = 128;
      const height = 64;
      const pixels = Uint8Array.from({ length: width * height }, (_, i) => (i * 37 + (i >> 9)) & 0xff);
      const result = await decode({
        width,
        height,
        bitsPerSample: [8],
        photometric: 1,
        compression: 5,
        strip: literalLzw(pixels),
      });

      const reds = Array.from({ length: pixels.length }, (_, i) => result.data[i * 4]);
      expect(reds).toEqual(Array.from(pixels));
    });

    describe('errors', () => {
      beforeEach(() => {
        // The decoder logs what went wrong before mapping it to a user message.
        spyOn(console, 'error');
      });

      it('should report signed integer samples as an unsupported TIFF', async () => {
        await expectAsync(
          decode({
            width: 2,
            height: 1,
            bitsPerSample: [16],
            photometric: 1,
            sampleFormat: 2,
            strip: uint16Strip([1, 2]),
          }),
        ).toBeRejectedWithError(UnsupportedTiffError);
      });

      it('should report an unsupported bit depth as an unsupported TIFF', async () => {
        await expectAsync(
          decode({
            width: 2,
            height: 1,
            bitsPerSample: [12],
            photometric: 1,
            strip: Uint8Array.from([0, 0, 0]),
          }),
        ).toBeRejectedWithError(UnsupportedTiffError);
      });

      it('should report a 16-bit palette file as an unsupported TIFF', async () => {
        await expectAsync(
          decode({
            width: 1,
            height: 1,
            bitsPerSample: [16],
            photometric: 3,
            colorMap: new Array<number>(3 * 65536).fill(0),
            strip: uint16Strip([0]),
          }),
        ).toBeRejectedWithError(UnsupportedTiffError);
      });

      it('should report an unknown compression as an unsupported TIFF', async () => {
        await expectAsync(
          decode({
            width: 2,
            height: 1,
            bitsPerSample: [8],
            photometric: 1,
            compression: 12_345,
            strip: Uint8Array.from([1, 2]),
          }),
        ).toBeRejectedWithError(UnsupportedTiffError);
      });

      it('should report a corrupt LZW strip as an unsupported TIFF', async () => {
        await expectAsync(
          decode({
            width: 2,
            height: 1,
            bitsPerSample: [8],
            photometric: 1,
            compression: 5,
            strip: Uint8Array.from([0x80, 0x5f, 0xff, 0xff]),
          }),
        ).toBeRejectedWithError(UnsupportedTiffError);
      });

      it('should reject an image wider than the canvas limit as too large', async () => {
        await expectAsync(
          decode({
            width: MAX_CANVAS_DIMENSION + 1,
            height: 1,
            bitsPerSample: [8],
            photometric: 1,
            strip: Uint8Array.from([0]),
          }),
        ).toBeRejectedWithError(ImageTooLargeError);
      });

      it('should report bytes that are not a TIFF as an unreadable image', async () => {
        const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
        await expectAsync(decodeTiff(new Blob([png]))).toBeRejectedWithError(ImageDecodeError);
      });
    });
  });
});
