import { formatDistanceSubline, formatMagnitudeSubline } from './annotation-subline.util';

describe('formatMagnitudeSubline', () => {
  it('should append the band to the magnitude when it is known', () => {
    expect(formatMagnitudeSubline(14.2, 'B')).toBe('14.2 B');
    expect(formatMagnitudeSubline(8.334799, 'G')).toBe('8.3 G');
    expect(formatMagnitudeSubline(12.61, 'W1')).toBe('12.6 W1');
    expect(formatMagnitudeSubline(17.2, 'm10')).toBe('17.2 m10');
  });

  it('should show the magnitude alone when the band is unknown', () => {
    expect(formatMagnitudeSubline(9.68)).toBe('9.7');
    expect(formatMagnitudeSubline(9.68, undefined)).toBe('9.7');
    expect(formatMagnitudeSubline(9.68, '')).toBe('9.7');
  });

  it('should always show one decimal place', () => {
    expect(formatMagnitudeSubline(7, 'V')).toBe('7.0 V');
    expect(formatMagnitudeSubline(0)).toBe('0.0');
  });

  it('should keep the sign of a very bright object', () => {
    expect(formatMagnitudeSubline(-1.46, 'V')).toBe('-1.5 V');
  });
});

describe('formatDistanceSubline', () => {
  it('should mark an estimated distance with a leading tilde', () => {
    expect(formatDistanceSubline(2_100_000_000, 'photometric-redshift')).toBe('~2.1 Bly');
    expect(formatDistanceSubline(23_100_000, 'estimated')).toBe('~23.1 Mly');
  });

  it('should show a measured distance without a mark', () => {
    expect(formatDistanceSubline(23_100_000, 'redshift')).toBe('23.1 Mly');
    expect(formatDistanceSubline(2540, 'parallax')).toBe('2,540 ly');
    expect(formatDistanceSubline(11_500_000, 'standard-candle')).toBe('11.5 Mly');
    expect(formatDistanceSubline(11_500_000, 'literature')).toBe('11.5 Mly');
  });

  it('should show a distance with no recorded method without a mark', () => {
    expect(formatDistanceSubline(24_135)).toBe('24,100 ly');
    expect(formatDistanceSubline(24_135, undefined)).toBe('24,100 ly');
  });

  it('should be empty for an unknown distance, whatever the method', () => {
    expect(formatDistanceSubline(undefined, 'estimated')).toBe('');
    expect(formatDistanceSubline(null, 'photometric-redshift')).toBe('');
    expect(formatDistanceSubline(0, 'estimated')).toBe('');
  });
});
