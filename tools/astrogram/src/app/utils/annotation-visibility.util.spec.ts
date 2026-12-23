import {
  DEEP_SKY_MAGNITUDE_ALL,
  DEEP_SKY_MAGNITUDE_STEP,
} from '../constants/annotation-magnitude.constants';
import type { ImageAnnotation } from '../models/annotation.models';
import type { AnnotationFilters, BooleanAnnotationFilterKey } from '../models/card-data.model';
import { filterShownAnnotations, isAnnotationShown } from './annotation-visibility.util';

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
  showSupernovaRemnants: true,
  showQuasars: true,
  showNamedStars: true,
  showHDStars: true,
  showFieldStars: true,
  maxStarMagnitude: 15,
  maxDeepSkyMagnitude: 24,
  showLyndsNebulae: true,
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
        'showSupernovaRemnants',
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

  describe('deep-sky magnitude limit', () => {
    const galaxy = makeAnnotation({ magnitude: 15 });

    it('should hide a deep-sky object fainter than the limit', () => {
      expect(isAnnotationShown(galaxy, withFilters({ maxDeepSkyMagnitude: 14.5 }))).toBeFalse();
      expect(isAnnotationShown(galaxy, withFilters({ maxDeepSkyMagnitude: 5 }))).toBeFalse();
    });

    it('should show a deep-sky object exactly at the limit', () => {
      expect(isAnnotationShown(galaxy, withFilters({ maxDeepSkyMagnitude: 15 }))).toBeTrue();
    });

    it('should show a deep-sky object brighter than the limit', () => {
      expect(isAnnotationShown(galaxy, withFilters({ maxDeepSkyMagnitude: 15.5 }))).toBeTrue();
      expect(isAnnotationShown(makeAnnotation({ magnitude: -1 }), withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
    });

    it('should always show an object with no known magnitude, such as most nebulae', () => {
      const nebula = makeAnnotation({ type: 'HII', label: 'Sh2-155', name: 'Sh2-155', catalog: 'Sh2' });

      expect(nebula.magnitude).toBeUndefined();
      expect(isAnnotationShown(nebula, withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
      expect(isAnnotationShown(makeAnnotation(), withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
    });

    it('should hide nothing at the top stop, "All", however faint the object', () => {
      const all = withFilters({ maxDeepSkyMagnitude: DEEP_SKY_MAGNITUDE_ALL });

      expect(isAnnotationShown(galaxy, all)).toBeTrue();
      expect(isAnnotationShown(makeAnnotation({ magnitude: DEEP_SKY_MAGNITUDE_ALL }), all)).toBeTrue();
      // Fainter than the top stop itself: still shown, because "All" switches the limit off.
      expect(isAnnotationShown(makeAnnotation({ magnitude: 27.5 }), all)).toBeTrue();
    });

    it('should hide an object fainter than the limit one step below the top stop', () => {
      const belowAll = withFilters({ maxDeepSkyMagnitude: DEEP_SKY_MAGNITUDE_ALL - DEEP_SKY_MAGNITUDE_STEP });

      expect(isAnnotationShown(makeAnnotation({ magnitude: 27.5 }), belowAll)).toBeFalse();
    });

    it('should apply to every kind of deep-sky object', () => {
      const faint: ImageAnnotation[] = [
        makeAnnotation({ type: 'QSO', label: 'Quasar 1', name: 'Quasar 1', magnitude: 19 }),
        makeAnnotation({ type: 'PN', label: 'PN G130.2+01.3', name: 'PN G130.2+01.3', magnitude: 19 }),
        makeAnnotation({ type: 'OCl', label: 'NGC 869', name: 'NGC 869', catalog: 'NGC/IC', magnitude: 19 }),
        makeAnnotation({ label: 'M 81', name: 'M 81', catalog: 'M', magnitude: 19 }),
      ];
      for (const annotation of faint) {
        expect(isAnnotationShown(annotation, ALL_ON)).withContext(annotation.label).toBeTrue();
        expect(isAnnotationShown(annotation, withFilters({ maxDeepSkyMagnitude: 18 })))
          .withContext(annotation.label)
          .toBeFalse();
      }
    });

    it('should not affect stars, which have their own limit', () => {
      const star = makeAnnotation({ type: 'Star', label: 'Vega', name: '* alf Lyr', commonName: 'Vega', magnitude: 6 });
      const hd = makeAnnotation({ type: 'Star', label: 'HD 46105', name: 'HD 46105', catalog: 'HD', magnitude: 9 });

      expect(isAnnotationShown(star, withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
      expect(isAnnotationShown(hd, withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
    });

    describe('a Henry Draper row whose type code is not a star code the app knows', () => {
      const hdRow = makeAnnotation({ catalog: 'HD', label: 'HD 1', name: 'HD 1', type: 'PM*', magnitude: 8 });

      it('should not be hidden by the deep-sky limit, however low it is set', () => {
        expect(isAnnotationShown(hdRow, withFilters({ maxStarMagnitude: 10, maxDeepSkyMagnitude: 6 }))).toBeTrue();
        expect(isAnnotationShown(hdRow, withFilters({ maxStarMagnitude: 10, maxDeepSkyMagnitude: 0 }))).toBeTrue();
      });

      it('should follow the star magnitude limit instead', () => {
        expect(isAnnotationShown(hdRow, withFilters({ maxStarMagnitude: 8 }))).toBeTrue();
        expect(isAnnotationShown(hdRow, withFilters({ maxStarMagnitude: 7.5 }))).toBeFalse();
      });

      it('should follow the HD Stars toggle', () => {
        const shown = withFilters({ maxStarMagnitude: 10, maxDeepSkyMagnitude: 6 });

        expect(isAnnotationShown(hdRow, { ...shown, showHDStars: false })).toBeFalse();
        expect(isAnnotationShown(hdRow, { ...shown, showNamedStars: false, showFieldStars: false })).toBeTrue();
      });

      it('should be told by its HD name when the catalogue tag is something else', () => {
        const byName = { ...hdRow, catalog: 'SIMBAD' };

        expect(isAnnotationShown(byName, withFilters({ maxStarMagnitude: 10, maxDeepSkyMagnitude: 6 }))).toBeTrue();
      });

      it('should behave like the same star with a star type code', () => {
        const asStar = { ...hdRow, type: 'Star' };
        for (const filters of [
          withFilters({ maxStarMagnitude: 10, maxDeepSkyMagnitude: 6 }),
          withFilters({ maxStarMagnitude: 5, maxDeepSkyMagnitude: 6 }),
          withFilters({ maxStarMagnitude: 10, showHDStars: false }),
        ]) {
          expect(isAnnotationShown(hdRow, filters))
            .withContext(JSON.stringify(filters))
            .toBe(isAnnotationShown(asStar, filters));
        }
      });

      it('should still let the deep-sky limit hide an HD row that is a deep-sky object', () => {
        const planetary = { ...hdRow, type: 'PN' };

        expect(isAnnotationShown(planetary, withFilters({ maxDeepSkyMagnitude: 6 }))).toBeFalse();
        expect(isAnnotationShown(planetary, withFilters({ maxDeepSkyMagnitude: 9 }))).toBeTrue();
      });
    });

    it('should not let the star limit hide a deep-sky object', () => {
      expect(isAnnotationShown(galaxy, withFilters({ maxStarMagnitude: 0 }))).toBeTrue();
    });

    it('should leave custom circles alone', () => {
      const circle = makeAnnotation({ source: 'custom', type: undefined, label: 'Custom', magnitude: 20 });

      expect(isAnnotationShown(circle, withFilters({ maxDeepSkyMagnitude: 0 }))).toBeTrue();
    });

    it('should still apply the type toggles to an object that passes the limit', () => {
      expect(isAnnotationShown(galaxy, withFilters({ maxDeepSkyMagnitude: 16, showGalaxies: false }))).toBeFalse();
    });
  });

  describe('LDN / LBN', () => {
    const dark = makeAnnotation({ type: 'DNe', catalog: 'LDN', label: 'LDN 1360', name: 'LDN 1360' });
    const bright = makeAnnotation({ type: 'HII', catalog: 'LBN', label: 'LBN 654', name: 'LBN 654' });
    const off = withFilters({ showLyndsNebulae: false });

    it('should hide a nebula known only by its LDN or LBN number while the tile is off', () => {
      expect(isAnnotationShown(dark, off)).toBeFalse();
      expect(isAnnotationShown(bright, off)).toBeFalse();
    });

    it('should show it while the tile and Nebulae are both on', () => {
      expect(isAnnotationShown(dark, ALL_ON)).toBeTrue();
      expect(isAnnotationShown(bright, ALL_ON)).toBeTrue();
    });

    it('should need Nebulae on too', () => {
      const nebulaeOff = withFilters({ showLyndsNebulae: true, showNebulae: false });

      expect(isAnnotationShown(dark, nebulaeOff)).toBeFalse();
      expect(isAnnotationShown(bright, nebulaeOff)).toBeFalse();
    });

    it('should count as off for a filter state saved before the key existed', () => {
      const { showLyndsNebulae: _removed, ...older } = ALL_ON;
      // An older saved state lacks the key, which the type cannot express.
      const legacy = older as AnnotationFilters;

      expect(isAnnotationShown(dark, legacy)).toBeFalse();
      expect(isAnnotationShown(bright, legacy)).toBeFalse();
    });

    it('should never hide a Lynds nebula that has a popular name', () => {
      const darkShark = makeAnnotation({
        type: 'DNe',
        catalog: 'LDN',
        label: 'Dark Shark Nebula',
        name: 'LDN 1235',
        commonName: 'Dark Shark Nebula',
      });

      expect(isAnnotationShown(darkShark, off)).toBeTrue();
      expect(isAnnotationShown(darkShark, ALL_ON)).toBeTrue();
    });

    it('should not affect a nebula the catalogue names by an NGC, IC or Sharpless number', () => {
      const nebulae: ImageAnnotation[] = [
        makeAnnotation({ type: 'RfN', catalog: 'NGC/IC', label: 'NGC 7023', name: 'NGC 7023' }),
        makeAnnotation({ type: 'HII', catalog: 'NGC/IC', label: 'IC 5146', name: 'IC 5146' }),
        makeAnnotation({ type: 'HII', catalog: 'Sh2', label: 'Sh2-155', name: 'Sh2-155' }),
      ];
      for (const nebula of nebulae) {
        expect(isAnnotationShown(nebula, off)).withContext(nebula.label).toBeTrue();
      }
    });

    it('should go by the catalogue name, so picking another label cannot hide or reveal an object', () => {
      const relabelled = { ...dark, label: 'My dark patch' };
      const lyndsLabel = makeAnnotation({ type: 'RfN', catalog: 'NGC/IC', label: 'LBN 487', name: 'NGC 7023' });

      expect(isAnnotationShown(relabelled, off)).toBeFalse();
      expect(isAnnotationShown(lyndsLabel, off)).toBeTrue();
    });

    it('should hide it whatever the other toggles say', () => {
      expect(isAnnotationShown(dark, withFilters({ showLyndsNebulae: false, onlyNamed: false, showNebulae: true }))).toBeFalse();
    });

    it('should not affect stars or custom circles', () => {
      const star = makeAnnotation({ type: 'Star', label: 'Vega', name: '* alf Lyr', commonName: 'Vega', magnitude: 0 });
      const circle = makeAnnotation({ source: 'custom', type: undefined, label: 'LDN 1', name: 'LDN 1' });

      expect(isAnnotationShown(star, off)).toBeTrue();
      expect(isAnnotationShown(circle, off)).toBeTrue();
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
