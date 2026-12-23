import type { ColoredAnnotationKind } from '../models/annotation-kind.model';
import { DEFAULT_GLOBAL_ANNOTATION_SETTINGS } from '../models/annotation-settings.models';
import type { StellarMapData } from '../models/card-data.model';
import { resolveAnnotationColor } from './annotation-color.util';
import { buildKindStyles } from './annotation-kind.util';

const GLOBAL_RING = '#010101';
const GLOBAL_TEXT = '#020202';

/** Kind colours that differ per kind and per field, so a wrong lookup shows. */
function ringOf(kind: ColoredAnnotationKind): string {
  return `ring:${kind}`;
}
function textOf(kind: ColoredAnnotationKind): string {
  return `text:${kind}`;
}

const source: Pick<StellarMapData, 'kindStyles' | 'globalAnnotationSettings'> = {
  kindStyles: buildKindStyles((kind) => ({ color: ringOf(kind), labelColor: textOf(kind) })),
  globalAnnotationSettings: {
    ...DEFAULT_GLOBAL_ANNOTATION_SETTINGS,
    color: GLOBAL_RING,
    labelColor: GLOBAL_TEXT,
  },
};

describe('resolveAnnotationColor', () => {
  it("should use the object's own colour before anything else", () => {
    const style = { color: '#aa0000', labelColor: '#00aa00' };
    expect(resolveAnnotationColor('color', style, 'galaxy', source)).toBe('#aa0000');
    expect(resolveAnnotationColor('labelColor', style, 'galaxy', source)).toBe('#00aa00');
  });

  it("should use the kind's colour when the object has none of its own", () => {
    expect(resolveAnnotationColor('color', undefined, 'galaxy', source)).toBe(ringOf('galaxy'));
    expect(resolveAnnotationColor('labelColor', undefined, 'galaxy', source)).toBe(
      textOf('galaxy'),
    );
    expect(resolveAnnotationColor('color', {}, 'planetary-nebula', source)).toBe(
      ringOf('planetary-nebula'),
    );
  });

  it('should resolve the ring and the label independently', () => {
    const ringOnly = { color: '#aa0000' };
    expect(resolveAnnotationColor('color', ringOnly, 'nebula', source)).toBe('#aa0000');
    expect(resolveAnnotationColor('labelColor', ringOnly, 'nebula', source)).toBe(textOf('nebula'));
  });

  it('should ignore unrelated overrides such as thickness', () => {
    expect(resolveAnnotationColor('color', { thickness: 4 }, 'star', source)).toBe(ringOf('star'));
  });

  it('should use the global colour for kind "other", which has no colour of its own', () => {
    expect(resolveAnnotationColor('color', undefined, 'other', source)).toBe(GLOBAL_RING);
    expect(resolveAnnotationColor('labelColor', undefined, 'other', source)).toBe(GLOBAL_TEXT);
  });

  it("should still honour an object's own colour on kind \"other\"", () => {
    expect(resolveAnnotationColor('color', { color: '#aa0000' }, 'other', source)).toBe('#aa0000');
  });

  it('should give every coloured kind its own colour rather than the global one', () => {
    const kinds: ColoredAnnotationKind[] = [
      'galaxy',
      'open-cluster',
      'globular-cluster',
      'planetary-nebula',
      'nebula',
      'quasar',
      'star',
      'galaxy-cluster',
    ];
    for (const kind of kinds) {
      expect(resolveAnnotationColor('color', undefined, kind, source)).toBe(ringOf(kind));
    }
  });
});
