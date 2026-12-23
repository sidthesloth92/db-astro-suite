import type { ImageAnnotation } from '../models/annotation.models';
import { resolveAnnotationMapLabel } from './annotation-label.util';
import { resolveSharedNameLabels } from './annotation-shared-name.util';

/** A catalogue annotation labelled with its id; override any field per case. */
function annotation(id: string, overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id,
    xPercent: 50,
    yPercent: 50,
    radiusDb: 20,
    label: id,
    name: id,
    visible: true,
    source: 'local',
    ...overrides,
  };
}

/** The Heart Nebula as a catalogue lists it twice: the cluster inside it and the nebula itself. */
const cluster = annotation('IC1805', {
  name: 'IC 1805',
  label: 'Heart Nebula',
  commonName: 'Heart Nebula',
  type: 'OCl',
  sizeArcmin: 20,
  aliases: [
    { name: 'IC 1805', catalog: 'NGC/IC' },
    { name: 'Mel 15', catalog: 'Mel' },
  ],
});
const nebula = annotation('SH2-190', {
  name: 'Sh2-190',
  label: 'Heart Nebula',
  commonName: 'Heart Nebula',
  type: 'HII',
  sizeArcmin: 150,
  aliases: [{ name: 'Sh2-190', catalog: 'Sh2' }],
});
/** A third entry of the same nebula, between the two in size. */
const knot = annotation('NGC0896', {
  name: 'NGC 896',
  label: 'Heart Nebula',
  commonName: 'Heart Nebula',
  type: 'HII',
  sizeArcmin: 27,
  aliases: [{ name: 'NGC 896', catalog: 'NGC/IC' }],
});

/** What every given annotation is drawn as on the map, by id. */
function drawnLabels(annotations: readonly ImageAnnotation[]): Record<string, string> {
  const renamed = resolveSharedNameLabels(annotations);
  const drawn: Record<string, string> = {};
  for (const item of annotations) {
    drawn[item.id] = renamed.get(item.id) ?? resolveAnnotationMapLabel(item);
  }
  return drawn;
}

