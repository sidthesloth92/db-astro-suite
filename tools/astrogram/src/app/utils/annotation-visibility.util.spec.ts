import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters, BooleanAnnotationFilterKey } from '../models/card-data.model';
import {
  filterShownAnnotations,
  isAnnotationShown,
  revealAnnotationFilters,
} from './annotation-visibility.util';

/** Every toggle on, "Named objects only" off, and a generous magnitude limit. */
const ALL_ON: AnnotationFilters = {
  onlyNamed: false,
  onlyDetected: true,
  showMessier: true,
  showNGC: true,
  showIC: true,
  showCaldwell: true,
  showSharpless: true,
  showAbellClusters: true,
  showGalaxies: true,
  showOpenClusters: true,
  showGlobularClusters: true,
  showPlanetaryNebulae: true,
  showNebulae: true,
  showQuasars: true,
  showNamedStars: true,
  showHDStars: true,
  showFieldStars: true,
  maxStarMagnitude: 15,
};

/** A catalogue annotation with the given fields over a survey-number galaxy. */
function makeAnnotation(overrides: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: 'PGC 28630',
    name: 'PGC 28630',
    visible: true,
    source: 'local',
    type: 'G',
    ...overrides,
  };
}

/** The filters with the given changes applied. */
function withFilters(patch: Partial<AnnotationFilters>): AnnotationFilters {
  return { ...ALL_ON, ...patch };
}

