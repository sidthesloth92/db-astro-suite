import { formatDistanceSubline, formatMagnitudeSubline } from './annotation-subline.util';

describe('formatMagnitudeSubline', () => {
  it('should prefix the magnitude with "mag" and leave the band to the detail pane', () => {
    expect(formatMagnitudeSubline(14.2)).toBe('mag 14.2');
    expect(formatMagnitudeSubline(8.334799)).toBe('mag 8.3');
    expect(formatMagnitudeSubline(9.68)).toBe('mag 9.7');
  });

  it('should always show one decimal place', () => {
    expect(formatMagnitudeSubline(7)).toBe('mag 7.0');
    expect(formatMagnitudeSubline(0)).toBe('mag 0.0');
  });

  it('should keep the sign of a very bright object', () => {
    expect(formatMagnitudeSubline(-1.46)).toBe('mag -1.5');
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
