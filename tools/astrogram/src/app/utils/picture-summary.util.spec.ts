import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters } from '../models/card-data.model';
import type { MeasurementSummary } from '../models/measurement-summary.model';
import type { PictureSummary } from '../models/picture-summary.model';
import { buildPictureSummary } from './picture-summary.util';

/** The filters as the app starts with them. */
const DEFAULT_FILTERS: AnnotationFilters = {
  onlyNamed: false,
  onlyDetected: true,
  showMessier: true,
  showNGC: true,
  showIC: true,
  showCaldwell: true,
  showSharpless: true,
  showAbellClusters: true,
  showGalaxies: true,
  showOpenClusters: true,
  showGlobularClusters: true,
  showPlanetaryNebulae: true,
  showNebulae: true,
  showQuasars: false,
  showNamedStars: true,
  showHDStars: true,
  showFieldStars: false,
  maxStarMagnitude: 7,
};

/** A faint-object check that ran. */
const MEASURED: MeasurementSummary = { status: 'measured', durationMs: 300, measured: 4, confirmed: 2 };

/** A catalogue galaxy with the given fields. */
function galaxy(id: string, overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id,
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: id,
    name: id,
    visible: true,
    source: 'local',
    type: 'G',
    ...overrides,
  };
}

/** A custom circle. */
function circle(id: string): ImageAnnotation {
  return { id, xPercent: 50, yPercent: 50, radiusDb: 40, label: 'Custom', visible: true, source: 'custom' };
}

/** The summary of a map, which the caller knows to hold a catalogue object. */
function summarise(
  annotations: ImageAnnotation[],
  filters: Partial<AnnotationFilters> = {},
  measurement: MeasurementSummary = MEASURED,
): PictureSummary {
  const summary = buildPictureSummary({
    annotations,
    filters: { ...DEFAULT_FILTERS, ...filters },
    measurement,
  });
  if (!summary) {
    throw new Error('Expected a summary');
  }
  return summary;
}