describe('isAnnotationShown', () => {
  describe('custom circles', () => {
    it('should follow their own visibility flag, whatever the filters say', () => {
      const everythingOff = withFilters({
        onlyNamed: true,
        showGalaxies: false,
        showNamedStars: false,
        showHDStars: false,
        showFieldStars: false,
      });
      const circle = makeAnnotation({ source: 'custom', type: undefined, label: 'Custom' });

      expect(isAnnotationShown(circle, everythingOff)).toBeTrue();
      expect(isAnnotationShown({ ...circle, visible: false }, ALL_ON)).toBeFalse();
    });
  });

  describe('"In my image only"', () => {
    const notDetected = makeAnnotation({ id: 'faint', isDetected: false });
    const detected = makeAnnotation({ id: 'seen', isDetected: true });
    const notMeasured = makeAnnotation({ id: 'unmeasured' });

    it('should hide an object the server looked for and did not find while it is on', () => {
      expect(isAnnotationShown(notDetected, ALL_ON)).toBeFalse();
    });

    it('should show that object again once it is switched off', () => {
      expect(isAnnotationShown(notDetected, withFilters({ onlyDetected: false }))).toBeTrue();
    });

    it('should show an object the server found, on or off', () => {
      expect(isAnnotationShown(detected, ALL_ON)).toBeTrue();
      expect(isAnnotationShown(detected, withFilters({ onlyDetected: false }))).toBeTrue();
    });

    it('should never hide an object the server did not measure', () => {
      const unmeasured: ImageAnnotation[] = [
        notMeasured,
        makeAnnotation({ type: 'HII', label: 'Sh2-155', name: 'Sh2-155', catalog: 'Sh2' }),
        makeAnnotation({ type: 'OCl', label: 'NGC 869', name: 'NGC 869', catalog: 'NGC/IC' }),
        makeAnnotation({ type: 'Star', label: 'Vega', name: '* alf Lyr', commonName: 'Vega', magnitude: 0 }),
        makeAnnotation({ type: 'QSO', label: 'Quasar 1', name: 'Quasar 1' }),
      ];
      for (const annotation of unmeasured) {
        expect(isAnnotationShown(annotation, ALL_ON)).withContext(annotation.label).toBeTrue();
      }
    });

    it('should hide a not-detected object whatever the catalogue and type toggles say', () => {
      const messier = makeAnnotation({ label: 'M 81', name: 'M 81', catalog: 'M', isDetected: false });
      const quasar = makeAnnotation({ type: 'QSO', label: 'Quasar 1', name: 'Quasar 1', isDetected: false });

      expect(isAnnotationShown(messier, ALL_ON)).toBeFalse();
      expect(isAnnotationShown(quasar, ALL_ON)).toBeFalse();
    });

    it('should still apply the type toggles once it is switched off', () => {
      const off = withFilters({ onlyDetected: false, showGalaxies: false });
      expect(isAnnotationShown(notDetected, off)).toBeFalse();
    });

    it('should still apply "Named objects only" to a detected object', () => {
      expect(isAnnotationShown(detected, withFilters({ onlyNamed: true }))).toBeFalse();
    });

    it('should leave custom circles alone', () => {
      const circle = makeAnnotation({ source: 'custom', type: undefined, label: 'Custom' });
      expect(isAnnotationShown(circle, ALL_ON)).toBeTrue();
    });

    it('should count as on for a filter state saved before the key existed', () => {
      const { onlyDetected: _removed, ...older } = ALL_ON;
      // An older saved state lacks the key, which the type cannot express.
      const legacy = older as AnnotationFilters;

      expect(isAnnotationShown(notDetected, legacy)).toBeFalse();
      expect(isAnnotationShown(notMeasured, legacy)).toBeTrue();
    });
  });

  describe('stars', () => {
    const named = makeAnnotation({ type: 'Star', label: 'Vega', name: '* alf Lyr', commonName: 'Vega', magnitude: 0 });
    const hd = makeAnnotation({ type: 'Star', label: 'HD 46105', name: 'HD 46105', catalog: 'HD', magnitude: 6 });
    const field = makeAnnotation({ type: 'Star', label: 'Gaia DR3 1', name: 'Gaia DR3 1', magnitude: 12 });

    it('should show each class of star through its own toggle', () => {
      expect(isAnnotationShown(named, withFilters({ showNamedStars: false }))).toBeFalse();
      expect(isAnnotationShown(hd, withFilters({ showNamedStars: false }))).toBeTrue();
      expect(isAnnotationShown(hd, withFilters({ showHDStars: false }))).toBeFalse();
      expect(isAnnotationShown(field, withFilters({ showHDStars: false }))).toBeTrue();
      expect(isAnnotationShown(field, withFilters({ showFieldStars: false }))).toBeFalse();
      expect(isAnnotationShown(named, withFilters({ showFieldStars: false }))).toBeTrue();
    });

    it('should hide a star fainter than the magnitude limit', () => {
      expect(isAnnotationShown(field, withFilters({ maxStarMagnitude: 12 }))).toBeTrue();
      expect(isAnnotationShown(field, withFilters({ maxStarMagnitude: 11.5 }))).toBeFalse();
    });

    it('should hide a star of unknown magnitude', () => {
      expect(isAnnotationShown({ ...field, magnitude: undefined }, ALL_ON)).toBeFalse();
    });

    it('should not put stars through "Named objects only"', () => {
      expect(isAnnotationShown(field, withFilters({ onlyNamed: true }))).toBeTrue();
    });

    it('should not hide a star through the Galaxies or Nebulae toggles', () => {
      expect(isAnnotationShown(field, withFilters({ showGalaxies: false, showNebulae: false }))).toBeTrue();
    });
  });

  describe('"Named objects only"', () => {
    it('should hide a deep-sky object that only has a survey number while it is on', () => {
      expect(isAnnotationShown(makeAnnotation(), withFilters({ onlyNamed: true }))).toBeFalse();
      expect(isAnnotationShown(makeAnnotation(), ALL_ON)).toBeTrue();
    });

    it('should keep a deep-sky object with a real designation while it is on', () => {
      const ngc = makeAnnotation({ label: 'NGC 3031', name: 'NGC 3031', catalog: 'NGC/IC' });
      const ugc = makeAnnotation({ label: 'UGC 2826', name: 'UGC 2826', catalog: 'PGC' });

      expect(isAnnotationShown(ngc, withFilters({ onlyNamed: true }))).toBeTrue();
      expect(isAnnotationShown(ugc, withFilters({ onlyNamed: true }))).toBeTrue();
    });

    it('should still apply the type toggles to a named object', () => {
      const ugc = makeAnnotation({ label: 'UGC 2826', name: 'UGC 2826', catalog: 'PGC' });
      expect(isAnnotationShown(ugc, withFilters({ onlyNamed: true, showGalaxies: false }))).toBeFalse();
    });
  });

  describe('object type toggles', () => {
    const byToggle: readonly [BooleanAnnotationFilterKey, string][] = [
      ['showGalaxies', 'G'],
      ['showOpenClusters', 'OCl'],
      ['showGlobularClusters', 'GCl'],
      ['showPlanetaryNebulae', 'PN'],
      ['showNebulae', 'HII'],
      ['showQuasars', 'QSO'],
      ['showAbellClusters', 'GClus'],
    ];

    for (const [toggle, type] of byToggle) {
      it(`should show an object of type "${type}" only while ${toggle} is on`, () => {
        const object = makeAnnotation({ type, label: 'Survey 1', name: 'Survey 1' });

        expect(isAnnotationShown(object, ALL_ON)).toBeTrue();
        expect(isAnnotationShown(object, withFilters({ [toggle]: false }))).toBeFalse();
      });
    }

    it('should never show an object of an unrecognised type that is in no listed catalogue', () => {
      const object = makeAnnotation({ type: 'X', label: 'Survey 1', name: 'Survey 1' });
      expect(isAnnotationShown(object, ALL_ON)).toBeFalse();
    });
  });

  describe('objects of the newer catalogues', () => {
    const cases: readonly [description: string, ImageAnnotation, BooleanAnnotationFilterKey][] = [
      [
        'a deep GLADE galaxy',
        makeAnnotation({ catalog: 'GLADE', type: 'G', label: '2MASX J14030580+5414503', name: '2MASX J14030580+5414503' }),
        'showGalaxies',
      ],
      [
        'a Hickson compact group',
        makeAnnotation({ catalog: 'HCG', type: 'GGroup', label: 'HCG 92', name: 'HCG 92' }),
        'showGalaxies',
      ],
      [
        'an Arp galaxy pair',
        makeAnnotation({ catalog: 'Arp', type: 'GPair', label: 'Arp 271', name: 'Arp 271' }),
        'showGalaxies',
      ],
      [
        'a supernova remnant',
        makeAnnotation({ catalog: 'SNR', type: 'SNR', label: 'Simeis 147', name: 'SNR G180.0-01.7', commonName: 'Simeis 147' }),
        'showNebulae',
      ],
      [
        'a van den Bergh reflection nebula',
        makeAnnotation({ catalog: 'vdB', type: 'RfN', label: 'vdB 152', name: 'vdB 152' }),
        'showNebulae',
      ],
      [
        'a planetary nebula',
        makeAnnotation({ catalog: 'PN', type: 'PN', label: 'PN G130.2+01.3', name: 'PN G130.2+01.3' }),
        'showPlanetaryNebulae',
      ],
    ];

    for (const [description, object, toggle] of cases) {
      it(`should show ${description} only while ${toggle} is on`, () => {
        expect(isAnnotationShown(object, ALL_ON)).toBeTrue();
        expect(isAnnotationShown(object, withFilters({ [toggle]: false }))).toBeFalse();
      });
    }
  });

  describe('catalogue toggles', () => {
    it('should keep a Messier galaxy through the Messier toggle while Galaxies is off', () => {
      const m81 = makeAnnotation({ label: 'M 81', name: 'M 81', catalog: 'M' });

      expect(isAnnotationShown(m81, withFilters({ showGalaxies: false }))).toBeTrue();
      expect(isAnnotationShown(m81, withFilters({ showGalaxies: false, showMessier: false }))).toBeFalse();
    });

    it('should keep an NGC galaxy through the Galaxies toggle while NGC is off', () => {
      const ngc = makeAnnotation({ label: 'NGC 3031', name: 'NGC 3031', catalog: 'NGC/IC' });

      expect(isAnnotationShown(ngc, withFilters({ showNGC: false }))).toBeTrue();
      expect(isAnnotationShown(ngc, withFilters({ showNGC: false, showGalaxies: false }))).toBeFalse();
    });

    it('should show an NGC object of an unrecognised type through the NGC toggle alone', () => {
      const ngc = makeAnnotation({ label: 'NGC 1', name: 'NGC 1', catalog: 'NGC/IC', type: 'Other' });

      expect(isAnnotationShown(ngc, ALL_ON)).toBeTrue();
      expect(isAnnotationShown(ngc, withFilters({ showNGC: false }))).toBeFalse();
    });
  });
});

