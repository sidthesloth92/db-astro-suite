import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ANNOTATION_LABEL_STYLE_OPTIONS } from '../constants/annotation-label-style.constants';
import type { AnnotationKindStyle } from '../models/annotation-kind.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import { buildKindStyles } from '../utils/annotation-kind.util';
import { AnnotationPaletteService } from './annotation-palette.service';
import { AnnotationStyleColorsService } from './annotation-style-colors.service';

/** Colours a caller passes for tokens that cannot be read. Not a theme colour. */
const FALLBACK: AnnotationKindStyle = { color: '#0a0a0a', labelColor: '#0b0b0b' };

/** The theme tokens the global colours of the label styles are read from. */
const TOKENS = {
  minimalRing: '--db-color-ann-minimal-ring',
  minimalText: '--db-color-ann-minimal-text',
  atlasInk: '--db-color-ann-atlas-ink',
  calloutInk: '--db-color-ann-callout-ink',
  untyped: '--db-color-ann-untyped',
  galaxy: '--db-color-ann-galaxy',
  nebula: '--db-color-ann-nebula',
} as const;

const STYLES: readonly AnnotationLabelStyle[] = ['minimal', 'atlas', 'callout', 'signal', 'tag'];

describe('AnnotationStyleColorsService', () => {
  const root = document.documentElement;

  /** Overrides one theme token on the document root with a test value. */
  function setToken(token: string, value: string): void {
    root.style.setProperty(token, value);
  }

  /** Makes one theme token unreadable, as if the theme stylesheet were not loaded. */
  function hideToken(token: string): void {
    // `initial` on a custom property computes to "no value at all".
    setToken(token, 'initial');
  }

  function service(): AnnotationStyleColorsService {
    return TestBed.inject(AnnotationStyleColorsService);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    for (const token of Object.values(TOKENS)) {
      root.style.removeProperty(token);
    }
  });

  describe('global colours', () => {
    it('should start Minimal on its own ring colour and its own text colour', () => {
      setToken(TOKENS.minimalRing, '#112233');
      setToken(TOKENS.minimalText, '#445566');

      expect(service().startingColors('minimal', FALLBACK).global).toEqual({
        color: '#112233',
        labelColor: '#445566',
      });
    });

    it('should start Atlas with one ink for the ring and the text', () => {
      setToken(TOKENS.atlasInk, '#778899');

      expect(service().startingColors('atlas', FALLBACK).global).toEqual({
        color: '#778899',
        labelColor: '#778899',
      });
    });

    it('should start Callout with its own ink for the ring and the text', () => {
      setToken(TOKENS.calloutInk, '#aabbcc');

      expect(service().startingColors('callout', FALLBACK).global).toEqual({
        color: '#aabbcc',
        labelColor: '#aabbcc',
      });
    });

    it('should start Signal and Tag on the colour of untyped objects', () => {
      setToken(TOKENS.untyped, '#ddeeff');

      for (const style of ['signal', 'tag'] as const) {
        expect(service().startingColors(style, FALLBACK).global)
          .withContext(style)
          .toEqual({ color: '#ddeeff', labelColor: '#ddeeff' });
      }
    });

    it('should not mix up the colours of one style with those of another', () => {
      setToken(TOKENS.minimalRing, '#110000');
      setToken(TOKENS.minimalText, '#220000');
      setToken(TOKENS.atlasInk, '#330000');
      setToken(TOKENS.calloutInk, '#440000');
      setToken(TOKENS.untyped, '#550000');

      const rings = STYLES.map((style) => service().startingColors(style, FALLBACK).global.color);

      expect(rings).toEqual(['#110000', '#330000', '#440000', '#550000', '#550000']);
    });

    it('should hand out plain #rrggbb whatever notation the browser reports', () => {
      setToken(TOKENS.minimalRing, '  #ABC ');
      setToken(TOKENS.minimalText, 'rgb(1, 2, 3)');

      expect(service().startingColors('minimal', FALLBACK).global).toEqual({
        color: '#aabbcc',
        labelColor: '#010203',
      });
    });

    it('should find a plain hex colour for every style in the loaded theme', () => {
      for (const option of ANNOTATION_LABEL_STYLE_OPTIONS) {
        const { global } = service().startingColors(option.value, FALLBACK);

        expect(global.color).withContext(option.label).toMatch(/^#[0-9a-f]{6}$/);
        expect(global.labelColor).withContext(option.label).toMatch(/^#[0-9a-f]{6}$/);
        expect(global.color).withContext(option.label).not.toBe(FALLBACK.color);
        expect(global.labelColor).withContext(option.label).not.toBe(FALLBACK.labelColor);
      }
    });
  });

  describe('a token that cannot be read', () => {
    it("should fall back to the caller's ring colour, and keep the text colour it could read", () => {
      hideToken(TOKENS.minimalRing);
      setToken(TOKENS.minimalText, '#445566');

      expect(service().startingColors('minimal', FALLBACK).global).toEqual({
        color: FALLBACK.color,
        labelColor: '#445566',
      });
    });

    it("should fall back to the caller's label colour, and keep the ring colour it could read", () => {
      setToken(TOKENS.minimalRing, '#112233');
      hideToken(TOKENS.minimalText);

      expect(service().startingColors('minimal', FALLBACK).global).toEqual({
        color: '#112233',
        labelColor: FALLBACK.labelColor,
      });
    });

    it("should fall back to the caller's colours for a value that is not a colour it understands", () => {
      setToken(TOKENS.atlasInk, 'not-a-colour');

      expect(service().startingColors('atlas', FALLBACK).global).toEqual(FALLBACK);
    });

    it('should pick the token up once it becomes readable, such as with a late stylesheet', () => {
      const colors = service();
      hideToken(TOKENS.atlasInk);
      expect(colors.startingColors('atlas', FALLBACK).global).toEqual(FALLBACK);

      setToken(TOKENS.atlasInk, '#778899');

      expect(colors.startingColors('atlas', FALLBACK).global.color).toBe('#778899');
    });

    it('should fall back for both global colours when the document has no window', () => {
      // A document created in memory has no `defaultView`, like a non-browser host.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: DOCUMENT, useValue: document.implementation.createHTMLDocument('') }],
      });

      for (const style of STYLES) {
        expect(service().startingColors(style, FALLBACK).global).withContext(style).toEqual(FALLBACK);
      }
    });
  });

  describe('a style the app does not know', () => {
    it('should start like the default style, Atlas', () => {
      setToken(TOKENS.atlasInk, '#778899');
      // A state saved by another version of the app can name a style this one lacks.
      const unknown = 'neon' as AnnotationLabelStyle;

      expect(service().startingColors(unknown, FALLBACK).global).toEqual({
        color: '#778899',
        labelColor: '#778899',
      });
    });
  });

  describe('type colours', () => {
    it('should start every object type in its own palette colour, in every style', () => {
      setToken(TOKENS.galaxy, '#123456');
      setToken(TOKENS.nebula, '#654321');

      for (const style of STYLES) {
        const { kindStyles } = service().startingColors(style, FALLBACK);

        expect(kindStyles.galaxy).withContext(style).toEqual({ color: '#123456', labelColor: '#123456' });
        expect(kindStyles.nebula).withContext(style).toEqual({ color: '#654321', labelColor: '#654321' });
      }
    });

    it('should not give the object types the global colour of the style', () => {
      setToken(TOKENS.atlasInk, '#778899');
      setToken(TOKENS.galaxy, '#123456');

      const colors = service().startingColors('atlas', FALLBACK);

      expect(colors.global.color).toBe('#778899');
      expect(colors.kindStyles.galaxy.color).toBe('#123456');
    });

    it("should hand the caller's fallback colours on to the palette, for types whose token cannot be read", () => {
      const palette = {
        kindStyles: jasmine
          .createSpy('kindStyles')
          .and.callFake((fallback: AnnotationKindStyle) => buildKindStyles(() => ({ ...fallback }))),
      };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: AnnotationPaletteService, useValue: palette }],
      });

      const { kindStyles } = service().startingColors('signal', FALLBACK);

      expect(palette.kindStyles).toHaveBeenCalledOnceWith(FALLBACK);
      expect(kindStyles.star).toEqual(FALLBACK);
    });
  });

  it('should return fresh colours on every call, so callers never share state', () => {
    const colors = service();

    const first = colors.startingColors('atlas', FALLBACK);
    const second = colors.startingColors('atlas', FALLBACK);

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.global).not.toBe(first.global);
    expect(second.kindStyles).not.toBe(first.kindStyles);
  });
});
