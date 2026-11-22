import type { ImageAnnotation } from '../models/annotation.models';
import { classifyAnnotationKind } from './annotation-kind.util';
import { resolveAnnotationShowLabel } from './annotation-label.util';

/** An anonymous survey star: neither named nor HD catalogued. */
const FIELD_STAR: ImageAnnotation = {
  id: 'gaia',
  xPercent: 50,
  yPercent: 50,
  radiusDb: 8,
  label: 'Gaia DR3 123',
  name: 'Gaia DR3 123',
  visible: true,
  source: 'local',
  type: 'Star',
};

/** A star with a proper name. */
const NAMED_STAR: ImageAnnotation = {
  ...FIELD_STAR,
  id: 'vega',
  label: 'Vega',
  name: '* alf Lyr',
  commonName: 'Vega',
};

/** A Henry Draper catalogue star. */
const HD_STAR: ImageAnnotation = {
  ...FIELD_STAR,
  id: 'hd',
  label: 'HD 46105',
  name: 'HD 46105',
  catalog: 'HD',
};

/** A deep-sky object. */
const GALAXY: ImageAnnotation = {
  ...FIELD_STAR,
  id: 'm81',
  label: 'M 81',
  name: 'M 81',
  catalog: 'M',
  type: 'G',
};

/** A circle the user drew, which has no kind. */
const CUSTOM_CIRCLE: ImageAnnotation = {
  id: 'custom-1',
  xPercent: 50,
  yPercent: 50,
  radiusDb: 40,
  label: 'Custom',
  visible: true,
  source: 'custom',
};

/** One row of the show-label truth table. */
interface ShowLabelCase {
  /** What the row describes, completing "... the label of <name>". */
  name: string;
  annotation: ImageAnnotation;
  /** The object's own show-label override, when it has one. */
  override?: boolean;
  isGlobalOn: boolean;
  /** Whether "Show labels" beside Field Stars is on. Off when left out. */
  isFieldStarLabelsOn?: boolean;
  expected: boolean;
}

/** Resolves a row, classifying the annotation the way the callers do. */
function resolve(row: ShowLabelCase, isSelected?: () => boolean): boolean {
  const annotation: ImageAnnotation =
    row.override === undefined
      ? row.annotation
      : { ...row.annotation, style: { showLabel: row.override } };
  return resolveAnnotationShowLabel(
    annotation,
    classifyAnnotationKind(annotation),
    { showLabels: row.isGlobalOn, showFieldStarLabels: row.isFieldStarLabelsOn ?? false },
    isSelected,
  );
}

