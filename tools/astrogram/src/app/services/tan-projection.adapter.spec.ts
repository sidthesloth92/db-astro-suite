import { TanProjectionAdapter } from './tan-projection.adapter';

/** Plate scale of the solved image in these tests, in degrees per pixel: 2 arcseconds. */
const DEG_PER_PIXEL = 2 / 3600;

/** Sky position of the reference point, J2000 degrees. */
const CENTRE = { ra: 150, dec: 20 };

/** Ten arcseconds, in degrees: five pixels of the solved image. */
const TEN_ARCSEC = 10 / 3600;

/**
 * The plate solution of a 2500 by 1667 image, north up and east to the left,
 * whose reference point is its centre. Pass `null` to leave a card out.
 */
function wcsCards(overrides: Record<string, number | null> = {}): [string, number][] {
  const values: Record<string, number | null> = {
    CRPIX1: 1250.5,
    CRPIX2: 834,
    CRVAL1: CENTRE.ra,
    CRVAL2: CENTRE.dec,
    CD1_1: -DEG_PER_PIXEL,
    CD1_2: 0,
    CD2_1: 0,
    CD2_2: -DEG_PER_PIXEL,
    IMAGEW: 2500,
    IMAGEH: 1667,
    ...overrides,
  };
  const cards: [string, number][] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) {
      cards.push([key, value]);
    }
  }
  return cards;
}

/** That solution as the text lines of a header, one card per line. */
function wcsHeader(overrides: Record<string, number | null> = {}): string {
  return wcsCards(overrides)
    .map(([key, value]) => `${key.padEnd(8)}= ${value}`)
    .join('\n');
}

/** An adapter that read the solution for an image of the given size. */
function adapterFor(imageWidth: number, imageHeight: number, header = wcsHeader()): TanProjectionAdapter {
  const adapter = new TanProjectionAdapter();
  adapter.initialize(header, imageWidth, imageHeight);
  return adapter;
}

