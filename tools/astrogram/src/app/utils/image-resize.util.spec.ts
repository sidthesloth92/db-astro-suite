import { resizeImage } from './image-resize.util';

/** Encodes a canvas as a PNG file's worth of bytes. */
function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no test image'))), 'image/png');
  });
}

/** A PNG whose left half is red and whose right half is blue. */
function twoToneImage(width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  ctx.fillStyle = 'rgb(255, 0, 0)';
  ctx.fillRect(0, 0, width / 2, height);
  ctx.fillStyle = 'rgb(0, 0, 255)';
  ctx.fillRect(width / 2, 0, width / 2, height);
  return toPng(canvas);
}

/** A PNG full of fine detail (a fixed pseudo-random pattern), which JPEG quality changes the size of. */
function detailedImage(side: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  const pixels = ctx.createImageData(side, side);
  let seed = 12345;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    pixels.data[i] = seed % 256;
    pixels.data[i + 1] = (seed >> 8) % 256;
    pixels.data[i + 2] = (seed >> 16) % 256;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return toPng(canvas);
}

/** Decodes an encoded image and reads its pixels. */
async function decode(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** The red, green and blue of one pixel. */
function pixelAt(image: ImageData, x: number, y: number): [number, number, number] {
  const offset = (y * image.width + x) * 4;
  return [image.data[offset], image.data[offset + 1], image.data[offset + 2]];
}

describe('resizeImage', () => {
  it('should give an image of exactly the size asked for', async () => {
    const source = await twoToneImage(400, 200);

    const result = await decode(await resizeImage(source, { width: 100, height: 50 }, 'image/png'));

    expect(result.width).toBe(100);
    expect(result.height).toBe(50);
  });

  it('should keep the picture: the same content, scaled', async () => {
    const source = await twoToneImage(400, 200);

    const result = await decode(await resizeImage(source, { width: 100, height: 50 }, 'image/png'));

    const [leftRed, , leftBlue] = pixelAt(result, 10, 25);
    const [rightRed, , rightBlue] = pixelAt(result, 90, 25);
    expect(leftRed).toBeGreaterThan(240);
    expect(leftBlue).toBeLessThan(15);
    expect(rightRed).toBeLessThan(15);
    expect(rightBlue).toBeGreaterThan(240);
  });

  it('should encode a PNG when asked for one', async () => {
    const result = await resizeImage(await twoToneImage(40, 20), { width: 20, height: 10 }, 'image/png');

    expect(result.type).toBe('image/png');
    expect(result.size).toBeGreaterThan(0);
  });

  it('should encode a JPEG when asked for one', async () => {
    const result = await resizeImage(await twoToneImage(40, 20), { width: 20, height: 10 }, 'image/jpeg', 0.9);

    expect(result.type).toBe('image/jpeg');
    const decoded = await decode(result);
    expect(decoded.width).toBe(20);
    expect(decoded.height).toBe(10);
  });

  it('should make a smaller JPEG at a lower quality', async () => {
    const source = await detailedImage(128);
    const size = { width: 128, height: 128 };

    const fine = await resizeImage(source, size, 'image/jpeg', 0.95);
    const coarse = await resizeImage(source, size, 'image/jpeg', 0.2);

    expect(coarse.size).toBeLessThan(fine.size);
  });

  it('should be able to draw an image larger than the file, too', async () => {
    const result = await decode(
      await resizeImage(await twoToneImage(20, 10), { width: 80, height: 40 }, 'image/png'),
    );

    expect(result.width).toBe(80);
    expect(result.height).toBe(40);
  });

  it('should ask the browser to resize while it decodes, so a huge photo needs no canvas of its own size', async () => {
    const source = await twoToneImage(400, 200);
    const decodeSpy = spyOn(window, 'createImageBitmap').and.callThrough();

    await resizeImage(source, { width: 100, height: 50 }, 'image/png');

    expect(decodeSpy).toHaveBeenCalledTimes(1);
    // The call has two arguments: the file and the decode options.
    const args: readonly unknown[] = decodeSpy.calls.mostRecent().args;
    expect(args[0]).toBe(source);
    expect(args[1]).toEqual(jasmine.objectContaining({ resizeWidth: 100, resizeHeight: 50 }));
  });

  it('should fail for a file that is not an image', async () => {
    const notAnImage = new Blob(['these bytes are not a picture'], { type: 'image/png' });

    await expectAsync(resizeImage(notAnImage, { width: 10, height: 10 }, 'image/png')).toBeRejected();
  });

  it('should fail with a clear message when the image cannot be encoded', async () => {
    const source = await twoToneImage(40, 20);
    spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake((callback: BlobCallback) => callback(null));

    await expectAsync(resizeImage(source, { width: 20, height: 10 }, 'image/png')).toBeRejectedWithError(
      'The image could not be encoded',
    );
  });

  it('should fail with a clear message when the browser gives no canvas to draw on', async () => {
    const source = await twoToneImage(40, 20);
    spyOn(HTMLCanvasElement.prototype, 'getContext').and.returnValue(null);

    await expectAsync(resizeImage(source, { width: 20, height: 10 }, 'image/png')).toBeRejectedWithError(
      '2D canvas context unavailable',
    );
  });
});
