/**
 * Reads an image file as a data URL, with the pixel size the browser decodes
 * it at. The data URL is what the map shows, and what the exporter draws at
 * full size.
 *
 * @param file The image file.
 * @returns The data URL and the image's natural width and height in pixels.
 * @throws When the file cannot be read, or the browser cannot decode it as an image.
 */
export function readImageDataUrl(
  file: Blob,
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('The image could not be read.'));
        return;
      }
      const img = new Image();
      img.onload = () => resolve({ dataUrl, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('The image could not be decoded.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}
