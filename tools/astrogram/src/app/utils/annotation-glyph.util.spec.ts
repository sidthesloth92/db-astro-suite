import type { AnnotationKind } from '../models/annotation-kind.model';
import {
  GALAXY_ELLIPSE_MINOR_RATIO,
  GALAXY_ELLIPSE_TILT_DEG,
  NEBULA_SQUARE_CORNER_RATIO,
  NEBULA_SQUARE_HALF_RATIO,
  PLANETARY_INNER_RATIO,
  STAR_CROSSHAIR_INNER_RATIO,
  SUPERNOVA_INNER_RATIO,
} from './annotation-glyph.constants';
import {
  axisTicksPath,
  buildBracketGlyph,
  buildKindGlyph,
  buildLeaderGlyph,
  circlePath,
  ellipsePath,
  roundedSquarePath,
} from './annotation-glyph.util';

const KINDS: readonly AnnotationKind[] = [
  'galaxy',
  'galaxy-cluster',
  'open-cluster',
  'globular-cluster',
  'nebula',
  'planetary-nebula',
  'supernova-remnant',
  'quasar',
  'star',
  'other',
];

/** Every number written in a piece of path data. */
function numbersIn(d: string): number[] {
  return (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

describe('circlePath', () => {
  it('should draw a full circle around the origin as two half arcs', () => {
    expect(circlePath(10)).toBe('M-10 0A10 10 0 0 1 10 0A10 10 0 0 1 -10 0Z');
  });

  it('should round its coordinates to two decimals', () => {
    expect(circlePath(3.14159)).toBe('M-3.14 0A3.14 3.14 0 0 1 3.14 0A3.14 3.14 0 0 1 -3.14 0Z');
  });
});

describe('ellipsePath', () => {
  it('should draw an ellipse around the origin from one end of its long axis and back', () => {
    expect(ellipsePath(10, 6, 0)).toBe('M10 0A10 6 0 0 1 -10 0A10 6 0 0 1 10 0Z');
  });

  it('should lean up to the right for a negative tilt', () => {
    const d = ellipsePath(10, 6, -30);
    const [startX, startY] = numbersIn(d);

    // SVG y points down, so the right end of the long axis is raised.
    expect(startX).toBeCloseTo(8.66, 2);
    expect(startY).toBeCloseTo(-5, 2);
    expect(d).toContain('A10 6 -30 0 1');
  });

  it('should end where it starts, so the outline is closed', () => {
    const d = ellipsePath(20, 12, -28);
    const numbers = numbersIn(d);

    expect(numbers.slice(-2)).toEqual(numbers.slice(0, 2));
    expect(d.endsWith('Z')).toBeTrue();
  });
});

describe('roundedSquarePath', () => {
  it('should draw a square around the origin with its corners rounded', () => {
    expect(roundedSquarePath(10, 3)).toBe(
      'M-7 -10H7A3 3 0 0 1 10 -7V7A3 3 0 0 1 7 10H-7A3 3 0 0 1 -10 7V-7A3 3 0 0 1 -7 -10Z',
    );
  });

  it('should stay within its half-side on every side', () => {
    for (const value of numbersIn(roundedSquarePath(8.8, 2.64))) {
      expect(Math.abs(value)).toBeLessThanOrEqual(8.8);
    }
  });
});

describe('axisTicksPath', () => {
  it('should draw four ticks on the axes, each from the inner to the outer distance', () => {
    expect(axisTicksPath(5, 10)).toBe('M0 -10V-5M0 5V10M-10 0H-5M5 0H10');
  });

  it('should leave the centre empty', () => {
    const d = axisTicksPath(5, 10);

    // No tick starts or ends closer to the origin than the inner distance.
    for (const segment of d.split('M').filter((part) => part.length > 0)) {
      const reach = numbersIn(segment).filter((value) => value !== 0);
      for (const value of reach) {
        expect(Math.abs(value)).withContext(segment).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe('buildKindGlyph', () => {
  it('should draw a galaxy as a tilted ellipse', () => {
    expect(buildKindGlyph('galaxy', 10)).toEqual([
      { d: ellipsePath(10, 10 * GALAXY_ELLIPSE_MINOR_RATIO, GALAXY_ELLIPSE_TILT_DEG) },
    ]);
    expect(GALAXY_ELLIPSE_TILT_DEG).toBeLessThan(0);
  });

  it('should draw a galaxy cluster as the same ellipse, dashed', () => {
    const [galaxy] = buildKindGlyph('galaxy', 10);
    const [cluster, ...rest] = buildKindGlyph('galaxy-cluster', 10);

    expect(rest).toEqual([]);
    expect(cluster.d).toBe(galaxy.d);
    expect(cluster.dash).toBe('3.6 3');
    expect(galaxy.dash).toBeUndefined();
  });

  it('should draw an open cluster as a dashed circle', () => {
    expect(buildKindGlyph('open-cluster', 10)).toEqual([{ d: circlePath(10), dash: '3.6 3' }]);
  });

  it('should draw a globular cluster as a circle with a cross through it', () => {
    expect(buildKindGlyph('globular-cluster', 10)).toEqual([
      { d: circlePath(10) },
      { d: 'M0 -10V10M-10 0H10' },
    ]);
  });

  it('should draw a nebula as a rounded square', () => {
    const half = 10 * NEBULA_SQUARE_HALF_RATIO;

    expect(buildKindGlyph('nebula', 10)).toEqual([
      { d: roundedSquarePath(half, half * NEBULA_SQUARE_CORNER_RATIO) },
    ]);
  });

  it('should draw a planetary nebula as a circle with four ticks out to the full radius', () => {
    const inner = 10 * PLANETARY_INNER_RATIO;

    expect(buildKindGlyph('planetary-nebula', 10)).toEqual([
      { d: circlePath(inner), cap: 'round' },
      { d: axisTicksPath(inner, 10), cap: 'round' },
    ]);
  });

  it('should draw a supernova remnant as a double ring', () => {
    expect(buildKindGlyph('supernova-remnant', 10)).toEqual([
      { d: circlePath(10) },
      { d: circlePath(10 * SUPERNOVA_INNER_RATIO) },
    ]);
  });

  it('should draw a quasar as a diamond', () => {
    expect(buildKindGlyph('quasar', 10)).toEqual([{ d: 'M0 -10L10 0L0 10L-10 0Z', join: 'round' }]);
  });

  it('should draw a star as an open crosshair that leaves the star itself visible', () => {
    expect(buildKindGlyph('star', 10)).toEqual([
      { d: axisTicksPath(10 * STAR_CROSSHAIR_INNER_RATIO, 10), cap: 'round' },
    ]);
    expect(STAR_CROSSHAIR_INNER_RATIO).toBeGreaterThan(0);
  });

  it('should draw anything else as a plain circle', () => {
    expect(buildKindGlyph('other', 10)).toEqual([{ d: circlePath(10) }]);
  });

  it('should give every kind a shape of its own, so the type reads without colour', () => {
    const shapes = KINDS.filter((kind) => kind !== 'other').map((kind) =>
      JSON.stringify(buildKindGlyph(kind, 10)),
    );

    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('should fit every symbol inside the radius it is given', () => {
    for (const kind of KINDS) {
      for (const path of buildKindGlyph(kind, 12)) {
        for (const value of numbersIn(path.d)) {
          // The tilt of the galaxy ellipse is an angle, not a coordinate.
          if (value === GALAXY_ELLIPSE_TILT_DEG) {
            continue;
          }
          expect(Math.abs(value)).withContext(`${kind}: ${path.d}`).toBeLessThanOrEqual(12);
        }
      }
    }
  });

  it('should scale the symbol and its dashes with the radius', () => {
    expect(buildKindGlyph('open-cluster', 20)).toEqual([{ d: circlePath(20), dash: '7.2 6' }]);
    expect(buildKindGlyph('quasar', 4)).toEqual([{ d: 'M0 -4L4 0L0 4L-4 0Z', join: 'round' }]);
  });

  it('should only ever draw stroked paths with path data', () => {
    for (const kind of KINDS) {
      const paths = buildKindGlyph(kind, 10);

      expect(paths.length).withContext(kind).toBeGreaterThan(0);
      for (const path of paths) {
        expect(path.d.startsWith('M')).withContext(kind).toBeTrue();
        expect(path.d).withContext(kind).not.toContain('NaN');
      }
    }
  });
});

describe('buildBracketGlyph', () => {
  it('should draw four corner brackets on the square, with legs of the given length', () => {
    expect(buildBracketGlyph(10, 4)).toEqual({
      d: 'M-10 -6V-10H-6M6 -10H10V-6M10 6V10H6M-6 10H-10V6',
      cap: 'square',
    });
  });

  it('should draw four separate corners', () => {
    const corners = buildBracketGlyph(26, 10.4).d.split('M').filter((part) => part.length > 0);

    expect(corners.length).toBe(4);
  });

  it('should stay on the square it marks', () => {
    for (const value of numbersIn(buildBracketGlyph(26, 10.4).d)) {
      expect(Math.abs(value)).toBeLessThanOrEqual(26);
    }
  });
});

describe('buildLeaderGlyph', () => {
  it('should draw a straight round-capped line between the two points', () => {
    expect(buildLeaderGlyph({ x: 14, y: -14 }, { x: 28, y: -28 }, 1, 3)).toEqual({
      d: 'M14 -14L28 -28',
      cap: 'round',
      width: 1,
      underWidth: 3,
    });
  });

  it('should round its coordinates to two decimals', () => {
    const leader = buildLeaderGlyph({ x: 15.5563, y: -15.5563 }, { x: 28.2843, y: -28.2843 }, 2, 6);

    expect(leader.d).toBe('M15.56 -15.56L28.28 -28.28');
  });

  it('should carry its own width and under-stroke width', () => {
    const leader = buildLeaderGlyph({ x: 0, y: 0 }, { x: 5, y: 5 }, 2.5, 7.5);

    expect(leader.width).toBe(2.5);
    expect(leader.underWidth).toBe(7.5);
  });
});
