import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';
import type { ImageAnnotation } from '../models/annotation.models';
import {
  MAX_TARGETS,
  NOTABLE_BRIGHTEST_COUNT,
  TARGET_MIN_DIAMETER_FRACTION,
} from './annotation-tier.constants';
import { haveSameTierInputs, resolveAnnotationTiers } from './annotation-tier.util';

/** Short side of the test image: a ring is large enough for a target from a radius of 40 px. */
const SHORT_SIDE = 1000;

/** A named galaxy (an NGC number) with a small ring; override any field per case. */
function galaxy(id: string, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id,
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: id,
    name: id,
    visible: true,
    source: 'local',
    catalog: 'NGC/IC',
    type: 'G',
    ...extra,
  };
}

/** A galaxy that only has a survey number. */
function surveyGalaxy(id: string, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return galaxy(id, { catalog: 'PGC', ...extra });
}

/** A star; pass a common name or the HD catalogue per case. */
function star(id: string, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return galaxy(id, { catalog: 'Gaia', type: 'Star', magnitude: 9, ...extra });
}

/** The ids that were given a tier, in the order of the annotations. */
function idsOfTier(
  annotations: readonly ImageAnnotation[],
  tier: AnnotationLabelTier,
  shortSide = SHORT_SIDE,
): string[] {
  const tiers = resolveAnnotationTiers(annotations, shortSide);
  return annotations.filter((annotation) => tiers.get(annotation.id) === tier).map((a) => a.id);
}

