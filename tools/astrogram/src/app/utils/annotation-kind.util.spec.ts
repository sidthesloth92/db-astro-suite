import type { AnnotationKind, ColoredAnnotationKind } from '../models/annotation-kind.model';
import type { ImageAnnotation } from '../models/annotation.models';
import {
  ANNOTATION_KIND_LABELS,
  GALAXY_CLUSTER_TYPES,
  GALAXY_TYPES,
  GLOBULAR_CLUSTER_TYPES,
  NEBULA_TYPES,
  OPEN_CLUSTER_TYPES,
  PLANETARY_NEBULA_TYPES,
  QUASAR_TYPES,
  STAR_TYPES,
  SUPERNOVA_REMNANT_TYPES,
} from './annotation-kind.constants';
import { buildKindStyles, classifyAnnotationKind } from './annotation-kind.util';

/** A catalogue annotation with the given object-type code. */
function withType(type: string | undefined, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: 'X',
    visible: true,
    source: 'local',
    type,
    ...extra,
  };
}

describe('classifyAnnotationKind', () => {
  const cases: readonly [string, AnnotationKind][] = [
    ['Star', 'star'],
    ['**', 'star'],
    ['V*', 'star'],
    ['G', 'galaxy'],
    ['GPair', 'galaxy'],
    ['Sy1', 'galaxy'],
    ['OCl', 'open-cluster'],
    ['Cl+N', 'open-cluster'],
    ['GCl', 'globular-cluster'],
    ['PN', 'planetary-nebula'],
    ['HII', 'nebula'],
    ['SNR', 'supernova-remnant'],
    ['DarkNeb', 'nebula'],
    ['QSO', 'quasar'],
    ['AGN', 'quasar'],
    ['GClus', 'galaxy-cluster'],
    ['ClG', 'galaxy-cluster'],
  ];

  for (const [type, kind] of cases) {
    it(`should classify type "${type}" as ${kind}`, () => {
      expect(classifyAnnotationKind(withType(type))).toBe(kind);
    });
  }

  describe('type codes of the newer catalogues', () => {
    const newCatalogueCases: readonly [catalog: string, type: string, kind: AnnotationKind][] = [
      ['GLADE', 'G', 'galaxy'],
      ['HCG', 'GGroup', 'galaxy'],
      ['Arp', 'GPair', 'galaxy'],
      ['SNR', 'SNR', 'supernova-remnant'],
      ['vdB', 'RfN', 'nebula'],
      ['PN', 'PN', 'planetary-nebula'],
    ];

    for (const [catalog, type, kind] of newCatalogueCases) {
      it(`should classify a ${catalog} object of type "${type}" as ${kind}`, () => {
        expect(classifyAnnotationKind(withType(type, { catalog }))).toBe(kind);
      });
    }
  });

  it('should ignore the letter case of the type code', () => {
    expect(classifyAnnotationKind(withType('qso'))).toBe('quasar');
    expect(classifyAnnotationKind(withType('pn'))).toBe('planetary-nebula');
  });

  it('should classify an unrecognised type code as other', () => {
    expect(classifyAnnotationKind(withType('X'))).toBe('other');
    expect(classifyAnnotationKind(withType('IR'))).toBe('other');
  });

  it('should classify an object without a type code as other', () => {
    expect(classifyAnnotationKind(withType(undefined))).toBe('other');
    expect(classifyAnnotationKind(withType(''))).toBe('other');
  });

  it('should classify a custom circle as other whatever its type code says', () => {
    expect(classifyAnnotationKind(withType(undefined, { source: 'custom' }))).toBe('other');
    expect(classifyAnnotationKind(withType('G', { source: 'custom' }))).toBe('other');
  });

  it('should classify SIMBAD and local objects alike', () => {
    expect(classifyAnnotationKind(withType('G', { source: 'simbad' }))).toBe('galaxy');
    expect(classifyAnnotationKind(withType('G', { source: undefined }))).toBe('galaxy');
  });
});

describe('annotation kind type sets', () => {
  const sets: readonly [ColoredAnnotationKind, ReadonlySet<string>][] = [
    ['star', STAR_TYPES],
    ['galaxy', GALAXY_TYPES],
    ['open-cluster', OPEN_CLUSTER_TYPES],
    ['globular-cluster', GLOBULAR_CLUSTER_TYPES],
    ['planetary-nebula', PLANETARY_NEBULA_TYPES],
    ['nebula', NEBULA_TYPES],
    ['supernova-remnant', SUPERNOVA_REMNANT_TYPES],
    ['quasar', QUASAR_TYPES],
    ['galaxy-cluster', GALAXY_CLUSTER_TYPES],
  ];

  it('should give every type code exactly one kind, so a filter and a colour never disagree', () => {
    const owners = new Map<string, ColoredAnnotationKind[]>();
    for (const [kind, types] of sets) {
      for (const type of types) {
        owners.set(type, [...(owners.get(type) ?? []), kind]);
      }
    }
    const shared = [...owners].filter(([, kinds]) => kinds.length > 1);
    expect(shared).toEqual([]);
  });

  it('should classify every code of a set as the kind of that set', () => {
    for (const [kind, types] of sets) {
      for (const type of types) {
        expect(classifyAnnotationKind(withType(type))).withContext(type).toBe(kind);
      }
    }
  });

  it('should hold only uppercase codes, since types are uppercased before lookup', () => {
    for (const [, types] of sets) {
      for (const type of types) {
        expect(type).toBe(type.toUpperCase());
      }
    }
  });
});

describe('ANNOTATION_KIND_LABELS', () => {
  it('should name galaxies for the legend and the apply-to-all action', () => {
    expect(ANNOTATION_KIND_LABELS.galaxy).toEqual({ singular: 'Galaxy', plural: 'galaxies' });
  });

  it('should give every kind a singular and a plural name', () => {
    for (const label of Object.values(ANNOTATION_KIND_LABELS)) {
      expect(label.singular.length).toBeGreaterThan(0);
      expect(label.plural.length).toBeGreaterThan(0);
    }
  });
});

describe('buildKindStyles', () => {
  it('should build an entry for each of the nine coloured kinds', () => {
    const styles = buildKindStyles((kind) => ({ color: `ring-${kind}`, labelColor: `text-${kind}` }));
    expect(Object.keys(styles).sort()).toEqual(
      [
        'galaxy',
        'galaxy-cluster',
        'globular-cluster',
        'nebula',
        'open-cluster',
        'planetary-nebula',
        'quasar',
        'star',
        'supernova-remnant',
      ].sort(),
    );
    expect(styles.nebula).toEqual({ color: 'ring-nebula', labelColor: 'text-nebula' });
    expect(styles['planetary-nebula']).toEqual({
      color: 'ring-planetary-nebula',
      labelColor: 'text-planetary-nebula',
    });
  });
});
