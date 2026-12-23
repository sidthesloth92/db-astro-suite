import { addDecoder, fromBlob, GeoTIFFImage } from 'geotiff';
import { MAX_CANVAS_DIMENSION } from '../constants/render.constants';
import {
  TIFF_BAND_TARGET_PIXELS,
  TIFF_COMPRESSION_LZW,
  TIFF_FLOAT_BIT_DEPTHS,
  TIFF_FLOAT_FULL_SCALE_CANDIDATES,
  TIFF_FLOAT_FULL_SCALE_MIN_FILL,
  TIFF_PHOTOMETRIC_BLACK_IS_ZERO,
  TIFF_PHOTOMETRIC_RGB,
  TIFF_PHOTOMETRIC_WHITE_IS_ZERO,
  TIFF_SAMPLE_FORMAT_FLOAT,
  TIFF_SAMPLE_FORMAT_UINT,
  TIFF_UINT_BIT_DEPTHS,
} from '../constants/tiff.constants';
import { DecodedTiff, TiffSampleLayout } from '../models/decoded-tiff.model';
import {
  ImageDecodeError,
  ImageTooLargeError,
  UnsupportedTiffError,
} from '../models/image-load.error';
import { TiffLzwDecoder } from './tiff-lzw-decoder.util';
import { floatScaleFor, tiffBandRows, writeRgbaBand } from './tiff-samples.util';

/**
 * Decodes a TIFF file to the 8-bit RGBA pixels the editor works in.
 *
 * Reads the first image in the file (the flattened picture; later entries are
 * thumbnails or layers). Grayscale and RGB files are converted from their own
 * depth: 8, 16 or 32-bit integers, or 16, 32 or 64-bit floating point. Any
 * extra channel, such as alpha, is ignored. Palette, CMYK, YCbCr and CIELab
 * files go through the decoder's own 8-bit colour conversion.
 *
 * The file is converted band by band so the full-depth pixels are never all
 * in memory together, and so the page keeps painting while a large file
 * loads. An embedded colour profile is not applied.
 *
 * Loaded lazily by `ImageLoadService`, which keeps the decoder out of the main
 * bundle for everyone who never opens a TIFF.
 *
 * @param file The TIFF file.
 * @throws ImageDecodeError when the file is not a readable TIFF.
 * @throws ImageTooLargeError when a dimension exceeds the canvas limit.
 * @throws UnsupportedTiffError when the pixel format or compression is not
 *   one the decoder reads.
 */
export async function decodeTiff(file: Blob): Promise<DecodedTiff> {
  // Registering replaces the reader's own LZW decoder, and doing it again on a
  // later load is harmless. See TiffLzwDecoder for why it is replaced.
  addDecoder(TIFF_COMPRESSION_LZW, () => Promise.resolve(TiffLzwDecoder));
  const image = await openFirstImage(file);
  const width = image.getWidth();
  const height = image.getHeight();
  if (!(width > 0) || !(height > 0)) {
    throw new ImageDecodeError();
  }
  if (width > MAX_CANVAS_DIMENSION || height > MAX_CANVAS_DIMENSION) {
    throw new ImageTooLargeError();
  }

  const bitsPerSample = image.getBitsPerSample();
  const data = allocatePixels(width, height);
  const layout = nativeLayoutFor(image);
  try {
    if (layout === null) {
      await convertThroughRgb(image, width, height, data);
    } else {
      const largest = await convertBands(image, width, height, layout, data);
      // A floating point file normally stores 0 to 1, which is how the first
      // pass read it. One that clearly stores another range came out far too
      // bright, so it is converted again against the range it really holds.
      if (isFloat(image)) {
        const scale = floatScaleFor(
          largest,
          TIFF_FLOAT_FULL_SCALE_CANDIDATES,
          TIFF_FLOAT_FULL_SCALE_MIN_FILL,
        );
        if (scale !== layout.scale) {
          await convertBands(image, width, height, { ...layout, scale }, data);
        }
      }
    }
  } catch (error) {
    if (error instanceof UnsupportedTiffError) {
      throw error;
    }
    // The decoder reports an unknown compression, a truncated strip and a
    // corrupt stream alike as a plain Error; all of them surface as the one
    // message that tells the user how to re-save the file.
    console.error('TIFF decode failed:', error);
    throw new UnsupportedTiffError();
  }
  return { data, width, height, bitsPerSample };
}

