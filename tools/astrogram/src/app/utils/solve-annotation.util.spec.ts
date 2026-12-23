import type { SolveProjection } from '../models/solve-projection.model';
import type { CatalogObject, ObjectAlias } from '../services/models/astrosolve.response';
import { mapSolveObjectsToAnnotations } from './solve-annotation.util';

/** A solved object with the given fields over a plain galaxy. */
function makeObject(overrides: Partial<CatalogObject> = {}): CatalogObject {
  return {
    name: 'PGC 13826',
    type: 'G',
    ra: 56.7,
    dec: 68.1,
    magnitude: 9.68,
    source: 'local',
    ...overrides,
  };
}

/**
 * A 1000 by 800 pixel image at 2 arcseconds per pixel whose projection puts
 * every object at the given pixel.
 */
function makeProjection(
  pixel: { x: number; y: number } | null = { x: 500, y: 400 },
  overrides: Partial<SolveProjection> = {},
): SolveProjection {
  return {
    skyToPix: () => pixel,
    imageWidth: 1000,
    imageHeight: 800,
    arcsecPerPixel: 2,
    ...overrides,
  };
}

describe('mapSolveObjectsToAnnotations', () => {
  it('should place an object at its projected pixel, as a percentage of the image', () => {
    const [annotation] = mapSolveObjectsToAnnotations(
      [makeObject()],
      makeProjection({ x: 250, y: 600 }),
    );

    expect(annotation.xPercent).toBe(25);
    expect(annotation.yPercent).toBe(75);
    expect(annotation.visible).toBeTrue();
  });

  it('should project each object from its own sky coordinates', () => {
    const skyToPix = jasmine.createSpy('skyToPix').and.returnValue({ x: 1, y: 1 });

    mapSolveObjectsToAnnotations(
      [makeObject({ ra: 10, dec: 20 }), makeObject({ name: 'B', ra: 30, dec: 40 })],
      makeProjection(null, { skyToPix }),
    );

    expect(skyToPix.calls.allArgs()).toEqual([
      [10, 20],
      [30, 40],
    ]);
  });

  it('should leave out an object that cannot be projected', () => {
    expect(mapSolveObjectsToAnnotations([makeObject()], makeProjection(null))).toEqual([]);
  });

  it('should leave out an object that falls outside the image', () => {
    const outside = [
      { x: -1, y: 400 },
      { x: 1001, y: 400 },
      { x: 500, y: -1 },
      { x: 500, y: 801 },
    ];
    for (const pixel of outside) {
      expect(mapSolveObjectsToAnnotations([makeObject()], makeProjection(pixel)))
        .withContext(JSON.stringify(pixel))
        .toEqual([]);
    }
  });

  it('should keep an object that sits exactly on the image edge', () => {
    const annotations = mapSolveObjectsToAnnotations(
      [makeObject()],
      makeProjection({ x: 0, y: 800 }),
    );

    expect(annotations.length).toBe(1);
    expect(annotations[0].xPercent).toBe(0);
    expect(annotations[0].yPercent).toBe(100);
  });

  describe('position sent by the server', () => {
    it('should place an object at the position the server sent, as a percentage', () => {
      const skyToPix = jasmine.createSpy('skyToPix').and.returnValue({ x: 500, y: 400 });

      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ position: { x: 0.25, y: 0.8 } })],
        makeProjection(null, { skyToPix }),
      );

      expect(annotation.xPercent).toBe(25);
      expect(annotation.yPercent).toBe(80);
      expect(skyToPix).not.toHaveBeenCalled();
    });

    it('should place an object even when its sky coordinates cannot be projected', () => {
      const annotations = mapSolveObjectsToAnnotations(
        [makeObject({ position: { x: 0.5, y: 0.5 } })],
        makeProjection(null),
      );
      expect(annotations.length).toBe(1);
    });

    it('should fall back to projecting the sky coordinates when no position was sent', () => {
      const missing: Partial<CatalogObject>[] = [{}, { position: null }];
      for (const overrides of missing) {
        const [annotation] = mapSolveObjectsToAnnotations(
          [makeObject(overrides)],
          makeProjection({ x: 250, y: 600 }),
        );
        expect(annotation.xPercent).withContext(JSON.stringify(overrides)).toBe(25);
        expect(annotation.yPercent).withContext(JSON.stringify(overrides)).toBe(75);
      }
    });

    it('should leave out an object whose sent position is outside the image', () => {
      const annotations = mapSolveObjectsToAnnotations(
        [makeObject({ position: { x: 1.2, y: 0.5 } }), makeObject({ position: { x: 0.5, y: -0.1 } })],
        makeProjection(),
      );
      expect(annotations).toEqual([]);
    });
  });

  describe('identity', () => {
    it('should use the catalogue entry id as the annotation id', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ entryId: 'IC0342', name: 'IC 342' })],
        makeProjection(),
      );
      expect(annotation.id).toBe('IC0342');
    });

    it('should fall back to the name as the id when there is no entry id', () => {
      const [annotation] = mapSolveObjectsToAnnotations([makeObject()], makeProjection());
      expect(annotation.id).toBe('PGC 13826');
    });

    it('should label an object with its common name when it has one', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ commonName: ' Hidden Galaxy ', aliases: [{ name: 'IC 342', type: 'G', magnitude: 9.68, source: 'local' }] })],
        makeProjection(),
      );
      expect(annotation.label).toBe('Hidden Galaxy');
    });

    it('should label an object with its best designation, the first alias, when it has no common name', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [
          makeObject({
            aliases: [
              { name: 'IC 342', type: 'G', magnitude: 9.68, source: 'local', catalog: 'NGC/IC' },
              { name: 'PGC 13826', type: 'G', magnitude: null, source: 'local', catalog: 'PGC' },
            ],
          }),
        ],
        makeProjection(),
      );
      expect(annotation.label).toBe('IC 342');
    });

    it('should label an object with its raw name when it has neither', () => {
      const [annotation] = mapSolveObjectsToAnnotations([makeObject()], makeProjection());
      expect(annotation.label).toBe('PGC 13826');
    });

    it('should carry the catalogue data shown in the app', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [
          makeObject({
            catalog: 'NGC/IC',
            distanceLy: 10_700_000,
            categories: ['Galaxy'],
            aliases: [
              { name: 'IC 342', type: 'G', magnitude: 9.68, source: 'local', catalog: 'NGC/IC' },
            ],
          }),
        ],
        makeProjection(),
      );

      expect(annotation.source).toBe('local');
      expect(annotation.catalog).toBe('NGC/IC');
      expect(annotation.type).toBe('G');
      expect(annotation.magnitude).toBe(9.68);
      expect(annotation.distanceLy).toBe(10_700_000);
      expect(annotation.categories).toEqual(['Galaxy']);
      expect(annotation.aliases).toEqual([
        { name: 'IC 342', catalog: 'NGC/IC', type: 'G', magnitude: 9.68 },
      ]);
    });

    it('should leave a distance the server does not know undefined', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ distanceLy: null })],
        makeProjection(),
      );
      expect(annotation.distanceLy).toBeUndefined();
    });
  });

  describe('catalogue facts', () => {
    it('should carry the band, distance method, redshift, morphology and size', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [
          makeObject({
            magnitude: 14.2,
            magnitudeBand: 'B',
            distanceLy: 23_100_000,
            distanceMethod: 'redshift',
            redshift: 0.0123,
            morphType: 'SABc',
            sizeArcmin: 2.5,
          }),
        ],
        makeProjection(),
      );

      expect(annotation.magnitudeBand).toBe('B');
      expect(annotation.distanceMethod).toBe('redshift');
      expect(annotation.redshift).toBe(0.0123);
      expect(annotation.morphType).toBe('SABc');
      expect(annotation.sizeArcmin).toBe(2.5);
    });

    it('should leave every fact undefined for an older server that sends none', () => {
      const [annotation] = mapSolveObjectsToAnnotations([makeObject()], makeProjection());

      expect(annotation.magnitudeBand).toBeUndefined();
      expect(annotation.distanceMethod).toBeUndefined();
      expect(annotation.redshift).toBeUndefined();
      expect(annotation.morphType).toBeUndefined();
      expect(annotation.sizeArcmin).toBeUndefined();
      expect(annotation.isDetected).toBeUndefined();
    });

    it('should leave a fact the server sends as null undefined', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [
          makeObject({
            magnitude: null,
            magnitudeBand: null,
            distanceMethod: null,
            redshift: null,
            morphType: null,
            sizeArcmin: null,
          }),
        ],
        makeProjection(),
      );

      expect(annotation.magnitude).toBeUndefined();
      expect(annotation.magnitudeBand).toBeUndefined();
      expect(annotation.distanceMethod).toBeUndefined();
      expect(annotation.redshift).toBeUndefined();
      expect(annotation.morphType).toBeUndefined();
      expect(annotation.sizeArcmin).toBeUndefined();
    });

    it('should treat a distance method it does not know as a plain measured distance', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ distanceLy: 1_000_000, distanceMethod: 'tully-fisher' })],
        makeProjection(),
      );

      expect(annotation.distanceLy).toBe(1_000_000);
      expect(annotation.distanceMethod).toBeUndefined();
    });

    it('should keep a redshift of zero', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ redshift: 0 })],
        makeProjection(),
      );
      expect(annotation.redshift).toBe(0);
    });
  });

  describe('detection in the picture', () => {
    it('should mark an object the server confirmed as detected', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ visibility: { snr: 8.4, confirmed: true } })],
        makeProjection(),
      );
      expect(annotation.isDetected).toBeTrue();
    });

    it('should mark an object the server measured and did not find as not detected', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ visibility: { snr: 0.3, confirmed: false } })],
        makeProjection(),
      );
      expect(annotation.isDetected).toBeFalse();
    });

    it('should mark a measured object without a signal-to-noise ratio by its verdict', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ visibility: { snr: null, confirmed: false } })],
        makeProjection(),
      );
      expect(annotation.isDetected).toBeFalse();
    });

    it('should leave an object the server did not measure undefined', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ visibility: null })],
        makeProjection(),
      );
      expect(annotation.isDetected).toBeUndefined();
    });
  });

  describe('ring radius', () => {
    it('should size the ring to half the angular size at the plate scale', () => {
      // 4 arcminutes = 240 arcseconds = 120 pixels across at 2 arcseconds per pixel.
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ sizeArcmin: 4 })],
        makeProjection(),
      );
      expect(annotation.radiusDb).toBe(60);
    });

    it('should not draw a ring smaller than the minimum radius', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ sizeArcmin: 0.1 })],
        makeProjection(),
      );
      expect(annotation.radiusDb).toBe(8);
    });

    it('should cap the ring at a quarter of the shorter image side', () => {
      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ sizeArcmin: 600 })],
        makeProjection(),
      );
      expect(annotation.radiusDb).toBe(200);
    });

    it('should draw the smallest ring larger on a larger photo, in proportion to its short side', () => {
      // 4320 by 6480 px: four times the 1080 px a label and a line are sized for.
      const large = makeProjection({ x: 2000, y: 3000 }, { imageWidth: 4320, imageHeight: 6480 });

      const [unknownSize] = mapSolveObjectsToAnnotations([makeObject()], large);
      const [tiny] = mapSolveObjectsToAnnotations([makeObject({ sizeArcmin: 0.1 })], large);

      expect(unknownSize.radiusDb).toBe(32);
      expect(tiny.radiusDb).toBe(32);
    });

    it('should keep the smallest ring at 8 px on a photo up to 1080 px across its short side', () => {
      const sizes: readonly [number, number][] = [
        [1000, 800],
        [1080, 1080],
        [4000, 1080],
        [640, 480],
      ];
      for (const [imageWidth, imageHeight] of sizes) {
        const [annotation] = mapSolveObjectsToAnnotations(
          [makeObject()],
          makeProjection({ x: 100, y: 100 }, { imageWidth, imageHeight }),
        );

        expect(annotation.radiusDb).withContext(`${imageWidth}x${imageHeight}`).toBe(8);
      }
    });

    it('should leave a ring that is larger than the smallest one as its angular size makes it', () => {
      // 4 arcminutes at 2 arcseconds per pixel: 60 px, above the 32 px minimum of this photo.
      const large = makeProjection({ x: 2000, y: 3000 }, { imageWidth: 4320, imageHeight: 6480 });

      const [annotation] = mapSolveObjectsToAnnotations([makeObject({ sizeArcmin: 4 })], large);

      expect(annotation.radiusDb).toBe(60);
    });

    it('should fall back to the 8 px minimum when an image dimension is not a number', () => {
      const broken = makeProjection({ x: 0, y: 0 }, { imageWidth: Number.NaN });

      const [annotation] = mapSolveObjectsToAnnotations(
        [makeObject({ sizeArcmin: 4, position: { x: 0.5, y: 0.5 } })],
        broken,
      );

      expect(annotation.radiusDb).toBe(8);
    });

    it('should use the minimum radius when the size or the plate scale is unknown', () => {
      const sizes: Partial<CatalogObject>[] = [{}, { sizeArcmin: null }, { sizeArcmin: 0 }];
      for (const size of sizes) {
        const [annotation] = mapSolveObjectsToAnnotations([makeObject(size)], makeProjection());
        expect(annotation.radiusDb).withContext(JSON.stringify(size)).toBe(8);
      }

      const [unscaled] = mapSolveObjectsToAnnotations(
        [makeObject({ sizeArcmin: 4 })],
        makeProjection({ x: 500, y: 400 }, { arcsecPerPixel: 0 }),
      );
      expect(unscaled.radiusDb).toBe(8);
    });
  });

  describe('a popular name carried by several objects', () => {
    /** One designation as the server sends it. */
    function alias(name: string, catalog?: string): ObjectAlias {
      return { name, type: 'G', magnitude: null, source: 'local', catalog };
    }

    /** The Heart Nebula as a catalogue lists it twice: the cluster inside it and the nebula itself. */
    const cluster = makeObject({
      name: 'IC 1805',
      entryId: 'IC1805',
      type: 'OCl',
      commonName: 'Heart Nebula',
      sizeArcmin: 20,
      aliases: [alias('IC 1805', 'NGC/IC'), alias('Mel 15', 'Mel')],
    });
    const nebula = makeObject({
      name: 'Sh2-190',
      entryId: 'SH2-190',
      type: 'HII',
      commonName: 'Heart Nebula',
      sizeArcmin: 150,
      aliases: [alias('Sh2-190', 'Sh2')],
    });

    it('should label each of them with the name: which one the map draws it on is decided when it is drawn', () => {
      const annotations = mapSolveObjectsToAnnotations([cluster, nebula], makeProjection());

      expect(annotations.map((annotation) => annotation.label)).toEqual(['Heart Nebula', 'Heart Nebula']);
      expect(annotations.map((annotation) => annotation.commonName)).toEqual([
        'Heart Nebula',
        'Heart Nebula',
      ]);
    });

    it('should leave their aliases as the server sent them', () => {
      const [first, second] = mapSolveObjectsToAnnotations([cluster, nebula], makeProjection());

      expect(first.aliases).toEqual([
        { name: 'IC 1805', catalog: 'NGC/IC', type: 'G', magnitude: null },
        { name: 'Mel 15', catalog: 'Mel', type: 'G', magnitude: null },
      ]);
      expect(second.aliases).toEqual([{ name: 'Sh2-190', catalog: 'Sh2', type: 'G', magnitude: null }]);
    });

    it('should map each of them exactly as it would be mapped on its own', () => {
      const [alone] = mapSolveObjectsToAnnotations([cluster], makeProjection());
      const [together] = mapSolveObjectsToAnnotations([cluster, nebula], makeProjection());

      expect(together).toEqual(alone);
    });
  });
});
