import type { AnnotationFact, AnnotationFactId } from '../models/annotation-fact.model';
import type { AnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import { buildAnnotationFacts } from './annotation-facts.util';
import { classifyAnnotationKind } from './annotation-kind.util';

/** A catalogue galaxy with the given fields. No magnitude and no distance unless given. */
function makeAnnotation(overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: 'PGC 50063',
    name: 'PGC 50063',
    visible: true,
    source: 'local',
    type: 'G',
    ...overrides,
  };
}

/** The facts of an annotation, classified as the app classifies it. */
function factsOf(annotation: ImageAnnotation): AnnotationFact[] {
  return buildAnnotationFacts(annotation, classifyAnnotationKind(annotation));
}

/** One fact of an annotation, or undefined when the row is not shown. */
function fact(annotation: ImageAnnotation, id: AnnotationFactId): AnnotationFact | undefined {
  return factsOf(annotation).find((candidate) => candidate.id === id);
}

/** Object-type code that classifies as each kind. */
const TYPE_OF_KIND: Readonly<Record<AnnotationKind, string>> = {
  galaxy: 'G',
  'open-cluster': 'OCl',
  'globular-cluster': 'GCl',
  'planetary-nebula': 'PN',
  nebula: 'HII',
  quasar: 'QSO',
  star: 'Star',
  'galaxy-cluster': 'GClus',
  'supernova-remnant': 'SNR',
  other: 'X',
};

