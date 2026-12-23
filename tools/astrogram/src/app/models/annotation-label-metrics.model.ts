/**
 * Rough size of a label, in em of its font size, used only to keep labels
 * inside the image: average width of one character of the name and of the
 * data line, fixed width (padding, icon), and the height of the name row and
 * of the data row. Generous, since a label clipped at the edge is worse than
 * one moved a little early.
 */
export interface LabelMetrics {
  /** Average width of one character of the name. */
  readonly nameCharEm: number;
  /** Average width of one character of the data line. */
  readonly dataCharEm: number;
  /** Fixed width: padding, icon. */
  readonly fixedWidthEm: number;
  /** Height of the name row. */
  readonly nameHeightEm: number;
  /** Height of the data row. */
  readonly dataHeightEm: number;
}
