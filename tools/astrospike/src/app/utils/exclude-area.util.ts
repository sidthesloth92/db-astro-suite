import { DetectedStar } from '../models/detected-star.model';
import { ExcludeStroke, ExcludeStrokePoint } from '../models/exclude-area.model';

/**
 * Squared distance from a point to the segment between two others.
 */
function distanceToSegmentSquared(
  x: number,
  y: number,
  a: ExcludeStrokePoint,
  b: ExcludeStrokePoint,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
  const px = a.x + t * dx - x;
  const py = a.y + t * dy - y;
  return px * px + py * py;
}

/**
 * True when a point lies under a stroke: within the brush radius of the path
 * the brush travelled.
 * @param stroke The stroke.
 * @param x Image x of the point.
 * @param y Image y of the point.
 */
export function isUnderStroke(stroke: ExcludeStroke, x: number, y: number): boolean {
  const { points, radius } = stroke;
  if (points.length === 0) {
    return false;
  }
  const radiusSquared = radius * radius;
  if (points.length === 1) {
    const dx = points[0].x - x;
    const dy = points[0].y - y;
    return dx * dx + dy * dy <= radiusSquared;
  }
  for (let i = 1; i < points.length; i++) {
    if (distanceToSegmentSquared(x, y, points[i - 1], points[i]) <= radiusSquared) {
      return true;
    }
  }
  return false;
}

/**
 * The box a stroke covers, brush radius included, as [minX, minY, maxX, maxY].
 */
function strokeBounds(stroke: ExcludeStroke): readonly [number, number, number, number] {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of stroke.points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return [minX - stroke.radius, minY - stroke.radius, maxX + stroke.radius, maxY + stroke.radius];
}

/**
 * Works out which stars sit in a hidden area.
 *
 * Strokes apply in order: a painted stroke hides the stars under it and an
 * erasing stroke shows them again, so wherever two overlap the later one
 * wins. A star counts as under a stroke when its centre is.
 *
 * @param stars The stars to test.
 * @param strokes Every stroke, oldest first.
 * @returns Ids of the stars that end up hidden.
 */
export function starsInExcludedArea(
  stars: readonly DetectedStar[],
  strokes: readonly ExcludeStroke[],
): ReadonlySet<number> {
  const hidden = new Set<number>();
  if (strokes.length === 0) {
    return hidden;
  }
  const bounds = strokes.map(strokeBounds);
  for (const star of stars) {
    let isHidden = false;
    for (let i = 0; i < strokes.length; i++) {
      const [minX, minY, maxX, maxY] = bounds[i];
      if (star.x < minX || star.x > maxX || star.y < minY || star.y > maxY) {
        continue;
      }
      if (isUnderStroke(strokes[i], star.x, star.y)) {
        isHidden = strokes[i].mode === 'paint';
      }
    }
    if (isHidden) {
      hidden.add(star.id);
    }
  }
  return hidden;
}

/**
 * Applies one more stroke on top of an already worked-out hidden set. Only
 * the new stroke is tested, which is what keeps painting quick however many
 * strokes came before: the last stroke wins wherever it covers a star.
 * @param stars The stars to test.
 * @param hidden Ids hidden by the earlier strokes.
 * @param stroke The stroke to apply.
 * @returns The hidden set after the stroke, or `hidden` itself when the
 *   stroke changes nothing.
 */
export function applyStrokeToHidden(
  stars: readonly DetectedStar[],
  hidden: ReadonlySet<number>,
  stroke: ExcludeStroke,
): ReadonlySet<number> {
  const [minX, minY, maxX, maxY] = strokeBounds(stroke);
  let next: Set<number> | null = null;
  for (const star of stars) {
    if (star.x < minX || star.x > maxX || star.y < minY || star.y > maxY) {
      continue;
    }
    const isHidden = hidden.has(star.id);
    if ((stroke.mode === 'paint') === isHidden || !isUnderStroke(stroke, star.x, star.y)) {
      continue;
    }
    next ??= new Set(hidden);
    if (stroke.mode === 'paint') {
      next.add(star.id);
    } else {
      next.delete(star.id);
    }
  }
  return next ?? hidden;
}

/**
 * True when two id sets hold the same ids.
 * @param a One set.
 * @param b The other.
 */
export function isSameIdSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a === b) {
    return true;
  }
  if (a.size !== b.size) {
    return false;
  }
  for (const id of a) {
    if (!b.has(id)) {
      return false;
    }
  }
  return true;
}

/**
 * Draws strokes as the painted area they leave: painted strokes in `color`,
 * erased parts cut back out. Draws onto `ctx` as it stands, so the caller
 * clears it first and composites it where it is wanted.
 * @param ctx The canvas to draw on.
 * @param strokes Every stroke, oldest first.
 * @param scale Canvas pixels per image pixel.
 * @param offsetX Canvas x of image x 0.
 * @param offsetY Canvas y of image y 0.
 * @param color Fill colour of the painted area.
 */
export function drawExcludedArea(
  ctx: CanvasRenderingContext2D,
  strokes: readonly ExcludeStroke[],
  scale: number,
  offsetX: number,
  offsetY: number,
  color: string,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const stroke of strokes) {
    if (stroke.points.length === 0) {
      continue;
    }
    ctx.globalCompositeOperation = stroke.mode === 'paint' ? 'source-over' : 'destination-out';
    const radius = stroke.radius * scale;
    const first = stroke.points[0];
    ctx.beginPath();
    ctx.arc(first.x * scale + offsetX, first.y * scale + offsetY, radius, 0, Math.PI * 2);
    ctx.fill();
    if (stroke.points.length > 1) {
      ctx.lineWidth = radius * 2;
      ctx.beginPath();
      ctx.moveTo(first.x * scale + offsetX, first.y * scale + offsetY);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * scale + offsetX, stroke.points[i].y * scale + offsetY);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
