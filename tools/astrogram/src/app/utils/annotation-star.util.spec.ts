import type { ImageAnnotation } from '../models/annotation.models';
import { ANONYMOUS_STAR_RADIUS_SCALE } from './annotation-star.constants';
import { classifyStar, isAnonymousStar, resolveAnnotationRadius } from './annotation-star.util';

/** A star annotation; override any field per case. */
function star(extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 's',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 8,
    label: 'Gaia DR3 123',
    name: 'Gaia DR3 123',
    visible: true,
    source: 'local',
    type: 'Star',
    ...extra,
  };
}

describe('classifyStar', () => {
  it('should treat a star with a proper name as named', () => {
    expect(classifyStar(star({ commonName: 'Vega', label: 'Vega' }))).toBe('named');
  });

  it('should treat a Henry Draper catalogue star as HD', () => {
    expect(classifyStar(star({ catalog: 'HD', name: 'HD 46105', label: 'HD 46105' }))).toBe('hd');
  });

  it('should recognise an HD star from its name or label when the catalogue tag is missing', () => {
    expect(classifyStar(star({ name: 'HD 46105', label: 'TYC 1-2-3' }))).toBe('hd');
    expect(classifyStar(star({ name: 'TYC 1-2-3', label: 'hd 46105' }))).toBe('hd');
  });

  it('should keep an HD star under the HD toggle even when it also has a proper name', () => {
    expect(classifyStar(star({ catalog: 'HD', commonName: 'Vega' }))).toBe('hd');
  });

  it('should treat a star that is neither named nor HD as a field star', () => {
    expect(classifyStar(star())).toBe('field');
    expect(classifyStar(star({ commonName: '' }))).toBe('field');
  });
});

describe('isAnonymousStar', () => {
  it('should be true for a survey star with no name and no HD number', () => {
    expect(isAnonymousStar(star())).toBeTrue();
  });

  it('should be false for named and HD stars', () => {
    expect(isAnonymousStar(star({ commonName: 'Vega' }))).toBeFalse();
    expect(isAnonymousStar(star({ catalog: 'HD' }))).toBeFalse();
  });

  it('should be false for anything that is not a star', () => {
    expect(isAnonymousStar(star({ type: 'G' }))).toBeFalse();
    expect(isAnonymousStar(star({ type: undefined }))).toBeFalse();
    expect(isAnonymousStar(star({ source: 'custom' }))).toBeFalse();
  });

  it('should trust a kind the caller has already worked out', () => {
    expect(isAnonymousStar(star(), 'star')).toBeTrue();
    expect(isAnonymousStar(star(), 'galaxy')).toBeFalse();
  });
});

describe('resolveAnnotationRadius', () => {
  it('should draw an anonymous star smaller than its catalogue radius', () => {
    const radius = resolveAnnotationRadius(star({ radiusDb: 8 }));
    expect(radius).toBe(8 * ANONYMOUS_STAR_RADIUS_SCALE);
    expect(radius).toBeLessThan(8);
  });

  it('should keep the catalogue radius for named stars, HD stars and deep-sky objects', () => {
    expect(resolveAnnotationRadius(star({ commonName: 'Vega', radiusDb: 8 }))).toBe(8);
    expect(resolveAnnotationRadius(star({ catalog: 'HD', radiusDb: 8 }))).toBe(8);
    expect(resolveAnnotationRadius(star({ type: 'G', radiusDb: 40 }))).toBe(40);
  });

  it('should let the user size override win, even on an anonymous star', () => {
    expect(resolveAnnotationRadius(star({ style: { radiusOverride: 30 } }))).toBe(30);
    expect(resolveAnnotationRadius(star({ type: 'G', style: { radiusOverride: 12 } }))).toBe(12);
  });
});
