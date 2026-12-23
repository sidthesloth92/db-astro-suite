import { buildAnnotationDataLine } from './annotation-data-line.util';

describe('buildAnnotationDataLine', () => {
  /** A galaxy 2.5 million light-years away, measured, at magnitude 3.44. */
  const GALAXY = { distanceLy: 2_500_000, distanceMethod: 'standard-candle', magnitude: 3.44 } as const;

  it('should give the distance first and then the magnitude, joined by a middle dot', () => {
    expect(buildAnnotationDataLine(GALAXY, true, true)).toEqual({
      distance: '2.5 Mly',
      magnitude: 'mag 3.4',
      magnitudeValue: '3.4',
      text: '2.5 Mly · mag 3.4',
    });
  });

  it('should mark an estimated distance with a ~', () => {
    const line = buildAnnotationDataLine(
      { distanceLy: 2_100_000_000, distanceMethod: 'photometric-redshift', magnitude: 14.2 },
      true,
      true,
    );

    expect(line?.distance).toBe('~2.1 Bly');
    expect(line?.text).toBe('~2.1 Bly · mag 14.2');
  });

  it('should give a measured distance without a mark, with or without a method', () => {
    expect(buildAnnotationDataLine({ distanceLy: 2540, distanceMethod: 'parallax' }, true, true)?.text).toBe(
      '2,540 ly',
    );
    expect(buildAnnotationDataLine({ distanceLy: 2540 }, true, true)?.text).toBe('2,540 ly');
  });

  it('should write the magnitude with one decimal after a "mag " prefix', () => {
    expect(buildAnnotationDataLine({ magnitude: 14.24 }, true, true)?.magnitude).toBe('mag 14.2');
    expect(buildAnnotationDataLine({ magnitude: 9 }, true, true)?.magnitude).toBe('mag 9.0');
    expect(buildAnnotationDataLine({ magnitude: -1.46 }, true, true)?.magnitude).toBe('mag -1.5');
  });

  it('should give the magnitude value alone too, for a stat that names it already', () => {
    expect(buildAnnotationDataLine({ magnitude: 14.24 }, true, true)?.magnitudeValue).toBe('14.2');
  });

  describe('a field that is switched off', () => {
    it('should leave the distance out, with no stray separator', () => {
      expect(buildAnnotationDataLine(GALAXY, false, true)).toEqual({
        distance: null,
        magnitude: 'mag 3.4',
        magnitudeValue: '3.4',
        text: 'mag 3.4',
      });
    });

    it('should leave the magnitude out, with no stray separator', () => {
      expect(buildAnnotationDataLine(GALAXY, true, false)).toEqual({
        distance: '2.5 Mly',
        magnitude: null,
        magnitudeValue: null,
        text: '2.5 Mly',
      });
    });

    it('should give no line at all when both are off', () => {
      expect(buildAnnotationDataLine(GALAXY, false, false)).toBeNull();
    });
  });

  describe('a field with no value', () => {
    it('should leave an unknown distance out', () => {
      expect(buildAnnotationDataLine({ magnitude: 3.44 }, true, true)).toEqual({
        distance: null,
        magnitude: 'mag 3.4',
        magnitudeValue: '3.4',
        text: 'mag 3.4',
      });
    });

    it('should leave an unknown magnitude out', () => {
      expect(buildAnnotationDataLine({ distanceLy: 2_500_000 }, true, true)).toEqual({
        distance: '2.5 Mly',
        magnitude: null,
        magnitudeValue: null,
        text: '2.5 Mly',
      });
    });

    it('should give no line when neither is known', () => {
      expect(buildAnnotationDataLine({}, true, true)).toBeNull();
    });

    it('should give no line when the only known field is the one switched off', () => {
      expect(buildAnnotationDataLine({ magnitude: 3.44 }, true, false)).toBeNull();
      expect(buildAnnotationDataLine({ distanceLy: 2_500_000 }, false, true)).toBeNull();
    });

    it('should treat a distance of zero or less, or one that is not a number, as unknown', () => {
      for (const distanceLy of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(buildAnnotationDataLine({ distanceLy }, true, true))
          .withContext(String(distanceLy))
          .toBeNull();
      }
    });

    it('should treat a magnitude that is not a finite number as unknown', () => {
      for (const magnitude of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(buildAnnotationDataLine({ magnitude }, true, true))
          .withContext(String(magnitude))
          .toBeNull();
        expect(buildAnnotationDataLine({ distanceLy: 2540, magnitude }, true, true)?.text)
          .withContext(String(magnitude))
          .toBe('2,540 ly');
      }
    });

    it('should keep a magnitude of zero, which is a real brightness', () => {
      expect(buildAnnotationDataLine({ magnitude: 0 }, true, true)).toEqual({
        distance: null,
        magnitude: 'mag 0.0',
        magnitudeValue: '0.0',
        text: 'mag 0.0',
      });
    });
  });
});
