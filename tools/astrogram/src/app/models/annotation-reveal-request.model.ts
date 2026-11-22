/**
 * A request to point the user at one annotation on the map ("Find"). Every
 * request is a new object, so asking for the same annotation twice is still
 * two requests and the map reacts to both.
 */
export interface AnnotationRevealRequest {
  /** Id of the annotation to bring into view. */
  readonly annotationId: string;
}