describe('resolveSharedNameLabels', () => {
  it('should rename nothing on an empty map', () => {
    expect(resolveSharedNameLabels([]).size).toBe(0);
  });

  describe('a popular name carried by several visible objects', () => {
    it('should draw the name on the largest of them only', () => {
      expect(drawnLabels([cluster, nebula])).toEqual({
        IC1805: 'IC 1805',
        'SH2-190': 'Heart Nebula',
      });
    });

    it('should list only the objects that do not keep the name', () => {
      const renamed = resolveSharedNameLabels([cluster, nebula]);

      expect(Array.from(renamed.keys())).toEqual(['IC1805']);
    });

    it('should draw the other object with its best designation, the first alias', () => {
      expect(resolveSharedNameLabels([cluster, nebula]).get('IC1805')).toBe('IC 1805');
    });

    it('should give the name to the largest object whichever order they come in', () => {
      for (const annotations of [
        [cluster, nebula],
        [nebula, cluster],
      ]) {
        expect(drawnLabels(annotations))
          .withContext(annotations[0].id)
          .toEqual({ IC1805: 'IC 1805', 'SH2-190': 'Heart Nebula' });
      }
    });

    it('should draw the name once among three objects', () => {
      expect(drawnLabels([cluster, knot, nebula])).toEqual({
        IC1805: 'IC 1805',
        NGC0896: 'NGC 896',
        'SH2-190': 'Heart Nebula',
      });
    });

    it('should match the name whatever its letter case', () => {
      const shouting = { ...cluster, label: 'HEART NEBULA', commonName: 'HEART NEBULA' };

      expect(drawnLabels([shouting, nebula])).toEqual({
        IC1805: 'IC 1805',
        'SH2-190': 'Heart Nebula',
      });
    });

    it('should keep the name on the first object when neither is larger', () => {
      const sameSize = drawnLabels([cluster, { ...nebula, sizeArcmin: 20 }]);
      const noSizes = drawnLabels([
        { ...cluster, sizeArcmin: undefined },
        { ...nebula, sizeArcmin: undefined },
      ]);

      expect(sameSize).toEqual({ IC1805: 'Heart Nebula', 'SH2-190': 'Sh2-190' });
      expect(noSizes).toEqual({ IC1805: 'Heart Nebula', 'SH2-190': 'Sh2-190' });
    });

    it('should give the name to an object of known size over one of unknown size', () => {
      const drawn = drawnLabels([{ ...cluster, sizeArcmin: undefined }, { ...nebula, sizeArcmin: 3 }]);

      expect(drawn).toEqual({ IC1805: 'IC 1805', 'SH2-190': 'Heart Nebula' });
    });

    it('should not change the annotations themselves', () => {
      const annotations = [cluster, nebula];
      const before = JSON.stringify(annotations);

      resolveSharedNameLabels(annotations);

      expect(JSON.stringify(annotations)).toBe(before);
      expect(cluster.label).toBe('Heart Nebula');
    });
  });

  describe('the best designation', () => {
    it('should be the first alias that has a catalogue', () => {
      // The Antennae: a chip made from a second popular name has no catalogue.
      const larger = annotation('NGC4038', {
        name: 'NGC 4038',
        label: 'Antennae Galaxies',
        commonName: 'Antennae Galaxies',
        sizeArcmin: 5.2,
        aliases: [{ name: 'NGC 4038', catalog: 'NGC/IC' }, { name: 'Ringtail Galaxy' }],
      });
      const smaller = annotation('NGC4039', {
        name: 'PGC 37969',
        label: 'Antennae Galaxies',
        commonName: 'Antennae Galaxies',
        sizeArcmin: 3.1,
        aliases: [
          { name: 'Arp 244 B' },
          { name: 'NGC 4039', catalog: 'NGC/IC' },
          { name: 'PGC 37969', catalog: 'PGC' },
          { name: 'Ringtail Galaxy' },
        ],
      });

      expect(resolveSharedNameLabels([larger, smaller]).get('NGC4039')).toBe('NGC 4039');
    });

    it('should be the catalogue name when no alias has a catalogue', () => {
      const withoutAliases = { ...cluster, aliases: undefined };
      const withoutCatalogues = { ...cluster, aliases: [{ name: 'Mel 15' }] };

      expect(resolveSharedNameLabels([withoutAliases, nebula]).get('IC1805')).toBe('IC 1805');
      expect(resolveSharedNameLabels([withoutCatalogues, nebula]).get('IC1805')).toBe('IC 1805');
    });

    it('should be the label itself for an object that has no other name at all', () => {
      const nameless = { ...cluster, aliases: undefined, name: undefined };

      expect(resolveSharedNameLabels([nameless, nebula]).get('IC1805')).toBe('Heart Nebula');
    });
  });

  describe('what is visible', () => {
    it('should hand the name to the next largest object when the one that kept it is hidden or removed', () => {
      expect(drawnLabels([cluster, knot, nebula])['SH2-190']).toBe('Heart Nebula');

      expect(drawnLabels([cluster, knot])).toEqual({
        IC1805: 'IC 1805',
        NGC0896: 'Heart Nebula',
      });
    });

    it('should give the name back to the last object that carries it', () => {
      expect(drawnLabels([cluster])).toEqual({ IC1805: 'Heart Nebula' });
      expect(resolveSharedNameLabels([cluster]).size).toBe(0);
    });

    it('should take the name from a smaller object again when a larger one comes back', () => {
      expect(drawnLabels([cluster, knot])['NGC0896']).toBe('Heart Nebula');

      expect(drawnLabels([cluster, knot, nebula])['NGC0896']).toBe('NGC 896');
    });
  });

  describe('objects it leaves alone', () => {
    it('should leave a name that only one object carries where it is', () => {
      const soul = annotation('IC1848', {
        name: 'IC 1848',
        label: 'Soul Nebula',
        commonName: 'Soul Nebula',
        sizeArcmin: 100,
        aliases: [{ name: 'IC 1848', catalog: 'NGC/IC' }],
      });

      expect(resolveSharedNameLabels([nebula, soul]).size).toBe(0);
    });

    it('should leave objects that are drawn with a designation as they are, even the same one', () => {
      const first = annotation('a', { name: 'PGC 1', label: 'UGC 12' });
      const second = annotation('b', { name: 'PGC 2', label: 'UGC 12' });

      expect(resolveSharedNameLabels([first, second]).size).toBe(0);
    });

    it('should leave an object the user labelled alone, and not count it for the name', () => {
      const relabelled = { ...nebula, style: { customLabel: 'My heart' } };

      const drawn = drawnLabels([cluster, relabelled]);

      // The larger object no longer draws the name, so the cluster keeps it.
      expect(drawn).toEqual({ IC1805: 'Heart Nebula', 'SH2-190': 'My heart' });
    });

    it('should leave a label the user chose alone even when it is the shared name', () => {
      const pinned = { ...cluster, style: { customLabel: 'Heart nebula' } };

      const renamed = resolveSharedNameLabels([pinned, nebula]);

      expect(renamed.size).toBe(0);
    });

    it('should treat an empty label of the user as none', () => {
      const cleared = { ...cluster, style: { customLabel: '' } };

      expect(resolveSharedNameLabels([cleared, nebula]).get('IC1805')).toBe('IC 1805');
    });

    it('should leave an object that has the name on record but is labelled with a designation', () => {
      const byDesignation = { ...nebula, label: 'Sh2-190' };

      const drawn = drawnLabels([cluster, byDesignation]);

      expect(drawn).toEqual({ IC1805: 'Heart Nebula', 'SH2-190': 'Sh2-190' });
    });

    it('should leave a survey galaxy that is drawn with its short map label', () => {
      const survey = annotation('glade', {
        label: '2MASX J14030580+5414503',
        mapLabel: '2MASX J1403+5414',
        commonName: '2MASX J14030580+5414503',
      });
      const twin = { ...survey, id: 'twin' };

      expect(resolveSharedNameLabels([survey, twin]).size).toBe(0);
    });
  });
});