describe('buildAnnotationFacts', () => {
  it('should give a custom circle no facts', () => {
    const circle = makeAnnotation({ source: 'custom', type: undefined, magnitude: 5 });
    expect(factsOf(circle)).toEqual([]);
  });

  it('should always list Magnitude then Distance for a catalogue object', () => {
    expect(factsOf(makeAnnotation()).map((row) => [row.id, row.label])).toEqual([
      ['magnitude', 'Magnitude'],
      ['distance', 'Distance'],
    ]);
  });

  it('should list every fact in a fixed order when all are known', () => {
    const galaxy = makeAnnotation({
      magnitude: 14.2,
      magnitudeBand: 'B',
      distanceLy: 23_100_000,
      distanceMethod: 'redshift',
      sizeArcmin: 2.19,
      morphType: 'SABc',
      redshift: 0.0123,
      isDetected: true,
    });

    expect(factsOf(galaxy)).toEqual([
      { id: 'magnitude', label: 'Magnitude', value: '14.2 (B band)' },
      {
        id: 'distance',
        label: 'Distance',
        value: '23.1 million light-years',
        note: 'from its redshift',
      },
      { id: 'size', label: 'Size', value: '2.2 arcminutes' },
      { id: 'morphology', label: 'Morphology', value: 'SABc' },
      { id: 'redshift', label: 'Redshift', value: 'z = 0.0123' },
      { id: 'detection', label: 'In your picture', value: 'Detected' },
    ]);
  });

  describe('magnitude', () => {
    it('should show the magnitude with its band', () => {
      expect(fact(makeAnnotation({ magnitude: 14.2, magnitudeBand: 'B' }), 'magnitude')?.value).toBe(
        '14.2 (B band)',
      );
      expect(
        fact(makeAnnotation({ magnitude: 8.334799, magnitudeBand: 'G' }), 'magnitude')?.value,
      ).toBe('8.3 (G band)');
      expect(
        fact(makeAnnotation({ magnitude: 12.6, magnitudeBand: 'W1' }), 'magnitude')?.value,
      ).toBe('12.6 (W1 band)');
    });

    it('should show the magnitude alone when its band is unknown', () => {
      expect(fact(makeAnnotation({ magnitude: 9.68 }), 'magnitude')?.value).toBe('9.7');
    });

    it('should say what the Abell cluster magnitude measures instead of calling it a band', () => {
      const cluster = makeAnnotation({ type: 'GClus', magnitude: 17.2, magnitudeBand: 'm10' });
      expect(fact(cluster, 'magnitude')?.value).toBe('17.2 (tenth brightest galaxy)');
    });

    it('should give no reason when the magnitude is known', () => {
      expect(fact(makeAnnotation({ magnitude: 9.68 }), 'magnitude')?.reason).toBeUndefined();
    });

    it('should keep a magnitude of zero', () => {
      expect(fact(makeAnnotation({ type: 'Star', magnitude: 0, magnitudeBand: 'V' }), 'magnitude')?.value).toBe(
        '0.0 (V band)',
      );
    });

    const reasons: readonly [AnnotationKind, string][] = [
      ['nebula', 'Nebulae are spread out, so catalogues give no single brightness.'],
      ['open-cluster', 'The cluster catalogue lists no total brightness.'],
      ['galaxy', 'No brightness is listed for this object.'],
      ['quasar', 'No brightness is listed for this object.'],
      ['star', 'No brightness is listed for this object.'],
      ['planetary-nebula', 'No brightness is listed for this object.'],
      ['globular-cluster', 'No brightness is listed for this object.'],
      ['galaxy-cluster', 'No brightness is listed for this object.'],
      ['other', 'No brightness is listed for this object.'],
    ];

    for (const [kind, reason] of reasons) {
      it(`should read "Not available" with its reason for a ${kind} without a magnitude`, () => {
        const row = fact(makeAnnotation({ type: TYPE_OF_KIND[kind] }), 'magnitude');
        expect(row?.value).toBe('Not available');
        expect(row?.reason).toBe(reason);
      });
    }
  });

  describe('distance', () => {
    it('should show a measured distance in full words, followed by how it is known', () => {
      const cases: readonly [Partial<ImageAnnotation>, string, string][] = [
        [{ distanceLy: 2540, distanceMethod: 'parallax' }, '2,540 light-years', 'from its parallax'],
        [
          { distanceLy: 23_100_000, distanceMethod: 'redshift' },
          '23.1 million light-years',
          'from its redshift',
        ],
        [
          { distanceLy: 10_700_000, distanceMethod: 'standard-candle' },
          '10.7 million light-years',
          'measured directly',
        ],
        [
          { distanceLy: 5200, distanceMethod: 'literature' },
          '5,200 light-years',
          'from published measurements',
        ],
      ];
      for (const [overrides, value, note] of cases) {
        const row = fact(makeAnnotation(overrides), 'distance');
        expect(row?.value).withContext(note).toBe(value);
        expect(row?.note).withContext(note).toBe(note);
        expect(row?.reason).withContext(note).toBeUndefined();
      }
    });

    it('should prefix an estimated distance with "about"', () => {
      const fromColours = fact(
        makeAnnotation({ distanceLy: 2_100_000_000, distanceMethod: 'photometric-redshift' }),
        'distance',
      );
      expect(fromColours?.value).toBe('about 2.1 billion light-years');
      expect(fromColours?.note).toBe('estimated from its colours');

      const rough = fact(
        makeAnnotation({ distanceLy: 900_000_000, distanceMethod: 'estimated' }),
        'distance',
      );
      expect(rough?.value).toBe('about 900 million light-years');
      expect(rough?.note).toBe('estimated');
    });

    it('should show a distance with no recorded method on its own', () => {
      const row = fact(makeAnnotation({ distanceLy: 2_100_000_000 }), 'distance');
      expect(row?.value).toBe('2.1 billion light-years');
      expect(row?.note).toBeUndefined();
    });

    const reasons: readonly [AnnotationKind, string][] = [
      ['star', 'Gaia could not measure a parallax for this star.'],
      ['nebula', 'No distance has been measured for this nebula.'],
      ['galaxy', 'No redshift has been measured for this galaxy.'],
      ['quasar', 'No redshift has been measured for this quasar.'],
      ['open-cluster', 'No distance is listed for this object.'],
      ['globular-cluster', 'No distance is listed for this object.'],
      ['planetary-nebula', 'No distance is listed for this object.'],
      ['galaxy-cluster', 'No distance is listed for this object.'],
      ['other', 'No distance is listed for this object.'],
    ];

    for (const [kind, reason] of reasons) {
      it(`should read "Not measured" with its reason for a ${kind} without a distance`, () => {
        const row = fact(makeAnnotation({ type: TYPE_OF_KIND[kind] }), 'distance');
        expect(row?.value).toBe('Not measured');
        expect(row?.reason).toBe(reason);
        expect(row?.note).toBeUndefined();
      });
    }

    it('should read "Not measured" when a method arrives without a distance', () => {
      const row = fact(makeAnnotation({ distanceMethod: 'redshift' }), 'distance');
      expect(row?.value).toBe('Not measured');
      expect(row?.note).toBeUndefined();
    });
  });

  describe('size, morphology and redshift', () => {
    it('should leave the three rows out when the catalogue gives none of them', () => {
      const ids = factsOf(makeAnnotation({ magnitude: 9 })).map((row) => row.id);
      expect(ids).toEqual(['magnitude', 'distance']);
    });

    it('should show the size in arcminutes', () => {
      expect(fact(makeAnnotation({ sizeArcmin: 19.77 }), 'size')?.value).toBe('19.8 arcminutes');
      expect(fact(makeAnnotation({ sizeArcmin: 2.1877 }), 'size')?.value).toBe('2.2 arcminutes');
      expect(fact(makeAnnotation({ sizeArcmin: 190 }), 'size')?.value).toBe('190 arcminutes');
    });

    it('should keep two significant figures for a size below one arcminute', () => {
      expect(fact(makeAnnotation({ sizeArcmin: 0.7762 }), 'size')?.value).toBe('0.78 arcminutes');
      expect(fact(makeAnnotation({ sizeArcmin: 0.0457 }), 'size')?.value).toBe('0.046 arcminutes');
    });

    it('should use the singular for a size of one arcminute', () => {
      expect(fact(makeAnnotation({ sizeArcmin: 1.004 }), 'size')?.value).toBe('1 arcminute');
    });

    it('should leave the size row out for a size of zero', () => {
      expect(fact(makeAnnotation({ sizeArcmin: 0 }), 'size')).toBeUndefined();
    });

    it('should show the morphology as the catalogue writes it', () => {
      expect(fact(makeAnnotation({ morphType: 'SABc' }), 'morphology')?.value).toBe('SABc');
      expect(fact(makeAnnotation({ morphType: 'S0-a' }), 'morphology')?.value).toBe('S0-a');
    });

    it('should show the redshift as "z = value"', () => {
      expect(fact(makeAnnotation({ redshift: 0.0123 }), 'redshift')?.value).toBe('z = 0.0123');
      expect(fact(makeAnnotation({ redshift: 2.1 }), 'redshift')?.value).toBe('z = 2.1');
      expect(fact(makeAnnotation({ redshift: 0.123456 }), 'redshift')?.value).toBe('z = 0.1235');
    });

    it('should keep a very small or negative redshift readable', () => {
      expect(fact(makeAnnotation({ redshift: 0.0001034 }), 'redshift')?.value).toBe('z = 0.0001');
      expect(fact(makeAnnotation({ redshift: 0.00008 }), 'redshift')?.value).toBe('z = 0.00008');
      expect(fact(makeAnnotation({ redshift: -0.001 }), 'redshift')?.value).toBe('z = -0.001');
      expect(fact(makeAnnotation({ redshift: 0 }), 'redshift')?.value).toBe('z = 0');
    });
  });

  describe('in your picture', () => {
    it('should read "Detected" for an object the server found', () => {
      expect(fact(makeAnnotation({ isDetected: true }), 'detection')?.value).toBe('Detected');
    });

    it('should read "Not detected" for an object the server looked for and did not find', () => {
      expect(fact(makeAnnotation({ isDetected: false }), 'detection')?.value).toBe('Not detected');
    });

    it('should leave the row out for an object the server did not measure', () => {
      expect(fact(makeAnnotation(), 'detection')).toBeUndefined();
    });
  });
});
