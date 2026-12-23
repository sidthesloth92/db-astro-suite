import { shortenCoordinateDesignation } from './survey-designation.util';

describe('shortenCoordinateDesignation', () => {
  const shortened: readonly [full: string, short: string][] = [
    ['2MASX J14030580+5414503', '2MASX J1403+5414'],
    ['2MASS J09553318+6903549', '2MASS J0955+6903'],
    ['WISEA J140305.80+541450.3', 'WISEA J1403+5414'],
    ['SDSS J140305.80+541450.3', 'SDSS J1403+5414'],
    ['GALEXASC J140305.80+541450.3', 'GALEXASC J1403+5414'],
  ];

  for (const [full, short] of shortened) {
    it(`should shorten "${full}" to "${short}"`, () => {
      expect(shortenCoordinateDesignation(full)).toBe(short);
    });
  }

  it('should keep the sign of a southern declination', () => {
    expect(shortenCoordinateDesignation('2MASX J03174545-4114285')).toBe('2MASX J0317-4114');
    expect(shortenCoordinateDesignation('WISEA J031745.45-411428.5')).toBe('WISEA J0317-4114');
  });

  it('should shorten a designation of a survey it has never heard of', () => {
    expect(shortenCoordinateDesignation('NVSS J140305+541450')).toBe('NVSS J1403+5414');
  });

  it('should shorten a designation written without a space before the J', () => {
    expect(shortenCoordinateDesignation('2MASXJ14030580+5414503')).toBe('2MASX J1403+5414');
  });

  it('should ignore surrounding whitespace', () => {
    expect(shortenCoordinateDesignation('  2MASX J14030580+5414503 ')).toBe('2MASX J1403+5414');
  });

  it('should leave catalogue-number names untouched', () => {
    for (const name of ['PGC 50063', 'UGC 2826', 'NGC 3031', 'M 81', 'IC 342', 'ESO 137-001']) {
      expect(shortenCoordinateDesignation(name)).withContext(name).toBe(name);
    }
  });

  it('should leave common names and star designations untouched', () => {
    for (const name of ['Pinwheel Galaxy', 'Vega', 'HD 46105', 'Gaia DR3 493606886093407616']) {
      expect(shortenCoordinateDesignation(name)).withContext(name).toBe(name);
    }
  });

  it('should leave a designation that is already short untouched', () => {
    expect(shortenCoordinateDesignation('2MASX J1403+5414')).toBe('2MASX J1403+5414');
    expect(shortenCoordinateDesignation('PSR J0437-4715')).toBe('PSR J0437-4715');
  });

  it('should leave a bracketed survey designation untouched', () => {
    expect(shortenCoordinateDesignation('[ZBF2015] NGC6207 41')).toBe('[ZBF2015] NGC6207 41');
  });

  it('should leave an empty name untouched', () => {
    expect(shortenCoordinateDesignation('')).toBe('');
  });
});
