import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type {
  AnnotationKindStyle,
  ColoredAnnotationKind,
} from '../models/annotation-kind.model';
import { ANNOTATION_KIND_COLOR_TOKENS } from './annotation-palette.constants';
import { AnnotationPaletteService } from './annotation-palette.service';

/** Colours a caller passes for kinds whose token cannot be read. Not a palette colour. */
const FALLBACK: AnnotationKindStyle = { color: '#0a0a0a', labelColor: '#0b0b0b' };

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

describe('AnnotationPaletteService', () => {
  const root = document.documentElement;

  /** Overrides one theme token on the document root with a test value. */
  function setToken(kind: ColoredAnnotationKind, value: string): void {
    root.style.setProperty(ANNOTATION_KIND_COLOR_TOKENS[kind], value);
  }

  /** Makes one theme token unreadable, as if the theme stylesheet were not loaded. */
  function hideToken(kind: ColoredAnnotationKind): void {
    // `initial` on a custom property computes to "no value at all".
    setToken(kind, 'initial');
  }

  function service(): AnnotationPaletteService {
    return TestBed.inject(AnnotationPaletteService);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    for (const kind of KINDS) {
      root.style.removeProperty(ANNOTATION_KIND_COLOR_TOKENS[kind]);
    }
  });

  it('should read each kind colour from its theme token', () => {
    setToken('galaxy', '#112233');
    setToken('nebula', '#445566');

    const styles = service().kindStyles(FALLBACK);

    expect(styles.galaxy).toEqual({ color: '#112233', labelColor: '#112233' });
    expect(styles.nebula).toEqual({ color: '#445566', labelColor: '#445566' });
  });

  it('should read the planetary nebula colour from the --db-color-ann-planetary token', () => {
    root.style.setProperty('--db-color-ann-planetary', '#a1b2c3');

    expect(service().kindStyles(FALLBACK)['planetary-nebula'].color).toBe('#a1b2c3');
  });

  it('should hand out plain #rrggbb whatever notation the browser reports', () => {
    setToken('galaxy', '   #AABBCC  ');
    setToken('quasar', '#abc');
    setToken('star', 'rgb(1, 2, 3)');

    const styles = service().kindStyles(FALLBACK);

    expect(styles.galaxy.color).toBe('#aabbcc');
    expect(styles.quasar.color).toBe('#aabbcc');
    expect(styles.star.color).toBe('#010203');
  });

  it("should use the caller's fallback colours for a token that cannot be read", () => {
    hideToken('galaxy');

    const styles = service().kindStyles(FALLBACK);

    expect(styles.galaxy).toEqual(FALLBACK);
  });

  it("should use the caller's fallback colours for a token that is not a colour it understands", () => {
    setToken('nebula', 'not-a-colour');

    expect(service().kindStyles(FALLBACK).nebula).toEqual(FALLBACK);
  });

  it('should fall back only for the kinds it could not read', () => {
    setToken('galaxy', '#112233');
    hideToken('star');

    const styles = service().kindStyles(FALLBACK);

    expect(styles.galaxy.color).toBe('#112233');
    expect(styles.star).toEqual(FALLBACK);
  });

  it('should pick up a token that only becomes readable later, such as a late stylesheet', () => {
    const palette = service();
    hideToken('galaxy');
    expect(palette.kindStyles(FALLBACK).galaxy).toEqual(FALLBACK);

    setToken('galaxy', '#112233');

    expect(palette.kindStyles(FALLBACK).galaxy.color).toBe('#112233');
  });

  it('should return a fresh record on every call, so callers never share state', () => {
    const palette = service();
    setToken('galaxy', '#112233');

    const first = palette.kindStyles(FALLBACK);
    const second = palette.kindStyles(FALLBACK);

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.galaxy).not.toBe(first.galaxy);
  });

  it('should find a distinct, plain hex colour for every kind in the loaded theme', () => {
    const styles = service().kindStyles(FALLBACK);

    const rings = KINDS.map((kind) => styles[kind].color);
    for (const ring of rings) {
      expect(ring).toMatch(/^#[0-9a-f]{6}$/);
      expect(ring).not.toBe(FALLBACK.color);
    }
    expect(new Set(rings).size).toBe(KINDS.length);
  });

  it('should fall back for every kind when the document has no window', () => {
    // A document created in memory has no `defaultView`, like a non-browser host.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: document.implementation.createHTMLDocument('') }],
    });

    const styles = service().kindStyles(FALLBACK);

    for (const kind of KINDS) {
      expect(styles[kind]).toEqual(FALLBACK);
    }
  });
});
