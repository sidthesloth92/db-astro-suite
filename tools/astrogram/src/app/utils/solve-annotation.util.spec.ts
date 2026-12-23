import type { ImageAnnotation } from '../models/annotation.models';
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
    /** One designation as the server sends it; a chip made from a popular name has no catalogue. */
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

    /** The annotations of the given objects, by annotation id. */
    function mapById(objects: readonly CatalogObject[]): Map<string, ImageAnnotation> {
      return new Map(
        mapSolveObjectsToAnnotations(objects, makeProjection()).map((annotation) => [annotation.id, annotation]),
      );
    }

    it('should draw the name on the largest of them only', () => {
      const annotations = mapSolveObjectsToAnnotations([cluster, nebula], makeProjection());

      expect(annotations.filter((annotation) => annotation.label === 'Heart Nebula').map((a) => a.id)).toEqual([
        'SH2-190',
      ]);
    });

    it('should label the other object with its best designation, the first alias', () => {
      expect(mapById([cluster, nebula]).get('IC1805')?.label).toBe('IC 1805');
    });

    it('should add the name to the aliases of the other object, as a chip the user can pick', () => {
      expect(mapById([cluster, nebula]).get('IC1805')?.aliases).toEqual([
        { name: 'IC 1805', catalog: 'NGC/IC', type: 'G', magnitude: null },
        { name: 'Mel 15', catalog: 'Mel', type: 'G', magnitude: null },
        { name: 'Heart Nebula' },
      ]);
    });

    it('should leave the object that keeps the name exactly as it would be on its own', () => {
      const [alone] = mapSolveObjectsToAnnotations([nebula], makeProjection());

      expect(mapById([cluster, nebula]).get('SH2-190')).toEqual(alone);
    });

    it('should give the name to the largest object whichever order they come in', () => {
      for (const objects of [
        [cluster, nebula],
        [nebula, cluster],
      ]) {
        const byId = mapById(objects);

        expect(byId.get('SH2-190')?.label).withContext(objects[0].name).toBe('Heart Nebula');
        expect(byId.get('IC1805')?.label).withContext(objects[0].name).toBe('IC 1805');
      }
    });

    it('should keep the objects in the order the server sent them', () => {
      const annotations = mapSolveObjectsToAnnotations([cluster, nebula], makeProjection());

      expect(annotations.map((annotation) => annotation.id)).toEqual(['IC1805', 'SH2-190']);
    });

    it('should draw the name once among three objects', () => {
      const third = makeObject({
        name: 'NGC 896',
        entryId: 'NGC0896',
        type: 'HII',
        commonName: 'Heart Nebula',
        sizeArcmin: 27,
        aliases: [alias('NGC 896', 'NGC/IC')],
      });

      const byId = mapById([cluster, third, nebula]);

      expect(byId.get('SH2-190')?.label).toBe('Heart Nebula');
      expect(byId.get('IC1805')?.label).toBe('IC 1805');
      expect(byId.get('NGC0896')?.label).toBe('NGC 896');
    });

    it('should match the name whatever its letter case', () => {
      const shouting = { ...cluster, commonName: 'HEART NEBULA' };

      const byId = mapById([shouting, nebula]);

      expect(byId.get('SH2-190')?.label).toBe('Heart Nebula');
      expect(byId.get('IC1805')?.label).toBe('IC 1805');
      expect(byId.get('IC1805')?.aliases?.at(-1)).toEqual({ name: 'HEART NEBULA' });
    });

    it('should keep the name on the first object when neither is larger', () => {
      const sameSize = mapById([cluster, { ...nebula, sizeArcmin: 20 }]);
      const noSizes = mapById([
        { ...cluster, sizeArcmin: null },
        { ...nebula, sizeArcmin: undefined },
      ]);

      expect(sameSize.get('IC1805')?.label).toBe('Heart Nebula');
      expect(sameSize.get('SH2-190')?.label).toBe('Sh2-190');
      expect(noSizes.get('IC1805')?.label).toBe('Heart Nebula');
      expect(noSizes.get('SH2-190')?.label).toBe('Sh2-190');
    });

    it('should give the name to an object of known size over one of unknown size', () => {
      const byId = mapById([{ ...cluster, sizeArcmin: null }, { ...nebula, sizeArcmin: 3 }]);

      expect(byId.get('SH2-190')?.label).toBe('Heart Nebula');
      expect(byId.get('IC1805')?.label).toBe('IC 1805');
    });

    it('should take the first alias that has a catalogue as the best designation', () => {
      // The Antennae: two galaxies whose common name lists two names, so each gets a chip without a catalogue.
      const larger = makeObject({
        name: 'NGC 4038',
        entryId: 'NGC4038',
        commonName: 'Antennae Galaxies,Ringtail Galaxy',
        sizeArcmin: 5.2,
        aliases: [alias('NGC 4038', 'NGC/IC')],
      });
      const smaller = makeObject({
        name: 'PGC 37969',
        entryId: 'NGC4039',
        commonName: 'Antennae Galaxies,Ringtail Galaxy',
        sizeArcmin: 3.1,
        aliases: [alias('Arp 244 B'), alias('NGC 4039', 'NGC/IC'), alias('PGC 37969', 'PGC')],
      });

      const other = mapById([larger, smaller]).get('NGC4039');

      expect(other?.label).toBe('NGC 4039');
      expect(other?.aliases?.map((entry) => entry.name)).toEqual([
        'Arp 244 B',
        'NGC 4039',
        'PGC 37969',
        'Ringtail Galaxy',
        'Antennae Galaxies',
      ]);
    });

    it('should fall back to the catalogue name when no alias has a catalogue', () => {
      const withoutAliases = mapById([{ ...cluster, aliases: undefined }, nebula]).get('IC1805');
      const withoutCatalogues = mapById([{ ...cluster, aliases: [alias('Mel 15')] }, nebula]).get('IC1805');

      expect(withoutAliases?.label).toBe('IC 1805');
      expect(withoutAliases?.aliases).toEqual([{ name: 'Heart Nebula' }]);
      expect(withoutCatalogues?.label).toBe('IC 1805');
      expect(withoutCatalogues?.aliases?.map((entry) => entry.name)).toEqual(['Mel 15', 'Heart Nebula']);
    });

    it('should not list the name twice when it is among the aliases already', () => {
      const listed = {
        ...cluster,
        aliases: [alias('IC 1805', 'NGC/IC'), alias('heart nebula')],
      };

      const other = mapById([listed, nebula]).get('IC1805');

      expect(other?.label).toBe('IC 1805');
      expect(other?.aliases?.map((entry) => entry.name)).toEqual(['IC 1805', 'heart nebula']);
    });

    it('should leave a name that only one object carries as its label', () => {
      const soul = makeObject({
        name: 'IC 1848',
        entryId: 'IC1848',
        type: 'OCl',
        commonName: 'Soul Nebula',
        sizeArcmin: 100,
        aliases: [alias('IC 1848', 'NGC/IC')],
      });

      const byId = mapById([nebula, soul]);

      expect(byId.get('SH2-190')?.label).toBe('Heart Nebula');
      expect(byId.get('IC1848')?.label).toBe('Soul Nebula');
      expect(byId.get('IC1848')?.aliases).toEqual([
        { name: 'IC 1848', catalog: 'NGC/IC', type: 'G', magnitude: null },
      ]);
    });

    it('should leave objects that are labelled by a designation as they are', () => {
      const first = makeObject({ name: 'PGC 1', entryId: 'a', aliases: [alias('UGC 12', 'UGC')] });
      const second = makeObject({ name: 'PGC 2', entryId: 'b', aliases: [alias('UGC 12', 'UGC')] });

      const byId = mapById([first, second]);

      for (const id of ['a', 'b']) {
        expect(byId.get(id)?.label).withContext(id).toBe('UGC 12');
        expect(byId.get(id)?.aliases).withContext(id).toEqual([
          { name: 'UGC 12', catalog: 'UGC', type: 'G', magnitude: null },
        ]);
      }
    });
  });
});
