import { TestBed } from '@angular/core/testing';
import { DEEP_SKY_MAGNITUDE_ALL } from '../constants/annotation-magnitude.constants';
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

    it('should keep the numbered LDN and LBN nebulae off by default', () => {
      expect(service.stellarMapData().filters.showLyndsNebulae).toBeFalse();
    });

    it('should show deep-sky objects of every magnitude by default: the slider starts on "All"', () => {
      expect(service.stellarMapData().filters.maxDeepSkyMagnitude).toBe(DEEP_SKY_MAGNITUDE_ALL);
    });
  });

  describe('stellar map style defaults', () => {
    it('should draw labels in the Atlas style', () => {
      expect(service.stellarMapData().globalAnnotationSettings.labelStyle).toBe('atlas');
    });

    it('should draw annotation lines 3 px thick', () => {
      expect(service.stellarMapData().globalAnnotationSettings.thickness).toBe(3);
    });

    it('should size labels by importance', () => {
      expect(service.stellarMapData().globalAnnotationSettings.sizeLabelsByImportance).toBeTrue();
    });

    it('should leave "Use one color" off', () => {
      expect(service.stellarMapData().kindStylesBeforeOneColor).toBeFalsy();
    });
  });

  describe('resetStellarMap', () => {
    const annotation: ImageAnnotation = {
      id: 'm81',
      xPercent: 50,
      yPercent: 50,
      radiusDb: 40,
      label: 'M 81',
      visible: true,
      source: 'local',
      type: 'G',
    };

    it('should clear the image, the objects and the selection, and return the filters to their defaults', () => {
      const defaults = service.stellarMapData().filters;
      service.stellarMapData.update((d) => ({
        ...d,
        backgroundImage: 'data:image/png;base64,AAAA',
        naturalWidth: 6000,
        naturalHeight: 4000,
        filters: { ...d.filters, showLyndsNebulae: true, maxDeepSkyMagnitude: 12, showQuasars: true },
      }));
      service.addAnnotation(annotation);

      service.resetStellarMap();

      const data = service.stellarMapData();
      expect(data.backgroundImage).toBeNull();
      expect(data.rawFile).toBeNull();
      expect(data.annotations).toEqual([]);
      expect(service.selectedAnnotationId()).toBeNull();
      expect(data.filters).toEqual(defaults);
    });

    it('should return the style settings to their defaults but keep the chosen label style and label sizing', () => {
      service.setLabelStyle('signal');
      service.updateGlobalAnnotationSettings({
        sizeLabelsByImportance: false,
        thickness: 9,
        fontSize: 2,
        showFieldStarLabels: true,
      });

      service.resetStellarMap();

      const settings = service.stellarMapData().globalAnnotationSettings;
      expect(settings.labelStyle).toBe('signal');
      expect(settings.sizeLabelsByImportance).toBeFalse();
      expect(settings.thickness).toBe(3);
      expect(settings.fontSize).toBe(1);
      expect(settings.showFieldStarLabels).toBeFalse();
    });

    it('should switch "Use one color" off and start the colours of the style again', () => {
      service.setLabelStyle('minimal');
      const startingColors = service.stellarMapData().kindStyles;
      const startingGlobal = service.stellarMapData().globalAnnotationSettings.color;
      service.updateGlobalAnnotationSettings({ color: '#111111' });
      service.updateKindColor('galaxy', '#123456');
      service.toggleOneKindColor();

      service.resetStellarMap();

      const data = service.stellarMapData();
      expect(data.kindStylesBeforeOneColor).toBeFalsy();
      expect(data.kindStyles).toEqual(startingColors);
      expect(data.globalAnnotationSettings.color).toBe(startingGlobal);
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

  it('should start every kind in its own palette colour', () => {
    const styles = service.stellarMapData().kindStyles;
    for (const kind of KINDS) {
      expect(styles[kind]).toEqual({ color: paletteColor(kind), labelColor: paletteColor(kind) });
    }
  });

  it('should ask the palette with the default global colours as the fallback for unreadable tokens', () => {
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
    /** The Circle and Label colours of the Style panel before a colour is picked. */
    const CIRCLE = '#111111';
    const LABEL = '#222222';

    beforeEach(() => {
      service.updateGlobalAnnotationSettings({ color: CIRCLE, labelColor: LABEL });
    });

    it('should store the picked circle colour as the global circle colour', () => {
      service.applyColorToAllKinds('color', '#abcdef');

      const settings = service.stellarMapData().globalAnnotationSettings;
      expect(settings.color).toBe('#abcdef');
      expect(settings.labelColor).toBe(LABEL);
    });

    it('should store the picked label colour as the global label colour', () => {
      service.applyColorToAllKinds('labelColor', '#abcdef');

      const settings = service.stellarMapData().globalAnnotationSettings;
      expect(settings.labelColor).toBe('#abcdef');
      expect(settings.color).toBe(CIRCLE);
    });

    it("should give every kind the Style panel's circle and label colours when a circle colour is picked", () => {
      service.applyColorToAllKinds('color', '#abcdef');

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color: '#abcdef', labelColor: LABEL });
      }
    });

    it("should give every kind the Style panel's circle and label colours when a label colour is picked", () => {
      service.applyColorToAllKinds('labelColor', '#abcdef');

      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color: CIRCLE, labelColor: '#abcdef' });
      }
    });

    it('should switch "Use one color" on and remember the type colours it replaced', () => {
      service.updateKindColor('galaxy', '#123456');
      const before = service.stellarMapData().kindStyles;

      service.applyColorToAllKinds('color', '#abcdef');

      expect(service.stellarMapData().kindStylesBeforeOneColor).toEqual(before);
    });

    it('should bring the type colours back, a changed one included, when "Use one color" is switched off afterwards', () => {
      service.updateKindColor('galaxy', '#123456');
      service.applyColorToAllKinds('color', '#abcdef');

      service.toggleOneKindColor();

      const data = service.stellarMapData();
      expect(data.kindStylesBeforeOneColor).toBeFalsy();
      expect(data.kindStyles.galaxy).toEqual({ color: '#123456', labelColor: '#123456' });
      for (const kind of KINDS.filter((k) => k !== 'galaxy')) {
        expect(data.kindStyles[kind])
          .withContext(kind)
          .toEqual({ color: paletteColor(kind), labelColor: paletteColor(kind) });
      }
      // The picked colour stays the Style panel's.
      expect(data.globalAnnotationSettings.color).toBe('#abcdef');
    });

    it('should keep what was remembered when a second colour is picked', () => {
      const typeColors = service.stellarMapData().kindStyles;
      service.applyColorToAllKinds('color', '#abcdef');

      service.applyColorToAllKinds('labelColor', '#fedcba');

      const data = service.stellarMapData();
      expect(data.kindStylesBeforeOneColor).toEqual(typeColors);
      for (const kind of KINDS) {
        expect(data.kindStyles[kind]).withContext(kind).toEqual({ color: '#abcdef', labelColor: '#fedcba' });
      }
    });

    it('should keep what was remembered when "Use one color" was on already', () => {
      const typeColors = service.stellarMapData().kindStyles;
      service.toggleOneKindColor();

      service.applyColorToAllKinds('color', '#abcdef');

      expect(service.stellarMapData().kindStylesBeforeOneColor).toEqual(typeColors);
      service.toggleOneKindColor();
      expect(service.stellarMapData().kindStyles).toEqual(typeColors);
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

    it('should not mutate the previous document or colour record', () => {
      const before = service.stellarMapData();

      service.applyColorToAllKinds('color', '#abcdef');

      expect(before.kindStyles.galaxy.color).toBe(paletteColor('galaxy'));
      expect(before.globalAnnotationSettings.color).toBe(CIRCLE);
      expect(before.kindStylesBeforeOneColor).toBeFalsy();
      expect(service.stellarMapData()).not.toBe(before);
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

  describe('"Use one color"', () => {
    /** The Circle and Label colours of the Style panel in these tests. */
    const CIRCLE = '#111111';
    const LABEL = '#222222';

    /** Whether "Use one color" is on. */
    function isOneColorOn(): boolean {
      return !!service.stellarMapData().kindStylesBeforeOneColor;
    }

    /** Expects every kind to be drawn in the given ring and label colour. */
    function expectEveryKind(color: string, labelColor: string): void {
      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS) {
        expect(styles[kind]).withContext(kind).toEqual({ color, labelColor });
      }
    }

    /** Expects every kind but the given ones to be drawn in its palette colour. */
    function expectPaletteColors(except: readonly ColoredAnnotationKind[] = []): void {
      const styles = service.stellarMapData().kindStyles;
      for (const kind of KINDS.filter((k) => !except.includes(k))) {
        expect(styles[kind])
          .withContext(kind)
          .toEqual({ color: paletteColor(kind), labelColor: paletteColor(kind) });
      }
    }

    beforeEach(() => {
      service.updateGlobalAnnotationSettings({ color: CIRCLE, labelColor: LABEL });
    });

    describe('toggleOneKindColor', () => {
      it('should be off until it is switched on', () => {
        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });

      it("should give every kind the Style panel's circle and label colours when switched on", () => {
        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeTrue();
        expectEveryKind(CIRCLE, LABEL);
      });

      it('should remember the type colours it replaced', () => {
        const before = service.stellarMapData().kindStyles;

        service.toggleOneKindColor();

        expect(service.stellarMapData().kindStylesBeforeOneColor).toEqual(before);
      });

      it('should bring the type colours back when switched off', () => {
        service.toggleOneKindColor();

        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });

      it('should bring back a colour the user had changed, not the palette colour', () => {
        service.updateKindColor('galaxy', '#123456');
        service.updateKindColorField('star', 'labelColor', '#654321');
        service.toggleOneKindColor();

        service.toggleOneKindColor();

        const styles = service.stellarMapData().kindStyles;
        expect(styles.galaxy).toEqual({ color: '#123456', labelColor: '#123456' });
        expect(styles.star).toEqual({ color: paletteColor('star'), labelColor: '#654321' });
        expectPaletteColors(['galaxy', 'star']);
      });

      it('should take the colours the Style panel has at the moment it is switched on', () => {
        service.toggleOneKindColor();
        service.toggleOneKindColor();
        service.updateGlobalAnnotationSettings({ color: '#aa0000', labelColor: '#00bb00' });

        service.toggleOneKindColor();

        expectEveryKind('#aa0000', '#00bb00');
      });

      it("should leave an object's own colour alone, on and off", () => {
        service.addAnnotation({
          id: 'm81',
          xPercent: 50,
          yPercent: 50,
          radiusDb: 40,
          label: 'M 81',
          visible: true,
          source: 'local',
          type: 'G',
          style: { color: '#ff0000', labelColor: '#00ff00' },
        });

        service.toggleOneKindColor();
        expect(service.stellarMapData().annotations[0].style).toEqual({
          color: '#ff0000',
          labelColor: '#00ff00',
        });

        service.toggleOneKindColor();
        expect(service.stellarMapData().annotations[0].style).toEqual({
          color: '#ff0000',
          labelColor: '#00ff00',
        });
      });

      it('should leave the global colours and the filters as they are', () => {
        const filtersBefore = service.stellarMapData().filters;

        service.toggleOneKindColor();
        service.toggleOneKindColor();

        const data = service.stellarMapData();
        expect(data.globalAnnotationSettings.color).toBe(CIRCLE);
        expect(data.globalAnnotationSettings.labelColor).toBe(LABEL);
        expect(data.filters).toBe(filtersBefore);
      });

      it('should replace the document and the colour record instead of mutating them', () => {
        const before = service.stellarMapData();

        service.toggleOneKindColor();

        const after = service.stellarMapData();
        expect(after).not.toBe(before);
        expect(after.kindStyles).not.toBe(before.kindStyles);
        expect(before.kindStyles.galaxy.color).toBe(paletteColor('galaxy'));
        expect(before.kindStylesBeforeOneColor).toBeFalsy();
      });
    });

    describe('resetKindColors while it is on', () => {
      it('should restore the palette colours and switch it off', () => {
        service.toggleOneKindColor();

        service.resetKindColors();

        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });

      it('should restore the palette colours over a colour the user had changed before', () => {
        service.updateKindColor('galaxy', '#123456');
        service.toggleOneKindColor();

        service.resetKindColors();

        expectPaletteColors();
      });

      it('should leave the next click on "Use one color" to switch it on again', () => {
        service.toggleOneKindColor();
        service.resetKindColors();

        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeTrue();
        expectEveryKind(CIRCLE, LABEL);
      });
    });

    describe('resetKindColors while it is off', () => {
      it('should leave it off', () => {
        service.resetKindColors();

        expect(isOneColorOn()).toBeFalse();
      });
    });

    describe('setLabelStyle while it is on', () => {
      const root = document.documentElement;

      beforeEach(() => {
        // The global colours Minimal starts with, standing in for the theme.
        root.style.setProperty('--db-color-ann-minimal-ring', '#aa0000');
        root.style.setProperty('--db-color-ann-minimal-text', '#00bb00');
      });

      afterEach(() => {
        root.style.removeProperty('--db-color-ann-minimal-ring');
        root.style.removeProperty('--db-color-ann-minimal-text');
      });

      it('should stay on', () => {
        service.toggleOneKindColor();

        service.setLabelStyle('minimal');

        expect(isOneColorOn()).toBeTrue();
        expect(service.stellarMapData().globalAnnotationSettings.labelStyle).toBe('minimal');
      });

      it('should draw every kind in the starting colours of the new style', () => {
        service.toggleOneKindColor();

        service.setLabelStyle('minimal');

        const settings = service.stellarMapData().globalAnnotationSettings;
        expect(settings.color).toBe('#aa0000');
        expect(settings.labelColor).toBe('#00bb00');
        expectEveryKind('#aa0000', '#00bb00');
      });

      it("should bring back the new style's type colours, not the ones remembered, when it is switched off", () => {
        service.updateKindColor('galaxy', '#123456');
        service.toggleOneKindColor();
        service.setLabelStyle('minimal');

        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });
    });

    describe('setLabelStyle while it is off', () => {
      it('should leave it off and start every kind in its own colour', () => {
        service.updateKindColor('galaxy', '#123456');

        service.setLabelStyle('signal');

        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });
    });

    describe('updateKindColor while it is on', () => {
      beforeEach(() => {
        service.toggleOneKindColor();
      });

      it('should switch it off', () => {
        service.updateKindColor('galaxy', '#123456');

        expect(isOneColorOn()).toBeFalse();
      });

      it('should keep the colours shown: the new colour for that kind, the one colour for the others', () => {
        service.updateKindColor('galaxy', '#123456');

        const styles = service.stellarMapData().kindStyles;
        expect(styles.galaxy).toEqual({ color: '#123456', labelColor: '#123456' });
        for (const kind of KINDS.filter((k) => k !== 'galaxy')) {
          expect(styles[kind]).withContext(kind).toEqual({ color: CIRCLE, labelColor: LABEL });
        }
      });

      it('should not bring the earlier type colours back on the next click', () => {
        service.updateKindColor('galaxy', '#123456');

        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeTrue();
        expectEveryKind(CIRCLE, LABEL);
      });
    });

    describe('updateKindColorField while it is on', () => {
      it('should switch it off and keep the colours shown', () => {
        service.toggleOneKindColor();

        service.updateKindColorField('star', 'labelColor', '#654321');

        expect(isOneColorOn()).toBeFalse();
        const styles = service.stellarMapData().kindStyles;
        expect(styles.star).toEqual({ color: CIRCLE, labelColor: '#654321' });
        expect(styles.galaxy).toEqual({ color: CIRCLE, labelColor: LABEL });
      });
    });

    describe('applyColorToAllKinds while it is on', () => {
      it('should recolour every kind, stay on, and still bring the type colours back when switched off', () => {
        service.toggleOneKindColor();

        service.applyColorToAllKinds('color', '#abcdef');

        expect(isOneColorOn()).toBeTrue();
        expectEveryKind('#abcdef', LABEL);

        service.toggleOneKindColor();
        expectPaletteColors();
      });
    });

    describe('applyColorToAllKinds while it is off', () => {
      it('should switch it on, so the toggle agrees with the one colour the map is drawn in', () => {
        service.applyColorToAllKinds('labelColor', '#abcdef');

        expect(isOneColorOn()).toBeTrue();
        expectEveryKind(CIRCLE, '#abcdef');
      });

      it('should let "Use one color" bring the type colours back without a reset', () => {
        service.applyColorToAllKinds('color', '#abcdef');

        service.toggleOneKindColor();

        expect(isOneColorOn()).toBeFalse();
        expectPaletteColors();
      });
    });
  });
});
