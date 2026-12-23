import { BaseDecoder } from 'geotiff';
import { decodeTiffLzw } from './tiff-lzw.util';

/**
 * LZW decoder plugged into the TIFF reader in place of its built-in one.
 *
 * The built-in decoder keeps a string table three entries short of the 4096
 * the format allows, so a file from a writer that fills the table (Python's
 * tifffile, for one) sends it into an endless loop, and it gathers its output
 * one byte at a time in a list, which a large single-strip image cannot
 * afford. {@link decodeTiffLzw} has neither limit. Undoing the predictor stays
 * with the base class.
 */
export class TiffLzwDecoder extends BaseDecoder {
  /**
   * Decompresses one strip or tile.
   * @param buffer The compressed bytes.
   */
  override decodeBlock(buffer: ArrayBufferLike): ArrayBufferLike {
    return decodeTiffLzw(new Uint8Array(buffer), this.expectedBytes()).buffer;
  }

  /** Size of one full decompressed block in bytes, as a buffer size hint. */
  private expectedBytes(): number {
    const { tileWidth, tileHeight, bitsPerSample, planarConfiguration } = this.parameters;
    const bits = typeof bitsPerSample === 'number' ? [bitsPerSample] : Array.from(bitsPerSample);
    // Separate planes hold one sample per pixel; otherwise every sample sits together.
    const bitsPerPixel =
      planarConfiguration === 2 ? (bits[0] ?? 8) : bits.reduce((sum, value) => sum + value, 0);
    return tileWidth * tileHeight * Math.ceil(bitsPerPixel / 8);
  }
}
