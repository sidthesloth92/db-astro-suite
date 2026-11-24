import type { ImageSize } from '../models/image-size.model';

/**
 * Draws an image file at the given size and encodes it as PNG or JPEG.
 *
 * The browser resizes while decoding where it can, so a very large photo
 * never needs a canvas of its own size (phones cap canvas area); the draw
 * then only copies. A browser that ignores the resize options scales in the
 * draw instead, with its best smoothing.
 *
 * @param source The image file.
 * @param size The size to draw it at, in pixels.
 * @param type The format to encode.
 * @param quality JPEG quality from 0 to 1 (ignored for PNG).
 */
export async function resizeImage(
  source: Blob,
  size: ImageSize,
  type: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<Blob> {
  const bitmap = await createImageBitmap(source, {
    resizeWidth: size.width,
    resizeHeight: size.height,
    resizeQuality: 'high',
  });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded'))),
        type,
        quality,
      );
    });
  } finally {
    bitmap.close();
  }
}
