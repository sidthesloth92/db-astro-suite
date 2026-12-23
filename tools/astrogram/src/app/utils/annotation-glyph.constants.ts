/**
 * Proportions of the annotation type symbols, as fractions of the symbol
 * radius. From the Label styles design (`Glyph` in the prototype).
 */

/** Minor axis of the galaxy ellipse. */
export const GALAXY_ELLIPSE_MINOR_RATIO = 0.6;

/** Tilt of the galaxy ellipse, in degrees (negative tilts it up to the right). */
export const GALAXY_ELLIPSE_TILT_DEG = -28;

/** Dash of the dashed symbols (open cluster, galaxy cluster). */
export const GLYPH_DASH_RATIO = 0.36;

/** Gap between the dashes of the dashed symbols. */
export const GLYPH_GAP_RATIO = 0.3;

/** Where the open crosshair of a star starts, leaving its centre empty. */
export const STAR_CROSSHAIR_INNER_RATIO = 0.5;

/** Half-side of the nebula's rounded square. */
export const NEBULA_SQUARE_HALF_RATIO = 0.88;

/** Corner radius of the nebula's square, as a fraction of its half-side. */
export const NEBULA_SQUARE_CORNER_RATIO = 0.3;

/** Radius of the planetary nebula's inner circle (its four ticks run out to the full radius). */
export const PLANETARY_INNER_RATIO = 0.56;

/** Radius of the inner ring of the supernova remnant's double ring. */
export const SUPERNOVA_INNER_RATIO = 0.48;

/*
 * The pixel sizes below are sizes at the base label size (a photo 1080 px
 * across its short side). A mark is drawn with each of them times the image
 * scale (see `resolveLabelImageScale`), so the marker of a large photo is the
 * marker of a small one scaled up, lines and shapes alike.
 */

/** Signal brackets sit on a square this many px outside the object's radius, at the base label size. */
export const BRACKET_MARGIN_PX = 6;

/** Bracket margin of a field star, which stays a small mark, in px at the base label size. */
export const FIELD_STAR_BRACKET_MARGIN_PX = 3;

/** Leg length of a Signal bracket, as a fraction of the square's half-size. */
export const BRACKET_LEG_RATIO = 0.4;

/** Shortest Signal bracket leg, in px at the base label size. */
export const BRACKET_LEG_MIN_PX = 5;

/** Longest Signal bracket leg, in px at the base label size. */
export const BRACKET_LEG_MAX_PX = 20;

/** Shortest bracket leg of a field star, in px at the base label size. */
export const FIELD_STAR_BRACKET_LEG_MIN_PX = 2.5;

/**
 * Above this rendered radius (px at the base label size) Atlas draws a plain
 * circle instead of the type symbol.
 */
export const ATLAS_SYMBOL_MAX_RADIUS_PX = 28;

/** Extra width of the dark under-stroke beneath every line, in px at the base label size. */
export const UNDER_STROKE_EXTRA_PX = 2;

/** Width of a leader line, in px at the base label size. */
export const LEADER_WIDTH_PX = 1;

/** Half-size of the viewBox of the icon inside a Signal card or a Tag pill. */
export const LABEL_ICON_HALF = 7;

/** Radius of the symbol inside that icon (leaves room for its stroke). */
export const LABEL_ICON_GLYPH_RADIUS = 5.5;
