import type { AnnotationGlyphPath } from '../models/annotation-glyph.model';
import type { AnnotationLabelStyle } from '../models/annotation-label-style.types';
import type { MarkInput } from '../models/annotation-mark-input.model';
import type { AnnotationMarkView } from '../models/annotation-mark-view.model';
import {
  ATLAS_SYMBOL_MAX_RADIUS_PX,
  BRACKET_LEG_MAX_PX,
  BRACKET_LEG_MIN_PX,
  BRACKET_LEG_RATIO,
  BRACKET_MARGIN_PX,
  FIELD_STAR_BRACKET_LEG_MIN_PX,
  FIELD_STAR_BRACKET_MARGIN_PX,
  LEADER_WIDTH_PX,
  UNDER_STROKE_EXTRA_PX,
} from './annotation-glyph.constants';
import {
  buildBracketGlyph,
  buildKindGlyph,
  buildLeaderGlyph,
  circlePath,
} from './annotation-glyph.util';
import {
  ATLAS_FAINT_SYMBOL_OPACITY_SCALE,
  TARGET_RING_OPACITY_SCALE,
} from './annotation-label.constants';

/**
 * How far beyond the object's radius a style draws its marker, in px: the
 * Signal brackets sit on a square a little outside the ring (closer for a
 * field star); every other style draws on the radius itself.
 *
 * @param style The label style.
 * @param isFieldStar True for an anonymous field star.
 */
export function resolveMarkMargin(style: AnnotationLabelStyle, isFieldStar: boolean): number {
  if (style !== 'signal') {
    return 0;
  }
  return isFieldStar ? FIELD_STAR_BRACKET_MARGIN_PX : BRACKET_MARGIN_PX;
}

/** The paths of a marker, by style. */
function markPaths(input: MarkInput): AnnotationGlyphPath[] {
  const r = input.radius;
  switch (input.style) {
    case 'atlas':
      return r > ATLAS_SYMBOL_MAX_RADIUS_PX ? [{ d: circlePath(r) }] : buildKindGlyph(input.kind, r);
    case 'signal': {
      const half = r + resolveMarkMargin('signal', input.isFieldStar);
      const minLeg = input.isFieldStar ? FIELD_STAR_BRACKET_LEG_MIN_PX : BRACKET_LEG_MIN_PX;
      const leg = Math.min(Math.max(half * BRACKET_LEG_RATIO, minLeg), BRACKET_LEG_MAX_PX);
      return [buildBracketGlyph(half, Math.min(leg, half))];
    }
    case 'minimal':
    case 'callout':
    case 'tag':
      return [{ d: circlePath(r) }];
  }
}

/** The marker's opacity: the user's, softened for a big target ring and a faint Atlas symbol. */
function markOpacity(input: MarkInput): number {
  let opacity = input.opacity;
  if (input.tier === 'target' && input.style !== 'signal') {
    opacity *= TARGET_RING_OPACITY_SCALE;
  }
  if (input.tier === 'faint' && input.style === 'atlas') {
    opacity *= ATLAS_FAINT_SYMBOL_OPACITY_SCALE;
  }
  return Math.round(opacity * 1000) / 1000;
}

/**
 * The SVG drawing of one annotation marker in a label style: a full ring
 * (Minimal, Callout, Tag), the type symbol (Atlas, a plain ring once the
 * radius passes 28 px), or four corner brackets (Signal), plus the Callout
 * leader. Every line sits on a dark under-stroke 2 px wider so it survives
 * bright stars behind it. The thickness, the under-stroke and the leader are
 * sizes at the base label size: all three are drawn times the image scale. The canvas is sized to hold everything drawn.
 *
 * @param input The marker to draw.
 */
export function buildAnnotationMark(input: MarkInput): AnnotationMarkView {
  const leader = input.leader;
  // Lines grow with the picture like the labels do, so a ring is as bold on
  // a large photo scaled down to the screen as on a small one.
  const underExtra = UNDER_STROKE_EXTRA_PX * input.labelScale;
  const leaderWidth = LEADER_WIDTH_PX * input.labelScale;
  const paths = leader
    ? [
        ...markPaths(input),
        buildLeaderGlyph(leader.from, leader.to, leaderWidth, leaderWidth + underExtra),
      ]
    : markPaths(input);
  const margin = resolveMarkMargin(input.style, input.isFieldStar);
  const shapeReach = (input.radius + margin) * (input.style === 'signal' ? Math.SQRT2 : 1);
  const leaderReach = leader ? Math.hypot(leader.to.x, leader.to.y) : 0;
  const strokeWidth = Math.round(input.thickness * input.labelScale * 100) / 100;
  const underStrokeWidth = Math.round((strokeWidth + underExtra) * 100) / 100;
  const widestUnder = Math.max(underStrokeWidth, leader ? leaderWidth + underExtra : 0);
  const half = Math.ceil(Math.max(shapeReach, leaderReach) + widestUnder + 1);
  return {
    paths,
    viewBox: `${-half} ${-half} ${half * 2} ${half * 2}`,
    size: half * 2,
    strokeWidth,
    underStrokeWidth,
    opacity: markOpacity(input),
  };
}
