import type { AnnotationGlyphPath } from '../models/annotation-glyph.model';
import type { AnnotationKind } from '../models/annotation-kind.model';
import {
  GALAXY_ELLIPSE_MINOR_RATIO,
  GALAXY_ELLIPSE_TILT_DEG,
  GLYPH_DASH_RATIO,
  GLYPH_GAP_RATIO,
  NEBULA_SQUARE_CORNER_RATIO,
  NEBULA_SQUARE_HALF_RATIO,
  PLANETARY_INNER_RATIO,
  STAR_CROSSHAIR_INNER_RATIO,
  SUPERNOVA_INNER_RATIO,
} from './annotation-glyph.constants';

/** Rounds a coordinate to two decimals, keeping the path strings short. */
function n(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * A full circle of radius `r` centred on the origin, as path data (two half
 * arcs, so a dash pattern runs all the way round).
 *
 * @param r The radius.
 */
export function circlePath(r: number): string {
  return `M${n(-r)} 0A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0A${n(r)} ${n(r)} 0 0 1 ${n(-r)} 0Z`;
}

/**
 * An ellipse centred on the origin and tilted by `tiltDeg` (SVG rotation,
 * so a negative tilt leans it up to the right), as path data.
 *
 * @param rx The semi-major axis.
 * @param ry The semi-minor axis.
 * @param tiltDeg The tilt, in degrees.
 */
export function ellipsePath(rx: number, ry: number, tiltDeg: number): string {
  const tilt = (tiltDeg * Math.PI) / 180;
  const x = rx * Math.cos(tilt);
  const y = rx * Math.sin(tilt);
  const arc = `A${n(rx)} ${n(ry)} ${tiltDeg} 0 1`;
  return `M${n(x)} ${n(y)}${arc} ${n(-x)} ${n(-y)}${arc} ${n(x)} ${n(y)}Z`;
}

/**
 * A square of half-side `half` with corners rounded by `corner`, centred on
 * the origin, as path data.
 *
 * @param half Half the side length.
 * @param corner The corner radius.
 */
export function roundedSquarePath(half: number, corner: number): string {
  const s = n(half);
  const c = n(corner);
  const e = n(half - corner);
  const arc = `A${c} ${c} 0 0 1`;
  return (
    `M${-e} ${-s}H${e}${arc} ${s} ${-e}V${e}${arc} ${e} ${s}` +
    `H${-e}${arc} ${-s} ${e}V${-e}${arc} ${-e} ${-s}Z`
  );
}

/**
 * Four ticks on the axes, each from `inner` to `outer` out from the origin,
 * as path data.
 *
 * @param inner Where each tick starts.
 * @param outer Where each tick ends.
 */
export function axisTicksPath(inner: number, outer: number): string {
  const a = n(inner);
  const r = n(outer);
  return `M0 ${-r}V${-a}M0 ${a}V${r}M${-r} 0H${-a}M${a} 0H${r}`;
}

/**
 * The type symbol of an annotation kind, sized to radius `r`, as stroked
 * paths centred on the object. These follow printed star-atlas conventions,
 * so the shape tells the type even when everything is one colour:
 * galaxy a tilted ellipse, galaxy cluster the same ellipse dashed, open
 * cluster a dashed circle, globular cluster a circle with a cross, nebula a
 * rounded square, planetary nebula a circle with four ticks, supernova
 * remnant a double ring, quasar a diamond, star an open crosshair (its
 * centre left empty so the star stays visible), anything else a circle.
 *
 * @param kind The kind of the object.
 * @param r The radius the symbol fits in.
 */
export function buildKindGlyph(kind: AnnotationKind, r: number): AnnotationGlyphPath[] {
  const dash = `${n(r * GLYPH_DASH_RATIO)} ${n(r * GLYPH_GAP_RATIO)}`;
  switch (kind) {
    case 'galaxy':
      return [{ d: ellipsePath(r, r * GALAXY_ELLIPSE_MINOR_RATIO, GALAXY_ELLIPSE_TILT_DEG) }];
    case 'galaxy-cluster':
      return [
        { d: ellipsePath(r, r * GALAXY_ELLIPSE_MINOR_RATIO, GALAXY_ELLIPSE_TILT_DEG), dash },
      ];
    case 'open-cluster':
      return [{ d: circlePath(r), dash }];
    case 'globular-cluster':
      return [{ d: circlePath(r) }, { d: `M0 ${n(-r)}V${n(r)}M${n(-r)} 0H${n(r)}` }];
    case 'nebula': {
      const half = r * NEBULA_SQUARE_HALF_RATIO;
      return [{ d: roundedSquarePath(half, half * NEBULA_SQUARE_CORNER_RATIO) }];
    }
    case 'planetary-nebula': {
      const inner = r * PLANETARY_INNER_RATIO;
      return [
        { d: circlePath(inner), cap: 'round' },
        { d: axisTicksPath(inner, r), cap: 'round' },
      ];
    }
    case 'supernova-remnant':
      return [{ d: circlePath(r) }, { d: circlePath(r * SUPERNOVA_INNER_RATIO) }];
    case 'quasar':
      return [{ d: `M0 ${n(-r)}L${n(r)} 0L0 ${n(r)}L${n(-r)} 0Z`, join: 'round' }];
    case 'star':
      return [{ d: axisTicksPath(r * STAR_CROSSHAIR_INNER_RATIO, r), cap: 'round' }];
    case 'other':
      return [{ d: circlePath(r) }];
  }
}

/**
 * Four corner brackets on a square of half-size `half` centred on the
 * object, each leg `leg` long, as one stroked path with square caps.
 *
 * @param half Half the side of the square the brackets mark.
 * @param leg Length of each bracket leg.
 */
export function buildBracketGlyph(half: number, leg: number): AnnotationGlyphPath {
  const h = n(half);
  const k = n(half - leg);
  return {
    d:
      `M${-h} ${-k}V${-h}H${-k}M${k} ${-h}H${h}V${-k}` +
      `M${h} ${k}V${h}H${k}M${-k} ${h}H${-h}V${k}`,
    cap: 'square',
  };
}

/**
 * A straight leader line between two points, as a round-capped path.
 *
 * @param from Where the line starts (at the marker).
 * @param to Where it ends (at the label).
 * @param width Its stroke width in px.
 * @param underWidth Stroke width of the dark under-stroke beneath it, in px.
 */
export function buildLeaderGlyph(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  width: number,
  underWidth: number,
): AnnotationGlyphPath {
  return {
    d: `M${n(from.x)} ${n(from.y)}L${n(to.x)} ${n(to.y)}`,
    cap: 'round',
    width,
    underWidth,
  };
}
