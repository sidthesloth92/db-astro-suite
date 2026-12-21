import { imageFileFormat } from './image-format.util';

/** Builds an empty file with the given name and MIME type. */
function file(name: string, type: string): File {
  return new File([new Uint8Array(1)], name, { type });
}

describe('image-format.util', () => {
  describe('imageFileFormat', () => {
    it('should hand PNG and JPEG files to the browser', () => {
      expect(imageFileFormat(file('m42.png', 'image/png'))).toBe('native');
      expect(imageFileFormat(file('m42.jpg', 'image/jpeg'))).toBe('native');
    });

    it('should go by the MIME type for PNG and JPEG, whatever the name says', () => {
      expect(imageFileFormat(file('m42.tif', 'image/png'))).toBe('native');
    });

    it('should recognise a TIFF by either of its MIME types', () => {
      expect(imageFileFormat(file('m42.tif', 'image/tiff'))).toBe('tiff');
      expect(imageFileFormat(file('m42.tif', 'image/x-tiff'))).toBe('tiff');
    });

    it('should recognise a TIFF by its name when the system reports no type', () => {
      expect(imageFileFormat(file('stack.tif', ''))).toBe('tiff');
      expect(imageFileFormat(file('stack.tiff', ''))).toBe('tiff');
      expect(imageFileFormat(file('STACK.TIF', ''))).toBe('tiff');
    });

    it('should not read a typeless file whose name is not a TIFF', () => {
      expect(imageFileFormat(file('stack.png', ''))).toBeNull();
      expect(imageFileFormat(file('stack', ''))).toBeNull();
    });

    it('should not trust a TIFF name over a different reported type', () => {
      expect(imageFileFormat(file('stack.tif', 'application/octet-stream'))).toBeNull();
    });

    it('should not read image types the loader does not support', () => {
      expect(imageFileFormat(file('m42.webp', 'image/webp'))).toBeNull();
      expect(imageFileFormat(file('m42.gif', 'image/gif'))).toBeNull();
      expect(imageFileFormat(file('notes.txt', 'text/plain'))).toBeNull();
    });
  });
});
