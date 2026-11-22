import { TestBed } from '@angular/core/testing';
import {
  DEFAULT_PREVIEW_SIZE_KEY,
  PREVIEW_SIZES,
  type PreviewSizeKey,
} from '../constants/preview-sizes.constants';
import type { ColoredAnnotationKind } from '../models/annotation-kind.model';
import { DEFAULT_GLOBAL_ANNOTATION_SETTINGS } from '../models/annotation-settings.models';
import { ImageAnnotation } from '../models/annotation.models';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { AnnotationPaletteService } from './annotation-palette.service';
import { CardDataService } from './card-data.service';

describe('CardDataService', () => {
  let service: CardDataService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CardDataService);
  });

  describe('updateAnnotationPosition', () => {
    const makeAnnotation = (id: string, xPercent: number, yPercent: number): ImageAnnotation => ({
      id,
      xPercent,
      yPercent,
      radiusDb: 10,
      label: id,
      visible: true,
      source: 'custom',
    });

    beforeEach(() => {
      service.stellarMapData.update((d) => ({
        ...d,
        annotations: [makeAnnotation('a', 50, 50), makeAnnotation('b', 20, 30)],
      }));
    });

    it('should set xPercent and yPercent on the matching annotation', () => {
      service.updateAnnotationPosition('a', 60, 70);

      const updated = service.stellarMapData().annotations.find((a) => a.id === 'a');
      expect(updated?.xPercent).toBe(60);
      expect(updated?.yPercent).toBe(70);
    });

    it('should clamp xPercent and yPercent below 0 to 0', () => {
      service.updateAnnotationPosition('a', -10, -5);

      const updated = service.stellarMapData().annotations.find((a) => a.id === 'a');
      expect(updated?.xPercent).toBe(0);
      expect(updated?.yPercent).toBe(0);
    });

    it('should clamp xPercent and yPercent above 100 to 100', () => {
      service.updateAnnotationPosition('a', 110, 150);

      const updated = service.stellarMapData().annotations.find((a) => a.id === 'a');
      expect(updated?.xPercent).toBe(100);
      expect(updated?.yPercent).toBe(100);
    });

    it('should NOT mutate other annotations', () => {
      service.updateAnnotationPosition('a', 60, 70);

      const other = service.stellarMapData().annotations.find((a) => a.id === 'b');
      expect(other?.xPercent).toBe(20);
      expect(other?.yPercent).toBe(30);
    });

    it('should leave the annotations array unchanged when id is not found', () => {
      const before = service.stellarMapData().annotations;

      service.updateAnnotationPosition('nonexistent', 60, 70);

      const after = service.stellarMapData().annotations;
      expect(after).toEqual(before);
    });
  });

  describe('setPreviewSize', () => {
    it('updates previewSizeKey and mirrors the ratio onto cardData in infographic mode', () => {
      service.activeMode.set('infographic');

      service.setPreviewSize('ig-square');

      expect(service.previewSizeKey()).toBe('ig-square');
      expect(service.cardData().aspectRatio).toBe('1:1');
    });

    it('leaves stellarMapData.aspectRatio untouched even when active mode is stellar-map', () => {
      // Documented behaviour from `card-data.service.ts`: the preview-size
      // preset only reshapes the infographic card. Stellar-map keeps its
      // own aspect (defaults to `auto` = uploaded image's natural size) so
      // picking 1080×1080 here doesn't crop the stellar image.
      service.activeMode.set('stellar-map');
      const stellarRatioBefore = service.stellarMapData().aspectRatio;

      service.setPreviewSize('ig-story');

      expect(service.previewSizeKey()).toBe('ig-story');
      expect(service.stellarMapData().aspectRatio).toBe(stellarRatioBefore);
      // The infographic card still receives the new ratio regardless of active mode.
      expect(service.cardData().aspectRatio).toBe('9:16');
    });

    it('is a no-op when given an unknown preview-size key', () => {
      const keyBefore = service.previewSizeKey();
      const ratioBefore = service.cardData().aspectRatio;

      // Cast required to feed an invalid key — exercising the early-return guard.
      service.setPreviewSize('does-not-exist' as unknown as PreviewSizeKey);

      expect(service.previewSizeKey()).toBe(keyBefore);
      expect(service.cardData().aspectRatio).toBe(ratioBefore);
    });

    it('produces a new cardData reference rather than mutating in place', () => {
      const before = service.cardData();

      service.setPreviewSize('ig-square');

      const after = service.cardData();
      expect(after).not.toBe(before);
      expect(after.aspectRatio).toBe('1:1');
    });

    it('mirrors every preset ratio defined in PREVIEW_SIZES', () => {
      for (const [key, meta] of Object.entries(PREVIEW_SIZES)) {
        // `Object.entries` widens keys to `string`; cast back to the literal union.
        const typedKey = key as PreviewSizeKey;
        service.setPreviewSize(typedKey);
        expect(service.cardData().aspectRatio).toBe(meta.ratio);
        expect(service.previewSizeKey()).toBe(typedKey);
      }
    });
  });

  describe('previewSizeKey signal', () => {
    it('defaults to DEFAULT_PREVIEW_SIZE_KEY on construction', () => {
      expect(service.previewSizeKey()).toBe(DEFAULT_PREVIEW_SIZE_KEY);
    });

    it('cardData.aspectRatio default matches the default preview-size preset', () => {
      // Sanity guard so the default preset key + default aspectRatio stay in sync.
      const defaultRatio = PREVIEW_SIZES[DEFAULT_PREVIEW_SIZE_KEY].ratio;
      expect(service.cardData().aspectRatio).toBe(defaultRatio);
    });
  });

  describe('cardTheme', () => {
    it("defaults to 'original'", () => {
      expect(service.cardData().cardTheme).toBe('original');
    });

    it('setCardTheme sets the id and applies the theme accents and opacity', () => {
      service.setCardTheme(
        'obsidian',
        {
          accentColor: '#5DD8FF',
          accentColorRgb: '93, 216, 255',
          secondaryAccentColor: '#B97DFF',
        },
        0.6,
      );
      const data = service.cardData();
      expect(data.cardTheme).toBe('obsidian');
      expect(data.accentColor).toBe('#5DD8FF');
      expect(data.accentColorRgb).toBe('93, 216, 255');
      expect(data.secondaryAccentColor).toBe('#B97DFF');
      expect(data.cardOpacity).toBe(0.6);
    });

    it('setCardTheme lets a light theme opt back into a fully opaque card', () => {
      service.setCardTheme(
        'atlas',
        {
          accentColor: '#2B2316',
          accentColorRgb: '43, 35, 22',
          secondaryAccentColor: '#6E5F45',
        },
        1,
      );
      expect(service.cardData().cardOpacity).toBe(1);
    });

    it('produces a new cardData reference rather than mutating in place', () => {
      const before = service.cardData();
      service.setCardTheme(
        'obsidian',
        {
          accentColor: '#5DD8FF',
          accentColorRgb: '93, 216, 255',
          secondaryAccentColor: '#B97DFF',
        },
        0.6,
      );
      expect(service.cardData()).not.toBe(before);
    });
  });

  describe('exportFormat signal', () => {
    it("defaults to 'jpeg'", () => {
      expect(service.exportFormat()).toBe('jpeg');
    });

    it('updates when set to png', () => {
      service.exportFormat.set('png');
      expect(service.exportFormat()).toBe('png');
    });

    it('updates when set to webp', () => {
      service.exportFormat.set('webp');
      expect(service.exportFormat()).toBe('webp');
    });
  });

  describe('secondaryAccentColor', () => {
    it("defaults to '#00E5FF' on cardData", () => {
      expect(service.cardData().secondaryAccentColor).toBe('#00E5FF');
    });

    it('is updatable through updateData and produces a new cardData reference', () => {
      const before = service.cardData();

      service.updateData({ secondaryAccentColor: '#123456' });

      const after = service.cardData();
      expect(after).not.toBe(before);
      expect(after.secondaryAccentColor).toBe('#123456');
    });

    it('preserves other cardData fields when only secondaryAccentColor changes', () => {
      const titleBefore = service.cardData().title;
      const accentBefore = service.cardData().accentColor;

      service.updateData({ secondaryAccentColor: '#abcdef' });

      const after = service.cardData();
      expect(after.title).toBe(titleBefore);
      expect(after.accentColor).toBe(accentBefore);
      expect(after.secondaryAccentColor).toBe('#abcdef');
    });
  });

  describe('stellar map filter defaults', () => {
    it('should show deep-sky objects that only have a survey number by default', () => {
      expect(service.stellarMapData().filters.onlyNamed).toBeFalse();
    });

    it('should hide objects that do not show in the picture by default', () => {
      expect(service.stellarMapData().filters.onlyDetected).toBeTrue();
    });

    it('should keep anonymous field stars and quasars off by default', () => {
      const filters = service.stellarMapData().filters;
      expect(filters.showFieldStars).toBeFalse();
      expect(filters.showQuasars).toBeFalse();
    });

    it('should keep named stars, HD stars and every deep-sky type on by default', () => {
      const filters = service.stellarMapData().filters;
      expect(filters.showNamedStars).toBeTrue();
      expect(filters.showHDStars).toBeTrue();
      expect(filters.showGalaxies).toBeTrue();
      expect(filters.showOpenClusters).toBeTrue();
      expect(filters.showGlobularClusters).toBeTrue();
      expect(filters.showPlanetaryNebulae).toBeTrue();
      expect(filters.showNebulae).toBeTrue();
    });
  });
});

