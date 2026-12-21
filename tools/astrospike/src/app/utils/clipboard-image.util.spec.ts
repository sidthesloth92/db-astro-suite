import { imageFileFromClipboard } from './clipboard-image.util';

/** Builds an empty file with the given name and MIME type. */
function file(name: string, type: string): File {
  return new File([new Uint8Array(1)], name, { type });
}

/** Builds a clipboard payload carrying the given files, in order. */
function clipboard(...files: File[]): DataTransfer {
  const data = new DataTransfer();
  for (const entry of files) {
    data.items.add(entry);
  }
  return data;
}

describe('clipboard-image.util', () => {
  describe('imageFileFromClipboard', () => {
    it('should return null when the paste has no clipboard data', () => {
      expect(imageFileFromClipboard(null)).toBeNull();
    });

    it('should return null when the paste carries no files', () => {
      const data = new DataTransfer();
      data.setData('text/plain', 'M31');
      expect(imageFileFromClipboard(data)).toBeNull();
    });

    it('should return a pasted PNG', () => {
      const png = file('image.png', 'image/png');
      expect(imageFileFromClipboard(clipboard(png))).toBe(png);
    });

    it('should prefer a file the loader can read over an earlier unsupported image', () => {
      const webp = file('image.webp', 'image/webp');
      const jpeg = file('image.jpg', 'image/jpeg');
      expect(imageFileFromClipboard(clipboard(webp, jpeg))).toBe(jpeg);
    });

    it('should return a typeless TIFF recognised by its name', () => {
      const text = file('notes.txt', 'text/plain');
      const tiff = file('stack.tif', '');
      expect(imageFileFromClipboard(clipboard(text, tiff))).toBe(tiff);
    });

    it('should return an unsupported image so the loader can explain why it was refused', () => {
      const webp = file('image.webp', 'image/webp');
      expect(imageFileFromClipboard(clipboard(file('notes.txt', 'text/plain'), webp))).toBe(webp);
    });

    it('should return null when no pasted file is an image', () => {
      expect(imageFileFromClipboard(clipboard(file('notes.txt', 'text/plain')))).toBeNull();
    });
  });
});