describe('filterShownAnnotations', () => {
  it('should keep the shown annotations in their original order', () => {
    const annotations = [
      makeAnnotation({ id: 'a' }),
      makeAnnotation({ id: 'b', type: 'QSO' }),
      makeAnnotation({ id: 'c', type: 'HII' }),
      makeAnnotation({ id: 'd', source: 'custom', type: undefined }),
    ];

    const shown = filterShownAnnotations(annotations, withFilters({ showQuasars: false }));

    expect(shown.map((annotation) => annotation.id)).toEqual(['a', 'c', 'd']);
  });

  it('should return an empty list for an empty map', () => {
    expect(filterShownAnnotations([], ALL_ON)).toEqual([]);
  });

  it('should drop the objects that do not show in the picture, by default', () => {
    const annotations = [
      makeAnnotation({ id: 'seen', isDetected: true }),
      makeAnnotation({ id: 'faint', isDetected: false }),
      makeAnnotation({ id: 'unmeasured' }),
    ];

    expect(filterShownAnnotations(annotations, ALL_ON).map((a) => a.id)).toEqual([
      'seen',
      'unmeasured',
    ]);
    expect(
      filterShownAnnotations(annotations, withFilters({ onlyDetected: false })).map((a) => a.id),
    ).toEqual(['seen', 'faint', 'unmeasured']);
  });
});

