import { formatLightYears, formatLightYearsLong } from './format-distance.util';

describe('formatLightYears', () => {
  it('formats sub-thousand distances in light-years', () => {
    expect(formatLightYears(434.9)).toBe('435 ly');
    expect(formatLightYears(1)).toBe('1 ly');
  });

  it('shows thousands as full, comma-grouped light-years (3 sig figs)', () => {
    expect(formatLightYears(2500)).toBe('2,500 ly');
    expect(formatLightYears(22_831)).toBe('22,800 ly'); // M 13
    expect(formatLightYears(160_341)).toBe('160,000 ly');
  });

  it('scales millions to Mly', () => {
    expect(formatLightYears(11_500_000)).toBe('11.5 Mly');
    expect(formatLightYears(12_000_000)).toBe('12 Mly');
  });

  it('scales billions to Bly', () => {
    expect(formatLightYears(2_100_000_000)).toBe('2.1 Bly');
  });

  it('returns an empty string for missing or non-positive values', () => {
    expect(formatLightYears(null)).toBe('');
    expect(formatLightYears(undefined)).toBe('');
    expect(formatLightYears(0)).toBe('');
    expect(formatLightYears(-5)).toBe('');
    expect(formatLightYears(Number.NaN)).toBe('');
  });
});

describe('formatLightYearsLong', () => {
  it('should spell out distances below a million light-years, comma-grouped to 3 significant figures', () => {
    expect(formatLightYearsLong(2540)).toBe('2,540 light-years');
    expect(formatLightYearsLong(434.9)).toBe('435 light-years');
    expect(formatLightYearsLong(22_831)).toBe('22,800 light-years');
    expect(formatLightYearsLong(160_341)).toBe('160,000 light-years');
  });

  it('should spell out millions of light-years to one decimal place', () => {
    expect(formatLightYearsLong(23_100_000)).toBe('23.1 million light-years');
    expect(formatLightYearsLong(10_697_916.8)).toBe('10.7 million light-years');
    expect(formatLightYearsLong(12_000_000)).toBe('12 million light-years');
  });

  it('should spell out billions of light-years to one decimal place', () => {
    expect(formatLightYearsLong(2_100_000_000)).toBe('2.1 billion light-years');
    expect(formatLightYearsLong(12_940_000_000)).toBe('12.9 billion light-years');
  });

  it('should pick the unit after rounding, so a value never overflows its unit', () => {
    expect(formatLightYearsLong(999_999)).toBe('1 million light-years');
    expect(formatLightYearsLong(999_960_000)).toBe('1 billion light-years');
  });

  it('should use the singular for exactly one light-year', () => {
    expect(formatLightYearsLong(1)).toBe('1 light-year');
  });

  it('should return an empty string for missing or non-positive values', () => {
    expect(formatLightYearsLong(null)).toBe('');
    expect(formatLightYearsLong(undefined)).toBe('');
    expect(formatLightYearsLong(0)).toBe('');
    expect(formatLightYearsLong(-5)).toBe('');
    expect(formatLightYearsLong(Number.NaN)).toBe('');
    expect(formatLightYearsLong(Number.POSITIVE_INFINITY)).toBe('');
  });
});