describe('resolveAnnotationShowLabel', () => {
  describe('when the annotation is not selected', () => {
    const cases: ShowLabelCase[] = [
      {
        name: 'an anonymous star while labels are on',
        annotation: FIELD_STAR,
        isGlobalOn: true,
        expected: false,
      },
      {
        name: 'an anonymous star while labels are off',
        annotation: FIELD_STAR,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'an anonymous star pinned on while labels are on',
        annotation: FIELD_STAR,
        override: true,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'an anonymous star pinned on while labels are off',
        annotation: FIELD_STAR,
        override: true,
        isGlobalOn: false,
        expected: true,
      },
      {
        name: 'an anonymous star switched off while labels are on',
        annotation: FIELD_STAR,
        override: false,
        isGlobalOn: true,
        expected: false,
      },
      {
        name: 'an anonymous star while labels and field star labels are on',
        annotation: FIELD_STAR,
        isGlobalOn: true,
        isFieldStarLabelsOn: true,
        expected: true,
      },
      {
        name: 'an anonymous star with field star labels on while labels are off',
        annotation: FIELD_STAR,
        isGlobalOn: false,
        isFieldStarLabelsOn: true,
        expected: false,
      },
      {
        name: 'an anonymous star switched off while field star labels are on',
        annotation: FIELD_STAR,
        override: false,
        isGlobalOn: true,
        isFieldStarLabelsOn: true,
        expected: false,
      },
      {
        name: 'a named star while labels are on',
        annotation: NAMED_STAR,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'a named star while labels are off',
        annotation: NAMED_STAR,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'a galaxy with field star labels on while labels are off',
        annotation: GALAXY,
        isGlobalOn: false,
        isFieldStarLabelsOn: true,
        expected: false,
      },
      {
        name: 'an HD star while labels are on',
        annotation: HD_STAR,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'an HD star while labels are off',
        annotation: HD_STAR,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'a galaxy while labels are on',
        annotation: GALAXY,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'a galaxy while labels are off',
        annotation: GALAXY,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'a galaxy switched off while labels are on',
        annotation: GALAXY,
        override: false,
        isGlobalOn: true,
        expected: false,
      },
      {
        name: 'a galaxy switched on while labels are off',
        annotation: GALAXY,
        override: true,
        isGlobalOn: false,
        expected: true,
      },
      {
        name: 'a custom circle while labels are on',
        annotation: CUSTOM_CIRCLE,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'a custom circle while labels are off',
        annotation: CUSTOM_CIRCLE,
        isGlobalOn: false,
        expected: false,
      },
    ];

    for (const row of cases) {
      it(`should ${row.expected ? 'show' : 'hide'} the label of ${row.name}`, () => {
        expect(resolve(row)).toBe(row.expected);
        expect(resolve(row, () => false)).toBe(row.expected);
      });
    }
  });

  describe('when the annotation is selected', () => {
    const cases: ShowLabelCase[] = [
      {
        name: 'an anonymous star while labels are on',
        annotation: FIELD_STAR,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'an anonymous star while labels are off',
        annotation: FIELD_STAR,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'an anonymous star switched off while labels are on',
        annotation: FIELD_STAR,
        override: false,
        isGlobalOn: true,
        expected: false,
      },
      {
        name: 'an anonymous star pinned on while labels are off',
        annotation: FIELD_STAR,
        override: true,
        isGlobalOn: false,
        expected: true,
      },
      {
        name: 'a named star while labels are on',
        annotation: NAMED_STAR,
        isGlobalOn: true,
        expected: true,
      },
      {
        name: 'a named star while labels are off',
        annotation: NAMED_STAR,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'a galaxy while labels are off',
        annotation: GALAXY,
        isGlobalOn: false,
        expected: false,
      },
      {
        name: 'a galaxy switched off while labels are on',
        annotation: GALAXY,
        override: false,
        isGlobalOn: true,
        expected: false,
      },
      {
        name: 'a custom circle while labels are off',
        annotation: CUSTOM_CIRCLE,
        isGlobalOn: false,
        expected: false,
      },
    ];

    for (const row of cases) {
      it(`should ${row.expected ? 'show' : 'hide'} the label of ${row.name}`, () => {
        expect(resolve(row, () => true)).toBe(row.expected);
      });
    }
  });

  describe('reading the selection', () => {
    it('should ask whether an anonymous star is selected when its label depends on it', () => {
      const isSelected = jasmine.createSpy('isSelected').and.returnValue(true);

      const row: ShowLabelCase = {
        name: 'unpinned star',
        annotation: FIELD_STAR,
        isGlobalOn: true,
        expected: true,
      };

      expect(resolve(row, isSelected)).toBe(row.expected);
      expect(isSelected).toHaveBeenCalledTimes(1);
    });

    it('should not ask whether the annotation is selected when the answer cannot change', () => {
      const isSelected = jasmine.createSpy('isSelected').and.returnValue(true);
      const settled: ShowLabelCase[] = [
        { name: 'labels off', annotation: FIELD_STAR, isGlobalOn: false, expected: false },
        {
          name: 'star with field star labels on',
          annotation: FIELD_STAR,
          isGlobalOn: true,
          isFieldStarLabelsOn: true,
          expected: true,
        },
        {
          name: 'pinned star',
          annotation: FIELD_STAR,
          override: true,
          isGlobalOn: true,
          expected: true,
        },
        { name: 'named star', annotation: NAMED_STAR, isGlobalOn: true, expected: true },
        { name: 'galaxy', annotation: GALAXY, isGlobalOn: true, expected: true },
        { name: 'custom circle', annotation: CUSTOM_CIRCLE, isGlobalOn: true, expected: true },
      ];

      for (const row of settled) {
        expect(resolve(row, isSelected)).withContext(row.name).toBe(row.expected);
      }

      expect(isSelected).not.toHaveBeenCalled();
    });
  });

  it('should trust the kind the caller has already worked out', () => {
    const settings = { showLabels: true, showFieldStarLabels: false };

    expect(resolveAnnotationShowLabel(FIELD_STAR, 'star', settings)).toBeFalse();
    expect(resolveAnnotationShowLabel(FIELD_STAR, 'galaxy', settings)).toBeTrue();
  });
});