describe('TanProjectionAdapter', () => {
  describe('a solution of the photo itself', () => {
    let adapter: TanProjectionAdapter;

    beforeEach(() => {
      adapter = adapterFor(2500, 1667);
    });

    it('should put the reference point on the reference pixel, counted from zero', () => {
      const pixel = adapter.skyToPix(CENTRE.ra, CENTRE.dec);

      expect(pixel?.x).toBeCloseTo(1249.5, 6);
      expect(pixel?.y).toBeCloseTo(833, 6);
    });

    it('should put a point to the north higher up, by its angle over the plate scale', () => {
      const pixel = adapter.skyToPix(CENTRE.ra, CENTRE.dec + TEN_ARCSEC);

      expect(pixel?.x).toBeCloseTo(1249.5, 3);
      expect(pixel?.y).toBeCloseTo(833 - 5, 3);
    });

    it('should put a point to the east further left', () => {
      const eastByTenArcsec = CENTRE.ra + TEN_ARCSEC / Math.cos((CENTRE.dec * Math.PI) / 180);

      const pixel = adapter.skyToPix(eastByTenArcsec, CENTRE.dec);

      expect(pixel?.x).toBeCloseTo(1249.5 - 5, 3);
      expect(pixel?.y).toBeCloseTo(833, 3);
    });

    it('should report the plate scale of the solution', () => {
      expect(adapter.getArcsecPerPixel()).toBeCloseTo(2, 9);
    });

    it('should report the size of the image', () => {
      expect(adapter.getImageWidth()).toBe(2500);
      expect(adapter.getImageHeight()).toBe(1667);
    });

    it('should turn a pixel back into the sky position it came from', () => {
      const sky = { ra: CENTRE.ra + 0.21, dec: CENTRE.dec - 0.13 };
      const pixel = adapter.skyToPix(sky.ra, sky.dec);

      const back = adapter.pixToSky(pixel?.x ?? 0, pixel?.y ?? 0);

      expect(back?.ra).toBeCloseTo(sky.ra, 8);
      expect(back?.dec).toBeCloseTo(sky.dec, 8);
    });

    it('should not project a point on the far side of the sky', () => {
      expect(adapter.skyToPix(CENTRE.ra + 180, -CENTRE.dec)).toBeNull();
    });
  });

  describe('a solution of a smaller copy of the photo', () => {
    /** The photo is twice the size of the 2500 by 1667 copy that was solved. */
    let photo: TanProjectionAdapter;
    let copy: TanProjectionAdapter;

    beforeEach(() => {
      photo = adapterFor(5000, 3334);
      copy = adapterFor(2500, 1667);
    });

    it('should report the size of the photo, not of the copy', () => {
      expect(photo.getImageWidth()).toBe(5000);
      expect(photo.getImageHeight()).toBe(3334);
    });

    it('should report the plate scale per pixel of the photo: half that of a copy half the size', () => {
      expect(photo.getArcsecPerPixel()).toBeCloseTo(1, 9);
    });

    it('should put the centre of the copy on the centre of the photo', () => {
      const pixel = photo.skyToPix(CENTRE.ra, CENTRE.dec);

      // Pixel centres: the middle of a 5000 px row is 2499.5.
      expect(pixel?.x).toBeCloseTo(2499.5, 6);
      expect(pixel?.y).toBeCloseTo(1666.5, 6);
    });

    it('should move a point twice as many pixels in the photo as in the copy', () => {
      const pixel = photo.skyToPix(CENTRE.ra, CENTRE.dec + TEN_ARCSEC);

      expect(pixel?.y).toBeCloseTo(1666.5 - 10, 3);
    });

    it('should put the first pixel of the copy on the first two pixels of the photo', () => {
      const sky = copy.pixToSky(0, 0);

      const pixel = photo.skyToPix(sky?.ra ?? 0, sky?.dec ?? 0);

      expect(pixel?.x).toBeCloseTo(0.5, 6);
      expect(pixel?.y).toBeCloseTo(0.5, 6);
    });

    it('should put every object at the same place in the picture as the copy does', () => {
      const offsets = [
        [0.3, 0.2],
        [-0.25, 0.1],
        [0.12, -0.18],
        [-0.31, -0.22],
      ];
      for (const [ra, dec] of offsets) {
        const inCopy = copy.skyToPix(CENTRE.ra + ra, CENTRE.dec + dec);
        const inPhoto = photo.skyToPix(CENTRE.ra + ra, CENTRE.dec + dec);

        // As a fraction of the picture, measured on pixel centres.
        expect(((inPhoto?.x ?? 0) + 0.5) / 5000)
          .withContext(`${ra}, ${dec}`)
          .toBeCloseTo(((inCopy?.x ?? 0) + 0.5) / 2500, 9);
        expect(((inPhoto?.y ?? 0) + 0.5) / 3334)
          .withContext(`${ra}, ${dec}`)
          .toBeCloseTo(((inCopy?.y ?? 0) + 0.5) / 1667, 9);
      }
    });

    it("should turn a pixel of the photo back into the sky position it came from", () => {
      const sky = { ra: CENTRE.ra - 0.17, dec: CENTRE.dec + 0.09 };
      const pixel = photo.skyToPix(sky.ra, sky.dec);

      const back = photo.pixToSky(pixel?.x ?? 0, pixel?.y ?? 0);

      expect(back?.ra).toBeCloseTo(sky.ra, 8);
      expect(back?.dec).toBeCloseTo(sky.dec, 8);
    });

    it('should scale each axis by its own ratio when the copy was rounded to whole pixels', () => {
      // A 6000 by 4000 photo: 2.4 times across, a shade under 2.4 times down.
      const rounded = adapterFor(6000, 4000);

      const pixel = rounded.skyToPix(CENTRE.ra, CENTRE.dec);

      expect(pixel?.x).toBeCloseTo(2999.5, 6);
      expect(pixel?.y).toBeCloseTo(1999.5, 6);
      expect(rounded.getArcsecPerPixel()).toBeCloseTo(0.8334, 3);
    });
  });

  describe('a solution with less to go on', () => {
    it('should take the solution as made for the image given when the header does not say', () => {
      const adapter = adapterFor(5000, 3334, wcsHeader({ IMAGEW: null, IMAGEH: null }));

      const pixel = adapter.skyToPix(CENTRE.ra, CENTRE.dec);

      expect(pixel?.x).toBeCloseTo(1249.5, 6);
      expect(pixel?.y).toBeCloseTo(833, 6);
      expect(adapter.getArcsecPerPixel()).toBeCloseTo(2, 9);
      expect(adapter.getImageWidth()).toBe(5000);
    });

    it('should read the solved size from NAXIS1 and NAXIS2 when IMAGEW and IMAGEH are missing', () => {
      const header = wcsHeader({ IMAGEW: null, IMAGEH: null, NAXIS1: 2500, NAXIS2: 1667 });

      const pixel = adapterFor(5000, 3334, header).skyToPix(CENTRE.ra, CENTRE.dec);

      expect(pixel?.x).toBeCloseTo(2499.5, 6);
      expect(pixel?.y).toBeCloseTo(1666.5, 6);
    });

    it('should use the solved size when the size of the image is not known', () => {
      const adapter = adapterFor(0, 0);

      expect(adapter.getImageWidth()).toBe(2500);
      expect(adapter.getImageHeight()).toBe(1667);
      expect(adapter.skyToPix(CENTRE.ra, CENTRE.dec)?.x).toBeCloseTo(1249.5, 6);
      expect(adapter.getArcsecPerPixel()).toBeCloseTo(2, 9);
    });

    it('should read a header of 80-character FITS cards as well as one of lines', () => {
      const cards = wcsCards()
        .map(([key, value]) => `${key.padEnd(8)}= ${String(value).padStart(20)} / a comment`.padEnd(80))
        .join('');

      const pixel = adapterFor(5000, 3334, cards).skyToPix(CENTRE.ra, CENTRE.dec);

      expect(cards).not.toContain('\n');
      expect(pixel?.x).toBeCloseTo(2499.5, 6);
      expect(pixel?.y).toBeCloseTo(1666.5, 6);
    });

    it('should project nothing from a header without a plate solution', () => {
      for (const header of ['', 'SIMPLE  = T', wcsHeader({ CD1_1: 0, CD2_2: 0 })]) {
        const adapter = adapterFor(5000, 3334, header);

        expect(adapter.skyToPix(CENTRE.ra, CENTRE.dec)).withContext(header.slice(0, 20)).toBeNull();
        expect(adapter.pixToSky(10, 10)).withContext(header.slice(0, 20)).toBeNull();
      }
    });
  });
});
