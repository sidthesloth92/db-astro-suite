import type { AnnotationLabelAnchor } from '../models/annotation-label-anchor.types';
import type { LabelCandidate, LabelRect } from '../models/annotation-label-candidate.model';
import type { LabelLayoutItem } from '../models/annotation-label-layout-item.model';
import type { LabelObstacle, LabelObstacleGrid } from '../models/annotation-label-obstacle.model';
import {
  ANCHOR_STEP_COST,
  LABEL_CLEARANCE_PX,
  LABEL_GRID_CELL_PX,
  LABEL_GRID_KEY_STRIDE,
  LABEL_REFINE_MAX_LABELS,
  LABEL_REFINE_PASSES,
  MARKER_OVERLAP_WEIGHT,
  SMALL_MARKER_MAX_RADIUS_PX,
} from './annotation-label-declutter.constants';

/** Area two rectangles share, 0 when they are apart. */
function overlapArea(a: LabelRect, b: LabelRect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/** A rectangle grown by `by` on every side. */
function grow(rect: LabelRect, by: number): LabelRect {
  return { left: rect.left - by, top: rect.top - by, right: rect.right + by, bottom: rect.bottom + by };
}

/**
 * Creates an empty obstacle grid. Obstacles are kept in square cells, so a
 * label is only compared with what lies near it: a wide field with a
 * thousand labels stays quick. Cells are looked up by a number and a query
 * allocates nothing, since `coveredBy` runs for every candidate of every
 * label on every pass.
 *
 * @param cell Side of a cell, in image pixels.
 */
export function createObstacleGrid(cell: number): LabelObstacleGrid {
  // Local algorithm state: the lists of this map are mutated on purpose and never leave the grid.
  const cells = new Map<number, LabelObstacle[]>();
  return {
    add(obstacle) {
      const { rect } = obstacle;
      const lastX = Math.floor(rect.right / cell);
      const lastY = Math.floor(rect.bottom / cell);
      for (let x = Math.floor(rect.left / cell); x <= lastX; x++) {
        for (let y = Math.floor(rect.top / cell); y <= lastY; y++) {
          const key = x * LABEL_GRID_KEY_STRIDE + y;
          const list = cells.get(key);
          if (list) {
            list.push(obstacle);
          } else {
            cells.set(key, [obstacle]);
          }
        }
      }
    },
    remove(obstacle) {
      const { rect } = obstacle;
      const lastX = Math.floor(rect.right / cell);
      const lastY = Math.floor(rect.bottom / cell);
      for (let x = Math.floor(rect.left / cell); x <= lastX; x++) {
        for (let y = Math.floor(rect.top / cell); y <= lastY; y++) {
          const list = cells.get(x * LABEL_GRID_KEY_STRIDE + y);
          const index = list ? list.indexOf(obstacle) : -1;
          if (list && index >= 0) {
            list.splice(index, 1);
          }
        }
      }
    },
    coveredBy(rect, owner) {
      let covered = 0;
      const lastX = Math.floor(rect.right / cell);
      const lastY = Math.floor(rect.bottom / cell);
      for (let x = Math.floor(rect.left / cell); x <= lastX; x++) {
        for (let y = Math.floor(rect.top / cell); y <= lastY; y++) {
          const list = cells.get(x * LABEL_GRID_KEY_STRIDE + y);
          if (!list) {
            continue;
          }
          for (const obstacle of list) {
            if (obstacle.owner === owner) {
              continue;
            }
            // An obstacle spans several cells: count it once, in the cell
            // where the area it shares with the rectangle starts.
            const startX = Math.floor(Math.max(rect.left, obstacle.rect.left) / cell);
            const startY = Math.floor(Math.max(rect.top, obstacle.rect.top) / cell);
            if (startX === x && startY === y) {
              covered += overlapArea(rect, obstacle.rect) * obstacle.weight;
            }
          }
        }
      }
      return covered;
    },
  };
}

/** The least costly of a label's candidate places, given what the grid holds of the other labels. */
function pickCandidate(
  item: LabelLayoutItem,
  owner: number,
  grid: LabelObstacleGrid,
  clearance: number,
): LabelCandidate {
  let best = item.candidates[0];
  let bestCost = Infinity;
  for (let step = 0; step < item.candidates.length; step++) {
    const candidate = item.candidates[step];
    const rect = grow(candidate.rect, clearance);
    const stepCost = step * ANCHOR_STEP_COST * (rect.right - rect.left) * (rect.bottom - rect.top);
    const cost = grid.coveredBy(rect, owner) + stepCost;
    if (cost < bestCost) {
      best = candidate;
      bestCost = cost;
    }
    // Nothing later can beat a clear place that was tried earlier.
    if (cost <= stepCost) {
      break;
    }
  }
  return best;
}

/**
 * Picks where each label sits so that labels overlap as little as possible.
 *
 * Labels are placed one at a time, the most important first (ties keep the
 * order given). Each takes, among its candidate places, the one that covers
 * the least of the labels already placed and of its neighbours' small
 * markers. Its usual place (the first candidate) wins whenever it is clear,
 * so a map without crowding is drawn exactly as before. The labels are then
 * gone over again a few times, each free to take a better place now that
 * every other label has one (not on a very wide field, above
 * `LABEL_REFINE_MAX_LABELS` labels, where the first placement stands). Where
 * a crowd leaves no clear place, a label keeps the least covered one: overlap
 * is reduced, not ruled out.
 *
 * The places are in image pixels, so the labels can only be laid out once the
 * size of the image is known (see `isImageSizeKnown`).
 *
 * The result only depends on the labels given, in their order, so the same
 * map is always laid out the same way.
 *
 * @param items The labels to place, with their candidate places.
 * @returns The anchor picked for each label, by annotation id.
 */
export function chooseLabelAnchors(
  items: readonly LabelLayoutItem[],
): Map<string, AnnotationLabelAnchor> {
  const anchors = new Map<string, AnnotationLabelAnchor>();
  if (items.length === 0) {
    return anchors;
  }
  const scale = items[0].scale;
  const clearance = LABEL_CLEARANCE_PX * scale;
  const grid = createObstacleGrid(LABEL_GRID_CELL_PX * scale);
  items.forEach((item, owner) => {
    if (item.markerRadius <= SMALL_MARKER_MAX_RADIUS_PX * scale) {
      grid.add({
        rect: {
          left: item.centerX - item.markerRadius,
          top: item.centerY - item.markerRadius,
          right: item.centerX + item.markerRadius,
          bottom: item.centerY + item.markerRadius,
        },
        weight: MARKER_OVERLAP_WEIGHT,
        owner,
      });
    }
  });

  const order = items
    .map((_item, index) => index)
    .sort((a, b) => items[b].priority - items[a].priority || a - b);
  const placed = new Map<number, { candidate: LabelCandidate; obstacle: LabelObstacle }>();
  const place = (owner: number): boolean => {
    const before = placed.get(owner);
    if (before) {
      grid.remove(before.obstacle);
    }
    const candidate = pickCandidate(items[owner], owner, grid, clearance);
    const obstacle: LabelObstacle = { rect: candidate.rect, weight: 1, owner };
    grid.add(obstacle);
    placed.set(owner, { candidate, obstacle });
    return before !== undefined && before.candidate !== candidate;
  };

  order.forEach(place);
  // A very wide field keeps the first, greedy placement (see `LABEL_REFINE_MAX_LABELS`).
  const passes = items.length > LABEL_REFINE_MAX_LABELS ? 0 : LABEL_REFINE_PASSES;
  for (let pass = 0; pass < passes; pass++) {
    let hasMoved = false;
    for (const owner of order) {
      hasMoved = place(owner) || hasMoved;
    }
    if (!hasMoved) {
      break;
    }
  }
  placed.forEach(({ candidate }, owner) => anchors.set(items[owner].id, candidate.anchor));
  return anchors;
}