describe('CardDataService annotation filters', () => {
  let service: CardDataService;

  /** A catalogue object of the given type. */
  const makeObject = (id: string, type: string, extra: Partial<ImageAnnotation> = {}): ImageAnnotation => ({
    id,
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: id,
    name: id,
    visible: true,
    source: 'local',
    type,
    ...extra,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CardDataService);
    service.stellarMapData.update((d) => ({
      ...d,
      annotations: [makeObject('PGC 1', 'G'), makeObject('Quasar 1', 'QSO', { isDetected: true })],
    }));
  });

  describe('updateAnnotationFilters', () => {
    it('should change the given filters and leave the others as they are', () => {
      const before = service.stellarMapData().filters;

      service.updateAnnotationFilters({ onlyDetected: false });

      expect(service.stellarMapData().filters).toEqual({ ...before, onlyDetected: false });
    });

    it('should replace the filters object rather than change it in place', () => {
      const before = service.stellarMapData().filters;

      service.updateAnnotationFilters({ showQuasars: true });

      expect(service.stellarMapData().filters).not.toBe(before);
      expect(before.showQuasars).toBeFalse();
    });
  });

  describe('revealAnnotation', () => {
    it('should select the annotation', () => {
      service.revealAnnotation('PGC 1');

      expect(service.selectedAnnotationId()).toBe('PGC 1');
    });

    it('should leave the map document untouched for an annotation that is already drawn', () => {
      const before = service.stellarMapData();

      service.revealAnnotation('PGC 1');

      expect(service.stellarMapData()).toBe(before);
    });

    it('should switch on the type toggle that hides the annotation, and nothing else', () => {
      const before = service.stellarMapData().filters;
      expect(before.showQuasars).toBeFalse();

      service.revealAnnotation('Quasar 1');

      expect(service.stellarMapData().filters).toEqual({ ...before, showQuasars: true });
      expect(service.selectedAnnotationId()).toBe('Quasar 1');
    });

    it('should do nothing for an id that is not on the map', () => {
      const before = service.stellarMapData();
      service.selectAnnotation('PGC 1');

      service.revealAnnotation('missing');

      expect(service.stellarMapData()).toBe(before);
      expect(service.selectedAnnotationId()).toBe('PGC 1');
      expect(service.revealRequest()).toBeNull();
    });

    it('should have no reveal request before anything is found', () => {
      expect(service.revealRequest()).toBeNull();
    });

    it('should publish a reveal request for the annotation, so the map can bring it into view', () => {
      service.revealAnnotation('PGC 1');

      expect(service.revealRequest()).toEqual({ annotationId: 'PGC 1' });
    });

    it('should publish a new request each time, even for the same annotation', () => {
      service.revealAnnotation('PGC 1');
      const first = service.revealRequest();

      service.revealAnnotation('PGC 1');

      expect(service.revealRequest()).toEqual({ annotationId: 'PGC 1' });
      expect(service.revealRequest()).not.toBe(first);
    });

    it('should not publish a request when the selection changes any other way', () => {
      service.selectAnnotation('PGC 1');

      expect(service.revealRequest()).toBeNull();
    });
  });
});

