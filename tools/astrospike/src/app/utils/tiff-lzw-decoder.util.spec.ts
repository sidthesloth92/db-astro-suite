import {
  LZW_CLEAR_CODE,
  LZW_END_CODE,
  LZW_FIRST_FREE_CODE,
  LZW_MAX_CODE_BITS,
  LZW_MIN_CODE_BITS,
  LZW_TABLE_SIZE,
} from '../constants/tiff.constants';
import { TiffLzwDecoder } from './tiff-lzw-decoder.util';

/** The reader's decoder parameters (not exported from the package root). */
type DecoderParameters = ConstructorParameters<typeof TiffLzwDecoder>[0];

/**
 * Writes every byte as a plain literal code: a valid TIFF LZW stream that
 * compresses nothing. The decoder still adds a table entry for every code
 * after the first, so a long enough input fills the table and runs on past it
 * without a clear, the case the reader's built-in decoder could not handle.
 */
function literalLzw(data: Uint8Array): ArrayBuffer {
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
  return Uint8Array.from(bytes).buffer;
}

/** Decoder parameters for an 8-bit strip, with selective overrides. */
function params(overrides: Partial<DecoderParameters> = {}): DecoderParameters {
  return {
    tileWidth: 4,
    tileHeight: 2,
    predictor: 1,
    bitsPerSample: 8,
    planarConfiguration: 1,
    ...overrides,
  };
}

describe('TiffLzwDecoder', () => {
  it('should decompress a strip without a predictor', async () => {
    const pixels = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const decoded = await new TiffLzwDecoder(params()).decode(literalLzw(pixels));
    expect(new Uint8Array(decoded)).toEqual(pixels);
  });

  it('should hand a buffer exactly as long as the decoded strip to the reader', () => {
    const pixels = Uint8Array.from([9, 8, 7, 6, 5, 4, 3, 2]);
    const decoded = new TiffLzwDecoder(params()).decodeBlock(literalLzw(pixels));
    expect(decoded.byteLength).toBe(pixels.length);
  });

  it('should leave undoing the horizontal predictor to the reader', async () => {
    // Two rows of four gray samples, stored as differences from the left.
    const differences = Uint8Array.from([10, 5, 5, 5, 200, 1, 1, 1]);
    const decoded = await new TiffLzwDecoder(params({ predictor: 2 })).decode(
      literalLzw(differences),
    );
    expect(new Uint8Array(decoded)).toEqual(Uint8Array.from([10, 15, 20, 25, 200, 201, 202, 203]));
  });

  it('should undo the predictor per channel for interleaved RGB samples', async () => {
    // One row of two RGB pixels; the second pixel is stored as a difference.
    const differences = Uint8Array.from([100, 50, 10, 1, 2, 3]);
    const decoded = await new TiffLzwDecoder(
      params({ tileWidth: 2, tileHeight: 1, predictor: 2, bitsPerSample: [8, 8, 8] }),
    ).decode(literalLzw(differences));
    expect(new Uint8Array(decoded)).toEqual(Uint8Array.from([100, 50, 10, 101, 52, 13]));
  });

  it('should decode a strip that fills the string table and runs on past it', async () => {
    const pixels = Uint8Array.from({ length: 64 * 128 }, (_, i) => (i * 31 + (i >> 7)) & 0xff);
    const decoded = await new TiffLzwDecoder(params({ tileWidth: 64, tileHeight: 128 })).decode(
      literalLzw(pixels),
    );
    expect(new Uint8Array(decoded)).toEqual(pixels);
  });

  it('should decode a single strip whose header claims every possible row', async () => {
    const pixels = Uint8Array.from({ length: 300 }, (_, i) => i & 0xff);
    const decoded = await new TiffLzwDecoder(
      params({ tileWidth: 300, tileHeight: 4_294_967_295, bitsPerSample: [16, 16, 16] }),
    ).decode(literalLzw(pixels));
    expect(new Uint8Array(decoded)).toEqual(pixels);
  });

  it('should reject a corrupt strip', async () => {
    const corrupt = Uint8Array.from([0x80, 0x5f, 0xff, 0xff]).buffer;
    await expectAsync(new TiffLzwDecoder(params()).decode(corrupt)).toBeRejectedWithError(RangeError);
  });
});
