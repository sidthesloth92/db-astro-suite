import type { LabelRect } from './annotation-label-candidate.model';

/** An area on the image that a label should stay clear of (see `chooseLabelAnchors`). */
export interface LabelObstacle {
  /** The area, in image pixels. */
  readonly rect: LabelRect;
  /** How much covering it counts: 1 for a label, less for a small marker. */
  readonly weight: number;
  /** Index of the label the obstacle belongs to, which may cover it freely. */
  readonly owner: number;
}

/**
 * Obstacles kept in square cells, so a label is only compared with what lies
 * near it (see `createObstacleGrid`).
 */
export interface LabelObstacleGrid {
  /** Adds an obstacle. */
  add(obstacle: LabelObstacle): void;
  /** Takes an obstacle out again (the same object that was added). */
  remove(obstacle: LabelObstacle): void;
  /** How much of `rect` lies on the obstacles of other labels, each counted once, weighted. */
  coveredBy(rect: LabelRect, owner: number): number;
}