describe('revealAnnotationFilters', () => {
  /** The filters as the app starts with them: quasars and field stars off, magnitude limit 7. */
  const DEFAULTS: AnnotationFilters = {
    ...ALL_ON,
    showQuasars: false,
    showFieldStars: false,
    maxStarMagnitude: 7,
  };

  /** The keys whose value differs between two filter states. */
  function changedKeys(before: AnnotationFilters, after: AnnotationFilters): string[] {
    return Object.keys(before)
      .filter(
        (key) =>
          before[key as keyof AnnotationFilters] !== after[key as keyof AnnotationFilters], // keys of the same object
      )
      .sort();
  }

  it('should return the very same filters for an object that is already drawn', () => {
    expect(revealAnnotationFilters(makeAnnotation(), DEFAULTS)).toBe(DEFAULTS);
  });

  it('should switch Quasars on for a quasar the toggle hides, and nothing else', () => {
    const quasar = makeAnnotation({ type: 'QSO', label: 'Quasar 1', name: 'Quasar 1', isDetected: true });

    const next = revealAnnotationFilters(quasar, DEFAULTS);

    expect(changedKeys(DEFAULTS, next)).toEqual(['showQuasars']);
    expect(next.showQuasars).toBeTrue();
    expect(isAnnotationShown(quasar, next)).toBeTrue();
  });

  const typeToggles: readonly [string, BooleanAnnotationFilterKey][] = [
    ['G', 'showGalaxies'],
    ['OCl', 'showOpenClusters'],
    ['GCl', 'showGlobularClusters'],
    ['PN', 'showPlanetaryNebulae'],
    ['HII', 'showNebulae'],
    ['QSO', 'showQuasars'],
    ['GClus', 'showAbellClusters'],
  ];

  for (const [type, toggle] of typeToggles) {
    it(`should switch ${toggle} on for a hidden object of type "${type}"`, () => {
      const object = makeAnnotation({ type, label: 'Survey 1', name: 'Survey 1' });
      const hidden = withFilters({ [toggle]: false });

      const next = revealAnnotationFilters(object, hidden);

      expect(changedKeys(hidden, next)).toEqual([toggle]);
      expect(isAnnotationShown(object, next)).toBeTrue();
    });
  }

  it('should not touch the filters given to it', () => {
    const quasar = makeAnnotation({ type: 'QSO', label: 'Quasar 1', name: 'Quasar 1' });
    const before = { ...DEFAULTS };

    revealAnnotationFilters(quasar, DEFAULTS);

    expect(DEFAULTS).toEqual(before);
  });

  it('should switch "Named objects only" off for a survey-number galaxy it hides', () => {
    const hidden = withFilters({ onlyNamed: true });

    const next = revealAnnotationFilters(makeAnnotation(), hidden);

    expect(changedKeys(hidden, next)).toEqual(['onlyNamed']);
    expect(next.onlyNamed).toBeFalse();
  });

  it('should leave "Named objects only" on for a named galaxy hidden by its type toggle', () => {
    const ugc = makeAnnotation({ label: 'UGC 2826', name: 'UGC 2826' });
    const hidden = withFilters({ onlyNamed: true, showGalaxies: false });

    const next = revealAnnotationFilters(ugc, hidden);

    expect(changedKeys(hidden, next)).toEqual(['showGalaxies']);
  });

  it('should change both when both hide a survey-number galaxy', () => {
    const hidden = withFilters({ onlyNamed: true, showGalaxies: false });

    const next = revealAnnotationFilters(makeAnnotation(), hidden);

    expect(changedKeys(hidden, next)).toEqual(['onlyNamed', 'showGalaxies']);
    expect(isAnnotationShown(makeAnnotation(), next)).toBeTrue();
  });

  it('should switch "In my image only" off for an object not found in the picture, and nothing else', () => {
    const faint = makeAnnotation({ isDetected: false });

    const next = revealAnnotationFilters(faint, ALL_ON);

    expect(changedKeys(ALL_ON, next)).toEqual(['onlyDetected']);
    expect(next.onlyDetected).toBeFalse();
  });

  it('should leave the type toggle of a Messier galaxy off when the Messier toggle already shows it', () => {
    const m81 = makeAnnotation({ label: 'M 81', name: 'M 81', catalog: 'M', isDetected: false });
    const hidden = withFilters({ showGalaxies: false });

    const next = revealAnnotationFilters(m81, hidden);

    expect(changedKeys(hidden, next)).toEqual(['onlyDetected']);
  });

  describe('stars', () => {
    const fieldStar = makeAnnotation({ type: 'Star', label: 'Gaia DR3 1', name: 'Gaia DR3 1', magnitude: 12.4 });
    const hdStar = makeAnnotation({ type: 'Star', label: 'HD 1', name: 'HD 1', catalog: 'HD', magnitude: 8.5 });

    it('should switch on the toggle of the class of a hidden star', () => {
      const bright = { ...fieldStar, magnitude: 5 };

      const next = revealAnnotationFilters(bright, DEFAULTS);

      expect(changedKeys(DEFAULTS, next)).toEqual(['showFieldStars']);
    });

    it('should raise the magnitude limit to a star fainter than it, to the next slider step', () => {
      const next = revealAnnotationFilters(fieldStar, DEFAULTS);

      expect(changedKeys(DEFAULTS, next)).toEqual(['maxStarMagnitude', 'showFieldStars']);
      expect(next.maxStarMagnitude).toBe(12.5);
      expect(isAnnotationShown(fieldStar, next)).toBeTrue();
    });

    it('should only raise the limit for a star whose toggle is already on', () => {
      const next = revealAnnotationFilters(hdStar, DEFAULTS);

      expect(changedKeys(DEFAULTS, next)).toEqual(['maxStarMagnitude']);
      expect(next.maxStarMagnitude).toBe(8.5);
    });

    it('should never lower the magnitude limit', () => {
      const generous = withFilters({ showHDStars: false, maxStarMagnitude: 14 });

      const next = revealAnnotationFilters(hdStar, generous);

      expect(next.maxStarMagnitude).toBe(14);
      expect(next.showHDStars).toBeTrue();
    });

    it('should change nothing for a star fainter than the slider reaches', () => {
      const tooFaint = { ...fieldStar, magnitude: 17.3 };
      expect(revealAnnotationFilters(tooFaint, DEFAULTS)).toBe(DEFAULTS);
    });

    it('should change nothing for a star of unknown magnitude', () => {
      const unknown = { ...fieldStar, magnitude: undefined };
      expect(revealAnnotationFilters(unknown, DEFAULTS)).toBe(DEFAULTS);
    });
  });

  it('should change nothing for an object of an unrecognised type, which no toggle can show', () => {
    const odd = makeAnnotation({ type: 'X', label: 'Survey 1', name: 'Survey 1' });
    const hidden = withFilters({ onlyNamed: true });

    expect(revealAnnotationFilters(odd, hidden)).toBe(hidden);
  });

  it('should change nothing for a custom circle', () => {
    const circle = makeAnnotation({ source: 'custom', type: undefined, visible: false });
    expect(revealAnnotationFilters(circle, DEFAULTS)).toBe(DEFAULTS);
  });
});
