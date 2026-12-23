import type { AnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import { classifyAnnotationKind } from './annotation-kind.util';
import { resolveAnnotationSubtitle } from './annotation-subtitle.util';

/** A catalogue object with the given type code and fields. */
function object(type: string | undefined, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 40,
    label: 'Object',
    name: 'Object',
    visible: true,
    source: 'local',
    type,
    ...extra,
  };
}

/** The subtitle of an object, classified the way the map classifies it. */
function subtitleOf(annotation: ImageAnnotation): string | null {
  return resolveAnnotationSubtitle(annotation, classifyAnnotationKind(annotation));
}

/** The subtitle of a galaxy with the given morphology. */
function galaxySubtitle(morphType: string | undefined): string | null {
  return subtitleOf(object('G', { morphType }));
}

describe('resolveAnnotationSubtitle', () => {
  describe('a galaxy, by its morphology', () => {
    it('should call a galaxy whose morphology starts with S0 lenticular, barred or not', () => {
      for (const morph of ['S0', 'SB0', 'SA0', 'SAB0', 'S0-a', 'SB0-a', 'S0+']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Lenticular galaxy');
      }
    });

    it('should call a galaxy whose morphology starts with SB a barred spiral', () => {
      for (const morph of ['SB', 'SBb', 'SBc', 'SBab']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Barred spiral galaxy');
      }
    });

    it('should call a galaxy with any other S morphology a spiral', () => {
      for (const morph of ['S', 'Sb', 'Sc', 'SAb', 'SABc', 'Sd']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Spiral galaxy');
      }
    });

    it('should call a galaxy whose morphology starts with E elliptical', () => {
      for (const morph of ['E', 'E0', 'E3', 'E-S0']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Elliptical galaxy');
      }
    });

    it('should call a galaxy whose morphology starts with I irregular', () => {
      for (const morph of ['I', 'Im', 'IB', 'I0']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Irregular galaxy');
      }
    });

    it('should call a galaxy whose morphology starts with a lower-case d a dwarf', () => {
      for (const morph of ['dE', 'dSph', 'dIrr']) {
        expect(galaxySubtitle(morph)).withContext(morph).toBe('Dwarf galaxy');
      }
    });

    it('should ignore blanks around the morphology', () => {
      expect(galaxySubtitle('  SBc ')).toBe('Barred spiral galaxy');
    });

    it('should just say "Galaxy" when the morphology is missing or not recognised', () => {
      for (const morph of [undefined, '', '   ', '?', 'Pec', 'cD', 'sb']) {
        expect(galaxySubtitle(morph)).withContext(JSON.stringify(morph)).toBe('Galaxy');
      }
    });

    it('should describe a galaxy of any galaxy type code by its morphology', () => {
      expect(subtitleOf(object('Sy2', { morphType: 'SBb' }))).toBe('Barred spiral galaxy');
      expect(subtitleOf(object('LINER'))).toBe('Galaxy');
    });
  });

  describe('galaxies in company, by their type code', () => {
    it('should name a pair, a triplet and a group of galaxies', () => {
      expect(subtitleOf(object('GPair'))).toBe('Galaxy pair');
      expect(subtitleOf(object('GTrpl'))).toBe('Galaxy triplet');
      expect(subtitleOf(object('GGroup'))).toBe('Galaxy group');
    });

    it('should name them by the type code even when a morphology is given', () => {
      expect(subtitleOf(object('GPair', { morphType: 'SBc' }))).toBe('Galaxy pair');
    });
  });

  describe('every other object, by its type code', () => {
    const cases: readonly [type: string, subtitle: string][] = [
      ['HII', 'Emission nebula'],
      ['EmN', 'Emission nebula'],
      ['RfN', 'Reflection nebula'],
      ['RNe', 'Reflection nebula'],
      ['DNe', 'Dark nebula'],
      ['DarkNeb', 'Dark nebula'],
      ['Neb', 'Nebula'],
      ['Cl+N', 'Cluster with nebula'],
      ['PN', 'Planetary nebula'],
      ['SNR', 'Supernova remnant'],
      ['OCl', 'Open cluster'],
      ['OpC', 'Open cluster'],
      ['GCl', 'Globular cluster'],
      ['GlC', 'Globular cluster'],
      ['GClus', 'Galaxy cluster'],
      ['ClG', 'Galaxy cluster'],
      ['QSO', 'Quasar'],
      ['BLA', 'Blazar'],
      ['AGN', 'Active galaxy'],
    ];

    for (const [type, subtitle] of cases) {
      it(`should call an object of type "${type}" "${subtitle}"`, () => {
        expect(subtitleOf(object(type))).toBe(subtitle);
      });
    }

    it('should read the type code in any letter case', () => {
      expect(subtitleOf(object('hii'))).toBe('Emission nebula');
      expect(subtitleOf(object('pn'))).toBe('Planetary nebula');
      expect(subtitleOf(object('Qso'))).toBe('Quasar');
    });
  });

  describe('objects without words for their kind', () => {
    it('should have none for a star', () => {
      expect(subtitleOf(object('Star', { commonName: 'Vega' }))).toBeNull();
      expect(subtitleOf(object('**'))).toBeNull();
    });

    it('should have none for a custom circle, even one given a galaxy type', () => {
      expect(subtitleOf(object(undefined, { source: 'custom' }))).toBeNull();
      expect(subtitleOf(object('G', { source: 'custom', morphType: 'SBc' }))).toBeNull();
    });

    it('should have none for a type code it does not know, or a missing one', () => {
      const kinds: readonly AnnotationKind[] = ['other', 'nebula', 'open-cluster'];
      for (const kind of kinds) {
        expect(resolveAnnotationSubtitle(object('Other'), kind)).withContext(kind).toBeNull();
        expect(resolveAnnotationSubtitle(object(undefined), kind)).withContext(kind).toBeNull();
      }
    });

    it('should have none for a nebula type code that has no wording of its own', () => {
      expect(subtitleOf(object('HH'))).toBeNull();
    });
  });
});