describe('buildPictureSummary', () => {
  describe('before there is anything to summarise', () => {
    it('should give no summary for an empty map', () => {
      expect(
        buildPictureSummary({ annotations: [], filters: DEFAULT_FILTERS, measurement: undefined }),
      ).toBeNull();
    });

    it('should give no summary while the map only holds custom circles', () => {
      expect(
        buildPictureSummary({
          annotations: [circle('custom-1')],
          filters: DEFAULT_FILTERS,
          measurement: undefined,
        }),
      ).toBeNull();
    });
  });

  describe('objects shown', () => {
    it('should count the objects drawn on the map, custom circles included', () => {
      const summary = summarise([galaxy('PGC 1'), galaxy('PGC 2'), circle('custom-1')]);

      expect(summary.shownCount).toBe(3);
      expect(summary.shownText).toBe('3 objects shown.');
    });

    it('should use the singular for exactly one object', () => {
      expect(summarise([galaxy('PGC 1')]).shownText).toBe('1 object shown.');
    });

    it('should say when nothing is shown', () => {
      const summary = summarise([galaxy('PGC 1')], { showGalaxies: false });

      expect(summary.shownCount).toBe(0);
      expect(summary.shownText).toBe('0 objects shown.');
    });

    it('should group a large count with commas', () => {
      const many = Array.from({ length: 1240 }, (_, index) => galaxy(`PGC ${index}`));
      expect(summarise(many).shownText).toBe('1,240 objects shown.');
    });

    it('should leave out objects hidden by a type toggle', () => {
      const quasar = galaxy('Quasar 1', { type: 'QSO' });
      expect(summarise([galaxy('PGC 1'), quasar]).shownCount).toBe(1);
    });
  });

  describe('objects too faint for the picture', () => {
    const seen = galaxy('PGC 1', { isDetected: true });
    const faintA = galaxy('PGC 2', { isDetected: false });
    const faintB = galaxy('PGC 3', { isDetected: false });

    it('should say how many more "In my image only" is holding back', () => {
      const summary = summarise([seen, faintA, faintB]);

      expect(summary.shownText).toBe('1 object shown.');
      expect(summary.hiddenCount).toBe(2);
      expect(summary.hiddenText).toBe(
        '2 more are catalogued here but too faint for this picture.',
      );
    });

    it('should use the singular when exactly one is held back', () => {
      expect(summarise([seen, faintA]).hiddenText).toBe(
        '1 more is catalogued here but too faint for this picture.',
      );
    });

    it('should say nothing about hidden objects when none is held back', () => {
      const summary = summarise([seen, galaxy('PGC 4')]);

      expect(summary.hiddenCount).toBe(0);
      expect(summary.hiddenText).toBeNull();
    });

    it('should say nothing about hidden objects once the filter is off, and count them as shown', () => {
      const summary = summarise([seen, faintA, faintB], { onlyDetected: false });

      expect(summary.shownText).toBe('3 objects shown.');
      expect(summary.hiddenText).toBeNull();
    });

    it('should count only the objects that switching the filter off would draw', () => {
      // The quasar is hidden twice over: Quasars is off as well.
      const faintQuasar = galaxy('Quasar 1', { type: 'QSO', isDetected: false });

      expect(summarise([seen, faintA, faintQuasar]).hiddenCount).toBe(1);
      expect(summarise([seen, faintA, faintQuasar], { showQuasars: true }).hiddenCount).toBe(2);
    });

    it('should shrink the count when "Named objects only" also hides them', () => {
      const namedFaint = galaxy('UGC 2826', { isDetected: false });

      const summary = summarise([seen, faintA, namedFaint], { onlyNamed: true });

      expect(summary.hiddenCount).toBe(1);
    });
  });

  describe('farthest object', () => {
    it('should name the farthest object with its kind and distance in full words', () => {
      const summary = summarise([
        galaxy('IC 342', { distanceLy: 10_700_000, distanceMethod: 'standard-candle' }),
        galaxy('PGC 13693', { distanceLy: 9_000_000, distanceMethod: 'redshift' }),
      ]);

      expect(summary.farthest).toEqual({
        id: 'IC 342',
        text: 'Farthest: IC 342, a galaxy 10.7 million light-years away.',
      });
    });

    it('should say "about" for an estimated distance', () => {
      const summary = summarise([
        galaxy('2MASX J14030580+5414503', {
          distanceLy: 2_100_000_000,
          distanceMethod: 'photometric-redshift',
        }),
      ]);

      expect(summary.farthest?.text).toBe(
        'Farthest: 2MASX J14030580+5414503, a galaxy about 2.1 billion light-years away.',
      );
    });

    it('should keep the full name of a coordinate-style survey designation', () => {
      const summary = summarise([galaxy('WISEA J140305.80+541450.3', { distanceLy: 500_000_000 })]);

      expect(summary.farthest?.text).toContain('WISEA J140305.80+541450.3');
    });

    it('should use the name the user gave the object', () => {
      const summary = summarise([
        galaxy('PGC 1', { distanceLy: 500_000_000, style: { customLabel: 'My galaxy' } }),
      ]);

      expect(summary.farthest?.text).toBe(
        'Farthest: My galaxy, a galaxy 500 million light-years away.',
      );
    });

    it('should give no headline when no object has a distance', () => {
      expect(summarise([galaxy('PGC 1'), galaxy('PGC 2')]).farthest).toBeNull();
    });

    it('should word each kind with its article', () => {
      const kinds: readonly [type: string, phrase: string][] = [
        ['G', 'a galaxy'],
        ['OCl', 'an open cluster'],
        ['GCl', 'a globular cluster'],
        ['PN', 'a planetary nebula'],
        ['HII', 'a nebula'],
        ['GClus', 'a galaxy cluster'],
      ];
      for (const [type, phrase] of kinds) {
        const summary = summarise([galaxy('Object 1', { type, distanceLy: 5200 })]);
        expect(summary.farthest?.text)
          .withContext(type)
          .toBe(`Farthest: Object 1, ${phrase} 5,200 light-years away.`);
      }
    });

    describe('stars', () => {
      const fieldStar = galaxy('Gaia DR3 493270091937414784', {
        type: 'Star',
        catalog: 'Gaia',
        magnitude: 13.4,
        distanceLy: 9430,
        distanceMethod: 'parallax',
      });
      const hdStar = galaxy('HD 23662', {
        type: 'Star',
        catalog: 'HIP',
        magnitude: 6.3,
        distanceLy: 822,
        distanceMethod: 'parallax',
      });
      const namedStar = galaxy('Vega', {
        type: 'Star',
        name: '* alf Lyr',
        commonName: 'Vega',
        magnitude: 0,
        distanceLy: 25,
        distanceMethod: 'parallax',
      });

      it('should never name an anonymous field star, however far it is', () => {
        expect(summarise([fieldStar]).farthest).toBeNull();
        expect(summarise([fieldStar, hdStar]).farthest?.id).toBe('HD 23662');
      });

      it('should name an HD star', () => {
        expect(summarise([hdStar]).farthest).toEqual({
          id: 'HD 23662',
          text: 'Farthest: HD 23662, a star 822 light-years away.',
        });
      });

      it('should name a star with a proper name', () => {
        expect(summarise([namedStar]).farthest).toEqual({
          id: 'Vega',
          text: 'Farthest: Vega, a star 25 light-years away.',
        });
      });

      it('should prefer a farther deep-sky object over any star', () => {
        const summary = summarise([
          fieldStar,
          hdStar,
          galaxy('Sh2-155', { type: 'HII', catalog: 'Sh2', distanceLy: 2740 }),
        ]);

        expect(summary.farthest?.text).toBe('Farthest: Sh2-155, a nebula 2,740 light-years away.');
      });
    });

    it('should skip an object the server looked for and did not find', () => {
      const summary = summarise([
        galaxy('PGC 1', { distanceLy: 900_000_000, isDetected: false }),
        galaxy('PGC 2', { distanceLy: 40_000_000, isDetected: true }),
      ]);

      expect(summary.farthest?.id).toBe('PGC 2');
    });

    it('should count an object the server did not measure', () => {
      const summary = summarise([
        galaxy('M 81', { distanceLy: 11_800_000 }),
        galaxy('PGC 2', { distanceLy: 4_000_000, isDetected: true }),
      ]);

      expect(summary.farthest?.id).toBe('M 81');
    });

    it('should name a quasar only when the server found it in the picture', () => {
      const nearGalaxy = galaxy('PGC 2', { distanceLy: 40_000_000, isDetected: true });
      const quasar = (isDetected: boolean | undefined): ImageAnnotation =>
        galaxy('Quasar 1', { type: 'QSO', distanceLy: 9_200_000_000, distanceMethod: 'redshift', isDetected });

      expect(summarise([nearGalaxy, quasar(undefined)]).farthest?.id).toBe('PGC 2');
      expect(summarise([nearGalaxy, quasar(false)]).farthest?.id).toBe('PGC 2');
      expect(summarise([nearGalaxy, quasar(true)]).farthest).toEqual({
        id: 'Quasar 1',
        text: 'Farthest: Quasar 1, a quasar 9.2 billion light-years away.',
      });
    });

    it('should name the farthest object even while a toggle keeps it off the map', () => {
      const quasar = galaxy('Quasar 1', { type: 'QSO', distanceLy: 9_200_000_000, isDetected: true });

      const summary = summarise([galaxy('PGC 2', { distanceLy: 40_000_000 }), quasar]);

      expect(summary.shownCount).toBe(1);
      expect(summary.farthest?.id).toBe('Quasar 1');
    });

    it('should skip custom circles and objects of an unrecognised type', () => {
      const summary = summarise([
        { ...circle('custom-1'), distanceLy: 9e12 },
        galaxy('Odd 1', { type: 'X', distanceLy: 8e12 }),
        galaxy('PGC 2', { distanceLy: 40_000_000 }),
      ]);

      expect(summary.farthest?.id).toBe('PGC 2');
    });

    it('should skip a distance that is zero or not a number', () => {
      const summary = summarise([
        galaxy('PGC 1', { distanceLy: 0 }),
        galaxy('PGC 2', { distanceLy: Number.NaN }),
        galaxy('PGC 3', { distanceLy: 40_000_000 }),
      ]);

      expect(summary.farthest?.id).toBe('PGC 3');
    });

    it('should keep the first of two objects at the same distance', () => {
      const summary = summarise([
        galaxy('PGC 1', { distanceLy: 40_000_000 }),
        galaxy('PGC 2', { distanceLy: 40_000_000 }),
      ]);

      expect(summary.farthest?.id).toBe('PGC 1');
    });

    it('should not read placeholders out of an object name', () => {
      const summary = summarise([galaxy('{distance} $& {kind}', { distanceLy: 40_000_000 })]);

      expect(summary.farthest?.text).toBe(
        'Farthest: {distance} $& {kind}, a galaxy 40 million light-years away.',
      );
    });
  });

  describe('faint-object check', () => {
    const NOTICE =
      'The faint-object check did not run for this picture, so nothing is hidden for being too faint.';

    it('should say nothing when the check ran', () => {
      expect(summarise([galaxy('PGC 1')]).checkNotice).toBeNull();
    });

    const notRun: readonly MeasurementSummary['status'][] = ['skipped', 'failed', 'timeout', 'disabled'];
    for (const status of notRun) {
      it(`should say the check did not run when its status is "${status}"`, () => {
        const summary = summarise([galaxy('PGC 1')], {}, { status, durationMs: 0, measured: 0, confirmed: 0 });
        expect(summary.checkNotice).toBe(NOTICE);
      });
    }

    it('should say the check did not run when an older server sends no summary', () => {
      const summary = buildPictureSummary({
        annotations: [galaxy('PGC 1')],
        filters: DEFAULT_FILTERS,
        measurement: undefined,
      });

      expect(summary?.checkNotice).toBe(NOTICE);
      expect(summary?.hiddenText).toBeNull();
    });
  });
});
