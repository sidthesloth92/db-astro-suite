import type { DistanceMethod } from '../models/annotation.models';
import {
  describeDistance,
  describeDistanceMethod,
  isEstimatedDistance,
  parseDistanceMethod,
} from './distance-method.util';

describe('parseDistanceMethod', () => {
  const known: readonly DistanceMethod[] = [
    'parallax',
    'redshift',
    'standard-candle',
    'photometric-redshift',
    'literature',
    'estimated',
  ];

  for (const method of known) {
    it(`should keep the known method "${method}"`, () => {
      expect(parseDistanceMethod(method)).toBe(method);
    });
  }

  it('should treat a method the app does not know as a plain measured distance', () => {
    expect(parseDistanceMethod('tully-fisher')).toBeUndefined();
    expect(parseDistanceMethod('')).toBeUndefined();
  });

  it('should not mistake an inherited object key for a method', () => {
    expect(parseDistanceMethod('toString')).toBeUndefined();
    expect(parseDistanceMethod('constructor')).toBeUndefined();
  });

  it('should give undefined when the server sent no method', () => {
    expect(parseDistanceMethod(null)).toBeUndefined();
    expect(parseDistanceMethod(undefined)).toBeUndefined();
  });
});

describe('isEstimatedDistance', () => {
  it('should call a distance from colours or a rough model an estimate', () => {
    expect(isEstimatedDistance('photometric-redshift')).toBeTrue();
    expect(isEstimatedDistance('estimated')).toBeTrue();
  });

  it('should call every other method a measurement', () => {
    expect(isEstimatedDistance('parallax')).toBeFalse();
    expect(isEstimatedDistance('redshift')).toBeFalse();
    expect(isEstimatedDistance('standard-candle')).toBeFalse();
    expect(isEstimatedDistance('literature')).toBeFalse();
  });

  it('should call a distance with no recorded method a measurement', () => {
    expect(isEstimatedDistance(undefined)).toBeFalse();
  });
});

describe('describeDistance', () => {
  it('should give a measured distance in full words', () => {
    expect(describeDistance(23_100_000, 'redshift')).toBe('23.1 million light-years');
    expect(describeDistance(2540, 'parallax')).toBe('2,540 light-years');
    expect(describeDistance(11_500_000, 'standard-candle')).toBe('11.5 million light-years');
    expect(describeDistance(11_500_000, 'literature')).toBe('11.5 million light-years');
  });

  it('should prefix the two estimated methods with "about"', () => {
    expect(describeDistance(2_100_000_000, 'photometric-redshift')).toBe(
      'about 2.1 billion light-years',
    );
    expect(describeDistance(900_000_000, 'estimated')).toBe('about 900 million light-years');
  });

  it('should give a distance with no recorded method as a plain measured distance', () => {
    expect(describeDistance(2_100_000_000)).toBe('2.1 billion light-years');
    expect(describeDistance(2_100_000_000, undefined)).toBe('2.1 billion light-years');
  });

  it('should be empty for an unknown distance, whatever the method', () => {
    expect(describeDistance(undefined, 'estimated')).toBe('');
    expect(describeDistance(null, 'redshift')).toBe('');
    expect(describeDistance(0)).toBe('');
  });
});

describe('describeDistanceMethod', () => {
  const notes: readonly [DistanceMethod, string][] = [
    ['parallax', 'from its parallax'],
    ['redshift', 'from its redshift'],
    ['standard-candle', 'measured directly'],
    ['literature', 'from published measurements'],
    ['photometric-redshift', 'estimated from its colours'],
    ['estimated', 'estimated'],
  ];

  for (const [method, note] of notes) {
    it(`should word "${method}" as "${note}"`, () => {
      expect(describeDistanceMethod(method)).toBe(note);
    });
  }

  it('should be empty when no method is recorded', () => {
    expect(describeDistanceMethod(undefined)).toBe('');
  });
});
