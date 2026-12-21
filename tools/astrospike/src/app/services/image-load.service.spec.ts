import { TestBed } from '@angular/core/testing';
import { MAX_CANVAS_DIMENSION } from '../constants/render.constants';
import {
  ImageDecodeError,
  ImageTooLargeError,
  UnsupportedFormatError,
  UnsupportedTiffError,
} from '../models/image-load.error';
import { ImageLoadService } from './image-load.service';

/**
 * Builds a tiny baseline TIFF: little-endian, one strip, RGB, every pixel a
 * mid grey. `compression` 1 is uncompressed; any other value names a
 * compression the file does not really use.
 */
function buildRgbTiffBytes(
  width: number,
  height: number,
  bitsPerSample: 8 | 16,
  compression = 1,
): Uint8Array<ArrayBuffer> {
  const entryCount = 10;
  const ifdOffset = 8;
  const bitsArrayOffset = ifdOffset + 2 + entryCount * 12 + 4;
  const pixelOffset = bitsArrayOffset + 6;
  const bytesPerSample = bitsPerSample / 8;
  const pixelBytes = width * height * 3 * bytesPerSample;
  const buffer = new ArrayBuffer(pixelOffset + pixelBytes);
  const view = new DataView(buffer);
  view.setUint8(0, 0x49); // 'I'
  view.setUint8(1, 0x49); // 'I': little-endian
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);
  view.setUint16(ifdOffset, entryCount, true);
  const SHORT = 3;
  const LONG = 4;
  const entries: readonly [tag: number, type: number, count: number, value: number][] = [
    [256, SHORT, 1, width],
    [257, SHORT, 1, height],
    [258, SHORT, 3, bitsArrayOffset],
    [259, SHORT, 1, compression],
    [262, SHORT, 1, 2], // RGB
    [273, LONG, 1, pixelOffset],
    [277, SHORT, 1, 3],
    [278, SHORT, 1, height],
    [279, LONG, 1, pixelBytes],
    [284, SHORT, 1, 1], // chunky
  ];
  entries.forEach(([tag, type, count, value], index) => {
    const at = ifdOffset + 2 + index * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === SHORT && count === 1) {
      view.setUint16(at + 8, value, true);
    } else {
      view.setUint32(at + 8, value, true);
    }
  });
  view.setUint32(ifdOffset + 2 + entryCount * 12, 0, true); // no next IFD
  for (let channel = 0; channel < 3; channel++) {
    view.setUint16(bitsArrayOffset + channel * 2, bitsPerSample, true);
  }
  for (let sample = 0; sample < width * height * 3; sample++) {
    const at = pixelOffset + sample * bytesPerSample;
    if (bitsPerSample === 8) {
      view.setUint8(at, 128);
    } else {
      view.setUint16(at, 32768, true);
    }
  }
  return new Uint8Array(buffer);
}

/** Renders a small filled canvas and returns it as a PNG File. */
async function buildPngFile(width: number, height: number, name: string): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('spec canvas has no 2d context');
  }
  ctx.fillStyle = '#204060';
  ctx.fillRect(0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b !== null ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
  return new File([blob], name, { type: 'image/png' });
}

describe('ImageLoadService', () => {
  let service: ImageLoadService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ImageLoadService);
  });

  it('should reject files whose MIME type is not PNG or JPEG', async () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expectAsync(service.loadImageFile(file)).toBeRejectedWithError(UnsupportedFormatError);
  });

  it('should decode a small PNG and return its bitmap and metadata', async () => {
    const file = await buildPngFile(12, 10, 'My Test Image.png');

    const { bitmap, meta } = await service.loadImageFile(file);

    expect(bitmap.width).toBe(12);
    expect(bitmap.height).toBe(10);
    expect(meta).toEqual({ fileName: 'My Test Image.png', width: 12, height: 10 });
    bitmap.close();
  });

  it('should reject undecodable data with an ImageDecodeError', async () => {
    const file = new File(['this is not a real png'], 'broken.png', { type: 'image/png' });
    await expectAsync(service.loadImageFile(file)).toBeRejectedWithError(ImageDecodeError);
  });

  it('should reject and close bitmaps larger than the canvas limit', async () => {
    const closeSpy = jasmine.createSpy('close');
    // Justification for the cast: the guard branch only reads width/height and
    // calls close(); a full ImageBitmap is not constructible at this size.
    const oversized = {
      width: MAX_CANVAS_DIMENSION + 1,
      height: 10,
      close: closeSpy,
    } as unknown as ImageBitmap;
    spyOn(window, 'createImageBitmap').and.resolveTo(oversized);

    const file = await buildPngFile(4, 4, 'huge.png');
    await expectAsync(service.loadImageFile(file)).toBeRejectedWithError(ImageTooLargeError);
    expect(closeSpy).toHaveBeenCalled();
  });

  describe('TIFF files', () => {
    it('should decode a .tif with no MIME type through the TIFF decoder', async () => {
      const decodeSpy = spyOn(window, 'createImageBitmap').and.callThrough();
      const file = new File([buildRgbTiffBytes(3, 2, 8)], 'stack.tif', { type: '' });

      const { bitmap, meta } = await service.loadImageFile(file);

      // The TIFF branch hands the browser decoded pixels, never the file.
      expect(decodeSpy.calls.mostRecent().args[0]).toBeInstanceOf(ImageData);
      expect(bitmap.width).toBe(3);
      expect(bitmap.height).toBe(2);
      expect(meta.fileName).toBe('stack.tif');
      bitmap.close();
    });

    it('should decode a .tiff the browser labels image/tiff', async () => {
      const file = new File([buildRgbTiffBytes(2, 2, 8)], 'stack.tiff', { type: 'image/tiff' });

      const { bitmap, meta } = await service.loadImageFile(file);

      expect(meta).toEqual({ fileName: 'stack.tiff', width: 2, height: 2 });
      bitmap.close();
    });

    it('should not mention the bit depth of an 8-bit TIFF', async () => {
      const file = new File([buildRgbTiffBytes(2, 2, 8)], 'eight.tif', { type: 'image/tiff' });

      const { bitmap, meta } = await service.loadImageFile(file);

      expect(meta.sourceBitsPerSample).toBeUndefined();
      bitmap.close();
    });

    it('should record the bit depth of a 16-bit TIFF', async () => {
      const file = new File([buildRgbTiffBytes(2, 2, 16)], 'sixteen.tif', { type: 'image/tiff' });

      const { bitmap, meta } = await service.loadImageFile(file);

      expect(meta).toEqual({ fileName: 'sixteen.tif', width: 2, height: 2, sourceBitsPerSample: 16 });
      bitmap.close();
    });

    it("should pass the TIFF decoder's own error through", async () => {
      spyOn(console, 'error');
      const file = new File([buildRgbTiffBytes(2, 2, 8, 99)], 'odd.tif', { type: 'image/tiff' });

      await expectAsync(service.loadImageFile(file)).toBeRejectedWithError(UnsupportedTiffError);
    });

    it('should report any other failure as a decode error', async () => {
      const consoleSpy = spyOn(console, 'error');
      spyOn(window, 'createImageBitmap').and.rejectWith(new Error('out of memory'));
      const file = new File([buildRgbTiffBytes(2, 2, 8)], 'big.tif', { type: 'image/tiff' });

      await expectAsync(service.loadImageFile(file)).toBeRejectedWithError(ImageDecodeError);
      expect(consoleSpy).toHaveBeenCalled();
    });
  });
});
