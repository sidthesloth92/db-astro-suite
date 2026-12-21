/**
 * Where the compare divider starts, as a fraction of the stage width. Kept in
 * from the left edge so a phone user grabbing it does not trigger Safari's
 * swipe-from-the-edge "go back" gesture.
 */
export const COMPARE_INITIAL_POSITION = 0.25;

/**
 * Fraction of the stage width the compare divider moves per Arrow key press.
 */
export const COMPARE_NUDGE_STEP = 0.02;

/**
 * Lowest value the compare divider reports through `aria-valuenow`.
 */
export const COMPARE_ARIA_MIN = 0;

/**
 * Highest value the compare divider reports through `aria-valuenow`.
 */
export const COMPARE_ARIA_MAX = 100;

/**
 * Screen-reader label for the compare divider slider.
 */
export const COMPARE_ARIA_LABEL = 'Before and after comparison';