/**
 * Allocates the RGBA buffer for the whole image. A browser that cannot give
 * that much memory means the image is too large for it, which is what the
 * user is told, rather than that the file is damaged.
 */
function allocatePixels(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  try {
    return new Uint8ClampedArray(width * height * 4);
  } catch (error) {
    console.error('TIFF pixel buffer could not be allocated:', error);
    throw new ImageTooLargeError();
  }
}

/** Opens the file and returns its first image, or throws a decode error. */
async function openFirstImage(file: Blob): Promise<GeoTIFFImage> {
  try {
    const tiff = await fromBlob(file);
    return await tiff.getImage(0);
  } catch (error) {
    console.error('TIFF could not be opened:', error);
    throw new ImageDecodeError();
  }
}

/** True when the image stores floating point samples. */
function isFloat(image: GeoTIFFImage): boolean {
  return image.getSampleFormat() === TIFF_SAMPLE_FORMAT_FLOAT;
}

/**
 * Works out how a grayscale or RGB image's samples map onto 8-bit RGBA.
 *
 * @returns The layout, or null when the image uses another colour model and
 *   must go through the decoder's own conversion.
 * @throws UnsupportedTiffError for a sample type or depth that is not read.
 */
function nativeLayoutFor(image: GeoTIFFImage): TiffSampleLayout | null {
  const photometric = image.fileDirectory.getValue('PhotometricInterpretation');
  const samplesPerPixel = image.getSamplesPerPixel();
  const isRgb = photometric === TIFF_PHOTOMETRIC_RGB && samplesPerPixel >= 3;
  const isGray =
    (photometric === TIFF_PHOTOMETRIC_BLACK_IS_ZERO ||
      photometric === TIFF_PHOTOMETRIC_WHITE_IS_ZERO) &&
    samplesPerPixel >= 1;
  if (!isRgb && !isGray) {
    return null;
  }

  const bits = image.getBitsPerSample();
  const format = image.getSampleFormat();
  let scale: number;
  if (format === TIFF_SAMPLE_FORMAT_FLOAT && TIFF_FLOAT_BIT_DEPTHS.includes(bits)) {
    scale = 255;
  } else if (format === TIFF_SAMPLE_FORMAT_UINT && TIFF_UINT_BIT_DEPTHS.includes(bits)) {
    scale = 255 / (2 ** bits - 1);
  } else {
    throw new UnsupportedTiffError();
  }
  return {
    channelCount: isRgb ? 3 : 1,
    scale,
    isInverted: photometric === TIFF_PHOTOMETRIC_WHITE_IS_ZERO,
  };
}

/**
 * Converts every band of a grayscale or RGB image into `out`.
 * @returns The largest sample found anywhere in the image.
 */
async function convertBands(
  image: GeoTIFFImage,
  width: number,
  height: number,
  layout: TiffSampleLayout,
  out: Uint8ClampedArray,
): Promise<number> {
  const samples = layout.channelCount === 3 ? [0, 1, 2] : [0];
  const bandRows = tiffBandRows(width, image.getBlockHeight(0), TIFF_BAND_TARGET_PIXELS);
  let largest = Number.NEGATIVE_INFINITY;
  for (let top = 0; top < height; top += bandRows) {
    const bottom = Math.min(height, top + bandRows);
    const band = await image.readRasters({
      window: [0, top, width, bottom],
      samples,
      interleave: true,
    });
    largest = Math.max(largest, writeRgbaBand(band, layout, out, top * width * 4));
  }
  return largest;
}

/**
 * Converts a palette, CMYK, YCbCr or CIELab image through the decoder's own
 * colour conversion, which produces 8-bit RGB.
 * @throws UnsupportedTiffError when the image is not 8 bits per sample, the
 *   only depth that conversion handles.
 */
async function convertThroughRgb(
  image: GeoTIFFImage,
  width: number,
  height: number,
  out: Uint8ClampedArray,
): Promise<void> {
  if (image.getBitsPerSample() !== 8) {
    throw new UnsupportedTiffError();
  }
  const layout: TiffSampleLayout = { channelCount: 3, scale: 1, isInverted: false };
  const bandRows = tiffBandRows(width, image.getBlockHeight(0), TIFF_BAND_TARGET_PIXELS);
  for (let top = 0; top < height; top += bandRows) {
    const bottom = Math.min(height, top + bandRows);
    const band = await image.readRGB({ window: [0, top, width, bottom], interleave: true });
    writeRgbaBand(band, layout, out, top * width * 4);
  }
}