describe('resolveAnnotationTiers', () => {
  it('should give every annotation a tier', () => {
    const annotations = [
      galaxy('NGC 1', { sizeArcmin: 60, radiusDb: 200 }),
      galaxy('NGC 2'),
      surveyGalaxy('PGC 3'),
      star('Gaia 4'),
      galaxy('circle', { source: 'custom', type: undefined }),
    ];

    const tiers = resolveAnnotationTiers(annotations, SHORT_SIDE);

    expect(tiers.size).toBe(annotations.length);
    for (const annotation of annotations) {
      expect(['target', 'notable', 'faint']).toContain(tiers.get(annotation.id) ?? '');
    }
  });

  it('should return no tiers for an empty map', () => {
    expect(resolveAnnotationTiers([], SHORT_SIDE).size).toBe(0);
  });

  describe('target', () => {
    it('should be the deep-sky object with the largest catalogued size, when its ring is large in the picture', () => {
      const annotations = [
        galaxy('NGC 205', { sizeArcmin: 20, radiusDb: 25 }),
        galaxy('M 31', { sizeArcmin: 180, radiusDb: 220 }),
        galaxy('M 32', { sizeArcmin: 8, radiusDb: 10 }),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual(['M 31']);
    });

    it('should need a ring that spans at least 8% of the short side of the image', () => {
      expect(TARGET_MIN_DIAMETER_FRACTION).toBe(0.08);
      const withRadius = (radiusDb: number): ImageAnnotation[] => [
        galaxy('NGC 1', { sizeArcmin: 12, radiusDb }),
        galaxy('NGC 2', { sizeArcmin: 2 }),
      ];

      expect(idsOfTier(withRadius(40), 'target')).toEqual(['NGC 1']);
      expect(idsOfTier(withRadius(39), 'target')).toEqual([]);
    });

    it('should leave a picture without a target when even its largest object is small in it', () => {
      const annotations = [
        galaxy('NGC 1', { sizeArcmin: 3, radiusDb: 12 }),
        galaxy('NGC 2', { sizeArcmin: 2, radiusDb: 8 }),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual([]);
      expect(idsOfTier(annotations, 'notable')).toEqual(['NGC 1', 'NGC 2']);
    });

    it('should also include another deep-sky object at least 0.7 times the size of the largest', () => {
      const annotations = [
        galaxy('M 81', { sizeArcmin: 20, radiusDb: 150 }),
        galaxy('M 82', { sizeArcmin: 15, radiusDb: 110 }),
        galaxy('NGC 3077', { sizeArcmin: 13, radiusDb: 95 }),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual(['M 81', 'M 82']);
      expect(idsOfTier(annotations, 'notable')).toEqual(['NGC 3077']);
    });

    it('should have at most three targets', () => {
      const annotations = ['NGC 1', 'NGC 2', 'NGC 3', 'NGC 4', 'NGC 5'].map((id) =>
        galaxy(id, { sizeArcmin: 30, radiusDb: 200 }),
      );

      expect(MAX_TARGETS).toBe(3);
      expect(idsOfTier(annotations, 'target').length).toBe(3);
    });

    it('should have none while the size of the image is unknown', () => {
      const annotations = [galaxy('M 31', { sizeArcmin: 180, radiusDb: 220 })];

      expect(idsOfTier(annotations, 'target', 0)).toEqual([]);
      expect(idsOfTier(annotations, 'notable', 0)).toEqual(['M 31']);
    });

    it('should go by the catalogued ring, not by a ring the user resized', () => {
      const shrunk = galaxy('M 31', {
        sizeArcmin: 180,
        radiusDb: 220,
        style: { radiusOverride: 5 },
      });
      const enlarged = galaxy('NGC 1', {
        sizeArcmin: 3,
        radiusDb: 12,
        style: { radiusOverride: 400 },
      });

      expect(idsOfTier([shrunk], 'target')).toEqual(['M 31']);
      expect(idsOfTier([enlarged], 'target')).toEqual([]);
    });

    it('should never be an object whose size the catalogue does not give', () => {
      const annotations = [
        galaxy('NGC 1', { radiusDb: 300 }),
        galaxy('NGC 2', { sizeArcmin: 0, radiusDb: 300 }),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual([]);
    });

    it('should never be a star or a custom circle, however large its ring', () => {
      const annotations = [
        star('Vega', { commonName: 'Vega', sizeArcmin: 90, radiusDb: 300 }),
        galaxy('circle', { source: 'custom', type: undefined, sizeArcmin: 90, radiusDb: 300 }),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual([]);
    });
  });

  describe('notable', () => {
    it('should be the five most prominent deep-sky objects that are not targets', () => {
      const annotations = [16, 10, 15, 11, 14, 12, 13].map((magnitude) =>
        galaxy(`NGC ${magnitude}`, { magnitude }),
      );

      expect(NOTABLE_BRIGHTEST_COUNT).toBe(5);
      // The five brightest, listed in the order the annotations were given.
      expect(idsOfTier(annotations, 'notable')).toEqual(['NGC 10', 'NGC 11', 'NGC 14', 'NGC 12', 'NGC 13']);
      expect(idsOfTier(annotations, 'faint')).toEqual(['NGC 16', 'NGC 15']);
    });

    it('should not count the targets among the five', () => {
      const annotations = [
        galaxy('M 31', { sizeArcmin: 180, radiusDb: 220, magnitude: 3.4 }),
        ...[10, 11, 12, 13, 14, 15].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude })),
      ];

      expect(idsOfTier(annotations, 'target')).toEqual(['M 31']);
      expect(idsOfTier(annotations, 'notable')).toEqual(['NGC 10', 'NGC 11', 'NGC 12', 'NGC 13', 'NGC 14']);
      expect(idsOfTier(annotations, 'faint')).toEqual(['NGC 15']);
    });

    it('should put named objects before survey numbers, however bright those are', () => {
      const annotations = [
        ...[9, 9.1, 9.2].map((magnitude) => surveyGalaxy(`PGC ${magnitude}`, { magnitude })),
        ...[14, 14.1, 14.2, 14.3, 14.4].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude })),
      ];

      expect(idsOfTier(annotations, 'notable')).toEqual([
        'NGC 14',
        'NGC 14.1',
        'NGC 14.2',
        'NGC 14.3',
        'NGC 14.4',
      ]);
      expect(idsOfTier(annotations, 'faint')).toEqual(['PGC 9', 'PGC 9.1', 'PGC 9.2']);
    });

    it('should count an object with a common name as named, whatever its catalogue', () => {
      // The Pleiades field: a named nebula with no magnitude among bright survey galaxies.
      const annotations = [
        ...[12, 12.1, 12.2, 12.3, 12.4].map((magnitude) => surveyGalaxy(`PGC ${magnitude}`, { magnitude })),
        galaxy('Ced 19', { catalog: 'Ced', type: 'RfN', commonName: 'Merope Nebula' }),
      ];

      expect(idsOfTier(annotations, 'notable')).toContain('Ced 19');
      expect(idsOfTier(annotations, 'faint')).toEqual(['PGC 12.4']);
    });

    it('should fill the places left by named objects with the brightest survey objects', () => {
      const annotations = [
        galaxy('NGC 1', { magnitude: 15 }),
        galaxy('NGC 2', { magnitude: 16 }),
        ...[13.5, 13, 12.5, 12, 11.5].map((magnitude) => surveyGalaxy(`PGC ${magnitude}`, { magnitude })),
      ];

      expect(idsOfTier(annotations, 'notable')).toEqual(['NGC 1', 'NGC 2', 'PGC 12.5', 'PGC 12', 'PGC 11.5']);
    });

    it('should put objects without a magnitude after those that have one, larger first', () => {
      const annotations = [
        galaxy('Sh2-1', { type: 'HII', sizeArcmin: 10 }),
        galaxy('Sh2-2', { type: 'HII', sizeArcmin: 30 }),
        galaxy('Sh2-3', { type: 'HII', sizeArcmin: 20 }),
        ...[10, 11, 12].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude })),
      ];

      expect(idsOfTier(annotations, 'notable')).toEqual(['Sh2-2', 'Sh2-3', 'NGC 10', 'NGC 11', 'NGC 12']);
      expect(idsOfTier(annotations, 'faint')).toEqual(['Sh2-1']);
    });

    it('should treat a magnitude that is not a number as no magnitude', () => {
      const annotations = [
        galaxy('NGC bad', { magnitude: Number.NaN }),
        ...[10, 11, 12, 13, 14].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude })),
      ];

      expect(idsOfTier(annotations, 'faint')).toEqual(['NGC bad']);
    });

    it('should include every custom circle, on top of the five', () => {
      const circles = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) =>
        galaxy(id, { source: 'custom', type: undefined, catalog: undefined }),
      );
      const galaxies = [10, 11, 12, 13, 14].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude }));

      const annotations = [...circles, ...galaxies];

      expect(idsOfTier(annotations, 'notable').length).toBe(circles.length + galaxies.length);
    });

    it('should include a star with a proper name', () => {
      const annotations = [star('* alf Lyr', { commonName: 'Vega', label: 'Vega' })];

      expect(idsOfTier(annotations, 'notable')).toEqual(['* alf Lyr']);
    });

    it('should not let stars take the places of deep-sky objects', () => {
      const named = ['Vega', 'Deneb', 'Altair', 'Sirius', 'Rigel', 'Capella'].map((name) =>
        star(name, { commonName: name, magnitude: 0 }),
      );
      const galaxies = [10, 11, 12, 13, 14].map((magnitude) => galaxy(`NGC ${magnitude}`, { magnitude }));

      const annotations = [...named, ...galaxies];

      expect(idsOfTier(annotations, 'notable').length).toBe(named.length + galaxies.length);
    });
  });

  describe('faint', () => {
    it('should be every deep-sky object past the five most prominent', () => {
      const annotations = [10, 11, 12, 13, 14, 15, 16, 17].map((magnitude) =>
        galaxy(`NGC ${magnitude}`, { magnitude }),
      );

      expect(idsOfTier(annotations, 'faint')).toEqual(['NGC 15', 'NGC 16', 'NGC 17']);
    });

    it('should be an HD star and an anonymous field star', () => {
      const annotations = [
        star('HD 46105', { catalog: 'HD' }),
        star('Gaia DR3 1'),
      ];

      expect(idsOfTier(annotations, 'faint')).toEqual(['HD 46105', 'Gaia DR3 1']);
    });

    it('should be a row with an HD designation, whether or not it has a star type code', () => {
      const annotations = [
        galaxy('HD 1', { catalog: 'HD', type: undefined }),
        galaxy('HD 2', { catalog: 'SIMBAD', type: 'Other', name: 'HD 2', label: 'HD 2' }),
        star('HD 3', { catalog: 'HD', commonName: 'Navi' }),
      ];

      expect(idsOfTier(annotations, 'faint')).toEqual(['HD 1', 'HD 2', 'HD 3']);
    });
  });
});

