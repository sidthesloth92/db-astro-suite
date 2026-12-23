import { readImageDataUrl } from './image-data-url.util';

/** A real PNG of the given pixel size. */
function pngImage(width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no test image'))), 'image/png');
  });
}

describe('readImageDataUrl', () => {
  it('should give the image as a data URL of its own type', async () => {
    const photo = await readImageDataUrl(await pngImage(60, 40));

    expect(photo.dataUrl).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
  });

  it('should give the pixel size the browser decodes the image at', async () => {
    const photo = await readImageDataUrl(await pngImage(60, 40));

    expect(photo.width).toBe(60);
    expect(photo.height).toBe(40);
  });

  it('should give a data URL that holds the whole file', async () => {
    const image = await pngImage(60, 40);

    const photo = await readImageDataUrl(image);

    const decoded = atob(photo.dataUrl.slice(photo.dataUrl.indexOf(',') + 1));
    expect(decoded.length).toBe(image.size);
  });

  it('should read a file and a plain blob alike', async () => {
    const blob = await pngImage(12, 34);
    const file = new File([blob], 'm31.png', { type: 'image/png' });

    const fromFile = await readImageDataUrl(file);
    const fromBlob = await readImageDataUrl(blob);

    expect(fromFile).toEqual(fromBlob);
    expect(fromFile.width).toBe(12);
    expect(fromFile.height).toBe(34);
  });

  it('should fail with a clear message for a file the browser cannot decode as an image', async () => {
    const broken = new File(['these bytes are not a picture'], 'broken.png', { type: 'image/png' });

    await expectAsync(readImageDataUrl(broken)).toBeRejectedWithError('The image could not be decoded.');
  });

  it('should fail with a clear message when the file cannot be read', async () => {
    spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (this: FileReader) {
      this.dispatchEvent(new ProgressEvent('error'));
    });

    await expectAsync(readImageDataUrl(await pngImage(10, 10))).toBeRejectedWithError(
      'The image could not be read.',
    );
  });
});
