import type { SolveProjection } from '../models/solve-projection.model';
import type { CatalogObject } from '../services/models/astrosolve.response';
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
});
