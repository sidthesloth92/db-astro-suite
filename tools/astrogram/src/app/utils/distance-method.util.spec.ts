import type { DistanceMethod } from '../models/annotation.models';
import { isEstimatedDistance, parseDistanceMethod } from './distance-method.util';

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