describe('haveSameTierInputs', () => {
  const a = galaxy('NGC 1', { magnitude: 10, sizeArcmin: 5, aliases: [{ name: 'PGC 1' }] });
  const b = galaxy('NGC 2', { magnitude: 11 });

  it('should be true for the very same list', () => {
    const list = [a, b];

    expect(haveSameTierInputs(list, list)).toBeTrue();
  });

  it('should be true for two empty lists', () => {
    expect(haveSameTierInputs([], [])).toBeTrue();
  });

  it('should be true for a new list of the same objects in the same order', () => {
    expect(haveSameTierInputs([a, b], [a, b])).toBeTrue();
  });

  it('should be true when an object was only moved', () => {
    const moved = { ...a, xPercent: 12, yPercent: 34 };

    expect(haveSameTierInputs([a, b], [moved, b])).toBeTrue();
  });

  it('should be true when only the look of an object changed', () => {
    const restyled = { ...a, style: { radiusOverride: 300, color: '#ff0000' }, visible: false };

    expect(haveSameTierInputs([a, b], [restyled, b])).toBeTrue();
  });

  it('should be false when a field the tier rule reads changed', () => {
    const changes: readonly Partial<ImageAnnotation>[] = [
      { id: 'NGC 9' },
      { source: 'custom' },
      { type: 'Star' },
      { catalog: 'PGC' },
      { name: 'PGC 1' },
      { label: 'Renamed' },
      { commonName: 'Some Galaxy' },
      { aliases: [{ name: 'PGC 1' }, { name: 'UGC 1' }] },
      { sizeArcmin: 50 },
      { radiusDb: 200 },
      { magnitude: 9 },
    ];
    for (const change of changes) {
      expect(haveSameTierInputs([a, b], [{ ...a, ...change }, b]))
        .withContext(JSON.stringify(change))
        .toBeFalse();
    }
  });

  it('should be false when an object was added or removed', () => {
    expect(haveSameTierInputs([a, b], [a])).toBeFalse();
    expect(haveSameTierInputs([a], [a, b])).toBeFalse();
    expect(haveSameTierInputs([], [a])).toBeFalse();
  });

  it('should be false when the same objects come in another order', () => {
    expect(haveSameTierInputs([a, b], [b, a])).toBeFalse();
  });
});
