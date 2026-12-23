import { ImageAnnotation } from '../models/annotation.models';
import { isNamedAnnotation } from './annotation-named.util';

/** Builds a minimal annotation with sensible defaults for the fields under test. */
function makeAnnotation(overrides: Partial<ImageAnnotation>): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: '',
    visible: true,
    ...overrides,
  };
}

describe('isNamedAnnotation', () => {
  describe('named objects (true)', () => {
    it('treats a Messier object with catalogue aliases as named', () => {
      const ann = makeAnnotation({
        name: 'M 81',
        label: 'M 81',
        catalog: 'M',
        aliases: [{ name: 'NGC 3031' }, { name: 'PGC 28630' }],
      });
      expect(isNamedAnnotation(ann)).toBe(true);
    });

    it('treats an NGC designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'NGC 3031', label: 'NGC 3031' }))).toBe(true);
    });

    it('treats an IC designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'IC 63', label: 'IC 63' }))).toBe(true);
    });

    it('treats a Sharpless designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'Sh2-155', label: 'Sh2-155' }))).toBe(true);
    });

    it('treats any object with a common name as named', () => {
      const ann = makeAnnotation({ name: 'PGC 12345', commonName: 'Orion Nebula' });
      expect(isNamedAnnotation(ann)).toBe(true);
    });

    it('treats an HD star as named', () => {
      expect(
        isNamedAnnotation(makeAnnotation({ name: 'HD 46105', catalog: 'HD', type: 'Star' })),
      ).toBe(true);
    });

    it('treats a UGC designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'UGC 2826', label: 'UGC 2826' }))).toBe(true);
    });

    it('treats an Arp designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'Arp 220', label: 'Arp 220' }))).toBe(true);
    });

    it('treats a Hickson compact group (HCG) designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'HCG 92', label: 'HCG 92' }))).toBe(true);
    });

    it('treats a van den Bergh (vdB) designation as named', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'vdB 152', label: 'vdB 152' }))).toBe(true);
    });

    it('treats a galaxy that leads with a UGC name and keeps its PGC number as an alias as named', () => {
      const ann = makeAnnotation({
        name: 'UGC 2826',
        label: 'UGC 2826',
        catalog: 'PGC',
        aliases: [{ name: 'UGC 2826' }, { name: 'PGC 13693' }],
      });
      expect(isNamedAnnotation(ann)).toBe(true);
    });

    it('recognises a named designation that appears only in the aliases', () => {
      const ann = makeAnnotation({
        name: 'PGC 28630',
        label: 'PGC 28630',
        aliases: [{ name: 'NGC 3031' }],
      });
      expect(isNamedAnnotation(ann)).toBe(true);
    });
  });

  describe('un-named clutter (false)', () => {
    it('rejects an anonymous Gaia field star', () => {
      const ann = makeAnnotation({ name: 'Gaia DR3 1234567890', label: 'Gaia DR3 1234567890', type: 'Star' });
      expect(isNamedAnnotation(ann)).toBe(false);
    });

    it('rejects a standalone PGC galaxy with no catalogue alias or common name', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'PGC 28630', label: 'PGC 28630' }))).toBe(false);
    });

    it('rejects a bracketed survey designation', () => {
      const ann = makeAnnotation({ name: '[ZBF2015] NGC6207 41', label: '[ZBF2015] NGC6207 41' });
      expect(isNamedAnnotation(ann)).toBe(false);
    });

    it('rejects a 2MASS coordinate designation', () => {
      const ann = makeAnnotation({ name: '2MASS J09553318+6903549', label: '2MASS J09553318+6903549' });
      expect(isNamedAnnotation(ann)).toBe(false);
    });

    it('rejects a deep GLADE galaxy, which only has a coordinate-style name', () => {
      for (const name of ['2MASX J14030580+5414503', 'WISEA J140305.80+541450.3']) {
        const ann = makeAnnotation({ name, label: name, catalog: 'GLADE', type: 'G' });
        expect(isNamedAnnotation(ann)).withContext(name).toBe(false);
      }
    });

    it('rejects a galaxy that only has an ESO number', () => {
      const ann = makeAnnotation({ name: 'ESO 137-001', label: 'ESO 137-001', catalog: 'PGC' });
      expect(isNamedAnnotation(ann)).toBe(false);
    });

    it('rejects a galaxy that only has an MCG number', () => {
      const ann = makeAnnotation({
        name: 'MCG+09-23-028',
        label: 'MCG+09-23-028',
        aliases: [{ name: 'MCG+09-23-028' }, { name: 'PGC 50063' }],
      });
      expect(isNamedAnnotation(ann)).toBe(false);
    });

    it('rejects a UGCA dwarf, which is not in the UGC itself', () => {
      expect(isNamedAnnotation(makeAnnotation({ name: 'UGCA 86', label: 'UGCA 86' }))).toBe(false);
    });
  });
});
