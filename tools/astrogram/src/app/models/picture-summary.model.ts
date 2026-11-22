/** The farthest object of a solved picture, named in the summary headline. */
export interface FarthestObject {
  /** Id of its annotation, for the Find action. */
  id: string;
  /** The headline, for example "Farthest: IC 342, a galaxy 10.7 million light-years away." */
  text: string;
}

/**
 * The short summary shown for a solved picture: how much is on the map, what
 * the "In my image only" filter is holding back, and the farthest object.
 */
export interface PictureSummary {
  /** Number of objects drawn on the map now. */
  shownCount: number;
  /** That count as a sentence, for example "62 objects shown." */
  shownText: string;
  /**
   * Number of catalogued objects that "In my image only" alone keeps off the
   * map: switching it off would draw exactly this many more. 0 when it is off.
   */
  hiddenCount: number;
  /**
   * That count as a sentence, for example "14 more are catalogued here but too
   * faint for this picture.", or null when nothing is held back.
   */
  hiddenText: string | null;
  /** The farthest object that shows in the picture, or null when no distance is known. */
  farthest: FarthestObject | null;
  /** Shown when the server's faint-object check did not run. Null when it ran. */
  checkNotice: string | null;
}