describe('CardDataService kind colours', () => {
  const KINDS: readonly ColoredAnnotationKind[] = [
    'galaxy',
    'open-cluster',
    'globular-cluster',
    'planetary-nebula',
    'nebula',
    'quasar',
    'star',
    'galaxy-cluster',
  ];

  /** A palette with a known, distinct colour per kind, standing in for the theme tokens. */
  function paletteColor(kind: ColoredAnnotationKind): string {
    return `#0000${(KINDS.indexOf(kind) + 1).toString(16).padStart(2, '0')}`;
  }

  let service: CardDataService;
  let palette: { kindStyles: jasmine.Spy<AnnotationPaletteService['kindStyles']> };

  beforeEach(() => {
    palette = {
      kindStyles: jasmine
        .createSpy('kindStyles')
        .and.callFake(() =>
          buildKindStyles((kind) => ({ color: paletteColor(kind), labelColor: paletteColor(kind) })),
        ),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: AnnotationPaletteService, useValue: palette }],
    });
    service = TestBed.inject(CardDataService);
  });

  it('should seed a ring and label colour for every kind from the palette', () => {
    const styles = service.stellarMapData().kindStyles;
    for (const kind of KINDS) {
      expect(styles[kind]).toEqual({ color: paletteColor(kind), labelColor: paletteColor(kind) });
    }
  });

  it('should seed with the default global colours as the fallback for unreadable tokens', () => {
    expect(palette.kindStyles).toHaveBeenCalledOnceWith(DEFAULT_GLOBAL_ANNOTATION_SETTINGS);
  });

  describe('updateKindColor', () => {
    it('should set both the ring and the label colour of that kind', () => {
      service.updateKindColor('galaxy', '#123456');

      expect(service.stellarMapData().kindStyles.galaxy).toEqual({
        color: '#123456',
        labelColor: '#123456',
      });
    });

    it('should leave every other kind as it was', () => {
      service.updateKindColor('galaxy', '#123456');

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS.filter((k) => k !== 'galaxy')) {
        expect(styles[kind].color).toBe(paletteColor(kind));
      }
    });

    it('should replace the document and the colour record instead of mutating them', () => {
      const before = service.stellarMapData();

      service.updateKindColor('nebula', '#123456');

      const after = service.stellarMapData();
      expect(after).not.toBe(before);
      expect(after.kindStyles).not.toBe(before.kindStyles);
      expect(before.kindStyles.nebula.color).toBe(paletteColor('nebula'));
    });
  });

  describe('updateKindColorField', () => {
    it('should set only the ring colour of that kind', () => {
      service.updateKindColorField('star', 'color', '#123456');

      expect(service.stellarMapData().kindStyles.star).toEqual({
        color: '#123456',
        labelColor: paletteColor('star'),
      });
    });

    it('should set only the label colour of that kind', () => {
      service.updateKindColorField('star', 'labelColor', '#654321');

      expect(service.stellarMapData().kindStyles.star).toEqual({
        color: paletteColor('star'),
        labelColor: '#654321',
      });
    });

    it('should not mutate the previous colour record', () => {
      const before = service.stellarMapData().kindStyles;

      service.updateKindColorField('star', 'color', '#123456');

      expect(before.star.color).toBe(paletteColor('star'));
      expect(service.stellarMapData().kindStyles.star).not.toBe(before.star);
    });
  });

  describe('applyColorToAllKinds', () => {
    it('should give every kind the same ring colour and keep their label colours', () => {
      service.applyColorToAllKinds('color', '#abcdef');

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).toEqual({ color: '#abcdef', labelColor: paletteColor(kind) });
      }
    });

    it('should give every kind the same label colour and keep their ring colours', () => {
      service.applyColorToAllKinds('labelColor', '#abcdef');

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).toEqual({ color: paletteColor(kind), labelColor: '#abcdef' });
      }
    });

    it("should leave an object's own colour override alone", () => {
      service.addAnnotation({
        id: 'm81',
        xPercent: 50,
        yPercent: 50,
        radiusDb: 40,
        label: 'M 81',
        visible: true,
        source: 'local',
        type: 'G',
        style: { color: '#ff0000' },
      });

      service.applyColorToAllKinds('color', '#abcdef');

      expect(service.stellarMapData().annotations[0].style?.color).toBe('#ff0000');
    });

    it('should not mutate the previous colour record', () => {
      const before = service.stellarMapData().kindStyles;

      service.applyColorToAllKinds('color', '#abcdef');

      expect(before.galaxy.color).toBe(paletteColor('galaxy'));
    });
  });

  describe('resetKindColors', () => {
    it('should restore every kind to its palette colour', () => {
      service.updateKindColor('galaxy', '#123456');
      service.applyColorToAllKinds('labelColor', '#abcdef');

      service.resetKindColors();

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).toEqual({ color: paletteColor(kind), labelColor: paletteColor(kind) });
      }
    });

    it('should pass the current global colours as the fallback for unreadable tokens', () => {
      service.updateGlobalAnnotationSettings({ color: '#111111', labelColor: '#222222' });

      service.resetKindColors();

      const fallback = palette.kindStyles.calls.mostRecent().args[0];
      expect(fallback.color).toBe('#111111');
      expect(fallback.labelColor).toBe('#222222');
    });

    it('should leave the global colours and the filters untouched', () => {
      service.updateGlobalAnnotationSettings({ color: '#111111' });
      const filtersBefore = service.stellarMapData().filters;

      service.resetKindColors();

      expect(service.stellarMapData().globalAnnotationSettings.color).toBe('#111111');
      expect(service.stellarMapData().filters).toBe(filtersBefore);
    });
  });
});
