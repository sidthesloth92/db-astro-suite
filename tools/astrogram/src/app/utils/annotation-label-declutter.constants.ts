import type { AnnotationLabelTier } from '../models/annotation-label-tier.types';

/**
 * How labels are kept apart on the map (see `chooseLabelAnchors`).
 */

/** Placement order of the tiers: a higher number is placed first and keeps its place. */
export const LABEL_TIER_PRIORITY: Readonly<Record<AnnotationLabelTier, number>> = {
  target: 3,
  notable: 2,
  faint: 1,
};

/** Breathing room kept around every label, in px at the base label size. */
export const LABEL_CLEARANCE_PX = 3;

/**
 * A marker with a drawn radius up to this many px (at the base label size)
 * is a symbol or small ring that a neighbour's label should not sit on. A
 * larger ring encloses a piece of sky, and labels inside it are normal.
 */
export const SMALL_MARKER_MAX_RADIUS_PX = 26;

/**
 * How much covering a neighbour's small marker counts, next to covering a
 * label (1). High, because a symbol is small: a label that sits on one hides
 * the object entirely and leaves its own label nowhere to go.
 */
export const MARKER_OVERLAP_WEIGHT = 4;

/**
 * Cost of each step away from a label's usual place, as a share of its own
 * area. Small, so a label only moves when that removes real overlap, and
 * among equally clear places takes the one tried first.
 */
export const ANCHOR_STEP_COST = 0.02;

/** Side of the square cells labels are indexed by, in px at the base label size. */
export const LABEL_GRID_CELL_PX = 96;

/**
 * Cells are looked up by one number: the column times this stride plus the
 * row. Far more rows than any image has cells, so no two cells share a key.
 */
export const LABEL_GRID_KEY_STRIDE = 2 ** 20;

/**
 * How many times the labels are gone over again after the first placement,
 * each one free to take a better place now that every other label has one.
 * It stops early once a pass moves nothing.
 */
export const LABEL_REFINE_PASSES = 3;

/**
 * Above this many labels the labels are not gone over again: each keeps the
 * place of the first, greedy placement. On a very wide field the extra passes
 * cost more time than the few labels they move are worth.
 */
export const LABEL_REFINE_MAX_LABELS = 2000;
