import { Injectable } from '@angular/core';
import { MAX_CANVAS_DIMENSION } from '../constants/render.constants';
import {
  ImageDecodeError,
  ImageLoadError,
  ImageTooLargeError,
  UnsupportedFormatError,
} from '../models/image-load.error';
import { LoadedImage, LoadedImageResult } from '../models/loaded-image.model';
import { imageFileFormat } from '../utils/image-format.util';

/**
 * @class ImageLoadService
 * @description
 * Validates and decodes a user-selected image file into an `ImageBitmap`
 * plus its metadata, mapping every failure mode to a typed, user-presentable
 * {@link ImageLoadError} subclass.
 *
 * @responsibilities
 * - Reject unsupported file types before touching a decoder
 * - Decode PNG and JPEG via `createImageBitmap`, and TIFF via the lazily
 *   loaded TIFF decoder, mapping failures to {@link ImageLoadError} subclasses
 * - Enforce the browser canvas dimension limit ({@link ImageTooLargeError})
 */
@Injectable({ providedIn: 'root' })
export class ImageLoadService {
  /**
   * Loads and decodes an image file.
   *
   * @param file The user-selected file.
   * @returns The decoded bitmap and its metadata.
   * @throws UnsupportedFormatError when the file is not a PNG, JPEG or TIFF.
   * @throws ImageDecodeError when the data cannot be decoded.
   * @throws ImageTooLargeError when a dimension exceeds the canvas limit.
   * @throws UnsupportedTiffError when a TIFF's pixels cannot be read.
   */
  async loadImageFile(file: File): Promise<LoadedImageResult> {
    const format = imageFileFormat(file);
    if (format === null) {
      throw new UnsupportedFormatError();
    }
    if (format === 'tiff') {
      return this.loadTiff(file);
    }

    const bitmap = await this.decodeBitmap(file);

    if (bitmap.width > MAX_CANVAS_DIMENSION || bitmap.height > MAX_CANVAS_DIMENSION) {
      bitmap.close();
      throw new ImageTooLargeError();
    }

    return {
      bitmap,
      meta: { fileName: file.name, width: bitmap.width, height: bitmap.height },
    };
  }

  /**
   * Decodes the file into an `ImageBitmap`, mapping decode failures to
   * {@link ImageDecodeError}.
   */
  private async decodeBitmap(file: File): Promise<ImageBitmap> {
    try {
      return await createImageBitmap(file);
    } catch {
      // The decoder gives no actionable detail; converted to the typed,
      // user-presentable decode error (not swallowed).
      throw new ImageDecodeError();
    }
  }

  /**
   * Decodes a TIFF through the lazily imported decoder, which keeps it out of
   * the main bundle, and wraps the 8-bit result in an `ImageBitmap`.
   *
   * The metadata records the file's original depth only when it was deeper
   * than 8 bits, which is what lets the editor say the image was reduced.
   */
  private async loadTiff(file: File): Promise<LoadedImageResult> {
    try {
      const { decodeTiff } = await import('../utils/tiff-decode.util');
      const decoded = await decodeTiff(file);
      const bitmap = await createImageBitmap(
        new ImageData(decoded.data, decoded.width, decoded.height),
      );
      const meta: LoadedImage = {
        fileName: file.name,
        width: decoded.width,
        height: decoded.height,
      };
      return {
        bitmap,
        meta:
          decoded.bitsPerSample > 8
            ? { ...meta, sourceBitsPerSample: decoded.bitsPerSample }
            : meta,
      };
    } catch (error) {
      if (error instanceof ImageLoadError) {
        throw error;
      }
      // A failed chunk download or an out-of-memory bitmap carries nothing the
      // user can act on; converted to the typed decode error (not swallowed).
      console.error('TIFF load failed:', error);
      throw new ImageDecodeError();
    }
  }
}
